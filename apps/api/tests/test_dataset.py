from datetime import timedelta

import numpy as np
import pytest
from synthetic import PRESSURES, RUN_TIME

from tawhiri.dataset import ForecastStore, Grid
from tawhiri.ingest.tiles import cut
from tawhiri.storage import DirectoryStore


@pytest.fixture
def store(tmp_path):
    return ForecastStore(DirectoryStore(tmp_path), "noaa")


GRID = Grid((0, 3), (1000, 10), 30.0, tile_degrees=60)


def numbered_step():
    shape = GRID.shape[1:]
    return np.arange(np.prod(shape), dtype=np.float32).reshape(shape)


@pytest.mark.parametrize("row, column", [(0, 0), (1, 3), (2, 5)])
def test_a_tile_holds_its_area_and_its_neighbours_edges(store, row, column):
    values = numbered_step()
    store.write_step(RUN_TIME, 0, memoryview(cut(values, GRID)).cast("B"))

    data = store.read_tile(RUN_TIME, GRID, 0, row, column)

    tile = np.frombuffer(data, dtype=np.float32).reshape(GRID.tile_shape)
    latitudes = np.arange(row * 2, row * 2 + 3)
    longitudes = np.arange(column * 2, column * 2 + 3) % 12
    np.testing.assert_array_equal(tile, values[..., latitudes[:, None], longitudes])


def test_a_truncated_step_is_rejected(store):
    store.write_step(RUN_TIME, 0, b"short")

    with pytest.raises(ValueError, match="Truncated"):
        store.read_tile(RUN_TIME, GRID, 0, 0, 0)


def test_a_run_appears_once_published(store):
    store.write_step(RUN_TIME, 0, b"data")
    assert store.run_times() == []

    store.publish(RUN_TIME, GRID)

    assert store.run_times() == [RUN_TIME]
    assert store.grid(RUN_TIME) == GRID


def test_run_times_are_newest_first(store):
    later = RUN_TIME + timedelta(hours=6)
    store.publish(RUN_TIME, GRID)
    store.publish(later, GRID)

    assert store.run_times() == [later, RUN_TIME]


def test_only_abandoned_unpublished_runs_are_cleaned(store, tmp_path):
    later = RUN_TIME + timedelta(hours=6)
    store.publish(RUN_TIME, GRID)
    store.write_step(later, 0, b"data")
    written = next((tmp_path / "wind" / "noaa" / "2026010106").iterdir())

    store.clean(older_than=RUN_TIME - timedelta(days=36500))
    assert written.exists()

    store.clean(older_than=RUN_TIME + timedelta(days=36500))
    assert not written.exists()
    assert store.run_times() == [RUN_TIME]


@pytest.mark.parametrize("resolution, tile_degrees", [(0.5, 7), (30, 5), (0.3, 5)])
def test_tiles_must_fit_the_grid(resolution, tile_degrees):
    with pytest.raises(ValueError, match="do not fit"):
        Grid((0,), PRESSURES, resolution, tile_degrees)


def test_grid_describes_a_step():
    grid = Grid(tuple(range(0, 195, 3)), PRESSURES, 0.5)

    assert grid.shape == (65, 47, 3, 361, 720)
    assert grid.tile_shape == (47, 3, 11, 11)
    assert grid.tile_counts == (36, 72)
    assert grid.tile_size == 68_244
