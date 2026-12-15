from datetime import UTC, datetime, timedelta
from typing import Protocol

from tawhiri import interpolate
from tawhiri.dataset import Dataset
from tawhiri.errors import ForecastNotFound, ForecastUnavailable, InvalidRequest

COMBINED = "combined"
PROVIDER_NAMES = ("noaa", "ecmwf", "metoffice")


class WindForecast(Protocol):
    provider: str
    run_time: datetime
    start: float
    end: float

    def wind(self, warnings): ...


class WindProvider(Protocol):
    name: str

    def open(self, run_time=None) -> WindForecast: ...


class NoaaForecast:
    provider = "noaa"

    def __init__(self, dataset):
        self._dataset = dataset
        self.run_time = dataset.ds_time.replace(tzinfo=UTC)
        self.start = self.run_time.timestamp()
        horizon = timedelta(hours=Dataset.axes.hour[-1])
        self.end = (self.run_time + horizon).timestamp()

    def wind(self, warnings):
        interpolator = interpolate.make_interpolator(self._dataset, warnings)

        def get_wind(t, lat, lng, alt):
            return interpolator((t - self.start) / 3600.0, lat, lng, alt)

        return get_wind


class NoaaProvider:
    name = "noaa"

    def __init__(self, directory):
        self._directory = directory
        self._latest = None

    def open(self, run_time=None):
        if run_time is None:
            return self._open_latest()
        naive = run_time.astimezone(UTC).replace(tzinfo=None)
        if naive != naive.replace(minute=0, second=0, microsecond=0):
            raise ForecastNotFound("No dataset exists for the requested time.")
        try:
            return NoaaForecast(Dataset(naive, directory=self._directory))
        except FileNotFoundError as error:
            raise ForecastNotFound("No dataset exists for the requested time.") from error
        except (OSError, ValueError) as error:
            raise ForecastUnavailable("The requested dataset cannot be read.") from error

    def _open_latest(self):
        try:
            run_times = [
                entry.ds_time
                for entry in Dataset.listdir(self._directory, only_suffices=("",))
            ]
            if not run_times:
                raise ForecastUnavailable("No wind data is available.")
            latest = max(run_times)
            cached = self._latest
            if cached is None or cached.run_time.replace(tzinfo=None) != latest:
                cached = NoaaForecast(Dataset(latest, directory=self._directory))
                self._latest = cached
            return cached
        except (OSError, ValueError) as error:
            raise ForecastUnavailable("No wind data is available.") from error


class ProviderRegistry:
    def __init__(self, providers):
        self._providers = {provider.name: provider for provider in providers}

    def select(self, names):
        missing = [n for n in names if n != COMBINED and n not in self._providers]
        if missing:
            raise InvalidRequest(
                f"Data from {', '.join(missing)} is not available yet.",
                "dataset_providers",
            )
        return next(iter(self._providers.values()))
