import logging

from tawhiri import limits
from tawhiri.errors import RecordNotFound, TawhiriError
from tawhiri.planning.plan import PlanRequest
from tawhiri.records import identifiers
from tawhiri.records.flights import build_flight
from tawhiri.records.models import (
    COMPLETE,
    FAILED,
    PENDING,
    RUNNING,
    FlightSetRecord,
    PlanRecord,
    SetMember,
)

logger = logging.getLogger(__name__)

UNFINISHED_MESSAGE = "The search stopped before it finished. Try it again."
FAILED_MESSAGE = "The search could not be completed."


class PlanJobs:
    def __init__(self, planner, repository, clock, max_window):
        self._planner = planner
        self._repository = repository
        self._clock = clock
        self._max_window = max_window
        self.dispatcher = None

    def submit(self, request):
        now = self._clock()
        self._planner.validate(request)
        token = identifiers.new_token()
        plan = PlanRecord(
            id=identifiers.new_plan_id(),
            request=request.model_dump(mode="json", by_alias=True, exclude_none=True),
            token_hash=identifiers.hash_token(token),
            created=now.timestamp(),
            updated=now.timestamp(),
        )
        self._repository.save_plan(plan)
        try:
            self.dispatcher.dispatch(plan.id, token)
        except Exception:
            logger.exception("Cannot start plan %s", plan.id)
            plan = plan.with_status(FAILED, now.timestamp(), error=FAILED_MESSAGE)
            self._repository.save_plan(plan)
        return plan

    def get(self, plan_id):
        plan = self._repository.plan(plan_id)
        if plan is None:
            raise RecordNotFound("No such plan exists, or it has expired.")
        unfinished = plan.status in (PENDING, RUNNING)
        waited = self._clock().timestamp() - plan.updated
        if unfinished and waited > limits.PLAN_UNFINISHED_SECONDS:
            return plan.with_status(FAILED, plan.updated, error=UNFINISHED_MESSAGE)
        return plan

    def run(self, plan_id, token):
        plan = self._repository.plan(plan_id)
        if (
            plan is None
            or plan.status != PENDING
            or not identifiers.token_matches(token, plan.token_hash)
        ):
            return
        self._repository.save_plan(plan.with_status(RUNNING, self._now()))
        try:
            result = self._planner.search(PlanRequest.model_validate(plan.request))
            set_id = self._keep(plan, result)
            finished = plan.with_status(COMPLETE, self._now(), flight_set_id=set_id)
        except TawhiriError as error:
            finished = plan.with_status(FAILED, self._now(), error=str(error))
        except Exception:
            logger.exception("Plan %s failed", plan_id)
            finished = plan.with_status(FAILED, self._now(), error=FAILED_MESSAGE)
        self._repository.save_plan(finished)

    def _now(self):
        return self._clock().timestamp()

    def _keep(self, plan, result):
        request = plan.request
        flights = []
        members = []
        for planned in result.flights:
            evaluation = planned.evaluation
            parameters = {
                "launch_latitude": request["launch_latitude"],
                "launch_longitude": request["launch_longitude"],
                "launch_altitude": result.altitude,
                "trajectory_prediction_interval": request.get(
                    "trajectory_prediction_interval", limits.DEFAULT_TRAJECTORY_INTERVAL
                ),
                **evaluation.values,
            }
            flight = build_flight(
                request.get("profile", "standard"),
                parameters,
                result.forecast,
                evaluation.prediction,
            )
            flights.append(flight)
            members.append(
                SetMember(
                    flight.id,
                    planned.adjustment,
                    [outcome.applied for outcome in evaluation.outcomes],
                )
            )
        set_id = identifiers.plan_flight_set_id(plan.id)
        self._repository.save_flights(flights)
        self._repository.save_flight_set(
            FlightSetRecord(
                id=set_id,
                plan_id=plan.id,
                datasets=result.datasets,
                members=members,
                created=self._now(),
                attributions=result.attributions,
                warnings=result.warnings,
                summary={
                    "launch_times": result.launch_times,
                    "skipped": result.skipped,
                    "evaluations": result.evaluations,
                    "matched": result.matched,
                },
            )
        )
        return set_id
