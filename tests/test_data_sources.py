import mmap
from datetime import UTC, datetime

import pytest

from tawhiri.elevation import ElevationDataset
from tawhiri.errors import (
    ElevationUnavailable,
    ForecastNotFound,
    ForecastUnavailable,
    InvalidRequest,
)
from tawhiri.wind import NoaaProvider, ProviderRegistry

TILE_SIZE = (5, 4)


@pytest.fixture
def elevation_file(tmp_path):
    path = tmp_path / "elevation"
    cells = 4 * 6 * 4 * 5
    path.write_bytes(bytes(cells * 2))
    with path.open("r+b") as handle, mmap.mmap(handle.fileno(), 0) as mapped:
        values = memoryview(mapped).cast("h", (4, 6, 4, 5))
        values[0, 3, 0, 0] = 123
        values.release()
    return path


def test_elevation_is_read_from_its_tile(elevation_file):
    dataset = ElevationDataset(str(elevation_file), TILE_SIZE)

    assert dataset.get(90, 0) == 123
    assert dataset.get(0, 0) == 0


@pytest.mark.parametrize("latitude, longitude", [(-90, 0), (90.5, 90), (-91, 180)])
def test_elevation_edges_stay_within_the_file(elevation_file, latitude, longitude):
    assert ElevationDataset(str(elevation_file), TILE_SIZE).get(latitude, longitude) == 0


def test_missing_elevation_data(tmp_path):
    with pytest.raises(ElevationUnavailable):
        ElevationDataset(str(tmp_path / "missing")).get(0, 0)


def test_latest_forecast_is_cached(dataset_directory):
    provider = NoaaProvider(str(dataset_directory))

    assert provider.open() is provider.open()


def test_truncated_dataset_is_unavailable(tmp_path):
    (tmp_path / "2026010100").write_bytes(b"short")

    with pytest.raises(ForecastUnavailable):
        NoaaProvider(str(tmp_path)).open()


def test_dataset_must_match_the_hour_exactly(dataset_directory):
    with pytest.raises(ForecastNotFound):
        NoaaProvider(str(dataset_directory)).open(datetime(2026, 1, 1, 0, 30, tzinfo=UTC))


def test_unavailable_provider_is_rejected():
    with pytest.raises(InvalidRequest, match="ecmwf"):
        ProviderRegistry([NoaaProvider("unused")]).select(["ecmwf"])
