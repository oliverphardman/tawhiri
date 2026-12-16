from datetime import UTC, datetime, timedelta

import httpx2
import numpy as np
import pytest

from tawhiri.dataset import ForecastStore
from tawhiri.ingest import cli
from tawhiri.ingest.http import Downloader, DownloadError
from tawhiri.ingest.pipeline import Ingestor
from tawhiri.ingest.source import ForecastSource
from tawhiri.providers import ECMWF
from tawhiri.storage import DirectoryStore

NOW = datetime(2026, 1, 2, 13, 30, tzinfo=UTC)


def run(day, hour):
    return datetime(2026, 1, day, hour, tzinfo=UTC)


class FakeSource(ForecastSource):
    provider = ECMWF
    pressures = (1000, 10)
    resolution = 90.0
    tile_degrees = 90.0

    def __init__(self, published):
        super().__init__(None)
        self.published = set(published)
        self.fail = False

    def hours(self, run_time):
        return (0, 240) if run_time.hour in (0, 12) else (0, 144)

    def is_published(self, run_time):
        return run_time in self.published

    def write_step(self, run_time, hour, values, workspace):
        assert workspace.is_dir()
        if self.fail:
            raise DownloadError("broken")
        values[:] = run_time.hour


@pytest.fixture
def store(tmp_path):
    return ForecastStore(DirectoryStore(tmp_path), "ecmwf")


def update(source, store, now=NOW):
    Ingestor(source, store, clock=lambda: now).update()


def test_only_the_latest_run_is_kept_when_it_is_long(store):
    update(FakeSource([run(2, 0)]), store)
    update(FakeSource([run(2, 0), run(2, 12)]), store)

    assert store.run_times() == [run(2, 12)]


def test_a_short_latest_run_is_kept_with_the_latest_long_one(store):
    update(FakeSource([run(1, 12), run(2, 0), run(2, 6)]), store)

    assert store.run_times() == [run(2, 6), run(2, 0)]
    tile = store.read_tile(run(2, 6), store.grid(run(2, 6)), 1, 0, 0)
    assert np.frombuffer(tile, dtype=np.float32).max() == 6


def test_a_newer_short_run_replaces_the_older_short_run(store):
    update(FakeSource([run(2, 0), run(2, 6)]), store)
    update(FakeSource([run(2, 0), run(2, 6), run(2, 12)]), store)

    assert store.run_times() == [run(2, 12)]


def test_nothing_published_downloads_nothing(store):
    update(FakeSource([]), store)

    assert store.run_times() == []


def test_a_stored_run_is_not_downloaded_again(store):
    source = FakeSource([run(2, 12)])
    update(source, store)
    source.fail = True

    update(source, store)


def test_a_failed_download_keeps_the_previous_run(store):
    update(FakeSource([run(2, 0)]), store)
    source = FakeSource([run(2, 0), run(2, 12)])
    source.fail = True

    with pytest.raises(DownloadError):
        update(source, store)

    assert store.run_times() == [run(2, 0)]


def test_a_superseded_run_is_deleted_once_it_is_old(store, tmp_path):
    update(FakeSource([run(2, 0)]), store)
    update(FakeSource([run(2, 0), run(2, 12)]), store)
    superseded = tmp_path / "wind" / "ecmwf" / "2026010200"
    assert superseded.exists()

    update(FakeSource([]), store, now=datetime(2100, 1, 1, tzinfo=UTC))

    assert not superseded.exists()


def test_runs_older_than_three_days_are_ignored(store):
    update(FakeSource([run(2, 12) - timedelta(days=4)]), store)

    assert store.run_times() == []


def downloader(handler, **options):
    client = httpx2.Client(transport=httpx2.MockTransport(handler))
    return Downloader(client, sleep=lambda seconds: None, **options)


def replies(*statuses):
    remaining = list(statuses)

    def handler(request):
        return httpx2.Response(remaining.pop(0), content=b"data")

    return handler


def test_throttled_requests_are_retried():
    assert downloader(replies(503, 429, 200)).get("https://x/f") == b"data"


def test_retries_give_up():
    with pytest.raises(DownloadError, match="Giving up"):
        downloader(replies(503, 503), attempts=2).get("https://x/f")


