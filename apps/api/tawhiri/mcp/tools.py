import functools
from typing import Annotated
from uuid import UUID

import anyio
from mcp.server.mcpserver import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import ToolAnnotations
from pydantic import Field

from tawhiri.api import lookups
from tawhiri.api import records as render
from tawhiri.api.query import ElevationQuery, PredictionQuery
from tawhiri.api.renderers import prediction_body
from tawhiri.api.schemas import DatasetResponse, ElevationResponse, PlanStatus
from tawhiri.api.schemas import PredictionResponse as PredictionBody
from tawhiri.errors import TawhiriError
from tawhiri.mcp import summaries
from tawhiri.mcp.summaries import FlightSetSummary, FlightSummary, PredictionSummary
from tawhiri.planning.plan import PlanRequest

INSTRUCTIONS = (
    "Predicts the flight paths of high altitude balloons from weather forecasts. "
    "predict_flight answers at once. To search a launch window for flights that "
    "satisfy rules, call create_plan, then get_plan until its status is complete, "
    "then get_flight_set with the flight_set_id. Results hold the launch, apex and "
    "landing points; set include_trajectory for every point."
)

_READ_ONLY = ToolAnnotations(readOnlyHint=True, openWorldHint=False)
_CREATES = ToolAnnotations(readOnlyHint=False, destructiveHint=False, openWorldHint=False)
_IncludeTrajectory = Annotated[
    bool, Field(description="Return every trajectory point, not only the milestones.")
]


def _guarded(function):
    @functools.wraps(function)
    async def run(*args, **kwargs):
        try:
            return await anyio.to_thread.run_sync(
                functools.partial(function, *args, **kwargs)
            )
        except TawhiriError as error:
            parameter = getattr(error, "parameter", None)
            raise ToolError(
                f"{parameter}: {error}" if parameter else str(error)
            ) from error

    return run


class FlightTools:
    def __init__(self, handler, jobs, saved, catalogue, elevation, clock):
        self._handler = handler
        self._jobs = jobs
        self._saved = saved
        self._catalogue = catalogue
        self._elevation = elevation
        self._clock = clock

    def register(self, server):
        for function, annotations in (
            (self.predict_flight, _CREATES),
            (self.get_flight, _READ_ONLY),
            (self.create_plan, _CREATES),
            (self.get_plan, _READ_ONLY),
            (self.get_flight_set, _READ_ONLY),
            (self.get_elevation, _READ_ONLY),
            (self.get_latest_dataset, _READ_ONLY),
        ):
            server.add_tool(
                _guarded(function),
                name=function.__name__,
                description=function.__doc__,
                annotations=annotations,
            )

    def predict_flight(
        self, query: PredictionQuery, include_trajectory: _IncludeTrajectory = False
    ) -> PredictionSummary:
        """Predict balloon flight paths from a launch position and flight profile.

        With a launch window, one flight is predicted for each launch time. The format
        and include_params fields are ignored.
        """
        body = PredictionBody.model_validate(prediction_body(self._handler.handle(query)))
        return summaries.summarise_prediction(body, include_trajectory)

    def get_flight(
        self, flight_id: UUID, include_trajectory: _IncludeTrajectory = False
    ) -> FlightSummary:
        """A flight that was predicted earlier, from its id."""
        flight = render.render_flight(self._saved.flight(str(flight_id)))
        return summaries.summarise_flight(flight, include_trajectory)

    def create_plan(self, plan: PlanRequest) -> PlanStatus:
        """Start searching a launch window for flights that satisfy rules.

        The search runs in the background. Get the plan until it is complete.
        """
        return render.render_plan(self._jobs.submit(plan))

    def get_plan(self, plan_id: UUID) -> PlanStatus:
        """A plan and how its search is going."""
        return render.render_plan(self._jobs.get(str(plan_id)))

    def get_flight_set(
        self, set_id: UUID, include_trajectory: _IncludeTrajectory = False
    ) -> FlightSetSummary:
        """The flights a plan found, or that were predicted together."""
        response = render.render_flight_set(*self._saved.flight_set(str(set_id)))
        return summaries.summarise_flight_set(response, include_trajectory)

    def get_elevation(self, query: ElevationQuery) -> ElevationResponse:
        """Ground elevation in metres at a location."""
        return lookups.elevation_at(self._elevation, query.latitude, query.longitude)

    def get_latest_dataset(self) -> DatasetResponse:
        """The latest forecasts, and the time range each one covers."""
        return lookups.latest_datasets(self._catalogue, self._clock())


def create_server(tools):
    server = MCPServer("Tawhiri", instructions=INSTRUCTIONS)
    tools.register(server)
    return server
