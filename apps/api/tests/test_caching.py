import pytest
from conftest import NOW, client_for
from synthetic import RUN_TIME, write_dataset

from tawhiri.cache import ByteCache
from tawhiri.ingest.cli import _update
from tawhiri.ingest.invalidation import CdnInvalidator, DataListener
from tawhiri.storage import DirectoryStore
from tawhiri.wind import WindCatalogue

VERSION = RUN_TIME.strftime("%Y%m%d%H")
PINNED = {
    "launch_latitude": 52.0,
    "launch_longitude": 0.1,
    "ascent_rate": 5,
    "burst_altitude": 10000,
    "descent_rate": 6,
    "dataset_versions": f"noaa:{VERSION}",
    "commence_window_start_date": NOW.date().isoformat(),
    "commence_window_start_time": NOW.strftime("%H:%M"),
}
FOREVER = "public, max-age=0, s-maxage=31536000"
HOURLY = "public, max-age=0, s-maxage=3600"


def predict(client, **changes):
    parameters = {**PINNED, **changes}
    return client.get(
        "/api/v2/predictions",
        params={name: value for name, value in parameters.items() if value},
    )


def test_a_pinned_prediction_is_permanent(client):
    response = predict(client, include_params=True)

    assert response.headers["cache-control"] == FOREVER
    assert response.json()["params"]["dataset_providers"] == "noaa"


@pytest.mark.parametrize(
    "changes",
    [
        {"dataset_versions": None},
        {"commence_window_start_time": None},
        {"commence_window_start_date": None},
    ],
)
def test_a_prediction_that_may_change_is_not_cached(client, changes):
    assert predict(client, **changes).headers["cache-control"] == "no-store"


def test_an_error_is_not_marked_as_cacheable(client):
    response = predict(client, dataset_versions="noaa:2000010100")

    assert response.status_code == 404
    assert "cache-control" not in response.headers


@pytest.mark.parametrize(
    "changes",
    [
        {"dataset_versions": "noaa"},
        {"dataset_versions": "noaa:yesterday"},
        {"dataset_versions": f"other:{VERSION}"},
        {"dataset_versions": f"noaa:{VERSION},noaa:{VERSION}"},
        {"dataset_providers": "noaa"},
    ],
)
def test_bad_versions_are_refused(client, changes):
    response = predict(client, **changes)

    assert response.status_code == 400
    assert response.json()["errors"][0]["parameter"] == "dataset_versions"


def test_latest_datasets_give_their_versions(client):
    response = client.get("/api/v2/datasets/latest")

    assert response.headers["cache-control"] == HOURLY
    assert response.json()["datasets"][0]["version"] == VERSION


def test_elevation_is_cached_for_an_hour(client):
    response = client.get("/api/v2/elevation?latitude=52&longitude=0")

    assert response.headers["cache-control"] == HOURLY


def test_a_pinned_prediction_carries_no_age_warning(dataset_directory):
    client = client_for(dataset_directory, now=NOW.replace(day=NOW.day + 2))
    later = client.get("/api/v2/datasets/latest").json()["datasets"][0]
    response = predict(
        client,
        commence_window_start_date=NOW.replace(day=NOW.day + 2).date().isoformat(),
    )

    assert later["stale"]
    assert response.json()["output"]["predictions"][0]["warnings"] == []


def test_a_version_published_since_the_last_listing_is_found(tmp_path):
    write_dataset(tmp_path)
    now = [0]
    blobs = DirectoryStore(tmp_path)
    blobs.refresh_seconds = 60
    catalogue = WindCatalogue(blobs, ByteCache(2**20), clock=lambda: now[0])
    catalogue.select(["noaa"])
    later = RUN_TIME.replace(hour=RUN_TIME.hour + 6)
    write_dataset(tmp_path, run_time=later)
    now[0] = 5

    selection = catalogue.select_versions({"noaa": [later]})

    assert selection.run_times == {"noaa": later}


class Cdn:
    def __init__(self):
        self.requests = []

    def create_invalidation(self, **request):
        self.requests.append(request)


def test_new_data_invalidates_once_the_api_has_seen_it():
    cdn, waits = Cdn(), []
    invalidator = CdnInvalidator("ABC", cdn, sleep=waits.append)
    invalidator.flush()
    assert cdn.requests == []

    invalidator.changed()
    invalidator.flush()
    invalidator.flush()

    (request,) = cdn.requests
    assert request["DistributionId"] == "ABC"
    assert request["InvalidationBatch"]["Paths"]["Items"] == ["/api/v2/datasets/latest"]
    assert waits == [90]


def test_a_failed_invalidation_fails_the_update():
    class Broken(DataListener):
        def flush(self):
            raise RuntimeError("No.")

    class Built:
        def is_built(self):
            return True

    assert not _update(Built(), [], Broken())
