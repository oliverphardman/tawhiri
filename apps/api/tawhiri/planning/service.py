import time
from dataclasses import dataclass, field

from tawhiri import limits
from tawhiri.errors import InvalidRequest
from tawhiri.planning import proximity
from tawhiri.planning.search import (
    Allowance,
    FlightEvaluator,
    LaunchSearch,
    ParameterSpace,
    SearchExhausted,
)
from tawhiri.prediction.service import Position, PredictionService
from tawhiri.timestamps import format_datetime, format_timestamp


@dataclass(frozen=True)
class PlannedFlight:
    evaluation: object
    adjustment: float


@dataclass(frozen=True)
class PlanResult:
    flights: list
    matched: int
    launch_times: int
    skipped: int
    evaluations: int
    datasets: dict
    attributions: list
    forecast: object
    altitude: float
    warnings: list = field(default_factory=list)


class PlanService:
    def __init__(self, catalogue, elevation, max_window, clock, monotonic=time.monotonic):
        self._catalogue = catalogue
        self._elevation = elevation
        self._max_window = max_window
        self._clock = clock
        self._monotonic = monotonic
        self._predictions = PredictionService(elevation)

    def validate(self, request):
        request.window.launch_times(self._clock(), self._max_window)
        request.require_above_launch(self._launch_altitude(request))

    def search(self, request):
        now = self._clock()
        launch_times = request.window.launch_times(now, self._max_window)
        altitude = self._launch_altitude(request)
        request.require_above_launch(altitude)
        forecast = self._catalogue.select(request.provider_names)
        covered = [t for t in launch_times if forecast.covers(t)]
        if not covered:
            raise InvalidRequest(
                "No launch time in the window is covered by the forecast, which runs "
                f"from {format_timestamp(forecast.start)} to "
                f"{format_timestamp(forecast.end)}."
            )
        longitude = request.launch_longitude % 360
        forecast.prefetch(request.launch_latitude, longitude, covered[0], covered[-1])

        allowance = Allowance(
            limits.MAX_PLAN_EVALUATIONS,
            limits.MAX_TRAJECTORY_POINTS,
            self._monotonic() + limits.PLAN_TIME_BUDGET_SECONDS,
            self._monotonic,
        )
        space = ParameterSpace(request.adjustable_ranges)
        evaluator = FlightEvaluator(
            self._predictions,
            request,
            Position(request.launch_latitude, request.launch_longitude, altitude),
            forecast,
            allowance,
        )
        search = LaunchSearch(evaluator, space)
        budget = min(
            max(limits.MAX_PLAN_EVALUATIONS // len(covered), 1),
            limits.MAX_EVALUATIONS_PER_LAUNCH,
        )
        warnings = []
        found = []
        searched = 0
        try:
            for commencement in covered:
                searched += 1
                if result := search.run(commencement, budget):
                    found.append(result)
        except SearchExhausted as stop:
            searched -= 1
            warnings.append(
                f"The search stopped after {searched} of {len(covered)} launch times "
                f"because {stop.reason}. Narrow the window or increase the interval."
            )
        if budget < limits.MAX_EVALUATIONS_PER_LAUNCH and space.adjustable:
            warnings.append(
                f"Each launch time was tried at most {budget} times because the window "
                "is large. A shorter window searches the parameter ranges more closely."
            )
        planned = sorted(
            (PlannedFlight(e, space.deviation(e.values)) for e in found),
            key=lambda flight: (flight.adjustment, flight.evaluation.commencement),
        )
        shown = planned[: request.max_results]
        if len(planned) > len(shown):
            warnings.append(
                f"Only the best {len(shown)} of {len(planned)} matching flights are "
                "shown. Narrow the window or the parameter ranges to see the rest."
            )
        flight_warnings = (
            warning
            for flight in shown
            for warning in flight.evaluation.prediction.warnings
        )
        warnings.extend(dict.fromkeys([*flight_warnings, *forecast.stale_warnings(now)]))
        if evaluator.failures:
            warnings.append(
                f"{evaluator.failures} flights tried could not be predicted and were "
                "skipped."
            )
        return PlanResult(
            flights=shown,
            matched=len(planned),
            launch_times=len(launch_times),
            skipped=len(launch_times) - len(covered),
            evaluations=limits.MAX_PLAN_EVALUATIONS - allowance.evaluations,
            datasets={
                name: format_datetime(run_time)
                for name, run_time in forecast.run_times.items()
            },
            attributions=[
                *forecast.attributions,
                *proximity.attributions(
                    set().union(*(rule.targets for rule in request.rules))
                ),
            ],
            forecast=forecast,
            altitude=altitude,
            warnings=warnings,
        )

    def _launch_altitude(self, request):
        if request.launch_altitude is not None:
            return request.launch_altitude
        return self._elevation.get(
            request.launch_latitude, request.launch_longitude % 360
        )
