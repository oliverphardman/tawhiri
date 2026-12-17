from dataclasses import dataclass

from pydantic import BaseModel, ConfigDict, Field

from tawhiri import limits
from tawhiri.planning.conditions import Condition


@dataclass(frozen=True)
class RuleOutcome:
    applied: bool
    holds: bool
    shortfall: float


class Rule(BaseModel):
    """When every if condition holds, every then condition must hold."""

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    conditions: list[Condition] = Field(
        default_factory=list,
        alias="if",
        max_length=limits.MAX_CONDITIONS,
        description="All must hold for the rule to apply. Empty always applies.",
    )
    requirements: list[Condition] = Field(
        alias="then",
        min_length=1,
        max_length=limits.MAX_CONDITIONS,
        description="All must hold when the rule applies.",
    )

    def evaluate(self, track):
        applied = all(
            condition.evaluate(track, "any").holds for condition in self.conditions
        )
        if not applied:
            return RuleOutcome(False, True, 0.0)
        outcomes = [
            requirement.evaluate(track, "all") for requirement in self.requirements
        ]
        return RuleOutcome(
            True,
            all(outcome.holds for outcome in outcomes),
            sum(outcome.shortfall for outcome in outcomes),
        )
