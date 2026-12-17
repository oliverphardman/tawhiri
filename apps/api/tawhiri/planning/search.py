from dataclasses import dataclass
from itertools import product

from tawhiri.planning.track import FlightTrack
from tawhiri.prediction.service import PredictionJob

_FIRST_STEP = 0.25
_MIN_STEP = 0.01


class SearchExhausted(Exception):
    def __init__(self, reason):
        super().__init__(reason)
        self.reason = reason


class Allowance:
    """What a search may still spend: solver runs, trajectory points and time."""

    def __init__(self, evaluations, points, deadline, clock):
        self.evaluations = evaluations
        self.points = points
        self.deadline = deadline
        self._clock = clock

    def begin(self):
        if self.evaluations <= 0:
            raise SearchExhausted("the limit on flights tried was reached")
        if self.points <= 0:
            raise SearchExhausted("the limit on trajectory points was reached")
        if self._clock() >= self.deadline:
            raise SearchExhausted("the time allowed for the search ran out")
        self.evaluations -= 1

    def spend(self, points):
        self.points -= points


@dataclass(frozen=True)
class Evaluation:
    commencement: float
    values: dict
    prediction: object
    outcomes: list

    @property
    def passed(self):
        return all(outcome.holds for outcome in self.outcomes)

    @property
    def shortfall(self):
        return sum(outcome.shortfall for outcome in self.outcomes if not outcome.holds)


class ParameterSpace:
    """The parameter values a flight may take, each fixed or within a range."""

    def __init__(self, ranges):
        self._ranges = ranges
        self.adjustable = [name for name, r in ranges.items() if not r.is_fixed]

    @property
    def nominal(self):
        return {name: r.midpoint for name, r in self._ranges.items()}

    def deviation(self, values):
        """How far the values are from the middle of their ranges, 0 to 1."""
        if not self.adjustable:
            return 0.0
        offsets = (
            abs(values[name] - self._ranges[name].midpoint)
            / (self._ranges[name].span / 2)
            for name in self.adjustable
        )
        return sum(offsets) / len(self.adjustable)

    def grid(self, budget):
        """Evenly spread values, those needing the least adjustment first."""
        if not self.adjustable:
            return [self.nominal]
        levels = max(2, int(budget ** (1 / len(self.adjustable))))
        axes = [
            [
                self._ranges[name].min + self._ranges[name].span * step / (levels - 1)
                for step in range(levels)
            ]
            for name in self.adjustable
        ]
        candidates = [
            {**self.nominal, **dict(zip(self.adjustable, combination, strict=True))}
            for combination in product(*axes)
        ]
        candidates.append(self.nominal)
        candidates.sort(key=self.deviation)
        return [
            values
            for index, values in enumerate(candidates)
            if values not in candidates[:index]
        ][:budget]

    def neighbours(self, values, step):
        for name in self.adjustable:
            bounds = self._ranges[name]
            for direction in (-1, 1):
                moved = min(
                    max(values[name] + direction * step * bounds.span, bounds.min),
                    bounds.max,
                )
                if moved != values[name]:
                    yield {**values, name: moved}


class FlightEvaluator:
    """Predicts one flight and checks it against the rules."""

    def __init__(self, service, request, origin, forecast, allowance):
        self._service = service
        self._request = request
        self._origin = origin
        self._forecast = forecast
        self._allowance = allowance
        self.failures = 0

    def evaluate(self, commencement, values):
        self._allowance.begin()
        job = PredictionJob(
            origin=self._origin,
            profile=self._request.flight_profile(values, commencement),
            forecast=self._forecast,
            commencements=[commencement],
            interval=self._request.trajectory_prediction_interval,
        )
        prediction, cost = self._service.predict_one(job, commencement)
        self._allowance.spend(cost)
        if prediction.error:
            self.failures += 1
            return None
        track = FlightTrack(prediction.points)
        outcomes = [rule.evaluate(track) for rule in self._request.rules]
        return Evaluation(commencement, values, prediction, outcomes)


class LaunchSearch:
    """Looks for parameter values that make one launch time satisfy the rules."""

    def __init__(self, evaluator, space):
        self._evaluator = evaluator
        self._space = space

    def run(self, commencement, budget):
        tried = 0
        best = None
        for values in self._space.grid(budget):
            tried += 1
            result = self._evaluator.evaluate(commencement, values)
            if result is None:
                continue
            if result.passed:
                return result
            if best is None or result.shortfall < best.shortfall:
                best = result
        step = _FIRST_STEP
        while best and tried < budget and step >= _MIN_STEP and self._space.adjustable:
            improved = False
            for values in self._space.neighbours(best.values, step):
                if tried >= budget:
                    break
                tried += 1
                result = self._evaluator.evaluate(commencement, values)
                if result is None:
                    continue
                if result.passed:
                    return result
                if result.shortfall < best.shortfall:
                    best, improved = result, True
            if not improved:
                step /= 2
        return None
