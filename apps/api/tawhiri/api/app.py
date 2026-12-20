from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from typing import Annotated
from uuid import UUID

from fastapi import FastAPI, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.openapi.utils import get_openapi

from tawhiri import __version__
from tawhiri.api import caching, lookups, problems
from tawhiri.api import records as render
from tawhiri.api.handlers import PredictionHandler
from tawhiri.api.query import ElevationQuery, PredictionQuery
from tawhiri.api.renderers import RENDERERS
from tawhiri.api.request_log import RequestLogMiddleware
from tawhiri.api.schemas import (
    DatasetResponse,
    DraftRequest,
    ElevationResponse,
    FlightResponse,
    FlightSetResponse,
    PlanStatus,
    PredictionResponse,
    Problem,
    WorkRequest,
)
from tawhiri.assistant.drafter import open_drafter
from tawhiri.cache import ByteCache
from tawhiri.config import Settings
from tawhiri.elevation import ElevationDataset
from tawhiri.limits import RECORD_RETENTION_DAYS
from tawhiri.mcp.tools import FlightTools, create_server
from tawhiri.planning.jobs import PlanJobs
from tawhiri.planning.plan import PlanPatch, PlanRequest
from tawhiri.planning.service import PlanService
from tawhiri.records.dispatch import open_dispatcher
from tawhiri.records.recorder import FlightRecorder
from tawhiri.records.repository import open_records
from tawhiri.records.service import RecordService
from tawhiri.storage import open_store
from tawhiri.wind import WindCatalogue

_PREFIX = "/api/v2"
_RUN_PLAN_PATH = f"{_PREFIX}/internal/plans/run"
_PROBLEMS = {
    400: "Invalid parameters",
    404: "Not found",
    410: "Expired",
    502: "The assistant gave no usable answer",
    503: "Required data is unavailable",
}


_DESCRIPTION = (
    "High altitude balloon flight path prediction.\n\n"
    "No need to present authentication, but **please identify yourself through your "
    "User-Agent header.** Ideally it should be in the format: "
    "`<AppName>:<your website/email>`\n\n"
    "Without a proper user agent set, we may ban your IP. There are no strict rate "
    "limits, but we will ban pisstakers. If that's a problem, "
    "[consider hosting Tawhiri yourself!](https://github.com/oliverphardman/tawhiri)"
)


_MCP_PATH_ITEM = {
    "post": {
        "summary": "Model Context Protocol server",
        "description": (
            "Streamable HTTP endpoint of a stateless MCP server. Clients send "
            "JSON-RPC 2.0 messages and receive JSON-RPC responses. Tools: "
            "`predict_flight`, `get_flight`, `create_plan`, `get_plan`, "
            "`get_flight_set`, `get_elevation` and `get_latest_dataset`, taking the "
            "parameters of the matching REST endpoints."
        ),
        "operationId": "postMcp",
        "requestBody": {
            "required": True,
            "content": {"application/json": {"schema": {"type": "object"}}},
        },
        "responses": {
            "200": {
                "description": "JSON-RPC response",
                "content": {"application/json": {"schema": {"type": "object"}}},
            },
            "202": {"description": "Notification accepted"},
        },
    }
}


def _problem_responses(*statuses):
    return {
        status: {
            "description": _PROBLEMS[status],
            "content": {
                problems.MEDIA_TYPE: {"schema": {"$ref": "#/components/schemas/Problem"}}
            },
        }
        for status in statuses
    }


