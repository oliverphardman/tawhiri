import math
from dataclasses import dataclass
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, PrivateAttr, model_validator

from tawhiri.planning.comparators import COMPARATORS, Shape
from tawhiri.planning.parameters import PARAMETERS
from tawhiri.planning.regions import (
    STAGE_REFERENCES,
    Circle,
    Point,
    Polygon,
    Reference,
    Region,
)
from tawhiri.planning.scopes import When

_MISSING_SHORTFALL = 1.0
_TIME_OF_DAY = "time_of_day"

ParameterName = Literal[*PARAMETERS]
ComparatorName = Literal[*COMPARATORS]
Quantifier = Literal["all", "any"]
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
        if parameter != _TIME_OF_DAY:
            raise ValueError("Expected a number.")
        return _minutes(value)
    if not math.isfinite(value):
        raise ValueError("Expected a finite number.")
    return float(value)


class Condition(BaseModel):
    """A test of one parameter, over the part of the flight `when` and `where` pick."""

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
    when: When | None = Field(None, description="Limits the flight to a time span.")
    where: Region | None = Field(None, description="Limits the flight to an area.")
    quantifier: Quantifier | None = Field(
        None,
        description="Whether the test must hold at every point (all) or at some point "
        "(any) of the selected flight. Defaults to any in an if and all in a then.",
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

    def evaluate(self, track, default_quantifier):
        parameter = PARAMETERS[self.parameter]
        comparator = COMPARATORS[self.comparator]
        reference = self.reference or "launch"
        quantifier = self.quantifier or default_quantifier
        scale = parameter.scale
        outcomes = []
        for sample in self._scope(track):
            actual = parameter(sample, track, reference)
            if actual is None:
                continue
            expected = (
                (self._expected, track)
                if comparator.shape in (Shape.REGION, Shape.POINT)
                else self._expected
            )
            outcomes.append(
                Outcome(
                    comparator.holds(parameter.kind, actual, expected),
                    comparator.shortfall(parameter.kind, actual, expected) / scale,
                )
            )
        return _combine(outcomes, quantifier)

    def _scope(self, track):
        samples = self.when.samples(track) if self.when else track.samples
        if self.where is None:
            return samples
        return [
            sample
            for sample in samples
            if self.where.contains(sample.latitude, sample.longitude, track)
        ]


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
