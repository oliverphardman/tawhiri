from datetime import UTC, datetime

from tawhiri.dataset import DatasetStore, Grid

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
    grid = Grid(tuple(hours), tuple(pressures), 0.5)
    with DatasetStore(directory / provider).create(run_time, grid) as values:
        for level, pressure in enumerate(pressures):
            for index, _ in enumerate(hours):
                for lat in _LATITUDES:
                    row = _LATITUDE_OFFSET + lat - _LATITUDES.start
                    for lng in _LONGITUDES:
                        u, v = wind(level, index, lat, lng)
                        values[index, level, 0, row, lng] = height_of(pressure)
                        values[index, level, 1, row, lng] = u
                        values[index, level, 2, row, lng] = v