def create_app(
    settings=None,
    *,
    elevation=None,
    clock=lambda: datetime.now(UTC),
    records=None,
    dispatcher=None,
    drafter=None,
):
    settings = settings or Settings.from_environment()
    blobs = open_store(settings.data)
    cache = ByteCache(settings.cache_megabytes * 2**20)
    catalogue = WindCatalogue(blobs, cache)
    elevation = elevation or ElevationDataset(blobs, cache)
    max_window = timedelta(days=settings.max_window_days)
    records = records or open_records(
        settings.records, RECORD_RETENTION_DAYS * 86400, lambda: clock().timestamp()
    )
    handler = PredictionHandler(
        catalogue, elevation, max_window, clock, FlightRecorder(records, clock)
    )
    jobs = PlanJobs(
        PlanService(catalogue, elevation, max_window, clock), records, clock, max_window
    )
    jobs.dispatcher = dispatcher(jobs.run) if dispatcher else open_dispatcher(jobs.run)
    saved = RecordService(records, catalogue)
    drafter = drafter or open_drafter(settings, clock)

    mcp_app = create_server(
        FlightTools(handler, jobs, saved, catalogue, elevation, clock)
    ).streamable_http_app(
        streamable_http_path=f"{_PREFIX}/mcp",
        stateless_http=True,
        json_response=True,
        host="0.0.0.0",
    )

    @asynccontextmanager
    async def lifespan(app):
        async with mcp_app.router.lifespan_context(mcp_app):
            yield

    app = FastAPI(
        lifespan=lifespan,
        title="Tawhiri",
        version=__version__,
        description=_DESCRIPTION,
        license_info={"name": "GPL-3.0-or-later", "identifier": "GPL-3.0-or-later"},
        openapi_url=f"{_PREFIX}/openapi.json",
        docs_url=f"{_PREFIX}/docs",
        redoc_url=None,
    )
    app.add_middleware(GZipMiddleware, compresslevel=5)
    app.add_middleware(RequestLogMiddleware, skip_paths=[_RUN_PLAN_PATH])
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["GET", "HEAD", "POST"],
        allow_headers=["*"],
    )
    problems.register(app)
    app.router.routes.extend(mcp_app.routes)

    @app.get(
        f"{_PREFIX}/predictions",
        operation_id="getPredictions",
        summary="Predict flight paths",
        response_model=PredictionResponse,
        response_model_exclude_unset=True,
        responses={
            200: {
                "content": {
                    "text/csv": {"schema": {"type": "string"}},
                    "application/vnd.google-earth.kml+xml": {
                        "schema": {"type": "string"}
                    },
                }
            },
            **_problem_responses(400, 404, 503),
        },
    )
    def get_predictions(query: Annotated[PredictionQuery, Query()]):
        response = RENDERERS[query.format](handler.handle(query))
        response.headers["Cache-Control"] = (
            caching.PERMANENT if query.is_reproducible else caching.NEVER
        )
        return response

    @app.post(
        f"{_PREFIX}/plans",
        operation_id="createPlan",
        summary="Start searching for flights that satisfy rules",
        description="Searches a launch window, and the ranges given for the "
        "parameters, for flights that satisfy every rule. A rule says that when its "
        "if conditions hold, its then conditions must too. The search runs in the "
        "background: get the plan until it is complete, then get its flight set.",
        status_code=201,
        response_model=PlanStatus,
        response_model_exclude_unset=True,
        responses=_problem_responses(400),
    )
    def create_plan(plan: PlanRequest, response: Response):
        record = jobs.submit(plan)
        response.headers["Cache-Control"] = caching.NEVER
        response.headers["Location"] = f"{_PREFIX}/plans/{record.id}"
        return render.render_plan(record)

    @app.post(
        f"{_PREFIX}/plan-drafts",
        operation_id="createPlanDraft",
        summary="Draft changes to a plan request from a description",
        description="Interprets a description of a flight with a language model "
        "and returns only the plan request fields it mentions, to apply to a plan "
        "being reviewed. Nothing is started or saved.",
        response_model=PlanPatch,
        response_model_exclude_unset=True,
        response_model_exclude_none=True,
        responses=_problem_responses(400, 502, 503),
    )
    def create_plan_draft(draft: DraftRequest, response: Response):
        response.headers["Cache-Control"] = caching.NEVER
        return drafter.draft(draft.prompt)

    @app.get(
        f"{_PREFIX}/plans/{{plan_id}}",
        operation_id="getPlan",
        summary="A plan and how its search is going",
        response_model=PlanStatus,
        response_model_exclude_unset=True,
        responses=_problem_responses(400, 404),
    )
    def get_plan(plan_id: UUID, response: Response):
        response.headers["Cache-Control"] = caching.NEVER
        return render.render_plan(jobs.get(str(plan_id)))

    @app.get(
        f"{_PREFIX}/flight-sets/{{set_id}}",
        operation_id="getFlightSet",
        summary="Flights that were predicted together",
        response_model=FlightSetResponse,
        response_model_exclude_unset=True,
        responses=_problem_responses(400, 404, 410),
    )
    def get_flight_set(set_id: UUID, response: Response):
        response.headers["Cache-Control"] = caching.NEVER
        return render.render_flight_set(*saved.flight_set(str(set_id)))

    @app.get(
        f"{_PREFIX}/flights/{{flight_id}}",
        operation_id="getFlight",
        summary="A flight that was predicted",
        response_model=FlightResponse,
        response_model_exclude_unset=True,
        responses=_problem_responses(400, 404),
    )
    def get_flight(flight_id: UUID, response: Response):
        response.headers["Cache-Control"] = caching.HOURLY
        return render.render_flight(saved.flight(str(flight_id)))

    # Reached by the function invoking itself, not through the distribution.
    @app.post(_RUN_PLAN_PATH, include_in_schema=False)
    def run_plan(work: WorkRequest):
        jobs.run(work.plan_id, work.token)
        return Response(status_code=204)

    @app.get(
        f"{_PREFIX}/elevation",
        operation_id="getElevation",
        summary="Ground elevation at a location",
        response_model=ElevationResponse,
        responses=_problem_responses(400, 503),
    )
    def get_elevation(query: Annotated[ElevationQuery, Query()], response: Response):
        response.headers["Cache-Control"] = caching.HOURLY
        return lookups.elevation_at(elevation, query.latitude, query.longitude)

    @app.get(
        f"{_PREFIX}/datasets/latest",
        operation_id="getLatestDataset",
        summary="The forecasts used by default",
        response_model=DatasetResponse,
        responses=_problem_responses(503),
    )
    def get_latest_dataset(response: Response):
        response.headers["Cache-Control"] = caching.HOURLY
        return lookups.latest_datasets(catalogue, clock())

    app.openapi = lambda: _openapi(app)
    return app


def _openapi(app):
    if app.openapi_schema is None:
        schema = get_openapi(
            title=app.title,
            version=app.version,
            description=app.description,
            license_info=app.license_info,
            routes=app.routes,
        )
        schema["paths"][f"{_PREFIX}/mcp"] = _MCP_PATH_ITEM
        for path in schema["paths"].values():
            for operation in path.values():
                operation["responses"].pop("422", None)
        components = schema["components"]["schemas"]
        for name in ("HTTPValidationError", "ValidationError"):
            components.pop(name, None)
        problem_schema = Problem.model_json_schema(
            ref_template="#/components/schemas/{model}"
        )
        components.update(problem_schema.pop("$defs"))
        components["Problem"] = problem_schema
        app.openapi_schema = schema
    return app.openapi_schema
