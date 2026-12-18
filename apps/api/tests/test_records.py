import gzip
import json
import time
from datetime import UTC, datetime

import pytest
from fakes import FakeDynamo, FakeLambda

from tawhiri.errors import RecordExpired, RecordNotFound
from tawhiri.records import identifiers
from tawhiri.records.dispatch import (
    InlineDispatcher,
    LambdaDispatcher,
    ThreadDispatcher,
    open_dispatcher,
)
from tawhiri.records.models import FlightRecord, FlightSetRecord, PlanRecord, SetMember
from tawhiri.records.repository import DynamoRecords, MemoryRecords, open_records
from tawhiri.records.service import RecordService

NOW = datetime(2026, 1, 1, tzinfo=UTC)


def flight(flight_id="a"):
    return FlightRecord(
        id=flight_id,
        profile="standard",
        commencement=1.0,
        parameters={"ascent_rate": 5.0},
        datasets={"noaa": "2026-01-01T00:00:00Z"},
        attributions=["NOAA"],
        warnings=["careful"],
        trajectory={"apex": 1, "points": [[1.0, 52.0, 0.5, 100.0]]},
    )


def flight_set(set_id="s", members=("a",)):
    return FlightSetRecord(
        id=set_id,
        datasets={"noaa": "2026-01-01T00:00:00Z"},
        members=[SetMember(m, 0.5, [True]) for m in members],
        created=1.0,
        summary={"matched": 1},
    )


def plan(plan_id="p"):
    return PlanRecord(id=plan_id, request={"a": 1}, token_hash="x", created=1.0)


def dynamo():
    resource = FakeDynamo()
    tables = {"plans": "t-plans", "flight_sets": "t-sets", "flights": "t-flights"}
    return DynamoRecords(tables, 100, lambda: 1000, resource), resource


@pytest.fixture(params=["memory", "dynamo"])
def repository(request):
    return MemoryRecords() if request.param == "memory" else dynamo()[0]


class TestIdentifiers:
    def test_a_flight_has_the_same_identifier_every_time(self):
        first = identifiers.flight_id("standard", {"a": 1, "b": 2}, {"noaa": "v"}, 5.0)
        again = identifiers.flight_id("standard", {"b": 2, "a": 1}, {"noaa": "v"}, 5.0)
        assert first == again

    @pytest.mark.parametrize(
        "changes",
        [
            {"profile": "float"},
            {"parameters": {"a": 2}},
            {"versions": {"noaa": "w"}},
            {"commencement": 6.0},
        ],
    )
    def test_any_difference_makes_another_flight(self, changes):
        base = {
            "profile": "standard",
            "parameters": {"a": 1},
            "versions": {"noaa": "v"},
            "commencement": 5.0,
        }
        assert identifiers.flight_id(**base) != identifiers.flight_id(
            **{**base, **changes}
        )

    def test_a_set_is_named_by_its_flights_in_order(self):
        assert identifiers.flight_set_id(["a", "b"]) != identifiers.flight_set_id(
            ["b", "a"]
        )

    def test_a_plan_has_one_set(self):
        assert identifiers.plan_flight_set_id("p") == identifiers.plan_flight_set_id("p")
        assert identifiers.plan_flight_set_id("p") != identifiers.plan_flight_set_id("q")

    def test_tokens_match_only_their_own_hash(self):
        token = identifiers.new_token()
        hashed = identifiers.hash_token(token)
        assert identifiers.token_matches(token, hashed)
        assert not identifiers.token_matches(identifiers.new_token(), hashed)


class TestRepositories:
    def test_a_plan_round_trips(self, repository):
        repository.save_plan(plan())
        assert repository.plan("p") == plan()
        assert repository.plan("missing") is None

    def test_a_flight_set_round_trips(self, repository):
        repository.save_flight_set(flight_set())
        assert repository.flight_set("s") == flight_set()
        assert repository.flight_set("missing") is None

    def test_flights_are_found_by_identifier(self, repository):
        repository.save_flights([flight("a"), flight("b")])
        assert repository.flights(["a", "c", "b"]) == {"a": flight("a"), "b": flight("b")}

    def test_saving_again_replaces(self, repository):
        repository.save_plan(plan())
        repository.save_plan(plan().with_status("running", 2.0))
        assert repository.plan("p").status == "running"

    def test_many_flights_are_read_in_batches(self, repository):
        flights = [flight(f"f{i}") for i in range(230)]
        repository.save_flights(flights)
        assert len(repository.flights([f.id for f in flights])) == 230


