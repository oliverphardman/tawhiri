import pytest

from tawhiri.cache import ByteCache
from tawhiri.elevation import ElevationDataset, ElevationLayout
from tawhiri.errors import ElevationUnavailable
from tawhiri.storage import DirectoryStore

LAYOUT = ElevationLayout(chunk_size=(5, 4), block=1)


def dataset(directory):
    return ElevationDataset(DirectoryStore(directory), ByteCache(2**20), LAYOUT)


@pytest.fixture
def elevation_directory(tmp_path):
    store = DirectoryStore(tmp_path)
    for chunk in range(24):
        heights = bytearray(2 * 3 * 4)
        if chunk == 3:
            memoryview(heights).cast("h")[0] = 123
        store.write(LAYOUT.chunk_name(chunk), heights)
    store.write(LAYOUT.MANIFEST, b"{}")
    return tmp_path


def test_elevation_is_read_from_its_chunk(elevation_directory):
    assert dataset(elevation_directory).get(90, 0) == 123
    assert dataset(elevation_directory).get(0, 0) == 0


@pytest.mark.parametrize("latitude, longitude", [(-90, 0), (90.5, 90), (-91, 180)])
def test_elevation_edges_stay_within_the_data(elevation_directory, latitude, longitude):
    assert dataset(elevation_directory).get(latitude, longitude) == 0


def test_missing_elevation_data(tmp_path):
    with pytest.raises(ElevationUnavailable):
        dataset(tmp_path).get(0, 0)


def test_truncated_elevation_data(elevation_directory):
    DirectoryStore(elevation_directory).write(LAYOUT.chunk_name(3), b"")

    with pytest.raises(ElevationUnavailable):
        dataset(elevation_directory).get(90, 0)


def test_blocks_must_fit_the_chunks():
    with pytest.raises(ValueError, match="do not fit"):
        ElevationLayout(chunk_size=(5, 4), block=2)
