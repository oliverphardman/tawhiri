from tawhiri.ingest.grib import GribSource, Message
from tawhiri.providers import NOAA

_BASE_URL = "https://noaa-gfs-bdp-pds.s3.amazonaws.com"
_VARIABLES = {"HGT": 0, "UGRD": 1, "VGRD": 2}
_PRIMARY = (
    10,
    20,
    30,
    50,
    70,
    100,
    150,
    200,
    250,
    300,
    350,
    400,
    450,
    500,
    550,
    600,
    650,
    700,
    750,
    800,
    850,
    900,
    925,
    950,
    975,
    1000,
)
_SECONDARY = (
    1,
    2,
    3,
    5,
    7,
    125,
    175,
    225,
    275,
    325,
    375,
    425,
    475,
    525,
    575,
    625,
    675,
    725,
    775,
    825,
    875,
)


class NoaaSource(GribSource):
    provider = NOAA
    pressures = tuple(sorted(_PRIMARY + _SECONDARY, reverse=True))
    resolution = 0.5
    workers = 8
    _files = (("pgrb2", _PRIMARY), ("pgrb2b", _SECONDARY))

    def __init__(self, downloader, base_url=_BASE_URL):
        super().__init__(downloader)
        self._base_url = base_url

    def hours(self, run_time):
        return range(0, 195, 3)

    def is_published(self, run_time):
        last = self.hours(run_time)[-1]
        return all(
            self._downloader.exists(self._url(run_time, kind, last) + ".idx")
            for kind, _ in self._files
        )

    def messages(self, run_time, hour):
        messages = []
        for kind, pressures in self._files:
            url = self._url(run_time, kind, hour)
            lines = self._downloader.get(url + ".idx").decode().splitlines()
            entries = [line.split(":") for line in lines]
            ends = [int(entry[1]) for entry in entries[1:]] + [None]
            for entry, end in zip(entries, ends, strict=True):
                variable = _VARIABLES.get(entry[3])
                level, _, unit = entry[4].partition(" ")
                if variable is None or unit != "mb":
                    continue
                if (pressure := float(level)) in pressures:
                    messages.append(
                        Message(
                            url,
                            int(entry[1]),
                            end,
                            variable,
                            self.pressures.index(pressure),
                        )
                    )
        return self._require_all(messages)

    def _url(self, run_time, kind, hour):
        return (
            f"{self._base_url}/gfs.{run_time:%Y%m%d}/{run_time:%H}/atmos/"
            f"gfs.t{run_time:%H}z.{kind}.0p50.f{hour:03d}"
        )
