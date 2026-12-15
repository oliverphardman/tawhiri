from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import netCDF4
import numpy as np

from tawhiri.ingest.http import DownloadError
from tawhiri.ingest.regrid import Resampler
from tawhiri.ingest.source import ForecastSource
from tawhiri.providers import METOFFICE

_BASE_URL = (
    "https://met-office-atmospheric-model-data.s3.eu-west-2.amazonaws.com/"
    "global-deterministic-10km"
)
_LONG_CYCLES = (0, 12)
_PARAMETERS = {
    "height": ("geopotential_height_on_pressure_levels", "geopotential_height"),
    "speed": ("wind_speed_on_pressure_levels", "wind_speed"),
    "direction": ("wind_direction_on_pressure_levels", "wind_from_direction"),
}
_TIME_FORMAT = "%Y%m%dT%H%MZ"


class MetOfficeSource(ForecastSource):
    provider = METOFFICE
    pressures = (
        1000,
        975,
        950,
        925,
        900,
        850,
        800,
        750,
        700,
        650,
        600,
        550,
        500,
        450,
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
        40,
        30,
        20,
        10,
        5,
        2,
        1,
        0.4,
    )
    resolution = 0.25

    def __init__(self, downloader, base_url=_BASE_URL):
        super().__init__(downloader)
        self._base_url = base_url

    def hours(self, run_time):
        if run_time.hour in _LONG_CYCLES:
            return [*range(0, 147, 3), *range(150, 174, 6)]
        return list(range(0, 69, 3))

    def is_published(self, run_time):
        last = self.hours(run_time)[-1]
        return all(
            self._downloader.exists(self._url(run_time, last, name))
            for name, _ in _PARAMETERS.values()
        )

    def write(self, run_time, values, workspace):
        with ThreadPoolExecutor(len(_PARAMETERS)) as pool:
            for index, hour in enumerate(self.hours(run_time)):
                paths = {key: workspace / f"{key}.nc" for key in _PARAMETERS}
                downloads = [
                    pool.submit(
                        self._downloader.download,
                        self._url(run_time, hour, name),
                        paths[key],
                    )
                    for key, (name, _) in _PARAMETERS.items()
                ]
                for download in downloads:
                    download.result()
                self._convert(paths, values[index])

    def _convert(self, paths, levels):
        files = {key: netCDF4.Dataset(path) for key, path in paths.items()}
        try:
            for file in files.values():
                file.set_auto_mask(False)
                pressures = file["pressure"][:] / 100
                if not np.allclose(pressures, self.pressures):
                    raise DownloadError(f"Unexpected pressure levels: {pressures}")
            resample = Resampler(
                files["height"]["latitude"][:],
                files["height"]["longitude"][:],
                self.resolution,
            )
            fields = {key: files[key][name] for key, (_, name) in _PARAMETERS.items()}
            for level in range(len(self.pressures)):
                speed = fields["speed"][level]
                direction = np.radians(fields["direction"][level])
                levels[level, 0] = resample(fields["height"][level])
                levels[level, 1] = resample(-speed * np.sin(direction))
                levels[level, 2] = resample(-speed * np.cos(direction))
        finally:
            for file in files.values():
                file.close()

    def _url(self, run_time, hour, name):
        run = run_time.strftime(_TIME_FORMAT)
        valid = (run_time + timedelta(hours=hour)).strftime(_TIME_FORMAT)
        return f"{self._base_url}/{run}/{valid}-PT{hour:04d}H00M-{name}.nc"
