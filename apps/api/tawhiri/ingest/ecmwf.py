import json

from tawhiri.ingest.grib import SHORT_NAMES, GribSource, Message
from tawhiri.providers import ECMWF

_BASE_URL = "https://data.ecmwf.int/forecasts"
_LONG_CYCLES = (0, 12)


class EcmwfSource(GribSource):
    provider = ECMWF
    pressures = (1000, 925, 850, 700, 600, 500, 400, 300, 250, 200, 150, 100, 50, 10)
    resolution = 0.25

    def __init__(self, downloader, horizon_hours, base_url=_BASE_URL):
        super().__init__(downloader)
        self._horizon_hours = horizon_hours
        self._base_url = base_url

    def hours(self, run_time):
        hours = list(range(0, 147, 3))
        if run_time.hour in _LONG_CYCLES:
            hours += range(150, 366, 6)
        return [hour for hour in hours if hour <= self._horizon_hours]

    def is_published(self, run_time):
        last = self.hours(run_time)[-1]
        return self._downloader.exists(self._url(run_time, last) + ".index")

    def messages(self, run_time, hour):
        url = self._url(run_time, hour)
        messages = []
        for line in self._downloader.get(url + ".index").decode().splitlines():
            entry = json.loads(line)
            if entry.get("levtype") != "pl" or entry["param"] not in SHORT_NAMES:
                continue
            if (pressure := int(entry["levelist"])) in self.pressures:
                start = entry["_offset"]
                messages.append(
                    Message(
                        url + ".grib2",
                        start,
                        start + entry["_length"],
                        SHORT_NAMES.index(entry["param"]),
                        self.pressures.index(pressure),
                    )
                )
        return self._require_all(messages)

    def _url(self, run_time, hour):
        return (
            f"{self._base_url}/{run_time:%Y%m%d}/{run_time:%H}z/ifs/0p25/oper/"
            f"{run_time:%Y%m%d%H}0000-{hour}h-oper-fc"
        )
