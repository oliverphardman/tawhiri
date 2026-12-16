import numpy as np


class Resampler:
    def __init__(self, latitudes, longitudes, resolution):
        target_latitudes = np.arange(round(180 / resolution) + 1) * resolution - 90
        target_longitudes = np.arange(round(360 / resolution)) * resolution

        row = (target_latitudes - latitudes[0]) / (latitudes[1] - latitudes[0])
        row = np.clip(row, 0, len(latitudes) - 1)
        self._south = np.minimum(row.astype(int), len(latitudes) - 2)
        self._north_weight = (row - self._south).astype(np.float32)[:, None]

        spacing = longitudes[1] - longitudes[0]
        column = (target_longitudes - longitudes[0]) % 360 / spacing
        self._west = column.astype(int) % len(longitudes)
        self._east = (self._west + 1) % len(longitudes)
        self._east_weight = (column % 1).astype(np.float32)

    def __call__(self, field):
        south, north = field[self._south], field[self._south + 1]
        rows = south + (north - south) * self._north_weight
        west, east = rows[:, self._west], rows[:, self._east]
        return west + (east - west) * self._east_weight
