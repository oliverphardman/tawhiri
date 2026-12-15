import mmap

import pytest

from tawhiri.elevation import ElevationDataset
from tawhiri.errors import ElevationUnavailable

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
