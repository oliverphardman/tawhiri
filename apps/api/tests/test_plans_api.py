import pytest
from conftest import client_for
from synthetic import GROUND_ALTITUDE
from test_api import assert_problem

from tawhiri import limits
from tawhiri.api.schemas import FlightSetResponse
from tawhiri.planning import geometry

URL = "/api/v2/plans"
WINDOW = {"start_time": "01:00", "end_time": "04:00", "interval": 3600}
LAUNCH = {"launch_latitude": 52.2, "launch_longitude": 0.1}
BASE = {
    **LAUNCH,
    "ascent_rate": 5,
    "burst_altitude": 30000,
    "descent_rate": 6,
    "window": WINDOW,
}


def landing_distance(limit, comparator="lte"):
    condition = {"parameter": "distance", "comparator": comparator, "value": limit}
    if comparator == "gt":
        condition["quantifier"] = "any"
    return {"then": [condition]}


def search(client, plan=None, **changes):
    """The flight set if the plan completes, otherwise the response that said why not."""
    created = client.post(URL, json={**(plan or BASE), **changes})
    if created.status_code != 201:
        return created
    plan_id = created.json()["id"]
    assert created.headers["location"] == f"/api/v2/plans/{plan_id}"
    plan_response = client.get(f"{URL}/{plan_id}")
    if plan_response.json()["status"] != "complete":
        return plan_response
    return client.get(f"/api/v2/flight-sets/{plan_response.json()['flight_set_id']}")


def flights_of(response):
    assert response.status_code == 200, response.text
    FlightSetResponse.model_validate(response.json())
    return response.json()["flights"]


def landing_of(flight):
    points = flight["trajectory"]["points"]
    return geometry.distance_km(
        LAUNCH["launch_latitude"],
        LAUNCH["launch_longitude"],
        points[-1]["latitude"],
        points[-1]["longitude"],
    )


def test_without_rules_every_launch_time_has_a_flight(client):
    body = search(client).json()

    assert body["summary"] == {
        "launch_times": 4,
        "skipped": 0,
        "evaluations": 4,
        "matched": 4,
    }
    assert [f["commence_datetime"] for f in body["flights"]] == [
        f"2026-01-01T0{hour}:00:00Z" for hour in range(1, 5)
    ]
    assert body["datasets"] == {"noaa": "2026-01-01T00:00:00Z"}
    assert body["attributions"]


def test_flights_report_the_parameters_used_and_their_trajectory(client):
    flight = flights_of(search(client))[0]

    assert flight["parameters"] == {
        "launch_latitude": 52.2,
        "launch_longitude": 0.1,
        "launch_altitude": GROUND_ALTITUDE,
        "trajectory_prediction_interval": 60,
        "ascent_rate": 5,
        "burst_altitude": 30000,
        "descent_rate": 6,
    }
    assert flight["adjustment"] == 0
    assert flight["rules"] == []
    points = flight["trajectory"]["points"]
    assert points[0]["altitude"] == GROUND_ALTITUDE
    assert (
        max(p["altitude"] for p in points)
        == points[flight["trajectory"]["apex"]]["altitude"]
    )


def test_a_rule_that_cannot_be_met_leaves_no_flights(client):
    body = search(client, rules=[landing_distance(1)]).json()

    assert body["flights"] == []
    assert body["summary"]["matched"] == 0
    assert body["summary"]["evaluations"] == 4


def test_a_rule_is_met_by_any_of_its_alternatives(client):
    near = landing_distance(1)["then"][0]
    far = {**landing_distance(100_000)["then"][0], "join": "or"}

    flights = flights_of(search(client, rules=[{"then": [near, far]}]))

    assert len(flights) == 4


def test_the_first_condition_of_a_rule_cannot_be_joined_with_or(client):
    condition = {**landing_distance(1)["then"][0], "join": "or"}

    response = client.post(URL, json={**BASE, "rules": [{"then": [condition]}]})

    assert response.status_code == 400


def test_the_search_adjusts_a_range_so_the_rule_can_be_met(client):
    slow = flights_of(search(client, descent_rate=3))
    fast = flights_of(search(client, descent_rate=12))
    limit = (landing_of(slow[0]) + landing_of(fast[0])) / 2
    assert landing_of(fast[0]) < limit < landing_of(slow[0])

    fixed = search(client, rules=[landing_distance(limit)], descent_rate=3)
    assert flights_of(fixed) == []

    flights = flights_of(
        search(
            client, rules=[landing_distance(limit)], descent_rate={"min": 3, "max": 12}
        )
    )
    assert flights
    for flight in flights:
        assert landing_of(flight) <= limit
        assert 3 < flight["parameters"]["descent_rate"] <= 12
        assert flight["rules"] == [{"applied": True}]


