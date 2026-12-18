from datetime import timedelta

import pytest
from conftest import NOW
from fakes import FakeLambda
from fastapi.testclient import TestClient
from synthetic import FlatElevation
from test_api import assert_problem
from test_plans_api import BASE, URL, search

from tawhiri.api.app import create_app
from tawhiri.api.schemas import FlightResponse, FlightSetResponse, PlanStatus
from tawhiri.config import Settings
from tawhiri.records.models import FlightSetRecord, SetMember
from tawhiri.records.repository import MemoryRecords

PREDICTIONS = "/api/v2/predictions"
STANDARD = {
    "launch_latitude": 52.2,
    "launch_longitude": 0.1,
    "ascent_rate": 5,
    "burst_altitude": 30000,
    "descent_rate": 6,
    "commence_window_start_time": "01:00",
}


def positions(flight):
    return [
        (p["latitude"], p["longitude"], p["altitude"])
        for p in flight["trajectory"]["points"]
    ]


class Deferred:
    """Holds plans until they are run, as a background worker would."""

    def __init__(self, run):
        self.run = run
        self.waiting = []

    def dispatch(self, plan_id, token):
        self.waiting.append((plan_id, token))

    def work(self):
        for plan_id, token in self.waiting:
            self.run(plan_id, token)
        self.waiting.clear()


@pytest.fixture
def deferred(dataset_directory):
    holder = {}

    def make(run):
        holder["dispatcher"] = Deferred(run)
        return holder["dispatcher"]

    app = create_app(
        Settings(data=str(dataset_directory)),
        elevation=FlatElevation(),
        clock=lambda: NOW,
        dispatcher=make,
    )
    return TestClient(app, raise_server_exceptions=False), holder["dispatcher"]


def create(client, **changes):
    return client.post(URL, json={**BASE, **changes})


class TestCreatingAPlan:
    def test_it_is_created_at_once_and_waits_to_be_run(self, deferred):
        client, worker = deferred
        response = create(client)

        assert response.status_code == 201
        body = PlanStatus.model_validate(response.json())
        assert body.status == "pending"
        assert response.headers["location"] == f"/api/v2/plans/{body.id}"
        assert response.headers["cache-control"] == "no-store"
        assert "flight_set_id" not in response.json()
        assert len(worker.waiting) == 1

    def test_the_request_is_kept_for_sharing(self, deferred):
        client, _ = deferred
        plan_id = create(client).json()["id"]
        request = client.get(f"{URL}/{plan_id}").json()["request"]
        assert request["launch_latitude"] == 52.2
        assert request["window"] == {
            "start_time": "01:00:00",
            "end_time": "04:00:00",
            "interval": 3600,
        }
        assert request["rules"] == []

    def test_running_it_completes_it_with_a_flight_set(self, deferred):
        client, worker = deferred
        plan_id = create(client).json()["id"]
        assert client.get(f"{URL}/{plan_id}").json()["status"] == "pending"

        worker.work()
        plan = client.get(f"{URL}/{plan_id}").json()
        assert plan["status"] == "complete"
        flight_set = client.get(f"/api/v2/flight-sets/{plan['flight_set_id']}").json()
        assert flight_set["plan_id"] == plan_id
        assert len(flight_set["flights"]) == 4

    def test_a_plan_that_fails_says_why(self, deferred):
        client, worker = deferred
        plan_id = create(client, window={"start_date": "2026-01-10"}).json()["id"]
        worker.work()
        plan = client.get(f"{URL}/{plan_id}").json()
        assert plan["status"] == "failed"
        assert "flight_set_id" not in plan
        assert plan["error"]

    def test_a_launch_time_that_has_passed_is_rejected_at_once(self, client):
        response = create(client, window={"start_date": "2025-12-01"})
        assert_problem(response, 400)

    def test_a_burst_below_the_launch_is_rejected_at_once(self, client):
        assert_problem(create(client, burst_altitude=10), 400, "burst_altitude")

    def test_a_plan_that_cannot_be_started_fails(self, dataset_directory):
        class Broken:
            def __init__(self, run):
                pass

            def dispatch(self, plan_id, token):
                raise OSError("no")

        app = create_app(
            Settings(data=str(dataset_directory)),
            elevation=FlatElevation(),
            clock=lambda: NOW,
            dispatcher=Broken,
        )
        response = create(TestClient(app, raise_server_exceptions=False))
        assert response.status_code == 201
        assert response.json()["status"] == "failed"

    def test_an_unfinished_plan_is_reported_failed_once_it_is_overdue(
        self, dataset_directory
    ):
        now = [NOW]
        app = create_app(
            Settings(data=str(dataset_directory)),
            elevation=FlatElevation(),
            clock=lambda: now[0],
            dispatcher=Deferred,
        )
        client = TestClient(app, raise_server_exceptions=False)
        plan_id = create(client).json()["id"]
        now[0] = NOW + timedelta(minutes=10)
        plan = client.get(f"{URL}/{plan_id}").json()
        assert plan["status"] == "failed"
        assert "Try it again" in plan["error"]

    def test_an_unknown_plan_is_not_found(self, client):
        assert_problem(client.get(f"{URL}/{'0' * 8}-0000-4000-8000-{'0' * 12}"), 404)

    def test_a_malformed_identifier_is_a_bad_request(self, client):
        assert_problem(client.get(f"{URL}/nope"), 400)


