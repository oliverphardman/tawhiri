import logging
import shutil
from datetime import UTC, datetime, timedelta

import numpy as np

from tawhiri.ingest.source import CYCLE_HOURS

logger = logging.getLogger(__name__)

_CANDIDATE_RUNS = 12
_SPARE_BYTES = 2 * 10**9


class InsufficientSpace(Exception):
    pass


class Ingestor:
    def __init__(self, source, store, clock=lambda: datetime.now(UTC)):
        self._source = source
        self._store = store
        self._clock = clock

    def update(self):
        self._store.clean()
        for run_time in self._wanted():
            if run_time not in self._store.run_times():
                self._download(run_time)
                self._prune()

    def _candidates(self):
        now = self._clock()
        latest = now.replace(
            hour=now.hour - now.hour % CYCLE_HOURS, minute=0, second=0, microsecond=0
        )
        return [
            latest - timedelta(hours=CYCLE_HOURS * age) for age in range(_CANDIDATE_RUNS)
        ]

    def _wanted(self):
        candidates = self._candidates()
        stored = set(self._store.run_times())
        horizon = max(self._source.hours(run)[-1] for run in candidates)
        wanted = []
        for run_time in candidates:
            is_long = self._source.hours(run_time)[-1] == horizon
            if wanted and not is_long:
                continue
            if run_time in stored or self._source.is_published(run_time):
                wanted.append(run_time)
                if is_long:
                    break
        return wanted

    def _download(self, run_time):
        name = self._source.provider.label
        grid = self._source.grid(run_time)
        self._store.directory.mkdir(parents=True, exist_ok=True)
        free = shutil.disk_usage(self._store.directory).free
        if free < grid.size + _SPARE_BYTES:
            raise InsufficientSpace(
                f"{name} needs {(grid.size + _SPARE_BYTES) / 1e9:.1f} GB, "
                f"but only {free / 1e9:.1f} GB is free."
            )
        logger.info("Downloading %s %s (%.1f GB)", name, run_time, grid.size / 1e9)
        with (
            self._store.workspace() as workspace,
            self._store.create(run_time, grid) as values,
        ):
            self._source.write(run_time, np.asarray(values), workspace)
        logger.info("Published %s %s", name, run_time)

    def _prune(self):
        run_times = self._store.run_times()
        longest = max(
            run_times,
            key=lambda run: (run + timedelta(hours=self._store.grid(run).hours[-1]), run),
        )
        for run_time in run_times[1:]:
            if run_time != longest:
                logger.info("Removing %s %s", self._source.provider.label, run_time)
                self._store.remove(run_time)
