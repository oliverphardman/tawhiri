import logging
import tempfile
from datetime import UTC, datetime, timedelta
from pathlib import Path

import numpy as np

from tawhiri.ingest.invalidation import DataListener
from tawhiri.ingest.source import CYCLE_HOURS
from tawhiri.ingest.tiles import cut

logger = logging.getLogger(__name__)

_CANDIDATE_RUNS = 12
# Long enough to spare downloads in progress and predictions still reading.
_ABANDONED_AFTER = timedelta(hours=1)


class Ingestor:
    def __init__(
        self, source, store, clock=lambda: datetime.now(UTC), listener=DataListener()
    ):
        self._source = source
        self._store = store
        self._clock = clock
        self._listener = listener

    def update(self):
        self._store.clean(self._clock() - _ABANDONED_AFTER)
        for run_time in self._wanted():
            if run_time not in self._store.run_times():
                self._download(run_time)
                self._prune()
                self._listener.changed()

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
        values = np.empty(grid.shape[1:], dtype=np.float32)
        logger.info("Downloading %s %s", name, run_time)
        with tempfile.TemporaryDirectory() as workspace:
            for step, hour in enumerate(grid.hours):
                self._source.write_step(run_time, hour, values, Path(workspace))
                tiles = memoryview(cut(values, grid)).cast("B")
                self._store.write_step(run_time, step, tiles)
        self._store.publish(run_time, grid)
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
                self._store.unpublish(run_time)
