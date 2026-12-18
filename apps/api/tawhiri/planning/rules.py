from dataclasses import dataclass

from pydantic import BaseModel, ConfigDict, Field, field_validator

from tawhiri import limits
from tawhiri.planning.conditions import Condition, Outcome


@dataclass(frozen=True)
class RuleOutcome:
    applied: bool
    holds: bool
    shortfall: float


def _alternatives(conditions):
    groups = []
    for condition in conditions:
        if condition.join == "or" or not groups:
            groups.append([])
        groups[-1].append(condition)
    return groups


def _combine(groups):
    """Holds when every outcome of any one group holds."""
    return Outcome(
        any(all(outcome.holds for outcome in group) for group in groups),
        min(sum(outcome.shortfall for outcome in group) for group in groups),
    )


def _starts_with_and(conditions):
    if conditions and conditions[0].join == "or":
        raise ValueError("The first condition cannot be joined with or.")
    return conditions


def _tested_at_each_point(conditions):
    if any(condition.quantifier is not None for condition in conditions):
        raise ValueError("An if condition is tested at each point, so has no quantifier.")
    return conditions


class Rule(BaseModel):
    """Where the if conditions hold, the then conditions must hold."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    conditions: list[Condition] = Field(
        default_factory=list,
        alias="if",
        max_length=limits.MAX_CONDITIONS,
        description="Picks the points of the flight the rule is about, and is "
        "tested at each one. Empty picks every point. Conditions joined by and form "
        "an alternative, and a point is picked when any alternative holds there.",
    )
    requirements: list[Condition] = Field(
        alias="then",
        min_length=1,
        max_length=limits.MAX_CONDITIONS,
        description="Tested over the picked points, each at every one of them unless "
        "its quantifier is any. Grouped like the if conditions, and any alternative "
        "holding satisfies the rule.",
    )

    _check_conditions = field_validator("conditions", "requirements")(_starts_with_and)
    _check_if = field_validator("conditions")(_tested_at_each_point)

    @property
    def targets(self):
        return {
            condition.target
            for condition in (*self.conditions, *self.requirements)
            if condition.target
        }

    def _picks(self, sample, track):
        groups = [
            [condition.at(sample, track) for condition in group]
            for group in _alternatives(self.conditions)
        ]
        return any(
            all(outcome is not None and outcome.holds for outcome in group)
            for group in groups
        )

    def evaluate(self, track):
        samples = [
            sample
            for sample in track.samples
            if not self.conditions or self._picks(sample, track)
        ]
        if not samples:
            return RuleOutcome(False, True, 0.0)
        outcome = _combine(
            [
                [condition.evaluate(track, samples) for condition in group]
                for group in _alternatives(self.requirements)
            ]
        )
        return RuleOutcome(True, outcome.holds, outcome.shortfall)
