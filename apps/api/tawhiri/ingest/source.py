from abc import ABC, abstractmethod

from tawhiri.dataset import TILE_DEGREES, Grid

CYCLE_HOURS = 6


class ForecastSource(ABC):
    provider = None
    pressures = ()
    resolution = None
    tile_degrees = TILE_DEGREES

    def __init__(self, downloader):
        self._downloader = downloader

    def grid(self, run_time):
        hours = tuple(self.hours(run_time))
        return Grid(hours, self.pressures, self.resolution, self.tile_degrees)

    @abstractmethod
    def hours(self, run_time): ...

    @abstractmethod
    def is_published(self, run_time): ...

    @abstractmethod
    def write_step(self, run_time, hour, values, workspace):
        """Fill `values`, ordered by level, variable, latitude and longitude."""
