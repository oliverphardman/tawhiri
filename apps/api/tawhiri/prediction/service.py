from dataclasses import dataclass, field

from tawhiri import limits, solver
from tawhiri.errors import InvalidRequest
from tawhiri.interpolate import RangeError
from tawhiri.prediction import trajectory
from tawhiri.prediction.profiles import FlightProfile
from tawhiri.timestamps import format_timestamp
from tawhiri.wind import ForecastSelection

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
    forecast: ForecastSelection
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
        if not any(map(forecast.covers, job.commencements)):
            covered = (
                f"{format_timestamp(forecast.start)} to {format_timestamp(forecast.end)}"
            )
            raise InvalidRequest(
                "No requested commencement time is covered by the forecast, which "
                f"runs from {covered}."
            )
        covered_commencements = [t for t in job.commencements if forecast.covers(t)]
        forecast.prefetch(
            job.origin.latitude,
            job.origin.longitude % 360,
            covered_commencements[0],
            covered_commencements[-1],
        )
        predictions = []
        remaining_points = limits.MAX_TRAJECTORY_POINTS
        for commencement in job.commencements:
            prediction, cost = self.predict_one(job, commencement)
            remaining_points -= cost
            if remaining_points < 0:
                raise InvalidRequest(
                    f"The request exceeds {limits.MAX_TRAJECTORY_POINTS} trajectory "
                    "points. Request fewer or shorter predictions, or increase "
                    "trajectory_prediction_interval."
                )
            predictions.append(prediction)
        return predictions

    def predict_one(self, job, commencement):
        forecast = job.forecast
        outside = Prediction(commencement, error=_COVERAGE_MESSAGES["hour"])
        if error := job.profile.commencement_error(commencement):
            return Prediction(commencement, error=error), 0
        if not forecast.covers(commencement):
            return outside, 0
        wind = forecast.wind()

        def steps_solved():
            return wind.evaluations // _EVALUATIONS_PER_STEP

        origin = job.origin
        try:
            solved = solver.solve(
                commencement,
                origin.latitude,
                origin.longitude % 360.0,
                origin.altitude,
                job.profile.stages(wind, self._elevation),
                dt=job.profile.time_step(job.interval),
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
            warnings=forecast.warnings(wind),
        )
        return prediction, max(len(points), steps_solved())
