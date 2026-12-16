from datetime import UTC, datetime, timedelta

import pytest
from conftest import NOW, client_for
from synthetic import PRESSURES, RUN_TIME, height_of, write_dataset

from tawhiri.dataset import DatasetStore, Grid
from tawhiri.errors import ForecastNotFound, ForecastUnavailable
from tawhiri.interpolate import RangeError
from tawhiri.wind import WindCatalogue

ECMWF_PRESSURES = (1000, 925, 850, 700, 600, 500, 400, 300, 250, 200, 150, 100, 50, 10)
LONG_HOURS = (0, 96, 192)
SHORT_HOURS = (0, 24)


def steady(u, v):
    return lambda *_: (u, v)


def write(directory, provider, u, **options):
    options.setdefault("hours", LONG_HOURS)
    write_dataset(directory, provider, wind=steady(u, 0), **options)


def wind_at(selection, altitude, after_hours=1.0):
    field = selection.wind()
    time = (RUN_TIME + timedelta(hours=after_hours)).timestamp()
    u, _ = field(time, 52.0, 1.0, altitude)
    return round(u, 9), selection.warnings(field)


@pytest.fixture
def two_providers(tmp_path):
    write(tmp_path, "noaa", 10)
    write(tmp_path, "ecmwf", 20, pressures=ECMWF_PRESSURES)
    return WindCatalogue(tmp_path)


def test_combined_averages_every_provider(two_providers):
    assert wind_at(two_providers.select(["combined"]), 3000) == (15, [])


def test_a_single_provider_is_used_alone(two_providers):
    assert wind_at(two_providers.select(["ecmwf"]), 3000) == (20, [])


def test_listed_providers_are_averaged(two_providers):
    assert wind_at(two_providers.select(["noaa", "ecmwf"]), 3000)[0] == 15


def test_a_data_gap_excludes_the_provider_and_warns(two_providers):
    u, warnings = wind_at(two_providers.select(["combined"]), 25_000)

    assert u == 10
    (warning,) = warnings
    assert warning == (
        "ECMWF data lacks coverage between 50 hPa and 10 hPa (~20.5 - 31 km). You may "
        "notice an unexpected diversion in your data between these altitudes."
    )


def test_a_gapped_provider_alone_is_interpolated_with_a_warning(two_providers):
    u, warnings = wind_at(two_providers.select(["ecmwf"]), 25_000)

    assert u == 20
    assert warnings[0].startswith("ECMWF data lacks coverage")


def test_a_provider_is_left_out_above_its_highest_level(two_providers):
    u, warnings = wind_at(two_providers.select(["combined"]), height_of(5))

    assert u == 10
    assert "ECMWF data does not reach" in warnings[0]


def test_above_every_level_the_highest_provider_is_extrapolated(two_providers):
    u, warnings = wind_at(two_providers.select(["combined"]), 90_000)

    assert u == 10
    assert "above the highest forecast wind level" in warnings[0]


def test_a_provider_is_left_out_beyond_its_forecast(tmp_path):
    write(tmp_path, "noaa", 10)
    write(tmp_path, "metoffice", 30, hours=SHORT_HOURS)
    selection = WindCatalogue(tmp_path).select(["combined"])

    u, warnings = wind_at(selection, 3000, after_hours=48)

    assert u == 10
    assert "Met Office data does not cover" in warnings[0]


def test_time_beyond_every_forecast_is_out_of_range(two_providers):
    with pytest.raises(RangeError):
        wind_at(two_providers.select(["combined"]), 3000, after_hours=500)


def test_an_older_long_run_covers_what_the_latest_cannot(tmp_path):
    later = RUN_TIME + timedelta(hours=6)
    write(tmp_path, "ecmwf", 10)
    write(tmp_path, "ecmwf", 20, run_time=later, hours=SHORT_HOURS)
    selection = WindCatalogue(tmp_path).select(["ecmwf"])

    assert wind_at(selection, 3000, after_hours=12)[0] == 20
    assert wind_at(selection, 3000, after_hours=100)[0] == 10
    assert selection.run_times == {"ecmwf": later}