def test_transport_errors_are_retried():
    calls = []

    def handler(request):
        calls.append(request)
        if len(calls) == 1:
            raise httpx2.ConnectError("reset", request=request)
        return httpx2.Response(200, content=b"data")

    assert downloader(handler).get("https://x/f") == b"data"


@pytest.mark.parametrize("end, expected", [(20, "bytes=10-19"), (None, "bytes=10-")])
def test_ranged_requests(end, expected):
    def handler(request):
        assert request.headers["range"] == expected
        return httpx2.Response(206, content=b"part")

    assert downloader(handler).get("https://x/f", 10, end) == b"part"


def test_a_server_ignoring_the_range_is_an_error():
    with pytest.raises(DownloadError):
        downloader(replies(200)).get("https://x/f", 0, 10)


@pytest.mark.parametrize("status, expected", [(200, True), (404, False)])
def test_existence(status, expected):
    assert downloader(replies(status)).exists("https://x/f") is expected


def test_download_to_a_file(tmp_path):
    path = downloader(replies(200)).download("https://x/f", tmp_path / "f")

    assert path.read_bytes() == b"data"


class Recorder:
    def __init__(self, calls, fail=False):
        self.calls, self.fail = calls, fail

    def update(self):
        self.calls.append(self)
        if self.fail:
            raise DownloadError("broken")


class FakeElevation:
    def __init__(self, built=False, fails=False):
        self.built, self.fails, self.builds = built, fails, 0

    def is_built(self):
        return self.built

    def build(self):
        self.builds += 1
        if self.fails:
            raise OSError("unreachable")
        self.built = True


@pytest.fixture
def data(tmp_path, monkeypatch):
    monkeypatch.setenv("TAWHIRI_DATA", str(tmp_path))
    return tmp_path


@pytest.mark.parametrize(
    "ingestor_fails, elevation_fails, status",
    [(False, False, 0), (True, False, 1), (False, True, 1)],
)
def test_wind_command_reports_failures(
    data, monkeypatch, ingestor_fails, elevation_fails, status
):
    calls = []
    elevation = FakeElevation(fails=elevation_fails)
    monkeypatch.setattr(cli, "ElevationIngestor", lambda *_: elevation)
    monkeypatch.setattr(
        cli,
        "_ingestors",
        lambda *_: [Recorder(calls, ingestor_fails), Recorder(calls)],
    )

    assert cli.main(["wind"]) == status
    assert len(calls) == 2
    assert elevation.builds == 1


def test_providers_can_be_chosen(data):
    settings = cli.Settings.from_environment()
    chosen = cli._ingestors(settings, DirectoryStore(data), ["ecmwf"], None)

    assert [i._source.provider.name for i in chosen] == ["ecmwf"]


def test_elevation_command_rebuilds(data, monkeypatch):
    elevation = FakeElevation(built=True)
    monkeypatch.setattr(cli, "ElevationIngestor", lambda *_: elevation)

    assert cli.main(["elevation"]) == 0
    assert elevation.builds == 1


class StopDaemon(Exception):
    pass


@pytest.mark.parametrize(
    "built, fails, expected_builds",
    [(False, False, 1), (False, True, 2), (True, False, 0)],
)
def test_daemon_builds_missing_elevation(
    data, monkeypatch, built, fails, expected_builds
):
    elevation = FakeElevation(built, fails)
    calls, polls = [], []

    def sleep(seconds):
        polls.append(seconds)
        if len(polls) == 2:
            raise StopDaemon

    monkeypatch.setattr(cli, "ElevationIngestor", lambda *_: elevation)
    monkeypatch.setattr(cli, "_ingestors", lambda *_: [Recorder(calls)])
    monkeypatch.setattr(cli.time, "sleep", sleep)

    with pytest.raises(StopDaemon):
        cli.main(["daemon"])

    assert elevation.builds == expected_builds
    assert len(calls) == 2


def test_a_listener_hears_of_new_data_only(store):
    heard = []

    class Listener:
        def changed(self):
            heard.append(True)

    source = FakeSource(published=[run(1, 0)])
    Ingestor(source, store, lambda: NOW, Listener()).update()
    Ingestor(source, store, lambda: NOW, Listener()).update()

    assert heard == [True]
