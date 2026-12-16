from datetime import UTC, datetime

import numpy as np

from tawhiri.dataset import ForecastStore, Grid
from tawhiri.storage import DirectoryStore

RUN_TIME = datetime(2026, 1, 1, 0, tzinfo=UTC)
GROUND_ALTITUDE = 150.0
HOURS = (*range(0, 27, 3), 192)
PRESSURES = (
    1000,
    975,
    950,
    925,
    900,
    875,
    850,
    825,
    800,
    775,
    750,
    725,
    700,
    675,
    650,
    625,
    600,
    575,
    550,
    525,
    500,
    475,
    450,
    425,
    400,
    375,
    350,
    325,
    300,
    275,
    250,
    225,
    200,
    175,
    150,
    125,
    100,
    70,
    50,
    30,
    20,
    10,
    7,
    5,
    3,
    2,
    1,
)

_LATITUDES = range(50, 61)
_LATITUDE_OFFSET = 280
_LONGITUDES = range(0, 11)


class FlatElevation:
    def get(self, lat, lng):
        return GROUND_ALTITUDE


def height_of(pressure):
    return 44330.0 * (1 - (pressure / 1013.25) ** 0.1903)


def default_wind(level, hour, lat, lng):
    return 4 + 0.3 * level + 0.05 * hour, 1 + 0.2 * (lat - 50) + 0.1 * lng


def write_dataset(
    directory,
    provider="noaa",
    run_time=RUN_TIME,
    hours=HOURS,
    pressures=PRESSURES,
    wind=default_wind,
):
    """Write a forecast that is zero everywhere but a patch, as sparse files."""
    grid = Grid(tuple(hours), tuple(pressures), 0.5, tile_degrees=30)
    run = directory / "wind" / provider / f"{run_time:%Y%m%d%H}"
    run.mkdir(parents=True, exist_ok=True)
    cells = grid.tile_cells
    rows, columns = grid.tile_counts
    tile_row = _LATITUDE_OFFSET // cells
    for index, _ in enumerate(hours):
        patch = np.zeros(
            (len(pressures), 3, len(_LATITUDES), len(_LONGITUDES)), dtype=np.float32
        )
        for level, pressure in enumerate(pressures):
            for i, lat in enumerate(_LATITUDES):
                for j, lng in enumerate(_LONGITUDES):
                    u, v = wind(level, index, lat, lng)
                    patch[level, :, i, j] = height_of(pressure), u, v
        first = np.zeros(grid.tile_shape, dtype=np.float32)
        top = _LATITUDE_OFFSET - tile_row * cells
        first[..., top : top + len(_LATITUDES), : len(_LONGITUDES)] = patch
        # The westernmost tile repeats the first meridian as its eastern edge.
        last = np.zeros(grid.tile_shape, dtype=np.float32)
        last[..., top : top + len(_LATITUDES), -1] = patch[..., 0]
        with open(run / f"{index:03d}.tiles", "wb") as handle:
            for column, tile in ((0, first), (columns - 1, last)):
                handle.seek((tile_row * columns + column) * grid.tile_size)
                handle.write(tile.tobytes())
            handle.truncate(rows * columns * grid.tile_size)
    ForecastStore(DirectoryStore(directory), provider).publish(run_time, grid)


def run_directory(directory, provider="noaa", run_time=RUN_TIME):
    return directory / "wind" / provider / f"{run_time:%Y%m%d%H}"
