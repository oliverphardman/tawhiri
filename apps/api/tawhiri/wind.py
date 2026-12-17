import logging
import time
from array import array
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from functools import partial
from itertools import product

from tawhiri import limits
from tawhiri.dataset import ForecastStore, Grid, format_run
from tawhiri.errors import ForecastNotFound, ForecastUnavailable
from tawhiri.interpolate import Forecast, WindField
from tawhiri.providers import COMBINED, PROVIDERS, Provider

# Limits how often requests for unknown runs can make the store be listed.
_FORCED_REFRESH_SECONDS = 5
_ABOVE_ALL = (
    "The trajectory went above the highest forecast wind level. "
    "Wind data will be unreliable there."
)

logger = logging.getLogger(__name__)


# How far a flight typically drifts and how long it lasts, for fetching tiles early.
_PREFETCH_DEGREES = 2.0
_PREFETCH_SECONDS = 4 * 3600
_PREFETCH_THREADS = 32


@dataclass(frozen=True)
class Run:
    run_time: datetime
    grid: Grid
    load_tile: Callable
    gap_level: int = -1

    @property
    def start(self):
        return self.run_time.timestamp()

    @property
    def end(self):
        return self.start + self.grid.hours[-1] * 3600.0

    def forecast(self):
        """A reader of this run. It holds its current tiles, so is not thread-safe."""
        return Forecast(
            self.load_tile,
            self.start,
            array("d", self.grid.hours),
            len(self.grid.pressures),
            self.grid.resolution,
            self.grid.tile_cells,
            self.gap_level,
        )

    def tiles_near(self, latitude, longitude, start, end):
        """The tiles a flight from this position would probably read."""
        hours = self.grid.hours
        first = (start - self.start) / 3600
        last = (end - self.start) / 3600
        steps = [
            step
            for step in range(len(hours))
            if (step + 1 == len(hours) or hours[step + 1] > first)
            and (step == 0 or hours[step - 1] < last)
        ]
        degrees = self.grid.tile_degrees
        tile_rows, tile_columns = self.grid.tile_counts
        offsets = (-_PREFETCH_DEGREES, _PREFETCH_DEGREES)
        rows = {
            min(max(int((latitude + 90 + offset) // degrees), 0), tile_rows - 1)
            for offset in offsets
        }
        columns = {
            int((longitude + offset) % 360 // degrees) % tile_columns
            for offset in offsets
        }
        return list(product(steps, rows, columns))


def _gap_level(provider, pressures):
    if provider.gap is None:
        return -1
    bounds = (provider.gap.below_hpa, provider.gap.above_hpa)
    pairs = list(zip(pressures, pressures[1:], strict=False))
    return pairs.index(bounds) if bounds in pairs else -1


def _load(provider, store, cache, run_time):
    grid = store.grid(run_time)

    def load_tile(step, row, column):
        return cache.get(
            (provider.name, run_time, step, row, column),
            partial(store.read_tile, run_time, grid, step, row, column),
        )

    return Run(run_time, grid, load_tile, _gap_level(provider, grid.pressures))


@dataclass(frozen=True)
class ForecastSource:
    provider: Provider
    runs: list

    @property
    def latest(self):
        return self.runs[0]

    @property
    def version(self):
        """Names exactly the runs in use, so that they can be asked for again."""
        return ".".join(format_run(run.run_time) for run in self.runs)

    @property
    def start(self):
        return min(run.start for run in self.runs)

    @property
    def end(self):
        return max(run.end for run in self.runs)

    def covers(self, t):
        return any(run.start <= t <= run.end for run in self.runs)

    def is_stale(self, now):
        age = now - self.latest.run_time
        return age > timedelta(hours=limits.STALE_FORECAST_HOURS)


class ForecastSelection:
    def __init__(self, sources, executor):
        self.sources = sources
        self._executor = executor

    def prefetch(self, latitude, longitude, start, end):
        """Load, in parallel, the tiles that flights from a position will likely need."""
        requests = []
        for source in self.sources:
            for run in source.runs:
                until = min(end + _PREFETCH_SECONDS, run.end)
                if run.start <= start <= run.end:
                    tiles = run.tiles_near(latitude, longitude, start, until)
                    requests += [(run.load_tile, tile) for tile in tiles]
        list(self._executor.map(lambda request: request[0](*request[1]), requests))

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
    def versions(self):
        return {source.provider.name: source.version for source in self.sources}

    @property
    def attributions(self):
        return [source.provider.attribution for source in self.sources]

    def covers(self, t):
        return any(source.covers(t) for source in self.sources)

    def wind(self):
        return WindField(
            [[run.forecast() for run in source.runs] for source in self.sources]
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
    def __init__(self, blobs, cache, providers=PROVIDERS, clock=time.monotonic):
        self._providers = {provider.name: provider for provider in providers}
        self._stores = {
            provider.name: ForecastStore(blobs, provider.name) for provider in providers
        }
        self._cache = cache
        self._refresh_seconds = blobs.refresh_seconds
        self._clock = clock
        self._listed = {}
        self._executor = ThreadPoolExecutor(_PREFETCH_THREADS)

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
        return ForecastSelection(sources, self._executor)

    def select_versions(self, versions):
        """The runs named for each provider, as `ForecastSource.version` lists them."""
        sources = []
        for name, provider in self._providers.items():
            if name not in versions:
                continue
            wanted = sorted(versions[name], reverse=True)
            available = self._by_run_time(self._runs(provider))
            if not available.keys() >= set(wanted):
                # A run may have been published since the last listing.
                available = self._by_run_time(
                    self._runs(provider, _FORCED_REFRESH_SECONDS)
                )
            if not available.keys() >= set(wanted):
                raise ForecastNotFound(
                    f"That {provider.label} data is no longer available."
                )
            sources.append(ForecastSource(provider, [available[t] for t in wanted]))
        return ForecastSelection(sources, self._executor)

    def is_outdated(self, run_times):
        """Whether a provider has published a run after the one that was used."""
        for name, used in run_times.items():
            provider = self._providers.get(name)
            if provider is None:
                return True
            if any(run.run_time > used for run in self._runs(provider)):
                return True
        return False

    @staticmethod
    def _by_run_time(runs):
        return {run.run_time: run for run in runs}

    @staticmethod
    def _reject(label, run_time):
        if run_time is None:
            raise ForecastUnavailable(f"No {label} data is available.")
        raise ForecastNotFound(f"No {label} dataset exists for the requested time.")

    def _runs(self, provider, max_age=None):
        listed_at, cached = self._listed.get(provider.name, (None, {}))
        now = self._clock()
        if max_age is None or max_age > self._refresh_seconds:
            max_age = self._refresh_seconds
        if listed_at is not None and now - listed_at < max_age:
            return list(cached.values())
        store = self._stores[provider.name]
        current = {}
        try:
            run_times = store.run_times()
        except OSError:
            logger.exception("Cannot list the %s datasets", provider.name)
            return []
        for run_time in run_times:
            try:
                current[run_time] = cached.get(run_time) or _load(
                    provider, store, self._cache, run_time
                )
            except FileNotFoundError:
                continue
            except (OSError, ValueError, KeyError, TypeError):
                logger.exception("Cannot read %s %s", provider.name, run_time)
        self._listed[provider.name] = (now, current)
        return list(current.values())
