import pytest
from pydantic import TypeAdapter, ValidationError

from tawhiri.planning.comparators import COMPARATORS
from tawhiri.planning.conditions import Condition
from tawhiri.planning.parameters import PARAMETERS, Kind
from tawhiri.planning.rules import Rule
from tawhiri.planning.scopes import AbsoluteWhen, RelativeWhen
from tawhiri.planning.track import FlightTrack
from tawhiri.prediction.trajectory import Point

START = 1_767_225_600.0  # Thursday 2026-01-01 00:00 UTC
NOON = START + 12 * 3600


@pytest.fixture
def track():
    """Up and east for an hour from (50, 0), burst at 30 km, back down by 2 h."""
    legs = [
        (0, 50.0, 0.0, 100.0),
        (1800, 50.0, 0.3, 15_100.0),
        (3600, 50.0, 0.6, 30_100.0),
        (5400, 50.0, 0.8, 15_100.0),
        (7200, 50.0, 0.9, 100.0),
    ]
    return FlightTrack([Point(NOON + t, *rest) for t, *rest in legs])


def condition(**fields):
    return Condition.model_validate(fields)


def evaluate(track, default="all", **fields):
    return condition(**fields).evaluate(track, default)


def at_stage(stage, offset=0, end=None):
    when = {"kind": "relative", "start": {"stage": stage, "offset": offset}}
    if end:
        when["end"] = {"stage": end[0], "offset": end[1]}
    return when


@pytest.mark.parametrize(
    ("comparator", "value", "holds"),
    [
        ("lt", 100.1, True),
        ("lt", 100, False),
        ("lte", 100, True),
        ("gt", 100, False),
        ("gte", 100, True),
        ("eq", 100, True),
        ("eq", 101, False),
        ("neq", 101, True),
        ("neq", 100, False),
        ("between", [50, 150], True),
        ("between", [101, 150], False),
        ("not_between", [101, 150], True),
        ("not_between", [50, 150], False),
    ],
)
def test_numeric_comparators(track, comparator, value, holds):
    outcome = evaluate(
        track,
        parameter="altitude",
        comparator=comparator,
        value=value,
        when=at_stage("launch"),
    )
    assert outcome.holds is holds


def test_shortfall_is_scaled_by_the_parameter(track):
    outcome = evaluate(
        track, parameter="altitude", comparator="lte", value=0, when=at_stage("launch")
    )
    assert outcome.shortfall == pytest.approx(100 / PARAMETERS["altitude"].scale)


def test_every_comparator_applies_to_some_parameter():
    kinds = {parameter.kind for parameter in PARAMETERS.values()}
    assert all(comparator.kinds & kinds for comparator in COMPARATORS.values())
    assert {Kind.LINEAR, Kind.ANGLE, Kind.POSITION} <= kinds


@pytest.mark.parametrize(
    ("comparator", "value", "holds"),
    [
        ("between", [80, 100], True),
        ("between", [0, 45], False),
        ("not_between", [0, 45], True),
        ("eq", 90, True),
        ("neq", 90, False),
    ],
)
def test_course_compares_angles(track, comparator, value, holds):
    outcome = evaluate(
        track,
        parameter="course",
        comparator=comparator,
        value=value,
        when=at_stage("burst"),
    )
    assert outcome.holds is holds


def test_angle_ranges_wrap_through_north(track):
    outcome = evaluate(
        track,
        parameter="course",
        comparator="between",
        value=[300, 100],
        when=at_stage("burst"),
    )
    assert outcome.holds
    miss = evaluate(
        track,
        parameter="course",
        comparator="between",
        value=[300, 60],
        when=at_stage("burst"),
    )
    assert not miss.holds
    assert miss.shortfall == pytest.approx(30 / PARAMETERS["course"].scale, rel=0.05)


def test_may_only_drift_easterly(track):
    drifting_east = evaluate(track, parameter="east_velocity", comparator="gte", value=0)
    assert drifting_east.holds
    westward = evaluate(track, parameter="east_velocity", comparator="lt", value=0)
    assert not westward.holds


def test_distance_defaults_to_the_launch_point(track):
    outcome = evaluate(
        track,
        parameter="distance",
        comparator="between",
        value=[60, 70],
        when=at_stage("land"),
    )
    assert outcome.holds


