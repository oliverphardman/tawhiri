from dataclasses import dataclass, field
from itertools import count

from tawhiri import limits, solver
from tawhiri.errors import InvalidRequest
from tawhiri.interpolate import RangeError
from tawhiri.models import make_wind_velocity
from tawhiri.prediction import trajectory
from tawhiri.prediction.profiles import FlightProfile
from tawhiri.timestamps import format_timestamp
from tawhiri.warnings import WarningCounts
from tawhiri.wind import WindForecast

_EVALUATIONS_PER_STEP = 4
_COVERAGE_MESSAGES = {
    "hour": "The flight leaves the time period covered by the forecast.",
    "lat": "The flight passes too close to a pole to be predicted.",
}


@dataclass(frozen=True)
class Position:
    latitude: float
    longitude: float
    altitude: float


@dataclass(frozen=True)
class PredictionJob:
    origin: Position
    profile: FlightProfile
    forecast: WindForecast
    commencements: list
    interval: int


@dataclass(frozen=True)
class Prediction:
    commencement: float
    points: list = field(default_factory=list)
    apex: int | None = None
    warnings: list = field(default_factory=list)
    error: str | None = None


class PredictionService:
    def __init__(self, elevation):
        self._elevation = elevation

    def predict(self, job):
        forecast = job.forecast
        if not any(forecast.start <= t <= forecast.end for t in job.commencements):
            covered = (
                f"{format_timestamp(forecast.start)} to {format_timestamp(forecast.end)}"
            )
            raise InvalidRequest(
                "No requested commencement time is covered by the forecast, which "
                f"runs from {covered}."
            )
        predictions = []
        remaining_points = limits.MAX_TRAJECTORY_POINTS
        for commencement in job.commencements:
            prediction, cost = self._predict_one(job, commencement)
            remaining_points -= cost
            if remaining_points < 0:
                raise InvalidRequest(
                    f"The request exceeds {limits.MAX_TRAJECTORY_POINTS} trajectory "
                    "points. Request fewer or shorter predictions, or increase "
                    "trajectory_prediction_interval."
                )
            predictions.append(prediction)
        return predictions

    def _predict_one(self, job, commencement):
        forecast = job.forecast
        outside = Prediction(commencement, error=_COVERAGE_MESSAGES["hour"])
        if error := job.profile.commencement_error(commencement):
            return Prediction(commencement, error=error), 0
        if not forecast.start <= commencement <= forecast.end:
            return outside, 0
        warnings = WarningCounts()
        get_wind = forecast.wind(warnings)
        evaluations = count()

        def counted_wind(*position):
            next(evaluations)
            return get_wind(*position)

        def steps_solved():
            return next(evaluations) // _EVALUATIONS_PER_STEP

        wind = make_wind_velocity(counted_wind)
        origin = job.origin
        try:
            solved = solver.solve(
                commencement,
                origin.latitude,
                origin.longitude % 360.0,
                origin.altitude,
                job.profile.stages(wind, self._elevation),
                dt=job.profile.time_step,
            )
        except RangeError as error:
            message = _COVERAGE_MESSAGES.get(
                error.variable, "The flight leaves the area covered by the forecast."
            )
            return Prediction(commencement, error=message), steps_solved()
        if solved[-1][-1][0] < forecast.start:
            return outside, steps_solved()

        stages = [trajectory.resample(leg, job.interval) for leg in solved]
        points = [
            trajectory.signed_longitude(point) for point in trajectory.join_stages(stages)
        ]
        prediction = Prediction(
            commencement,
            points=points,
            apex=len(stages[0]) - 1 if job.profile.has_apex else None,
            warnings=warnings.messages(),
        )
        return prediction, max(len(points), steps_solved())
