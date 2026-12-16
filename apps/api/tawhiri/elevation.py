# Adapted from Ruaumoko, Copyright 2014 (C) Adam Greig, Daniel Richman
# https://github.com/cuspaceflight/ruaumoko (GPL v3)
import mmap
from functools import cached_property

from tawhiri.errors import ElevationUnavailable

_TILE_ROWS = 4
_TILE_COLUMNS = 6
_TILE_LATITUDE_SPAN = 45.0
_TILE_LONGITUDE_SPAN = 60.0


class ElevationDataset:
    DEFAULT_PATH = "/srv/ruaumoko-dataset"
    DEFAULT_TILE_SIZE = (14401, 10801)

    def __init__(self, path=DEFAULT_PATH, tile_size=DEFAULT_TILE_SIZE):
        self._path = path
        columns, rows = tile_size
        self._shape = (_TILE_ROWS, _TILE_COLUMNS, rows, columns)
        self._row_step = rows - 1
        self._column_step = columns - 1

    @cached_property
    def _cells(self):
        try:
            with open(self._path, "rb") as handle:
                mapped = mmap.mmap(handle.fileno(), 0, access=mmap.ACCESS_READ)
            return memoryview(mapped).cast("h", self._shape)
        except (OSError, TypeError, ValueError) as error:
            raise ElevationUnavailable("Ground elevation data is unavailable.") from error

    def get(self, lat, lng):
        row = round((90 - lat) * self._row_step / _TILE_LATITUDE_SPAN)
        row = min(max(row, 0), _TILE_ROWS * self._row_step - 1)
        column = round((lng + 180) % 360 * self._column_step / _TILE_LONGITUDE_SPAN)
        column %= _TILE_COLUMNS * self._column_step
        tile_row, row = divmod(row, self._row_step)
        tile_column, column = divmod(column, self._column_step)
        return self._cells[tile_row, tile_column, row, column]
