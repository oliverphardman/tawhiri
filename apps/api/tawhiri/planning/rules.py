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


def _evaluate(conditions, track, quantifier):
    """Holds when every condition of any one alternative holds."""
    groups = [
        [condition.evaluate(track, quantifier) for condition in group]
        for group in _alternatives(conditions)
    ]
    return Outcome(
        any(all(outcome.holds for outcome in group) for group in groups),
        min(sum(outcome.shortfall for outcome in group) for group in groups),
    )


def _starts_with_and(conditions):
    if conditions and conditions[0].join == "or":
        raise ValueError("The first condition cannot be joined with or.")
    return conditions


class Rule(BaseModel):
    """When the if conditions hold, the then conditions must hold."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    conditions: list[Condition] = Field(
        default_factory=list,
        alias="if",
        max_length=limits.MAX_CONDITIONS,
        description="Empty always applies. Conditions joined by and form an "
        "alternative, and the rule applies when any alternative holds.",
    )
    requirements: list[Condition] = Field(
        alias="then",
        min_length=1,
        max_length=limits.MAX_CONDITIONS,
        description="Grouped like the if conditions, and any alternative holding "
        "satisfies the rule.",
    )

    _check_conditions = field_validator("conditions", "requirements")(_starts_with_and)

    def evaluate(self, track):
        if self.conditions and not _evaluate(self.conditions, track, "any").holds:
            return RuleOutcome(False, True, 0.0)
        outcome = _evaluate(self.requirements, track, "all")
        return RuleOutcome(True, outcome.holds, outcome.shortfall)
