from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, Field

from tawhiri.api.schemas import PlanSummary, Trajectory, TrajectoryPoint


class Milestones(BaseModel):
    launch: TrajectoryPoint
    apex: TrajectoryPoint | None = Field(
        None, description="Where ascent turns to descent, or where floating begins."
    )
    landing: TrajectoryPoint


class FlightSummary(BaseModel):
    id: UUID
    commence_datetime: datetime
    milestones: Milestones | None = Field(None, description="Absent if it failed.")
    trajectory: Trajectory | None = Field(
        None, description="Every point. Only when include_trajectory is true."
    )
    error: str | None = Field(None, description="Present if it failed.")
    warnings: list[str]
    adjustment: float | None = Field(
        None,
        description="For flights found by a plan: 0 when every parameter is the "
        "middle of its range, 1 at its limits.",
    )


class PredictionSummary(BaseModel):
    flights: list[FlightSummary]
    attributions: list[str] = Field(
        description="Credit required by the licences of the data used."
    )
    flight_set_id: UUID | None = Field(
        None, description="Present when there is more than one flight."
    )


class FlightSetSummary(BaseModel):
    id: UUID
    plan_id: UUID | None = None
    datasets: dict[str, datetime]
    attributions: list[str]
    warnings: list[str]
    summary: PlanSummary | None = None
    flights: list[FlightSummary]


def summarise_flight(flight, include_trajectory):
    trajectory = flight.trajectory
    return FlightSummary(
        id=flight.id,
        commence_datetime=flight.commence_datetime,
        milestones=_milestones(trajectory) if trajectory else None,
        trajectory=trajectory if include_trajectory else None,
        error=flight.error.detail if flight.error else None,
        warnings=flight.warnings,
        adjustment=getattr(flight, "adjustment", None),
    )


def summarise_prediction(response, include_trajectory):
    output = response.output
    return PredictionSummary(
        flights=[summarise_flight(p, include_trajectory) for p in output.predictions],
        attributions=output.attributions,
        flight_set_id=output.flight_set_id,
    )


def summarise_flight_set(response, include_trajectory):
    return FlightSetSummary(
        **response.model_dump(include={"id", "plan_id", "datasets", "attributions"}),
        warnings=response.warnings,
        summary=response.summary,
        flights=[summarise_flight(f, include_trajectory) for f in response.flights],
    )


def _milestones(trajectory):
    points = trajectory.points
    apex = None if trajectory.apex is None else points[trajectory.apex]
    return Milestones(launch=points[0], apex=apex, landing=points[-1])
