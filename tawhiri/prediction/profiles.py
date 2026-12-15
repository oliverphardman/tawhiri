from abc import ABC, abstractmethod
from dataclasses import dataclass

from tawhiri import models

SOLVER_TIMESTEP = 60.0


class FlightProfile(ABC):
    time_step = SOLVER_TIMESTEP
    has_apex = False

    @abstractmethod
    def stages(self, wind, elevation): ...

    def commencement_error(self, commencement):
        return None


def _ascent(rate, wind):
    return models.make_linear_model([models.make_constant_ascent(rate), wind])


@dataclass(frozen=True)
class StandardProfile(FlightProfile):
    ascent_rate: float
    burst_altitude: float
    descent_rate: float
    has_apex = True

    def stages(self, wind, elevation):
        descent = models.make_linear_model(
            [models.make_drag_descent(self.descent_rate), wind]
        )
        return (
            (
                _ascent(self.ascent_rate, wind),
                models.make_burst_termination(self.burst_altitude),
            ),
            (descent, models.make_elevation_data_termination(elevation)),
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
                models.make_burst_termination(self.float_altitude),
            ),
            (wind, models.make_time_termination(self.conclude_time)),
        )


@dataclass(frozen=True)
class ReverseProfile(FlightProfile):
    ascent_rate: float
    time_step = -SOLVER_TIMESTEP

    def stages(self, wind, elevation):
        return (
            (
                _ascent(self.ascent_rate, wind),
                models.make_elevation_data_termination(elevation),
            ),
        )