def test_flights_needing_the_least_adjustment_come_first(client):
    flights = flights_of(search(client, descent_rate={"min": 3, "max": 12}))
    adjustments = [flight["adjustment"] for flight in flights]
    assert adjustments == sorted(adjustments)


def test_rules_may_name_the_conditions_they_apply_under(client):
    never = {
        "if": [{"parameter": "weekday", "comparator": "eq", "value": 5}],
        "then": landing_distance(1)["then"],
    }
    always = {
        "if": [{"parameter": "weekday", "comparator": "eq", "value": 3}],
        "then": landing_distance(1)["then"],
    }
    assert len(flights_of(search(client, rules=[never]))) == 4
    assert flights_of(search(client, rules=[always])) == []
    flights = flights_of(search(client, rules=[never, landing_distance(10_000)]))
    assert flights[0]["rules"] == [{"applied": False}, {"applied": True}]


def test_a_launch_time_condition_limits_the_flights(client):
    rule = {
        "if": [{"parameter": "elapsed_time", "comparator": "eq", "value": 0}],
        "then": [
            {
                "parameter": "time_of_day",
                "comparator": "between",
                "value": ["02:00", "03:00"],
            }
        ],
    }
    flights = flights_of(search(client, rules=[rule]))
    assert [f["commence_datetime"] for f in flights] == [
        "2026-01-01T02:00:00Z",
        "2026-01-01T03:00:00Z",
    ]


def test_a_polygon_rule_is_satisfied_by_a_flight_landing_inside_it(client):
    around = {
        "shape": "polygon",
        "vertices": [
            {"latitude": 52, "longitude": 0},
            {"latitude": 53, "longitude": 0},
            {"latitude": 53, "longitude": 5},
            {"latitude": 52, "longitude": 5},
        ],
    }
    rule = {
        "then": [
            {
                "parameter": "position",
                "comparator": "inside",
                "value": around,
                "quantifier": "any",
            }
        ]
    }
    assert len(flights_of(search(client, rules=[rule]))) == 4
    away = {
        **around,
        "vertices": [{**v, "latitude": v["latitude"] + 20} for v in around["vertices"]],
    }
    rule["then"][0]["value"] = away
    assert flights_of(search(client, rules=[rule])) == []


def test_weekdays_limit_the_launch_times(client):
    window = {**WINDOW, "start_date": "2026-01-01", "end_date": "2026-01-02"}
    thursday = flights_of(search(client, window={**window, "weekdays": ["thu"]}))
    assert {f["commence_datetime"][:10] for f in thursday} == {"2026-01-01"}
    response = search(client, window={**window, "weekdays": ["mon"]})
    assert_problem(response, 400, "weekdays")


def test_launch_times_outside_the_forecast_are_skipped(client):
    window = {"start_date": "2026-01-08", "end_date": "2026-01-09", "start_time": "20:00"}
    body = search(client, window=window).json()

    assert body["summary"]["launch_times"] == 2
    assert body["summary"]["skipped"] == 1
    assert body["summary"]["matched"] == 1


def test_nothing_covered_fails_the_plan(client):
    window = {"start_date": "2026-01-10", "start_time": "10:00"}
    body = search(client, window=window).json()
    assert body["status"] == "failed"
    assert "No launch time in the window is covered" in body["error"]


def test_max_results_truncates_but_matched_still_counts_everything(client):
    body = search(client, max_results=2).json()
    assert len(body["flights"]) == 2
    assert body["summary"]["matched"] == 4
    assert any("best 2 of 4 matching flights" in w for w in body["warnings"])


def test_no_truncation_warning_when_every_match_is_shown(client):
    body = search(client, max_results=4).json()
    assert not any("matching flights" in w for w in body["warnings"])


def test_the_float_profile_floats_for_the_duration(client):
    plan = {
        **LAUNCH,
        "profile": "float",
        "ascent_rate": 5,
        "float_altitude": 12000,
        "float_duration": {"min": 1800, "max": 3600},
        "window": {"start_time": "01:00"},
    }
    flight = flights_of(search(client, plan))[0]
    points = flight["trajectory"]["points"]
    assert points[-1]["altitude"] == pytest.approx(12000, abs=10)
    assert flight["trajectory"]["apex"] is None
    assert 1800 <= flight["parameters"]["float_duration"] <= 3600