def test_distance_from_a_fixed_point(track):
    outcome = evaluate(
        track,
        parameter="distance",
        comparator="lt",
        value=1,
        reference={"latitude": 50, "longitude": 0.9},
        when=at_stage("land"),
    )
    assert outcome.holds


def test_distance_from_the_burst_point(track):
    outcome = evaluate(
        track,
        parameter="distance",
        comparator="lte",
        value=0.001,
        reference="burst",
        when=at_stage("burst"),
    )
    assert outcome.holds


def test_bearing_from_the_launch_point(track):
    outcome = evaluate(
        track,
        parameter="bearing",
        comparator="between",
        value=[85, 95],
        when=at_stage("land"),
    )
    assert outcome.holds


def test_launch_has_no_bearing_so_nothing_is_tested(track):
    outcome = evaluate(
        track,
        "any",
        parameter="bearing",
        comparator="eq",
        value=0,
        when=at_stage("launch"),
    )
    assert not outcome.holds


def test_position_inside_a_circle_around_the_launch(track):
    circle = {"shape": "circle", "max_km": 100}
    inside = evaluate(
        track,
        parameter="position",
        comparator="inside",
        value=circle,
        when=at_stage("land"),
    )
    assert inside.holds
    tight = evaluate(
        track,
        parameter="position",
        comparator="inside",
        value={"shape": "circle", "max_km": 10},
        when=at_stage("land"),
    )
    assert not tight.holds
    assert tight.shortfall > 0


def test_position_in_a_ring(track):
    ring = {"shape": "circle", "min_km": 5, "max_km": 100}
    at_launch = evaluate(
        track,
        parameter="position",
        comparator="inside",
        value=ring,
        when=at_stage("launch"),
    )
    assert not at_launch.holds


def test_position_in_a_polygon(track):
    box = {
        "shape": "polygon",
        "vertices": [
            {"latitude": 49, "longitude": 0.5},
            {"latitude": 51, "longitude": 0.5},
            {"latitude": 51, "longitude": 1},
            {"latitude": 49, "longitude": 1},
        ],
    }
    assert evaluate(
        track, parameter="position", comparator="inside", value=box, when=at_stage("land")
    ).holds
    assert evaluate(
        track,
        parameter="position",
        comparator="outside",
        value=box,
        when=at_stage("launch"),
    ).holds
    assert not evaluate(
        track, parameter="position", comparator="outside", value=box
    ).holds


def test_where_limits_the_flight_to_an_area(track):
    box = {
        "shape": "polygon",
        "vertices": [
            {"latitude": 49, "longitude": 0.5},
            {"latitude": 51, "longitude": 0.5},
            {"latitude": 51, "longitude": 0.85},
            {"latitude": 49, "longitude": 0.85},
        ],
    }
    above = {"parameter": "altitude", "comparator": "gte", "value": 10_000, "where": box}
    assert evaluate(track, **above).holds
    below = {**above, "value": 20_000}
    assert not evaluate(track, **below).holds


def test_where_with_no_flight_in_the_area_is_vacuous_for_all_and_false_for_any(track):
    far = {"shape": "circle", "center": {"latitude": 0, "longitude": 0}, "max_km": 10}
    fields = {"parameter": "altitude", "comparator": "gt", "value": 0, "where": far}
    assert evaluate(track, "all", **fields).holds
    assert not evaluate(track, "any", **fields).holds


def test_quantifier_overrides_the_default(track):
    fields = {"parameter": "altitude", "comparator": "gt", "value": 20_000}
    assert not evaluate(track, "all", **fields).holds
    assert evaluate(track, "all", quantifier="any", **fields).holds


def test_all_reports_the_worst_shortfall_and_any_the_best(track):
    fields = {"parameter": "altitude", "comparator": "lte", "value": 20_000}
    assert evaluate(track, "all", **fields).shortfall == pytest.approx(10.1)
    assert evaluate(track, "any", **fields).holds


