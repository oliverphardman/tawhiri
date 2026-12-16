# Adapted from Ruaumoko, Copyright 2014 (C) Adam Greig, Daniel Richman
# https://github.com/cuspaceflight/ruaumoko (GPL v3)
from functools import cached_property

from tawhiri.errors import ElevationUnavailable

CHUNK_ROWS = 4
CHUNK_COLUMNS = 6
_CHUNK_LATITUDE_SPAN = 45.0
_CHUNK_LONGITUDE_SPAN = 60.0
_CELL_SIZE = 2


class ElevationLayout:
    """Ground heights in 24 chunks of the world, each stored as square blocks."""

    MANIFEST = "elevation/manifest.json"

    def __init__(self, chunk_size=(14401, 10801), block=240):
        columns, rows = chunk_size
        self.chunk_shape = (rows, columns)
        self.row_step = rows - 1
        self.column_step = columns - 1
        self.block = block
        if self.row_step % block or self.column_step % block:
            raise ValueError(f"Blocks of {block} cells do not fit a {chunk_size} chunk.")
        self.block_size = _CELL_SIZE * block * block

    @staticmethod
    def chunk_name(chunk):
        return f"elevation/{chunk:02d}.tiles"

    def locate(self, lat, lng):
        """The chunk, the block within it and the cell within that, nearest a point."""
        row = round((90 - lat) * self.row_step / _CHUNK_LATITUDE_SPAN)
        row = min(max(row, 0), CHUNK_ROWS * self.row_step - 1)
        column = round((lng + 180) % 360 * self.column_step / _CHUNK_LONGITUDE_SPAN)
        column %= CHUNK_COLUMNS * self.column_step
        chunk_row, row = divmod(row, self.row_step)
        chunk_column, column = divmod(column, self.column_step)
        block_row, row = divmod(row, self.block)
        block_column, column = divmod(column, self.block)
        return (
            chunk_row * CHUNK_COLUMNS + chunk_column,
            block_row * (self.column_step // self.block) + block_column,
            row * self.block + column,
        )


class ElevationDataset:
    def __init__(self, blobs, cache, layout=None):
        self._blobs = blobs
        self._cache = cache
        self._layout = layout or ElevationLayout()

    def get(self, lat, lng):
        chunk, block, cell = self._layout.locate(lat, lng)
        try:
            if not self._available:
                raise FileNotFoundError(ElevationLayout.MANIFEST)
            data = self._cache.get(
                ("elevation", chunk, block), lambda: self._read(chunk, block)
            )
        except (OSError, ValueError) as error:
            raise ElevationUnavailable("Ground elevation data is unavailable.") from error
        return memoryview(data).cast("h")[cell]

    @cached_property
    def _available(self):
        self._blobs.read(ElevationLayout.MANIFEST)
        return True

    def _read(self, chunk, block):
        size = self._layout.block_size
        data = self._blobs.read(self._layout.chunk_name(chunk), block * size, size)
        if len(data) != size:
            raise ValueError(f"Truncated elevation chunk {chunk}")
        return data
