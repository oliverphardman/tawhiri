import fcntl
import shutil
from datetime import UTC, datetime, timedelta

import httpx2
import numpy as np
import pytest

from tawhiri.dataset import DatasetStore
from tawhiri.ingest import cli
from tawhiri.ingest.http import Downloader, DownloadError
from tawhiri.ingest.pipeline import Ingestor, InsufficientSpace
from tawhiri.ingest.source import ForecastSource
from tawhiri.providers import ECMWF

NOW = datetime(2026, 1, 2, 13, 30, tzinfo=UTC)


def run(day, hour):
    return datetime(2026, 1, day, hour, tzinfo=UTC)


class FakeSource(ForecastSource):
    provider = ECMWF
    pressures = (1000, 10)
    resolution = 90.0

    def __init__(self, published):
        super().__init__(None)
        self.published = set(published)
        self.fail = False

    def hours(self, run_time):
        return (0, 240) if run_time.hour in (0, 12) else (0, 144)

    def is_published(self, run_time):
        return run_time in self.published

    def write(self, run_time, values, workspace):
        assert workspace.is_dir()
        if self.fail:
            raise DownloadError("broken")
        values[:] = run_time.hour


@pytest.fixture
def store(tmp_path):
    return DatasetStore(tmp_path / "ecmwf")


def update(source, store, now=NOW):
    Ingestor(source, store, clock=lambda: now).update()


def test_only_the_latest_run_is_kept_when_it_is_long(store):
    update(FakeSource([run(2, 0)]), store)
    update(FakeSource([run(2, 0), run(2, 12)]), store)

    assert store.run_times() == [run(2, 12)]


def test_a_short_latest_run_is_kept_with_the_latest_long_one(store):
    update(FakeSource([run(1, 12), run(2, 0), run(2, 6)]), store)

    assert store.run_times() == [run(2, 6), run(2, 0)]
    assert np.asarray(store.open(run(2, 6)).values).max() == 6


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
    assert sorted(p.name for p in store.directory.iterdir()) == [
        "2026010200.json",
        "2026010200.wind",
    ]


def test_leftovers_of_an_interrupted_write_are_removed(store):
    store.directory.mkdir()
    for name in ("2026010100.partial", "2026010100.wind"):
        (store.directory / name).write_bytes(b"")
    (store.directory / "workspace-abc").mkdir()
    (store.directory / "workspace-abc" / "speed.nc").write_bytes(b"")

    update(FakeSource([]), store)

    assert list(store.directory.iterdir()) == []


def test_a_full_disk_is_reported_before_downloading(store, monkeypatch):
    monkeypatch.setattr(
        shutil, "disk_usage", lambda path: shutil._ntuple_diskusage(1, 1, 0)
    )

    with pytest.raises(InsufficientSpace, match="ECMWF"):
        update(FakeSource([run(2, 12)]), store)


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


@pytest.mark.parametrize("fail, status", [(False, 0), (True, 1)])
def test_wind_command_reports_failures(tmp_path, monkeypatch, fail, status):
    calls = []
    monkeypatch.setenv("TAWHIRI_WIND_DATASET_DIR", str(tmp_path))
    monkeypatch.setattr(
        cli, "_ingestors", lambda *_: [Recorder(calls, fail), Recorder(calls)]
    )

    assert cli.main(["wind"]) == status
    assert len(calls) == 2


def test_only_one_ingestion_runs_at_a_time(tmp_path, monkeypatch):
    monkeypatch.setenv("TAWHIRI_WIND_DATASET_DIR", str(tmp_path))
    with open(tmp_path / ".ingest.lock", "w") as handle:
        fcntl.flock(handle, fcntl.LOCK_EX)

        with pytest.raises(SystemExit):
            cli.main(["wind"])


def test_providers_can_be_chosen(tmp_path, monkeypatch):
    monkeypatch.setenv("TAWHIRI_WIND_DATASET_DIR", str(tmp_path))
    chosen = cli._ingestors(cli.Settings.from_environment(), ["ecmwf"])

    assert [i._source.provider.name for i in chosen] == ["ecmwf"]


def test_elevation_command(tmp_path, monkeypatch):
    built = []
    monkeypatch.setenv("TAWHIRI_ELEVATION_DATASET", str(tmp_path / "dem"))
    monkeypatch.setattr(cli.ElevationIngestor, "build", lambda self, p: built.append(p))

    assert cli.main(["elevation"]) == 0
    assert built == [str(tmp_path / "dem")]


class StopDaemon(Exception):
    pass


@pytest.mark.parametrize(
    ("present", "fails", "expected_builds"),
    [(False, False, 1), (False, True, 2), (True, False, 0)],
)
def test_daemon_builds_missing_elevation(
    tmp_path, monkeypatch, present, fails, expected_builds
):
    elevation = tmp_path / "elevation"
    if present:
        elevation.touch()
    monkeypatch.setenv("TAWHIRI_ELEVATION_DATASET", str(elevation))
    monkeypatch.setenv("TAWHIRI_WIND_DATASET_DIR", str(tmp_path / "wind"))
    builds, calls, polls = [], [], []

    def build(_, path):
        builds.append(path)
        if fails:
            raise OSError("unreachable")
        elevation.touch()

    def sleep(seconds):
        polls.append(seconds)
        if len(polls) == 2:
            raise StopDaemon

    monkeypatch.setattr(cli.ElevationIngestor, "build", build)
    monkeypatch.setattr(cli, "_ingestors", lambda *_: [Recorder(calls)])
    monkeypatch.setattr(cli.time, "sleep", sleep)

    with pytest.raises(StopDaemon):
        cli.main(["daemon"])

    assert len(builds) == expected_builds
    assert len(calls) == 2