class TestMemoryRecords:
    def test_the_oldest_records_are_dropped_beyond_capacity(self):
        records = MemoryRecords(capacity=2)
        records.save_flights([flight("a"), flight("b"), flight("c")])
        assert set(records.flights(["a", "b", "c"])) == {"b", "c"}


class TestDynamoRecords:
    def test_items_are_compressed_and_expire(self):
        records, resource = dynamo()
        records.save_plan(plan())
        item = resource.tables["t-plans"]["p"]
        assert item["expires_at"] == 1100
        assert json.loads(gzip.decompress(item["body"]))["id"] == "p"

    def test_a_binary_attribute_from_boto_is_read(self):
        records, resource = dynamo()
        records.save_plan(plan())

        class Binary:
            def __init__(self, value):
                self.value = value

        item = resource.tables["t-plans"]["p"]
        item["body"] = Binary(item["body"])
        assert records.plan("p") == plan()


class TestOpenRecords:
    def test_memory(self):
        assert isinstance(open_records("memory", 1, lambda: 0), MemoryRecords)

    def test_dynamodb_names_three_tables_from_the_prefix(self, monkeypatch):
        monkeypatch.setattr("tawhiri.records.repository._dynamo_resource", FakeDynamo)
        records = open_records("dynamodb://tawhiri-prod", 1, lambda: 0)
        assert records._tables == {
            "plans": "tawhiri-prod-plans",
            "flight_sets": "tawhiri-prod-flight-sets",
            "flights": "tawhiri-prod-flights",
        }

    def test_anything_else_is_refused(self):
        with pytest.raises(ValueError, match="TAWHIRI_RECORDS"):
            open_records("somewhere", 1, lambda: 0)


class TestDispatchers:
    def test_inline_runs_at_once(self):
        calls = []
        InlineDispatcher(lambda *args: calls.append(args)).dispatch("p", "t")
        assert calls == [("p", "t")]

    def test_a_thread_runs_it_in_the_background(self):
        done = []
        ThreadDispatcher(lambda *args: done.append(args)).dispatch("p", "t")
        for _ in range(100):
            if done:
                break
            time.sleep(0.01)
        assert done == [("p", "t")]

    def test_lambda_invokes_the_function_asynchronously(self):
        client = FakeLambda()
        LambdaDispatcher("tawhiri-api", client).dispatch("p", "t")
        (call,) = client.invocations
        assert call["FunctionName"] == "tawhiri-api"
        assert call["InvocationType"] == "Event"
        assert json.loads(call["Payload"]) == {"plan_id": "p", "token": "t"}

    def test_lambda_is_used_where_it_runs(self, monkeypatch):
        monkeypatch.setattr("tawhiri.records.dispatch._lambda_client", FakeLambda)
        monkeypatch.setenv("AWS_LAMBDA_FUNCTION_NAME", "f")
        assert isinstance(open_dispatcher(lambda *a: None), LambdaDispatcher)
        monkeypatch.delenv("AWS_LAMBDA_FUNCTION_NAME")
        assert isinstance(open_dispatcher(lambda *a: None), ThreadDispatcher)


class Catalogue:
    def __init__(self, outdated):
        self.outdated = outdated
        self.asked = None

    def is_outdated(self, run_times):
        self.asked = run_times
        return self.outdated


class TestRecordService:
    def service(self, outdated=False):
        records = MemoryRecords()
        records.save_flights([flight("a"), flight("b")])
        records.save_flight_set(flight_set(members=("a", "gone", "b")))
        return RecordService(records, Catalogue(outdated))

    def test_a_flight_is_returned(self):
        assert self.service().flight("a") == flight("a")

    def test_an_unknown_flight_is_not_found(self):
        with pytest.raises(RecordNotFound):
            self.service().flight("zzz")

    def test_a_set_pairs_its_members_with_the_flights_that_remain(self):
        record, pairs = self.service().flight_set("s")
        assert record.id == "s"
        assert [(m.flight_id, f.id) for m, f in pairs] == [("a", "a"), ("b", "b")]

    def test_the_forecast_used_is_checked_for_newer_runs(self):
        service = self.service()
        service.flight_set("s")
        assert service._catalogue.asked == {"noaa": NOW}

    def test_a_set_expires_when_its_forecast_is_outdated(self):
        with pytest.raises(RecordExpired):
            self.service(outdated=True).flight_set("s")

    def test_an_unknown_set_is_not_found(self):
        with pytest.raises(RecordNotFound):
            self.service().flight_set("zzz")
