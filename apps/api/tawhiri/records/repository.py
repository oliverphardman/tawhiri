import gzip
import json
import logging
from abc import ABC, abstractmethod

from tawhiri.records.models import FlightRecord, FlightSetRecord, PlanRecord

logger = logging.getLogger(__name__)

_BATCH_GET_LIMIT = 100
_MEMORY_CAPACITY = 20_000


class RecordRepository(ABC):
    @abstractmethod
    def save_plan(self, plan): ...

    @abstractmethod
    def plan(self, plan_id): ...

    @abstractmethod
    def save_flight_set(self, flight_set): ...

    @abstractmethod
    def flight_set(self, set_id): ...

    @abstractmethod
    def save_flights(self, flights): ...

    @abstractmethod
    def flights(self, flight_ids): ...


class MemoryRecords(RecordRepository):
    def __init__(self, capacity=_MEMORY_CAPACITY):
        self._capacity = capacity
        self._kinds = {"plan": {}, "set": {}, "flight": {}}

    def _put(self, kind, record):
        records = self._kinds[kind]
        records.pop(record.id, None)
        records[record.id] = record
        while len(records) > self._capacity:
            records.pop(next(iter(records)))

    def save_plan(self, plan):
        self._put("plan", plan)

    def plan(self, plan_id):
        return self._kinds["plan"].get(plan_id)

    def save_flight_set(self, flight_set):
        self._put("set", flight_set)

    def flight_set(self, set_id):
        return self._kinds["set"].get(set_id)

    def save_flights(self, flights):
        for flight in flights:
            self._put("flight", flight)

    def flights(self, flight_ids):
        found = self._kinds["flight"]
        return {i: found[i] for i in flight_ids if i in found}


class DynamoRecords(RecordRepository):
    def __init__(self, tables, retention_seconds, clock, resource=None):
        self._resource = resource or _dynamo_resource()
        self._tables = tables
        self._retention = retention_seconds
        self._clock = clock

    def _item(self, record):
        body = gzip.compress(json.dumps(record.to_dict()).encode())
        return {
            "id": record.id,
            "body": body,
            "expires_at": int(self._clock() + self._retention),
        }

    @staticmethod
    def _decode(item, kind):
        body = item["body"]
        data = body.value if hasattr(body, "value") else bytes(body)
        return kind.from_dict(json.loads(gzip.decompress(data)))

    def _save(self, table, record):
        self._resource.Table(self._tables[table]).put_item(Item=self._item(record))

    def _load(self, table, record_id, kind):
        response = self._resource.Table(self._tables[table]).get_item(
            Key={"id": record_id}
        )
        item = response.get("Item")
        return self._decode(item, kind) if item else None

    def save_plan(self, plan):
        self._save("plans", plan)

    def plan(self, plan_id):
        return self._load("plans", plan_id, PlanRecord)

    def save_flight_set(self, flight_set):
        self._save("flight_sets", flight_set)

    def flight_set(self, set_id):
        return self._load("flight_sets", set_id, FlightSetRecord)

    def save_flights(self, flights):
        table = self._resource.Table(self._tables["flights"])
        with table.batch_writer(overwrite_by_pkeys=["id"]) as writer:
            for flight in flights:
                writer.put_item(Item=self._item(flight))

    def flights(self, flight_ids):
        name = self._tables["flights"]
        found = {}
        wanted = list(dict.fromkeys(flight_ids))
        for start in range(0, len(wanted), _BATCH_GET_LIMIT):
            chunk = wanted[start : start + _BATCH_GET_LIMIT]
            request = {name: {"Keys": [{"id": i} for i in chunk]}}
            while request:
                response = self._resource.batch_get_item(RequestItems=request)
                for item in response["Responses"].get(name, ()):
                    found[item["id"]] = self._decode(item, FlightRecord)
                request = response.get("UnprocessedKeys")
        return found


def _dynamo_resource():
    try:
        import boto3
    except ImportError as error:
        raise RuntimeError(
            "DynamoDB storage needs the 's3' extra to be installed."
        ) from error
    return boto3.resource("dynamodb")


def open_records(location, retention_seconds, clock):
    if location.startswith("dynamodb://"):
        prefix = location.removeprefix("dynamodb://")
        tables = {
            name: f"{prefix}-{name.replace('_', '-')}"
            for name in ("plans", "flight_sets", "flights")
        }
        return DynamoRecords(tables, retention_seconds, clock)
    if location == "memory":
        return MemoryRecords()
    raise ValueError("TAWHIRI_RECORDS must be 'memory' or start with 'dynamodb://'.")