def test_the_float_profile_can_have_rules_about_its_burst(client):
    plan = {
        **LAUNCH,
        "profile": "float",
        "ascent_rate": 5,
        "float_altitude": 12000,
        "float_duration": 1800,
        "window": {"start_time": "01:00"},
        "rules": [
            {
                "then": [
                    {
                        "parameter": "elapsed_time",
                        "comparator": "between",
                        "value": [2300, 2500],
                        "quantifier": "any",
                    }
                ]
            }
        ],
    }
    assert len(flights_of(search(client, plan))) == 1


def test_a_search_that_hits_its_limit_returns_what_it_found(client, monkeypatch):
    monkeypatch.setattr(limits, "MAX_PLAN_EVALUATIONS", 2)
    body = search(client).json()

    assert len(body["flights"]) == 2
    assert body["summary"]["evaluations"] == 2
    assert any("stopped after 2 of 4 launch times" in w for w in body["warnings"])


def test_a_large_window_reduces_the_tries_for_each_launch_time(client, monkeypatch):
    monkeypatch.setattr(limits, "MAX_PLAN_EVALUATIONS", 8)
    body = search(client, descent_rate={"min": 3, "max": 12}).json()

    assert body["summary"]["evaluations"] <= 8
    assert any("at most 2 times" in w for w in body["warnings"])


@pytest.mark.parametrize(
    ("changes", "parameter"),
    [
        ({"burst_altitude": None}, "body"),
        ({"float_altitude": 12000}, "body"),
        ({"ascent_rate": 0}, "ascent_rate"),
        ({"ascent_rate": {"min": 6, "max": 4}}, "ascent_rate"),
        ({"descent_rate": {"min": 1, "max": 200}}, "descent_rate"),
        ({"burst_altitude": 100}, "burst_altitude"),
        ({"burst_altitude": {"min": 100, "max": 30000}}, "burst_altitude"),
        ({"launch_latitude": 91}, "launch_latitude"),
        ({"rules": [landing_distance(1)] * 11}, "rules"),
        ({"max_results": 0}, "max_results"),
        ({"max_results": limits.MAX_PLAN_RESULTS + 1}, "max_results"),
        ({"dataset_providers": "moon"}, "body"),
        ({"surprise": 1}, "surprise"),
    ],
)
def test_invalid_plans_are_bad_requests(client, changes, parameter):
    plan = {**BASE, **changes}
    plan = {k: v for k, v in plan.items() if v is not None}
    response = client.post(URL, json=plan)
    problem = assert_problem(response, 400)
    assert problem.errors[0].parameter.split(".")[0] == parameter


def test_a_bad_rule_names_where_in_the_plan_the_fault_is(client):
    rule = {"then": [{"parameter": "altitude", "comparator": "inside", "value": 5}]}
    problem = assert_problem(search(client, rules=[rule]), 400)
    assert problem.errors[0].parameter.startswith("rules.0.then.0")
    assert "does not apply" in problem.errors[0].message


def test_forecast_unavailable_fails_the_plan(tmp_path):
    body = search(client_for(tmp_path)).json()
    assert body["status"] == "failed"
    assert "data is available" in body["error"]


def test_the_response_is_not_cached(client):
    assert search(client).headers["cache-control"] == "no-store"


def test_a_browser_may_ask_before_creating_a_plan(client):
    response = client.options(
        URL,
        headers={
            "Origin": "https://example.org",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type,x-amz-content-sha256",
        },
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "*"
    assert "POST" in response.headers["access-control-allow-methods"]


def proximity_rule(target="airport", value=20_000, **changes):
    condition = {
        "parameter": "proximity",
        "comparator": "lte",
        "value": value,
        "target": target,
        **changes,
    }
    return {"then": [condition]}


def test_a_proximity_rule_is_tested_and_credits_its_data(client):
    body = search(client, rules=[proximity_rule()]).json()

    assert len(body["flights"]) == 4
    assert any("OurAirports" in credit for credit in body["attributions"])


def test_a_proximity_rule_can_rule_out_every_flight(client):
    body = search(client, rules=[proximity_rule(value=-1)]).json()

    assert body["flights"] == []


def test_proximity_without_a_target_is_rejected(client):
    rule = proximity_rule()
    del rule["then"][0]["target"]

    problem = assert_problem(search(client, rules=[rule]), 400)

    assert "needs a target" in problem.errors[0].message
