from datetime import UTC, datetime
from typing import Annotated, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    WithJsonSchema,
    model_validator,
)

from tawhiri import limits
from tawhiri.api.fields import (
    Altitude,
    CalendarDate,
    Latitude,
    Longitude,
    UtcTime,
)
from tawhiri.errors import InvalidRequest
from tawhiri.planning.rules import Rule
from tawhiri.planning.weekdays import WEEKDAYS, Weekday
from tawhiri.prediction.profiles import FloatProfile, StandardProfile
from tawhiri.prediction.schedule import build_schedule
from tawhiri.providers import COMBINED, PROVIDER_NAMES


class Range(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    min: float = Field(allow_inf_nan=False)
    max: float = Field(allow_inf_nan=False)

    @model_validator(mode="after")
    def _ordered(self):
        if self.min > self.max:
            raise ValueError("min must not exceed max.")
        return self

    @property
    def is_fixed(self):
        return self.min == self.max

    @property
    def midpoint(self):
        return (self.min + self.max) / 2

    @property
    def span(self):
        return self.max - self.min


_ADJUSTABLE_SCHEMA = {
    "oneOf": [
        {"type": "number"},
        {
            "type": "object",
            "required": ["min", "max"],
            "properties": {"min": {"type": "number"}, "max": {"type": "number"}},
            "additionalProperties": False,
        },
    ],
    "description": "A fixed number, or {min, max} for the search to choose within.",
}


def _fixed_as_range(value):
    if isinstance(value, int | float) and not isinstance(value, bool):
        return {"min": value, "max": value}
    return value


def adjustable(low, high):
    """A value that is fixed, or a range the search may choose within."""

    def check(range_):
        if range_.min < low or range_.max > high:
            raise ValueError(f"Must be between {low:g} and {high:g}.")
        return range_

    return Annotated[
        Range,
        BeforeValidator(_fixed_as_range),
        AfterValidator(check),
        WithJsonSchema(_ADJUSTABLE_SCHEMA),
    ]


Rate = adjustable(limits.MIN_RATE, 100)
AltitudeRange = adjustable(-500, 100_000)
FloatSeconds = adjustable(limits.MIN_FLOAT_DURATION, limits.MAX_FLOAT_DURATION)


class Window(BaseModel):
    model_config = ConfigDict(extra="forbid")

    start_date: CalendarDate | None = Field(
        None, description="UTC date. Defaults to today."
    )
    end_date: CalendarDate | None = Field(None, description="Inclusive UTC date.")
    start_time: UtcTime | None = Field(None, description="UTC time of day, as HH:MM.")
    end_time: UtcTime | None = Field(
        None, description="Inclusive. Crosses midnight if earlier than the start time."
    )
    weekdays: list[Weekday] | None = Field(
        None, min_length=1, description="Only these UTC days. Defaults to every day."
    )
    interval: int = Field(
        limits.DEFAULT_COMMENCE_INTERVAL,
        ge=limits.MIN_COMMENCE_INTERVAL,
        description="Seconds between launch times.",
    )

    def launch_times(self, now, max_window):
        schedule = build_schedule(
            now,
            self.start_date,
            self.end_date,
            self.start_time,
            self.end_time,
            max_window,
        )
        times = schedule.commencements(self.interval)
        if self.weekdays is None:
            return times
        allowed = {WEEKDAYS.index(day) for day in self.weekdays}
        kept = [t for t in times if _weekday(t) in allowed]
        if not kept:
            raise InvalidRequest(
                "No launch time in the window falls on those weekdays.", "weekdays"
            )
        return kept


def _weekday(timestamp):
    return datetime.fromtimestamp(timestamp, UTC).weekday()


def _check_providers(value):
    names = value.split(",")
    if names != [COMBINED] and not set(names) <= set(PROVIDER_NAMES):
        raise ValueError(
            f"Expected '{COMBINED}', or a comma separated list of "
            f"{', '.join(PROVIDER_NAMES)}."
        )


class PlanRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    profile: Literal["standard", "float"] = "standard"
    launch_latitude: Latitude
    launch_longitude: Longitude = Field(description="-180 to 180, or 0 to 360.")
    launch_altitude: Altitude | None = Field(
        None, description="Metres. Defaults to the ground elevation."
    )
    ascent_rate: Rate
    burst_altitude: AltitudeRange | None = Field(
        None, description="Required for the standard profile."
    )
    descent_rate: Rate | None = Field(
        None, description="Sea level m/s. Required for the standard profile."
    )
    float_altitude: AltitudeRange | None = Field(
        None, description="Required for the float profile."
    )
    float_duration: FloatSeconds | None = Field(
        None, description="Seconds floating. Required for the float profile."
    )
    window: Window = Field(default_factory=Window)
    rules: list[Rule] = Field(default_factory=list, max_length=limits.MAX_RULES)
    max_results: int = Field(
        limits.DEFAULT_PLAN_RESULTS, ge=1, le=limits.MAX_PLAN_RESULTS
    )
    trajectory_prediction_interval: int = Field(
        limits.DEFAULT_TRAJECTORY_INTERVAL,
        ge=limits.MIN_TRAJECTORY_INTERVAL,
        le=limits.MAX_TRAJECTORY_INTERVAL,
        description="Seconds between trajectory points.",
    )
    dataset_providers: str = Field(
        COMBINED,
        description=f"'{COMBINED}', or a comma separated list of "
        f"{', '.join(PROVIDER_NAMES)}.",
    )

    @model_validator(mode="after")
    def _profile_parameters(self):
        required = {
            "standard": ("burst_altitude", "descent_rate"),
            "float": ("float_altitude", "float_duration"),
        }
        every = {name for names in required.values() for name in names}
        for name in sorted(every):
            given = getattr(self, name) is not None
            if name in required[self.profile] and not given:
                raise ValueError(f"{name} is required for the {self.profile} profile.")
            if name not in required[self.profile] and given:
                raise ValueError(f"{name} does not apply to the {self.profile} profile.")
        _check_providers(self.dataset_providers)
        return self

    @property
    def provider_names(self):
        return list(dict.fromkeys(self.dataset_providers.split(",")))

    @property
    def adjustable_ranges(self):
        names = (
            ("ascent_rate", "burst_altitude", "descent_rate")
            if self.profile == "standard"
            else ("ascent_rate", "float_altitude", "float_duration")
        )
        return {name: getattr(self, name) for name in names}

    def require_above_launch(self, launch_altitude):
        name = "burst_altitude" if self.profile == "standard" else "float_altitude"
        if getattr(self, name).min <= launch_altitude:
            raise InvalidRequest(
                f"Must be above the launch altitude of {launch_altitude:g} m.", name
            )

    def flight_profile(self, values, commencement):
        if self.profile == "standard":
            return StandardProfile(
                values["ascent_rate"], values["burst_altitude"], values["descent_rate"]
            )
        concluded = commencement + values["float_duration"]
        return FloatProfile(values["ascent_rate"], values["float_altitude"], concluded)


class WindowPatch(Window):
    interval: int | None = Field(
        None,
        ge=limits.MIN_COMMENCE_INTERVAL,
        description="Seconds between launch times.",
    )


class PlanPatch(BaseModel):
    """The parts of a plan request that a description mentions."""

    model_config = ConfigDict(extra="forbid")

    profile: Literal["standard", "float"] | None = None
    launch_latitude: Latitude | None = None
    launch_longitude: Longitude | None = Field(
        None, description="-180 to 180, or 0 to 360."
    )
    launch_altitude: Altitude | None = Field(None, description="Metres.")
    ascent_rate: Rate | None = None
    burst_altitude: AltitudeRange | None = None
    descent_rate: Rate | None = Field(None, description="Sea level m/s.")
    float_altitude: AltitudeRange | None = None
    float_duration: FloatSeconds | None = Field(None, description="Seconds floating.")
    window: WindowPatch | None = None
    rules: list[Rule] | None = Field(None, max_length=limits.MAX_RULES)
    trajectory_prediction_interval: int | None = Field(
        None,
        ge=limits.MIN_TRAJECTORY_INTERVAL,
        le=limits.MAX_TRAJECTORY_INTERVAL,
        description="Seconds between trajectory points.",
    )
    dataset_providers: str | None = Field(
        None,
        description=f"'{COMBINED}', or a comma separated list of "
        f"{', '.join(PROVIDER_NAMES)}.",
    )

    @model_validator(mode="after")
    def _providers(self):
        if self.dataset_providers is not None:
            _check_providers(self.dataset_providers)
        return self
