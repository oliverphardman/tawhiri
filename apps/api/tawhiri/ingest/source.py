from abc import ABC, abstractmethod

from tawhiri.dataset import Grid

CYCLE_HOURS = 6


class ForecastSource(ABC):
    provider = None
    pressures = ()
    resolution = None

    def __init__(self, downloader):
        self._downloader = downloader

    def grid(self, run_time):
        return Grid(tuple(self.hours(run_time)), self.pressures, self.resolution)

    @abstractmethod
    def hours(self, run_time): ...

    @abstractmethod
    def is_published(self, run_time): ...

    @abstractmethod
    def write(self, run_time, values, workspace): ...
