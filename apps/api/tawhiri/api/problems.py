from http import HTTPStatus

from fastapi import Response
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException

from tawhiri.api.schemas import ParameterError, Problem
from tawhiri.errors import (
    AssistantFailed,
    AssistantUnavailable,
    ElevationUnavailable,
    ForecastNotFound,
    ForecastUnavailable,
    InvalidRequest,
    RecordExpired,
    RecordNotFound,
    TawhiriError,
)

MEDIA_TYPE = "application/problem+json"

_STATUSES = {
    InvalidRequest: HTTPStatus.BAD_REQUEST,
    ForecastNotFound: HTTPStatus.NOT_FOUND,
    ForecastUnavailable: HTTPStatus.SERVICE_UNAVAILABLE,
    RecordNotFound: HTTPStatus.NOT_FOUND,
    RecordExpired: HTTPStatus.GONE,
    ElevationUnavailable: HTTPStatus.SERVICE_UNAVAILABLE,
    AssistantUnavailable: HTTPStatus.SERVICE_UNAVAILABLE,
    AssistantFailed: HTTPStatus.BAD_GATEWAY,
}


def problem(status, detail, errors=None, headers=None):
    status = HTTPStatus(status)
    body = Problem(title=status.phrase, status=status, detail=detail, errors=errors)
    return Response(
        body.model_dump_json(exclude_none=True),
        status_code=status,
        media_type=MEDIA_TYPE,
        headers=headers,
    )


def _domain_error(request, error):
    errors = None
    if parameter := getattr(error, "parameter", None):
        errors = [ParameterError(parameter=parameter, message=str(error))]
    return problem(_STATUSES[type(error)], str(error), errors)


def _validation_error(request, error):
    errors = [
        ParameterError(
            parameter=".".join(map(str, item["loc"][1:])) or str(item["loc"][-1]),
            message="Unknown parameter."
            if item["type"] == "extra_forbidden"
            else item["msg"],
        )
        for item in error.errors()
    ]
    return problem(HTTPStatus.BAD_REQUEST, "One or more parameters are invalid.", errors)


def _http_error(request, error):
    return problem(error.status_code, error.detail, headers=error.headers)


def _unexpected_error(request, error):
    return problem(HTTPStatus.INTERNAL_SERVER_ERROR, "An unexpected error occurred.")


def register(app):
    app.add_exception_handler(TawhiriError, _domain_error)
    app.add_exception_handler(RequestValidationError, _validation_error)
    app.add_exception_handler(HTTPException, _http_error)
    app.add_exception_handler(Exception, _unexpected_error)
