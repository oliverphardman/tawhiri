import logging
import string
import tempfile
import zipfile
from pathlib import Path

import numpy as np
import tifffile

from tawhiri.elevation import ElevationDataset
from tawhiri.ingest.http import DownloadError

logger = logging.getLogger(__name__)

_BASE_URL = "https://viewfinderpanoramas.org/DEM/TIF15"
_CHUNKS = string.ascii_uppercase[:24]


class ElevationIngestor:
    def __init__(
        self,
        downloader,
        base_url=_BASE_URL,
        tile_size=ElevationDataset.DEFAULT_TILE_SIZE,
    ):
        self._downloader = downloader
        self._base_url = base_url
        columns, rows = tile_size
        self._shape = (rows, columns)

    def build(self, path):
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        partial = path.with_name(path.name + ".partial")
        try:
            with (
                open(partial, "wb") as output,
                tempfile.TemporaryDirectory(dir=path.parent) as workspace,
            ):
                for chunk in _CHUNKS:
                    logger.info("Fetching elevation chunk %s", chunk)
                    self._tile(chunk, Path(workspace)).tofile(output)
            partial.replace(path)
        finally:
            partial.unlink(missing_ok=True)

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
        if tile.shape != self._shape or tile.dtype != np.int16:
            raise DownloadError(
                f"Elevation chunk {chunk} is {tile.dtype} {tile.shape}, "
                f"not int16 {self._shape}"
            )
        archive.unlink()
        image.unlink()
        return tile