def test_a_requested_run_is_used_alone(tmp_path):
    later = RUN_TIME + timedelta(hours=6)
    write(tmp_path, "noaa", 10)
    write(tmp_path, "noaa", 20, run_time=later)
    write(tmp_path, "ecmwf", 30)
    catalogue = WindCatalogue(tmp_path)

    assert wind_at(catalogue.select(["combined"], later), 3000, after_hours=8)[0] == 20
    with pytest.raises(ForecastNotFound, match="ECMWF"):
        catalogue.select(["ecmwf"], later)


@pytest.mark.parametrize("names", [["combined"], ["metoffice"]])
def test_no_data_is_unavailable(tmp_path, names):
    with pytest.raises(ForecastUnavailable):
        WindCatalogue(tmp_path).select(names)


def test_a_listed_provider_without_data_is_unavailable(two_providers):
    with pytest.raises(ForecastUnavailable, match="Met Office"):
        two_providers.select(["noaa", "metoffice"])


def test_a_corrupt_dataset_is_skipped(two_providers, tmp_path):
    (tmp_path / "ecmwf" / "2026010100.wind").write_bytes(b"short")

    assert wind_at(two_providers.select(["combined"]), 3000) == (10, [])


def test_datasets_are_cached_until_removed(two_providers, tmp_path):
    first = two_providers.select(["noaa"]).sources[0].latest

    assert two_providers.select(["noaa"]).sources[0].latest is first
    DatasetStore(tmp_path / "noaa").remove(RUN_TIME)
    with pytest.raises(ForecastUnavailable):
        two_providers.select(["noaa"])


def test_a_failed_write_publishes_nothing(tmp_path):
    store = DatasetStore(tmp_path)

    with pytest.raises(RuntimeError), store.create(RUN_TIME, Grid((0, 3), (10,), 30)):
        raise RuntimeError("download failed")

    assert list(tmp_path.iterdir()) == []


def test_grid_describes_the_file():
    grid = Grid(tuple(range(0, 195, 3)), PRESSURES, 0.5)

    assert grid.shape == (65, 47, 3, 361, 720)
    assert grid.size == 9_528_667_200


def test_stale_forecasts_are_flagged(dataset_directory):
    client = client_for(dataset_directory, now=NOW + timedelta(days=2))

    (dataset,) = client.get("/api/v2/datasets/latest").json()["datasets"]
    prediction = client.get(
        "/api/v2/predictions",
        params={
            "launch_latitude": 52,
            "launch_longitude": 0,
            "ascent_rate": 5,
            "burst_altitude": 30000,
            "descent_rate": 6,
        },
    ).json()["output"]["predictions"][0]

    assert dataset["stale"]
    assert prediction["warnings"] == [
        "The latest NOAA forecast is more than 24 hours old."
    ]


def test_response_credits_the_data_used(client):
    response = client.get(
        "/api/v2/predictions",
        params={
            "launch_latitude": 52,
            "launch_longitude": 0,
            "ascent_rate": 5,
            "burst_altitude": 30000,
            "descent_rate": 6,
        },
    )

    assert response.json()["output"]["attributions"] == [
        "Wind data from the NOAA Global Forecast System."
    ]


def test_run_times_ignore_unrelated_files(tmp_path):
    (tmp_path / "notes.json").write_text("{}")
    (tmp_path / "download-2026010100").write_bytes(b"")

    assert DatasetStore(tmp_path).run_times() == []


def test_run_times_are_newest_first(tmp_path):
    for name in ("2026010100.json", "2026010212.json"):
        (tmp_path / name).write_text("{}")

    assert DatasetStore(tmp_path).run_times() == [
        datetime(2026, 1, 2, 12, tzinfo=UTC),
        datetime(2026, 1, 1, tzinfo=UTC),
    ]
