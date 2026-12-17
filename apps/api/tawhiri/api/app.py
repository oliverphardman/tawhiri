from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import FastAPI, Query, Response
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.openapi.utils import get_openapi

from tawhiri import __version__
from tawhiri.api import caching, problems
from tawhiri.api.handlers import PredictionHandler
from tawhiri.api.query import ElevationQuery, PredictionQuery
from tawhiri.api.renderers import RENDERERS, render_plan
from tawhiri.api.schemas import (
    DatasetResponse,
    ElevationResponse,
    ForecastDataset,
    PlanResponse,
    PredictionResponse,
    Problem,
)
from tawhiri.cache import ByteCache
from tawhiri.config import Settings
from tawhiri.elevation import ElevationDataset
from tawhiri.planning.plan import PlanRequest
from tawhiri.planning.service import PlanService
from tawhiri.providers import COMBINED
from tawhiri.storage import open_store
from tawhiri.timestamps import format_datetime, format_timestamp
from tawhiri.wind import WindCatalogue

_PREFIX = "/api/v2"
_PROBLEMS = {
    400: "Invalid parameters",
    404: "Dataset not found",
    503: "Required data is unavailable",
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


def create_app(settings=None, *, elevation=None, clock=lambda: datetime.now(UTC)):
    settings = settings or Settings.from_environment()
    blobs = open_store(settings.data)
    cache = ByteCache(settings.cache_megabytes * 2**20)
    catalogue = WindCatalogue(blobs, cache)
    elevation = elevation or ElevationDataset(blobs, cache)
    handler = PredictionHandler(
        catalogue,
        elevation,
        timedelta(days=settings.max_window_days),
        clock,
    )
    planner = PlanService(
        catalogue, elevation, timedelta(days=settings.max_window_days), clock
    )

    app = FastAPI(
        title="Tawhiri",
        version=__version__,
        description="High altitude balloon flight path prediction. No authentication "
        "is required.",
        license_info={"name": "GPL-3.0-or-later", "identifier": "GPL-3.0-or-later"},
        openapi_url=f"{_PREFIX}/openapi.json",
        docs_url=f"{_PREFIX}/docs",
        redoc_url=None,
    )
    app.add_middleware(GZipMiddleware, compresslevel=5)
    problems.register(app)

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
        f"{_PREFIX}/plans/search",
        operation_id="searchPlans",
        summary="Find flights that satisfy rules",
        description="Searches a launch window, and the ranges given for the "
        "parameters, for flights that satisfy every rule. A rule says that when its "
        "if conditions hold, its then conditions must too.",
        response_model=PlanResponse,
        responses=_problem_responses(400, 404, 503),
    )
    def search_plans(plan: PlanRequest, response: Response):
        response.headers["Cache-Control"] = caching.NEVER
        return render_plan(planner.search(plan))

    @app.get(
        f"{_PREFIX}/elevation",
        operation_id="getElevation",
        summary="Ground elevation at a location",
        response_model=ElevationResponse,
        responses=_problem_responses(400, 503),
    )
    def get_elevation(query: Annotated[ElevationQuery, Query()], response: Response):
        response.headers["Cache-Control"] = caching.HOURLY
        return ElevationResponse(
            latitude=query.latitude,
            longitude=query.longitude,
            altitude=elevation.get(query.latitude, query.longitude % 360),
        )

    @app.get(
        f"{_PREFIX}/datasets/latest",
        operation_id="getLatestDataset",
        summary="The forecasts used by default",
        response_model=DatasetResponse,
        responses=_problem_responses(503),
    )
    def get_latest_dataset(response: Response):
        response.headers["Cache-Control"] = caching.HOURLY
        selection = catalogue.select([COMBINED])
        now = clock()
        return DatasetResponse(
            datasets=[
                ForecastDataset(
                    provider=source.provider.name,
                    dataset=format_datetime(source.latest.run_time),
                    version=source.version,
                    forecast_start=format_timestamp(source.start),
                    forecast_end=format_timestamp(source.end),
                    stale=source.is_stale(now),
                )
                for source in selection.sources
            ]
        )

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
