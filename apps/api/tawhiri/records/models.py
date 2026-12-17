from dataclasses import asdict, dataclass, field, replace

PENDING = "pending"
RUNNING = "running"
COMPLETE = "complete"
FAILED = "failed"


@dataclass(frozen=True)
class FlightRecord:
    id: str
    profile: str
    commencement: float
    parameters: dict
    datasets: dict
    attributions: list
    warnings: list
    trajectory: dict | None = None
    error: str | None = None

    def to_dict(self):
        return asdict(self)

    @classmethod
    def from_dict(cls, data):
        return cls(**data)


@dataclass(frozen=True)
class SetMember:
    flight_id: str
    adjustment: float | None = None
    rules: list | None = None


@dataclass(frozen=True)
class FlightSetRecord:
    id: str
    datasets: dict
    members: list
    created: float
    attributions: list = field(default_factory=list)
    warnings: list = field(default_factory=list)
    plan_id: str | None = None
    summary: dict | None = None

    def to_dict(self):
        return asdict(self)

    @classmethod
    def from_dict(cls, data):
        members = [SetMember(**member) for member in data["members"]]
        return cls(**{**data, "members": members})


@dataclass(frozen=True)
class PlanRecord:
    id: str
    request: dict
    token_hash: str
    created: float
    status: str = PENDING
    updated: float = 0.0
    flight_set_id: str | None = None
    error: str | None = None

    def with_status(self, status, now, **changes):
        return replace(self, status=status, updated=now, **changes)

    def to_dict(self):
        return asdict(self)

    @classmethod
    def from_dict(cls, data):
        return cls(**data)