class TestTheWorkerEndpoint:
    def test_it_runs_a_pending_plan_given_its_token(self, dataset_directory):
        lambdas = FakeLambda()
        records = MemoryRecords()
        app = create_app(
            Settings(data=str(dataset_directory)),
            elevation=FlatElevation(),
            clock=lambda: NOW,
            records=records,
            dispatcher=lambda run: _Capturing(lambdas, run),
        )
        client = TestClient(app, raise_server_exceptions=False)
        plan_id = create(client).json()["id"]
        (call,) = lambdas.invocations

        wrong = client.post("/api/v2/internal/plans/run", json={**call, "token": "guess"})
        assert wrong.status_code == 204
        assert client.get(f"{URL}/{plan_id}").json()["status"] == "pending"

        right = client.post("/api/v2/internal/plans/run", json=call)
        assert right.status_code == 204
        assert client.get(f"{URL}/{plan_id}").json()["status"] == "complete"

        client.post("/api/v2/internal/plans/run", json=call)
        assert len(records._kinds["set"]) == 1

    def test_it_is_not_in_the_specification(self, client):
        assert not [
            p
            for p in client.get("/api/v2/openapi.json").json()["paths"]
            if "internal" in p
        ]


class _Capturing:
    def __init__(self, lambdas, run):
        self.lambdas = lambdas
        self.run = run

    def dispatch(self, plan_id, token):
        self.lambdas.invocations.append({"plan_id": plan_id, "token": token})


class TestBasicFlights:
    def test_each_prediction_has_a_flight_that_can_be_fetched(self, client):
        response = client.get(PREDICTIONS, params=STANDARD)
        entry = response.json()["output"]["predictions"][0]
        assert "flight_set_id" not in response.json()["output"]

        flight = client.get(f"/api/v2/flights/{entry['id']}")
        assert flight.status_code == 200
        body = FlightResponse.model_validate(flight.json())
        assert body.profile == "standard"
        assert positions(flight.json()) == positions(entry)
        assert flight.json()["parameters"]["ascent_rate"] == 5
        assert flight.json()["datasets"] == {"noaa": "2026-01-01T00:00:00Z"}
        assert flight.headers["cache-control"].startswith("public")

    def test_asking_again_gives_the_same_flight(self, client):
        ids = [
            client.get(PREDICTIONS, params=STANDARD).json()["output"]["predictions"][0][
                "id"
            ]
            for _ in range(2)
        ]
        assert ids[0] == ids[1]

    def test_another_parameter_is_another_flight(self, client):
        ids = {
            client.get(PREDICTIONS, params={**STANDARD, "ascent_rate": rate}).json()[
                "output"
            ]["predictions"][0]["id"]
            for rate in (5, 6)
        }
        assert len(ids) == 2

    def test_several_launch_times_are_returned_in_a_flight_set(self, client):
        params = {**STANDARD, "commence_window_end_time": "04:00"}
        output = client.get(PREDICTIONS, params=params).json()["output"]
        assert len(output["predictions"]) == 4

        response = client.get(f"/api/v2/flight-sets/{output['flight_set_id']}")
        body = FlightSetResponse.model_validate(response.json())
        assert [str(f.id) for f in body.flights] == [
            p["id"] for p in output["predictions"]
        ]
        assert "plan_id" not in response.json()
        assert "adjustment" not in response.json()["flights"][0]

    def test_a_float_flight_records_how_long_it_floats(self, client):
        params = {
            "profile": "float",
            "launch_latitude": 52.2,
            "launch_longitude": 0.1,
            "ascent_rate": 5,
            "float_altitude": 12000,
            "conclude_datetime": "2026-01-01T03:00:00Z",
            "commence_window_start_time": "01:00",
        }
        entry = client.get(PREDICTIONS, params=params).json()["output"]["predictions"][0]
        flight = client.get(f"/api/v2/flights/{entry['id']}").json()
        assert flight["profile"] == "float"
        assert flight["parameters"]["float_duration"] == 7200

    def test_a_failed_prediction_is_kept_with_its_error(self, client):
        params = {
            **STANDARD,
            "commence_window_start_time": "20:00",
            "commence_window_start_date": "2026-01-08",
            "commence_window_end_date": "2026-01-09",
        }
        entry = client.get(PREDICTIONS, params=params).json()["output"]["predictions"][1]
        flight = client.get(f"/api/v2/flights/{entry['id']}").json()
        assert "trajectory" not in flight
        assert flight["error"]["detail"] == entry["error"]["detail"]

    def test_a_reverse_flight_has_its_own_profile(self, client):
        params = {
            "time_direction": -1,
            "launch_latitude": 52.2,
            "launch_longitude": 0.1,
            "launch_altitude": 1000,
            "ascent_rate": 5,
            "commence_window_start_time": "03:00",
        }
        entry = client.get(PREDICTIONS, params=params).json()["output"]["predictions"][0]
        assert client.get(f"/api/v2/flights/{entry['id']}").json()["profile"] == "reverse"

    def test_predictions_are_answered_when_the_flights_cannot_be_kept(
        self, dataset_directory
    ):
        class Failing(MemoryRecords):
            def save_flights(self, flights):
                raise OSError("down")

        app = create_app(
            Settings(data=str(dataset_directory)),
            elevation=FlatElevation(),
            clock=lambda: NOW,
            records=Failing(),
            dispatcher=Deferred,
        )
        response = TestClient(app).get(PREDICTIONS, params=STANDARD)
        assert response.status_code == 200
        assert response.json()["output"]["predictions"][0]["id"]


