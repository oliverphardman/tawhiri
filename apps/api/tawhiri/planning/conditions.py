import math
from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, PrivateAttr, model_validator

from tawhiri.planning.comparators import COMPARATORS, Shape
from tawhiri.planning.parameters import PARAMETERS
from tawhiri.planning.proximity import Target
from tawhiri.planning.regions import (
    STAGE_REFERENCES,
    Circle,
    Point,
    Polygon,
    Reference,
    Region,
)

_MISSING_SHORTFALL = 1.0
_TIME_OF_DAY = "time_of_day"

ParameterName = Literal[*PARAMETERS]
ComparatorName = Literal[*COMPARATORS]
Quantifier = Literal["all", "any", "launch", "landing"]
Join = Literal["and", "or"]


@dataclass(frozen=True)
class Outcome:
    holds: bool
    shortfall: float = 0.0


def _minutes(text):
    try:
        hours, minutes = text.split(":")
        value = int(hours) * 60 + int(minutes)
    except ValueError:
        raise ValueError("Expected a number, or a time formatted as HH:MM.") from None
    if not 0 <= int(hours) < 24 or not 0 <= int(minutes) < 60:
        raise ValueError("Expected a number, or a time formatted as HH:MM.")
    return float(value)


def _number(value, parameter):
    if isinstance(value, bool) or not isinstance(value, int | float | str):
        raise ValueError("Expected a number.")
    if isinstance(value, str):
        names = PARAMETERS[parameter].names
        if names:
            if value not in names:
                raise ValueError(f"Expected {', '.join(names)}.")
            return float(names[value])
        if parameter != _TIME_OF_DAY:
            raise ValueError("Expected a number.")
        return _minutes(value)
    if not math.isfinite(value):
        raise ValueError("Expected a finite number.")
    return float(value)


class Condition(BaseModel):
    """A test of one parameter at a point of the flight."""

    model_config = ConfigDict(extra="forbid")

    parameter: ParameterName
    comparator: ComparatorName
    value: float | str | list[float | str] | Region | Point = Field(
        description="A number, a [low, high] pair for between and not_between, a "
        "circle or polygon for inside and outside, or a point (or launch, burst or "
        "landing) for north_of, south_of, east_of and west_of. time_of_day also takes "
        "HH:MM."
    )
    reference: Reference | None = Field(
        None,
        description="Where distance and bearing are measured from. Defaults to the "
        "launch point.",
    )
    target: Target | None = Field(
        None,
        description="What proximity measures the distance to: airport, busy_airport, "
        "oceans, water (lakes, rivers and oceans), military_base or "
        "tall_building (over 150 m).",
    )
    quantifier: Quantifier | None = Field(
        None,
        description="In a then, whether the test must hold at every point where the "
        "if holds (all, the default), at some point (any), or at the launch or "
        "landing point alone. Not allowed in an if, which is tested at each point.",
    )
    join: Join = Field(
        "and",
        description="How this combines with the condition before it. And binds "
        "tighter than or, and the first condition is always and.",
    )
    _expected: object = PrivateAttr()

    @model_validator(mode="after")
    def _consistent(self):
        parameter = PARAMETERS[self.parameter]
        comparator = COMPARATORS[self.comparator]
        if parameter.kind not in comparator.kinds:
            raise ValueError(f"{self.comparator} does not apply to {self.parameter}.")
        if self.reference is not None and self.parameter not in ("distance", "bearing"):
            raise ValueError("Only distance and bearing have a reference.")
        if self.parameter == "proximity" and self.target is None:
            raise ValueError("Proximity needs a target.")
        if self.parameter != "proximity" and self.target is not None:
            raise ValueError("Only proximity has a target.")
        self._expected = self._expectation(comparator.shape)
        return self

    def _expectation(self, shape):
        value = self.value
        if shape is Shape.NUMBER:
            return _number(value, self.parameter)
        if shape is Shape.RANGE:
            if not isinstance(value, list) or len(value) != 2:
                raise ValueError("Expected a [low, high] pair.")
            low, high = (_number(item, self.parameter) for item in value)
            if self.parameter not in ("course", "bearing") and low > high:
                raise ValueError("Expected the low value first.")
            return low, high
        if shape is Shape.POINT:
            if isinstance(value, Point) or value in STAGE_REFERENCES:
                return value
            raise ValueError("Expected a point, or launch, burst or landing.")
        if not isinstance(value, Circle | Polygon):
            raise ValueError("Expected a circle or polygon.")
        return value

    def _qualifier(self):
        if self.parameter == "proximity":
            return self.target
        return self.reference or "launch"

    def at(self, sample, track):
        """The outcome at one point, or None where the parameter has no value."""
        parameter = PARAMETERS[self.parameter]
        comparator = COMPARATORS[self.comparator]
        actual = parameter(sample, track, self._qualifier())
        if actual is None:
            return None
        expected = (
            (self._expected, track)
            if comparator.shape in (Shape.REGION, Shape.POINT)
            else self._expected
        )
        return Outcome(
            comparator.holds(parameter.kind, actual, expected),
            comparator.shortfall(parameter.kind, actual, expected) / parameter.scale,
        )

    def evaluate(self, track, samples):
        """Whether the test holds at every, some or the launch or landing point."""
        quantifier = self.quantifier or "all"
        if quantifier in ("launch", "landing"):
            samples = [getattr(track, quantifier)]
            quantifier = "any"
        outcomes = [
            outcome
            for outcome in (self.at(sample, track) for sample in samples)
            if outcome is not None
        ]
        return _combine(outcomes, quantifier)


def _combine(outcomes, quantifier):
    if quantifier == "all":
        return Outcome(
            all(outcome.holds for outcome in outcomes),
            max((outcome.shortfall for outcome in outcomes), default=0.0),
        )
    if not outcomes:
        return Outcome(False, _MISSING_SHORTFALL)
    return Outcome(
        any(outcome.holds for outcome in outcomes),
        min(outcome.shortfall for outcome in outcomes),
    )
