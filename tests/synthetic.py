from datetime import datetime

from tawhiri.dataset import Dataset

RUN_TIME = datetime(2026, 1, 1, 0)
GROUND_ALTITUDE = 150.0

_LATITUDES = range(50, 61)
_LATITUDE_OFFSET = 280
_LONGITUDES = range(0, 11)


class FlatElevation:
    def get(self, lat, lng):
        return GROUND_ALTITUDE


def write_dataset(directory, run_time=RUN_TIME):
    dataset = Dataset(run_time, directory=str(directory), new=True)
    values = memoryview(dataset.array).cast("B").cast("f", Dataset.shape)
    for level, pressure in enumerate(Dataset.axes.pressure):
        height = 44330.0 * (1 - (pressure / 1013.25) ** 0.1903)
        for hour in range(Dataset.shape[0]):
            for lat in _LATITUDES:
                row = _LATITUDE_OFFSET + lat - _LATITUDES.start
                for lng in _LONGITUDES:
                    values[hour, level, 0, row, lng] = height
                    values[hour, level, 1, row, lng] = 4 + 0.3 * level + 0.05 * hour
                    values[hour, level, 2, row, lng] = 1 + 0.2 * (lat - 50) + 0.1 * lng
    values.release()
    dataset.close()