class TestPlanFlights:
    def flight_of(self, client, **changes):
        flight_set = search(client, **changes).json()
        return flight_set, flight_set["flights"][0]

    def test_a_plan_flight_is_the_same_flight_as_one_predicted_directly(self, client):
        _, planned = self.flight_of(client)
        params = {**STANDARD, "commence_window_start_time": "01:00"}
        predicted = client.get(PREDICTIONS, params=params).json()["output"][
            "predictions"
        ][0]
        assert planned["id"] == predicted["id"]

    def test_a_flight_can_be_fetched_by_itself(self, client):
        _, planned = self.flight_of(client)
        fetched = client.get(f"/api/v2/flights/{planned['id']}").json()
        assert positions(fetched) == positions(planned)
        assert "adjustment" not in fetched

    def test_the_set_says_how_each_flight_did_against_the_rules(self, client):
        rule = {
            "then": [
                {
                    "parameter": "distance",
                    "comparator": "lte",
                    "value": 1000,
                    "when": {"kind": "relative", "start": {"stage": "land"}},
                }
            ]
        }
        flight_set, planned = self.flight_of(client, rules=[rule])
        assert flight_set["summary"]["matched"] == 4
        assert planned["rules"] == [{"applied": True}]
        assert planned["adjustment"] == 0


class TestFlightSets:
    def test_an_unknown_set_is_not_found(self, client):
        assert_problem(
            client.get(f"/api/v2/flight-sets/{'1' * 8}-0000-4000-8000-{'0' * 12}"), 404
        )

    def test_an_unknown_flight_is_not_found(self, client):
        assert_problem(
            client.get(f"/api/v2/flights/{'1' * 8}-0000-4000-8000-{'0' * 12}"), 404
        )

    def test_a_set_expires_once_a_newer_forecast_exists(self, dataset_directory):
        records = MemoryRecords()
        old = FlightSetRecord(
            id="2" * 8 + "-0000-4000-8000-" + "0" * 12,
            datasets={"noaa": "2025-12-31T18:00:00Z"},
            members=[SetMember("x")],
            created=0.0,
        )
        records.save_flight_set(old)
        app = create_app(
            Settings(data=str(dataset_directory)),
            elevation=FlatElevation(),
            clock=lambda: NOW,
            records=records,
            dispatcher=Deferred,
        )
        response = TestClient(app).get(f"/api/v2/flight-sets/{old.id}")
        assert_problem(response, 410)

    def test_sets_are_not_cached(self, client):
        flight_set = search(client)
        assert flight_set.headers["cache-control"] == "no-store"
