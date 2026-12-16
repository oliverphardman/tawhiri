from abc import abstractmethod
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

import eccodes
import numpy as np

from tawhiri.ingest.http import DownloadError
from tawhiri.ingest.source import ForecastSource

SHORT_NAMES = ("gh", "u", "v")


@dataclass(frozen=True)
class Message:
    url: str
    start: int
    end: int | None
    variable: int
    level: int


def decode(content, resolution):
    handle = eccodes.codes_new_from_message(content)
    try:

        def get(key):
            return eccodes.codes_get(handle, key)

        columns, rows = get("Ni"), get("Nj")
        if (rows, columns) != (round(180 / resolution) + 1, round(360 / resolution)):
            raise DownloadError(f"Unexpected GRIB grid of {rows} x {columns}")
        field = eccodes.codes_get_values(handle).reshape(rows, columns)
        if not get("jScansPositively"):
            field = field[::-1]
        first_longitude = get("longitudeOfFirstGridPointInDegrees")
        field = np.roll(field, round(first_longitude / resolution), axis=1)
        identity = get("shortName"), get("level"), get("step")
        return identity, field
    finally:
        eccodes.codes_release(handle)


class GribSource(ForecastSource):
    workers = 4

    @abstractmethod
    def messages(self, run_time, hour): ...

    def write(self, run_time, values, workspace):
        with ThreadPoolExecutor(self.workers) as pool:
            for index, hour in enumerate(self.hours(run_time)):
                messages = self.messages(run_time, hour)
                contents = pool.map(
                    lambda m: self._downloader.get(m.url, m.start, m.end), messages
                )
                for message, content in zip(messages, contents, strict=True):
                    identity, field = decode(content, self.resolution)
                    expected = (
                        SHORT_NAMES[message.variable],
                        self.pressures[message.level],
                        hour,
                    )
                    if identity != expected:
                        raise DownloadError(f"Expected {expected}, received {identity}")
                    values[index, message.level, message.variable] = field

    def _require_all(self, messages):
        expected = len(SHORT_NAMES) * len(self.pressures)
        found = {(m.variable, m.level) for m in messages}
        if len(found) != expected or len(messages) != expected:
            raise DownloadError(f"Index lists {len(found)} of {expected} fields")
        return messages
