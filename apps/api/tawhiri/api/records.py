from datetime import UTC, datetime

from tawhiri.api.schemas import (
    FlightResponse,
    FlightSetResponse,
    PlanRuleResult,
    PlanStatus,
    SetFlight,
)
from tawhiri.planning.plan import PlanRequest
from tawhiri.records.models import COMPLETE
from tawhiri.timestamps import format_timestamp

_FAILED_TITLE = "Prediction failed"


def _trajectory(flight):
    if flight.trajectory is None:
        return None
    return {
        "apex": flight.trajectory["apex"],
        "points": [
            {
                "datetime": format_timestamp(time),
                "latitude": latitude,
                "longitude": longitude,
                "altitude": altitude,
            }
            for time, latitude, longitude, altitude in flight.trajectory["points"]
        ],
    }


def _present(fields):
    return {name: value for name, value in fields.items() if value is not None}


def _fields(flight):
    return _present(
        {
            "id": flight.id,
            "profile": flight.profile,
            "commence_datetime": format_timestamp(flight.commencement),
            "parameters": flight.parameters,
            "datasets": flight.datasets,
            "attributions": flight.attributions,
            "warnings": flight.warnings,
            "trajectory": _trajectory(flight),
            "error": {"title": _FAILED_TITLE, "detail": flight.error}
            if flight.error
            else None,
        }
    )


def render_flight(flight):
    return FlightResponse(**_fields(flight))


def render_flight_set(record, members):
    return FlightSetResponse(
        **_present(
            {
                "id": record.id,
                "plan_id": record.plan_id,
                "datasets": record.datasets,
                "attributions": record.attributions,
                "warnings": record.warnings,
                "summary": record.summary,
            }
        ),
        flights=[_set_flight(member, flight) for member, flight in members],
    )


def _set_flight(member, flight):
    rules = member.rules
    return SetFlight(
        **_fields(flight),
        **_present(
            {
                "adjustment": member.adjustment,
                "rules": None
                if rules is None
                else [PlanRuleResult(applied=applied) for applied in rules],
            }
        ),
    )


def render_plan(plan):
    return PlanStatus(
        **_present(
            {
                "id": plan.id,
                "status": plan.status,
                "created": datetime.fromtimestamp(plan.created, UTC),
                "request": PlanRequest.model_validate(plan.request),
                "flight_set_id": plan.flight_set_id if plan.status == COMPLETE else None,
                "error": plan.error,
            }
        )
    )
