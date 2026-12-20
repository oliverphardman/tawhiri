from abc import ABC, abstractmethod
from dataclasses import dataclass

from tawhiri import models

MAX_SOLVER_TIMESTEP = 60.0


class FlightProfile(ABC):
    direction = 1.0
    has_apex = False

    def time_step(self, interval):
        return self.direction * min(interval, MAX_SOLVER_TIMESTEP)

    @abstractmethod
    def stages(self, wind, elevation): ...

    def commencement_error(self, commencement):
        return None


def _ascent(rate, wind):
    return models.Motion(wind, models.ConstantRate(rate))


@dataclass(frozen=True)
class StandardProfile(FlightProfile):
    ascent_rate: float
    burst_altitude: float
    descent_rate: float
    has_apex = True

    def stages(self, wind, elevation):
        descent = models.Motion(wind, models.DragDescent(self.descent_rate))
        return (
            (
                _ascent(self.ascent_rate, wind),
                models.AltitudeReached(self.burst_altitude),
            ),
            (descent, models.GroundReached(elevation)),
        )


@dataclass(frozen=True)
class FloatProfile(FlightProfile):
    ascent_rate: float
    float_altitude: float
    conclude_time: float

    def commencement_error(self, commencement):
        if commencement >= self.conclude_time:
            return "The flight would commence after conclude_datetime."
        return None

    def stages(self, wind, elevation):
        return (
            (
                _ascent(self.ascent_rate, wind),
                models.AltitudeReached(self.float_altitude),
            ),
            (
                models.Motion(wind, models.ConstantRate(0)),
                models.TimeReached(self.conclude_time),
            ),
        )


@dataclass(frozen=True)
class ReverseProfile(FlightProfile):
    ascent_rate: float
    direction = -1.0

    def stages(self, wind, elevation):
        return ((_ascent(self.ascent_rate, wind), models.GroundReached(elevation)),)