def test_relative_time_span(track):
    during_ascent = at_stage("launch", 0, ("burst", -60))
    assert evaluate(
        track, parameter="vertical_speed", comparator="gt", value=0, when=during_ascent
    ).holds
    descent = at_stage("burst", 0, ("land", 0))
    assert not evaluate(
        track, parameter="vertical_speed", comparator="gt", value=0, when=descent
    ).holds


def test_negative_offsets_look_before_the_stage(track):
    outcome = evaluate(
        track,
        parameter="elapsed_time",
        comparator="eq",
        value=3000,
        when=at_stage("burst", -600),
    )
    assert outcome.holds


def test_offset_after_landing_holds_the_landing_position(track):
    outcome = evaluate(
        track,
        parameter="altitude",
        comparator="eq",
        value=100,
        when=at_stage("land", 3600),
    )
    assert outcome.holds


def test_time_of_day_accepts_clock_times(track):
    fields = {
        "parameter": "time_of_day",
        "comparator": "between",
        "value": ["11:00", "13:00"],
    }
    assert evaluate(track, when=at_stage("launch"), **fields).holds
    late = {**fields, "value": ["13:00", "14:00"]}
    assert not evaluate(track, when=at_stage("launch"), **late).holds


def test_weekday_is_numbered_from_monday(track):
    assert evaluate(
        track, parameter="weekday", comparator="eq", value=3, when=at_stage("launch")
    ).holds


def test_absolute_window_selects_samples_by_time_of_day(track):
    first_hour = {"kind": "absolute", "start_time": "12:00", "end_time": "12:59"}
    assert evaluate(
        track, parameter="altitude", comparator="lte", value=30_200, when=first_hour
    ).holds
    second_hour = {"kind": "absolute", "start_time": "13:30", "end_time": "14:00"}
    assert evaluate(
        track, parameter="altitude", comparator="lt", value=15_200, when=second_hour
    ).holds


def test_absolute_window_may_name_weekdays_and_dates(track):
    base = {"kind": "absolute", "start_time": "00:00", "end_time": "23:59"}
    fields = {"parameter": "altitude", "comparator": "gte", "value": 0}
    thursday = {**base, "weekdays": ["thu"]}
    assert evaluate(track, "any", when=thursday, **fields).holds
    friday = {**base, "weekdays": ["fri"]}
    assert not evaluate(track, "any", when=friday, **fields).holds
    assert evaluate(track, "any", when={**base, "dates": ["2026-01-01"]}, **fields).holds
    assert not evaluate(
        track, "any", when={**base, "dates": ["2026-01-02"]}, **fields
    ).holds


def test_absolute_window_crosses_midnight():
    window = AbsoluteWhen(kind="absolute", start_time="22:00", end_time="02:00")
    midnight = FlightTrack(
        [
            Point(START - 3600, 0, 0, 0),
            Point(START, 0, 0, 100),
            Point(START + 3600, 0, 0, 0),
        ]
    )
    assert len(window.samples(midnight)) == 3
    noon = FlightTrack([Point(NOON, 0, 0, 0), Point(NOON + 60, 0, 0, 100)])
    assert window.samples(noon) == []


def test_flight_wide_parameters(track):
    assert evaluate(track, parameter="flight_duration", comparator="eq", value=7200).holds
    assert evaluate(track, parameter="peak_altitude", comparator="eq", value=30_100).holds
    assert evaluate(
        track, parameter="path_length", comparator="between", value=[60, 70]
    ).holds


def test_rate_parameters_split_climb_and_fall(track):
    assert evaluate(
        track,
        parameter="ascent_rate",
        comparator="eq",
        value=0,
        when=at_stage("land", -300),
    ).holds
    assert evaluate(
        track,
        parameter="descent_rate",
        comparator="gt",
        value=5,
        when=at_stage("land", -300),
    ).holds


def test_a_rule_without_if_always_applies(track):
    rule = Rule.model_validate(
        {"then": [{"parameter": "altitude", "comparator": "lt", "value": 1}]}
    )
    outcome = rule.evaluate(track)
    assert outcome.applied
    assert not outcome.holds


def test_a_rule_whose_if_fails_is_satisfied_and_not_applied(track):
    rule = Rule.model_validate(
        {
            "if": [{"parameter": "weekday", "comparator": "eq", "value": 5}],
            "then": [{"parameter": "altitude", "comparator": "lt", "value": 1}],
        }
    )
    assert rule.evaluate(track) == rule.evaluate(track).__class__(False, True, 0.0)


