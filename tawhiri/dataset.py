# Copyright 2014 (C) Daniel Richman
#
# This file is part of Tawhiri.
#
# Tawhiri is free software: you can redistribute it and/or modify
# it under the terms of the GNU General Public License as published by
# the Free Software Foundation, either version 3 of the License, or
# (at your option) any later version.
#
# Tawhiri is distributed in the hope that it will be useful,
# but WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
# GNU General Public License for more details.
#
# You should have received a copy of the GNU General Public License
# along with Tawhiri.  If not, see <http://www.gnu.org/licenses/>.

import json
import math
import mmap
import shutil
import tempfile
from contextlib import contextmanager
from dataclasses import asdict, dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path

VARIABLES = ("height", "wind_u", "wind_v")
_ELEMENT_FORMAT = "f"
_ELEMENT_SIZE = 4
_RUN_FORMAT = "%Y%m%d%H"
_WORKSPACE_PREFIX = "workspace-"


@dataclass(frozen=True)
class Grid:
    hours: tuple
    pressures: tuple
    resolution: float

    @property
    def shape(self):
        return (
            len(self.hours),
            len(self.pressures),
            len(VARIABLES),
            round(180 / self.resolution) + 1,
            round(360 / self.resolution),
        )

    @property
    def size(self):
        return _ELEMENT_SIZE * math.prod(self.shape)


@dataclass(frozen=True)
class Dataset:
    run_time: datetime
    grid: Grid
    values: memoryview

    @property
    def start(self):
        return self.run_time.timestamp()

    @property
    def end(self):
        return (self.run_time + timedelta(hours=self.grid.hours[-1])).timestamp()


class DatasetStore:
    def __init__(self, directory):
        self.directory = Path(directory)

    def run_times(self):
        found = []
        for manifest in self.directory.glob("*.json"):
            try:
                run_time = datetime.strptime(manifest.stem, _RUN_FORMAT)
            except ValueError:
                continue
            found.append(run_time.replace(tzinfo=UTC))
        return sorted(found, reverse=True)

    def grid(self, run_time):
        manifest = json.loads(self._path(run_time, "json").read_text())
        return Grid(
            tuple(manifest["hours"]),
            tuple(manifest["pressures"]),
            manifest["resolution"],
        )

    def open(self, run_time):
        grid = self.grid(run_time)
        with open(self._path(run_time, "wind"), "rb") as handle:
            mapped = mmap.mmap(handle.fileno(), 0, access=mmap.ACCESS_READ)
        values = memoryview(mapped).cast(_ELEMENT_FORMAT, grid.shape)
        return Dataset(run_time, grid, values)

    @contextmanager
    def create(self, run_time, grid):
        self.directory.mkdir(parents=True, exist_ok=True)
        partial = self._path(run_time, "partial")
        try:
            with open(partial, "w+b") as handle:
                handle.truncate(grid.size)
                mapped = mmap.mmap(handle.fileno(), grid.size)
            yield memoryview(mapped).cast(_ELEMENT_FORMAT, grid.shape)
            mapped.flush()
            partial.replace(self._path(run_time, "wind"))
            partial.write_text(json.dumps(asdict(grid)))
            partial.replace(self._path(run_time, "json"))
        finally:
            partial.unlink(missing_ok=True)

    @contextmanager
    def workspace(self):
        self.directory.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(
            dir=self.directory, prefix=_WORKSPACE_PREFIX
        ) as path:
            yield Path(path)

    def clean(self):
        for leftover in self.directory.glob(f"{_WORKSPACE_PREFIX}*"):
            shutil.rmtree(leftover)
        for leftover in self.directory.glob("*.partial"):
            leftover.unlink()
        for data in self.directory.glob("*.wind"):
            if not data.with_suffix(".json").exists():
                data.unlink()

    def remove(self, run_time):
        self._path(run_time, "json").unlink(missing_ok=True)
        self._path(run_time, "wind").unlink(missing_ok=True)

    def _path(self, run_time, extension):
        return self.directory / f"{run_time.strftime(_RUN_FORMAT)}.{extension}"
