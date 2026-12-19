from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from tawhiri import limits
from tawhiri.planning.plan import PlanRequest


class TrajectoryPoint(BaseModel):
    datetime: datetime
    latitude: float
    longitude: float = Field(description="-180 to 180")
    altitude: float = Field(description="Metres above sea level")


class Trajectory(BaseModel):
    apex: int | None = Field(
        description="Index of the point where ascent turns to descent, or null."
    )
    points: list[TrajectoryPoint]


class PredictionError(BaseModel):
    title: str
    detail: str


class PredictionEntry(BaseModel):
    id: UUID = Field(description="Identifies this flight, from this forecast, for good.")
    commence_datetime: datetime
    trajectory: Trajectory | None = Field(None, description="Absent if it failed.")
    error: PredictionError | None = Field(None, description="Present if it failed.")
    warnings: list[str]


class Output(BaseModel):
    predictions: list[PredictionEntry]
    attributions: list[str] = Field(
        description="Credit required by the licences of the data used."
    )
    flight_set_id: UUID | None = Field(
        None, description="Present when there is more than one flight."
    )


class PredictionResponse(BaseModel):
    params: dict[str, str | int | float | bool | dict[str, str]] | None = Field(
        None, description="Present when include_params is true."
    )
    output: Output


class DraftRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    prompt: str = Field(
        min_length=1,
        max_length=limits.MAX_DRAFT_PROMPT,
        description="The flight to plan, in the user's own words.",
    )


class PlanRuleResult(BaseModel):
    applied: bool = Field(description="Whether the rule's if conditions held.")


class FlightResponse(BaseModel):
    id: UUID = Field(description="Identifies this flight, from this forecast, for good.")
    profile: Literal["standard", "float", "reverse"]
    commence_datetime: datetime
    parameters: dict[str, float] = Field(
        description="The launch position and flight parameters the flight was "
        "predicted with. Durations are in seconds."
    )
    datasets: dict[str, datetime] = Field(description="Run time of each forecast used.")
    attributions: list[str]
    warnings: list[str]
    trajectory: Trajectory | None = Field(None, description="Absent if it failed.")
    error: PredictionError | None = Field(None, description="Present if it failed.")


class SetFlight(FlightResponse):
    adjustment: float | None = Field(
        None,
        description="For flights found by a plan: 0 when every parameter is the "
        "middle of its range, 1 at its limits.",
    )
    rules: list[PlanRuleResult] | None = Field(
        None, description="For flights found by a plan: one entry for each rule."
    )


class PlanSummary(BaseModel):
    launch_times: int = Field(description="Launch times in the window.")
    skipped: int = Field(description="Launch times outside the forecast.")
    evaluations: int = Field(description="Flights predicted during the search.")
    matched: int = Field(description="Launch times with a flight satisfying the rules.")


class FlightSetResponse(BaseModel):
    id: UUID
    plan_id: UUID | None = None
    datasets: dict[str, datetime] = Field(description="Run time of each forecast used.")
    attributions: list[str]
    warnings: list[str]
    summary: PlanSummary | None = Field(
        None, description="Present for the flights found by a plan."
    )
    flights: list[SetFlight] = Field(
        description="Needing the least adjustment first, for a plan. Otherwise in "
        "launch order."
    )


class PlanStatus(BaseModel):
    id: UUID
    status: Literal["pending", "running", "complete", "failed"]
    created: datetime
    request: PlanRequest
    flight_set_id: UUID | None = Field(
        None, description="Present when complete. Expires with the forecast used."
    )
    error: str | None = Field(None, description="Present when failed.")


class ElevationResponse(BaseModel):
    latitude: float
    longitude: float
    altitude: float


class ForecastDataset(BaseModel):
    provider: str
    dataset: datetime = Field(description="Run time of the latest forecast.")
    version: str = Field(description="Give this in dataset_versions to reuse the data.")
    forecast_start: datetime
    forecast_end: datetime
    stale: bool


class DatasetResponse(BaseModel):
    datasets: list[ForecastDataset]


class ParameterError(BaseModel):
    parameter: str
    message: str


class Problem(BaseModel):
    type: str = "about:blank"
    title: str
    status: int
    detail: str
    errors: list[ParameterError] | None = None


class WorkRequest(BaseModel):
    plan_id: str
    token: str