def test_if_conditions_are_chained_with_and(track):
    def rule(*weekdays):
        return Rule.model_validate(
            {
                "if": [
                    {"parameter": "weekday", "comparator": "eq", "value": day}
                    for day in weekdays
                ],
                "then": [{"parameter": "altitude", "comparator": "lt", "value": 1}],
            }
        )

    assert rule(3).evaluate(track).applied
    assert not rule(3, 4).evaluate(track).applied


def test_then_conditions_are_chained_with_and(track):
    rule = Rule.model_validate(
        {
            "then": [
                {"parameter": "peak_altitude", "comparator": "gt", "value": 20_000},
                {"parameter": "flight_duration", "comparator": "lt", "value": 3600},
            ]
        }
    )
    outcome = rule.evaluate(track)
    assert not outcome.holds
    assert outcome.shortfall == pytest.approx(3600 / 600)


@pytest.mark.parametrize(
    "fields",
    [
        {"parameter": "altitude", "comparator": "inside", "value": 5},
        {"parameter": "position", "comparator": "lt", "value": 5},
        {"parameter": "course", "comparator": "lt", "value": 5},
        {"parameter": "altitude", "comparator": "between", "value": 5},
        {"parameter": "altitude", "comparator": "between", "value": [9, 1]},
        {"parameter": "altitude", "comparator": "between", "value": [1, 2, 3]},
        {"parameter": "altitude", "comparator": "lt", "value": [1, 2]},
        {"parameter": "altitude", "comparator": "lt", "value": "soon"},
        {"parameter": "time_of_day", "comparator": "lt", "value": "25:00"},
        {"parameter": "time_of_day", "comparator": "lt", "value": "noon"},
        {"parameter": "altitude", "comparator": "lt", "value": 5, "reference": "burst"},
        {"parameter": "position", "comparator": "inside", "value": 5},
        {"parameter": "speed", "comparator": "lt", "value": 5},
        {"parameter": "altitude", "comparator": "near", "value": 5},
        {"parameter": "altitude", "comparator": "lt", "value": 5, "quantifier": "most"},
        {"parameter": "altitude", "comparator": "lt", "value": 5, "extra": 1},
        {"parameter": "altitude", "comparator": "lt", "value": float("inf")},
    ],
)
def test_invalid_conditions_are_rejected(fields):
    with pytest.raises(ValidationError):
        Condition.model_validate(fields)


@pytest.mark.parametrize(
    "region",
    [
        {"shape": "circle", "max_km": 0},
        {"shape": "circle", "min_km": 5, "max_km": 5},
        {"shape": "circle", "max_km": 30_000},
        {"shape": "polygon", "vertices": [{"latitude": 0, "longitude": 0}] * 2},
        {"shape": "polygon", "vertices": [{"latitude": 95, "longitude": 0}] * 3},
        {"shape": "polygon", "vertices": [{"latitude": 0, "longitude": 0}] * 101},
        {"shape": "square", "max_km": 1},
    ],
)
def test_invalid_regions_are_rejected(region):
    with pytest.raises(ValidationError):
        Condition.model_validate(
            {"parameter": "position", "comparator": "inside", "value": region}
        )


def test_rules_need_a_then_and_are_limited_in_conditions():
    one = {"parameter": "altitude", "comparator": "lt", "value": 1}
    with pytest.raises(ValidationError):
        Rule.model_validate({"then": []})
    with pytest.raises(ValidationError):
        Rule.model_validate({"then": [one] * 11})
    with pytest.raises(ValidationError):
        Rule.model_validate({"if": [one] * 11, "then": [one]})


def test_scopes_are_discriminated_by_kind():
    adapter = TypeAdapter(RelativeWhen | AbsoluteWhen)
    assert isinstance(
        adapter.validate_python({"kind": "relative", "start": {"stage": "land"}}),
        RelativeWhen,
    )
    with pytest.raises(ValidationError):
        adapter.validate_python({"kind": "relative", "start": {"stage": "orbit"}})
