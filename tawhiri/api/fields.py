import re
from datetime import date, time
from enum import IntEnum
from typing import Annotated

from pydantic import AwareDatetime, BeforeValidator, Field


def _matching(pattern, description):
    expression = re.compile(pattern)

    def check(value):
        if isinstance(value, str) and not expression.fullmatch(value):
            raise ValueError(f"Expected {description}.")
        return value

    return BeforeValidator(check)


_TIME_PATTERN = r"([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?Z?"

Latitude = Annotated[float, Field(ge=-90, le=90, allow_inf_nan=False)]
Longitude = Annotated[float, Field(ge=-180, lt=360, allow_inf_nan=False)]
Altitude = Annotated[float, Field(ge=-500, le=100_000, allow_inf_nan=False)]

CalendarDate = Annotated[
    date,
    Field(ge=date(1970, 1, 1), le=date(2100, 12, 31)),
    _matching(r"\d{4}-\d{2}-\d{2}", "a date formatted as YYYY-MM-DD"),
]
UtcTime = Annotated[time, _matching(_TIME_PATTERN, "a UTC time formatted as HH:MM")]
Timestamp = Annotated[
    AwareDatetime,
    _matching(
        r"\d{4}-\d{2}-\d{2}[Tt ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?([Zz]|[+-]\d{2}:\d{2})",
        "an RFC 3339 timestamp with a timezone",
    ),
]


class TimeDirection(IntEnum):
    FORWARD = 1
    REVERSE = -1
