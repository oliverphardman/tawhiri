import json
import logging
import string
import tempfile
import zipfile
from pathlib import Path

import numpy as np
import tifffile

from tawhiri.elevation import CHUNK_COLUMNS, CHUNK_ROWS, ElevationLayout
from tawhiri.ingest.http import DownloadError

logger = logging.getLogger(__name__)

_BASE_URL = "https://viewfinderpanoramas.org/DEM/TIF15"
_CHUNKS = string.ascii_uppercase[: CHUNK_ROWS * CHUNK_COLUMNS]


class ElevationIngestor:
    def __init__(self, downloader, blobs, base_url=_BASE_URL, layout=None):
        self._downloader = downloader
        self._blobs = blobs
        self._base_url = base_url
        self._layout = layout or ElevationLayout()

    def is_built(self):
        try:
            self._blobs.read(ElevationLayout.MANIFEST)
        except FileNotFoundError:
            return False
        return True

    def build(self):
        layout = self._layout
        rows = layout.row_step // layout.block
        columns = layout.column_step // layout.block
        with tempfile.TemporaryDirectory() as workspace:
            for index, chunk in enumerate(_CHUNKS):
                logger.info("Fetching elevation chunk %s", chunk)
                # The last row and column repeat the neighbouring chunks' first ones.
                heights = self._tile(chunk, Path(workspace))[:-1, :-1]
                blocks = np.ascontiguousarray(
                    heights.reshape(rows, layout.block, columns, layout.block).swapaxes(
                        1, 2
                    )
                )
                self._blobs.write(layout.chunk_name(index), memoryview(blocks).cast("B"))
        self._blobs.write(
            ElevationLayout.MANIFEST, json.dumps({"complete": True}).encode()
        )

    def _tile(self, chunk, workspace):
        archive = workspace / f"{chunk}.zip"
        self._downloader.download(f"{self._base_url}/15-{chunk}.zip", archive)
        try:
            with zipfile.ZipFile(archive) as pack, pack.open(f"15-{chunk}.tif") as tiff:
                image = workspace / f"{chunk}.tif"
                image.write_bytes(tiff.read())
            tile = tifffile.imread(image)
        except (KeyError, zipfile.BadZipFile, tifffile.TiffFileError) as error:
            raise DownloadError(f"Elevation chunk {chunk} is unreadable") from error
        if tile.shape != self._layout.chunk_shape or tile.dtype != np.int16:
            raise DownloadError(
                f"Elevation chunk {chunk} is {tile.dtype} {tile.shape}, "
                f"not int16 {self._layout.chunk_shape}"
            )
        archive.unlink()
        image.unlink()
        return tile
