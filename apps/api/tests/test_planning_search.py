import pytest

from tawhiri.planning.plan import Range
from tawhiri.planning.rules import RuleOutcome
from tawhiri.planning.search import (
    Allowance,
    Evaluation,
    LaunchSearch,
    ParameterSpace,
    SearchExhausted,
)


def ranges(**fields):
    return {
        name: Range(min=value[0], max=value[1])
        if isinstance(value, tuple)
        else Range(min=value, max=value)
        for name, value in fields.items()
    }


class FakeEvaluator:
    def __init__(self, shortfall):
        self._shortfall = shortfall
        self.calls = []

    def evaluate(self, commencement, values):
        self.calls.append(values)
        shortfall = self._shortfall(values)
        if shortfall is None:
            return None
        outcome = RuleOutcome(True, shortfall == 0, shortfall)
        return Evaluation(commencement, values, None, [outcome])


def test_fixed_values_have_a_single_candidate_and_no_adjustment():
    space = ParameterSpace(ranges(ascent_rate=5, descent_rate=6))
    assert space.adjustable == []
    assert space.grid(64) == [{"ascent_rate": 5, "descent_rate": 6}]
    assert space.deviation({"ascent_rate": 5, "descent_rate": 6}) == 0


def test_the_middle_of_each_range_is_tried_first():
    space = ParameterSpace(ranges(ascent_rate=(4, 6), descent_rate=(2, 10)))
    first = space.grid(64)[0]
    assert first == {"ascent_rate": 5, "descent_rate": 6}


def test_the_grid_covers_the_limits_of_every_range():
    space = ParameterSpace(ranges(ascent_rate=(4, 6), descent_rate=7))
    values = {candidate["ascent_rate"] for candidate in space.grid(5)}
    assert {4, 6} <= values


def test_the_grid_never_exceeds_the_budget_or_repeats():
    space = ParameterSpace(ranges(a=(0, 1), b=(0, 1), c=(0, 1)))
    grid = space.grid(10)
    assert len(grid) <= 10
    assert len({tuple(sorted(candidate.items())) for candidate in grid}) == len(grid)


def test_the_least_adjusted_candidates_come_first():
    space = ParameterSpace(ranges(descent_rate=(0, 10)))
    deviations = [space.deviation(candidate) for candidate in space.grid(5)]
    assert deviations == sorted(deviations)


def test_deviation_is_zero_in_the_middle_and_one_at_the_limits():
    space = ParameterSpace(ranges(descent_rate=(0, 10), ascent_rate=5))
    assert space.deviation({"descent_rate": 5, "ascent_rate": 5}) == 0
    assert space.deviation({"descent_rate": 10, "ascent_rate": 5}) == 1


def test_neighbours_stay_inside_the_range():
    space = ParameterSpace(ranges(descent_rate=(0, 10), ascent_rate=5))
    moved = list(space.neighbours({"descent_rate": 9, "ascent_rate": 5}, 0.25))
    assert [m["descent_rate"] for m in moved] == [6.5, 10]
    assert all(m["ascent_rate"] == 5 for m in moved)
    assert list(space.neighbours({"descent_rate": 10, "ascent_rate": 5}, 0.25)) == [
        {"descent_rate": 7.5, "ascent_rate": 5}
    ]


def test_search_stops_at_the_first_flight_that_passes():
    space = ParameterSpace(ranges(descent_rate=(0, 10)))
    evaluator = FakeEvaluator(lambda v: 0 if v["descent_rate"] == 5 else 1)
    result = LaunchSearch(evaluator, space).run(0, 64)
    assert result.values == {"descent_rate": 5}
    assert len(evaluator.calls) == 1


def test_search_finds_a_value_between_grid_points_by_refining():
    space = ParameterSpace(ranges(descent_rate=(0, 10)))
    evaluator = FakeEvaluator(lambda v: max(0.0, 8.2 - v["descent_rate"]))
    result = LaunchSearch(evaluator, space).run(0, 64)
    assert result is not None
    assert result.values["descent_rate"] >= 8.2


def test_search_gives_up_within_its_budget():
    space = ParameterSpace(ranges(descent_rate=(0, 10)))
    evaluator = FakeEvaluator(lambda v: 1.0)
    assert LaunchSearch(evaluator, space).run(0, 12) is None
    assert len(evaluator.calls) <= 12


def test_search_with_fixed_values_tries_once():
    evaluator = FakeEvaluator(lambda v: 1.0)
    assert (
        LaunchSearch(evaluator, ParameterSpace(ranges(ascent_rate=5))).run(0, 64) is None
    )
    assert len(evaluator.calls) == 1


def test_search_skips_flights_that_could_not_be_predicted():
    space = ParameterSpace(ranges(descent_rate=(0, 10)))
    evaluator = FakeEvaluator(lambda v: None if v["descent_rate"] < 5 else 0)
    result = LaunchSearch(evaluator, space).run(0, 64)
    assert result.values["descent_rate"] >= 5


def test_allowance_runs_out_of_evaluations():
    allowance = Allowance(2, 100, 10, lambda: 0)
    allowance.begin()
    allowance.begin()
    with pytest.raises(SearchExhausted, match="flights tried"):
        allowance.begin()


def test_allowance_runs_out_of_points():
    allowance = Allowance(5, 10, 10, lambda: 0)
    allowance.begin()
    allowance.spend(10)
    with pytest.raises(SearchExhausted, match="trajectory points"):
        allowance.begin()


def test_allowance_runs_out_of_time():
    now = [0]
    allowance = Allowance(5, 10, 3, lambda: now[0])
    allowance.begin()
    now[0] = 3
    with pytest.raises(SearchExhausted, match="time"):
        allowance.begin()
