import numpy as np


def cut(values, grid):
    """Cut one step, ordered by level, variable, latitude and longitude, into tiles."""
    rows, columns = grid.tile_counts
    cells = grid.tile_cells
    longitudes = np.arange(columns)[:, None] * cells + np.arange(cells + 1)
    longitudes %= values.shape[-1]
    tiles = np.empty((rows, columns, *grid.tile_shape), dtype=np.float32)
    for row in range(rows):
        band = values[..., row * cells : (row + 1) * cells + 1, :]
        tiles[row] = np.moveaxis(band[..., longitudes], 3, 0)
    return tiles
