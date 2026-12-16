import logging
from array import array
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path

from tawhiri import limits
from tawhiri.dataset import DatasetStore
from tawhiri.errors import ForecastNotFound, ForecastUnavailable
from tawhiri.interpolate import Forecast, WindField
from tawhiri.providers import COMBINED, PROVIDERS, Provider

_ABOVE_ALL = (
    "The trajectory went above the highest forecast wind level. "
    "Wind data will be unreliable there."
)

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Run:
    run_time: datetime
    forecast: Forecast


def _gap_level(provider, pressures):
    if provider.gap is None:
        return -1
    bounds = (provider.gap.below_hpa, provider.gap.above_hpa)
    pairs = list(zip(pressures, pressures[1:], strict=False))
    return pairs.index(bounds) if bounds in pairs else -1


def _load(provider, store, run_time):
    dataset = store.open(run_time)
    grid = dataset.grid
    forecast = Forecast(
        dataset.values,
        dataset.start,
        array("d", grid.hours),
        grid.resolution,
        _gap_level(provider, grid.pressures),
    )
    return Run(run_time, forecast)


@dataclass(frozen=True)
class ForecastSource:
    provider: Provider
    runs: list

    @property
    def latest(self):
        return self.runs[0]

    @property
    def start(self):
        return min(run.forecast.start for run in self.runs)

    @property
    def end(self):
        return max(run.forecast.end for run in self.runs)

    def covers(self, t):
        return any(run.forecast.start <= t <= run.forecast.end for run in self.runs)

    def is_stale(self, now):
        age = now - self.latest.run_time
        return age > timedelta(hours=limits.STALE_FORECAST_HOURS)


class ForecastSelection:
    def __init__(self, sources):
        self.sources = sources

    @property
    def start(self):
        return min(source.start for source in self.sources)

    @property
    def end(self):
        return max(source.end for source in self.sources)

    @property
    def run_times(self):
        return {source.provider.name: source.latest.run_time for source in self.sources}

    @property
    def attributions(self):
        return [source.provider.attribution for source in self.sources]

    def covers(self, t):
        return any(source.covers(t) for source in self.sources)

    def wind(self):
        return WindField(
            [[run.forecast for run in source.runs] for source in self.sources]
        )

    def warnings(self, field):
        messages = []
        for index, source in enumerate(self.sources):
            provider, bit = source.provider, 1 << index
            if field.in_gap & bit:
                gap = provider.gap
                messages.append(
                    f"{provider.label} data lacks coverage between {gap.below_hpa} hPa "
                    f"and {gap.above_hpa} hPa ({gap.altitudes}). You may notice an "
                    "unexpected diversion in your data between these altitudes."
                )
            if field.above_top & bit:
                messages.append(
                    f"{provider.label} data does not reach the highest part of this "
                    "flight, so it was left out there."
                )
            if field.missing & bit:
                messages.append(
                    f"{provider.label} data does not cover the time of this whole "
                    "flight, so it was left out for part of it."
                )
        if field.above_all:
            messages.append(_ABOVE_ALL)
        return messages

    def stale_warnings(self, now):
        return [
            f"The latest {source.provider.label} forecast is more than "
            f"{limits.STALE_FORECAST_HOURS} hours old."
            for source in self.sources
            if source.is_stale(now)
        ]


class WindCatalogue:
    def __init__(self, directory, providers=PROVIDERS):
        self._providers = {provider.name: provider for provider in providers}
        self._stores = {
            provider.name: DatasetStore(Path(directory) / provider.name)
            for provider in providers
        }
        self._cache = {}

    def select(self, names, run_time=None):
        combined = names == [COMBINED]
        sources = []
        for name in self._providers if combined else names:
            provider = self._providers[name]
            runs = self._runs(provider)
            if run_time is not None:
                runs = [run for run in runs if run.run_time == run_time.astimezone(UTC)]
            if runs:
                sources.append(ForecastSource(provider, runs))
            elif not combined:
                self._reject(provider.label, run_time)
        if not sources:
            self._reject("wind", run_time)
        return ForecastSelection(sources)

    @staticmethod
    def _reject(label, run_time):
        if run_time is None:
            raise ForecastUnavailable(f"No {label} data is available.")
        raise ForecastNotFound(f"No {label} dataset exists for the requested time.")

    def _runs(self, provider):
        store = self._stores[provider.name]
        cached = self._cache.get(provider.name, {})
        current = {}
        try:
            run_times = store.run_times()
        except OSError:
            logger.exception("Cannot list the %s datasets", provider.name)
            return []
        for run_time in run_times:
            try:
                current[run_time] = cached.get(run_time) or _load(
                    provider, store, run_time
                )
            except FileNotFoundError:
                continue
            except (OSError, ValueError, KeyError, TypeError):
                logger.exception("Cannot read %s %s", provider.name, run_time)
        self._cache[provider.name] = current
        return list(current.values())
