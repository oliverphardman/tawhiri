from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from tawhiri import limits
from tawhiri.api.fields import (
    Altitude,
    CalendarDate,
    Latitude,
    Longitude,
    TimeDirection,
    Timestamp,
    UtcTime,
)
from tawhiri.errors import InvalidRequest
from tawhiri.prediction.profiles import FloatProfile, ReverseProfile, StandardProfile
from tawhiri.providers import COMBINED, PROVIDER_NAMES

_PROFILE_PARAMETERS = (
    "burst_altitude",
    "descent_rate",
    "float_altitude",
    "conclude_datetime",
)


class ElevationQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")

    latitude: Latitude
    longitude: Longitude


class PredictionQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")

    profile: Literal["standard", "float"] = "standard"
    time_direction: TimeDirection = Field(
        TimeDirection.FORWARD,
        description="-1 traces an ascending flight backwards from an observed "
        "position to the ground. Only for the standard profile.",
    )
    launch_latitude: Latitude
    launch_longitude: Longitude = Field(description="-180 to 180, or 0 to 360.")
    launch_altitude: Altitude | None = Field(
        None,
        description="Metres above sea level. Defaults to the ground elevation. "
        "Required when time_direction is -1.",
    )
    ascent_rate: float = Field(
        ge=limits.MIN_RATE, le=100, allow_inf_nan=False, description="m/s"
    )
    burst_altitude: Altitude | None = Field(
        None, description="Required for a forward standard prediction."
    )
    descent_rate: float | None = Field(
        None,
        ge=limits.MIN_RATE,
        le=100,
        allow_inf_nan=False,
        description="Sea level descent rate in m/s. Required for a forward standard "
        "prediction.",
    )
    float_altitude: Altitude | None = Field(
        None, description="Required for the float profile."
    )
    conclude_datetime: Timestamp | None = Field(
        None,
        description="When the float profile ends, within the data window. Required for "
        "that profile.",
    )
    commence_window_start_date: CalendarDate | None = Field(
        None,
        description="UTC date. Defaults to today. No requested time may be in the past "
        "or beyond the server's data window, 14 days from now by default.",
    )
    commence_window_end_date: CalendarDate | None = Field(
        None, description="Inclusive UTC date."
    )
    commence_window_start_time: UtcTime | None = Field(
        None,
        description="UTC time as HH:MM, not in the past. Without it, predictions "
        "commence from now if the start date is today, otherwise from 00:00.",
    )
    commence_window_end_time: UtcTime | None = Field(
        None,
        description="UTC time as HH:MM, inclusive. The window repeats daily and "
        "crosses midnight if earlier than the start time.",
    )
    commence_interval: int = Field(
        limits.DEFAULT_COMMENCE_INTERVAL,
        ge=limits.MIN_COMMENCE_INTERVAL,
        description="Seconds between commencements within a window.",
    )
    trajectory_prediction_interval: int = Field(
        limits.DEFAULT_TRAJECTORY_INTERVAL,
        ge=limits.MIN_TRAJECTORY_INTERVAL,
        le=limits.MAX_TRAJECTORY_INTERVAL,
        description="Seconds between trajectory points.",
    )
    dataset: Timestamp | None = Field(
        None,
        description="Forecast run time. Providers without that run are not used. "
        "Defaults to the latest.",
    )
    dataset_providers: str = Field(
        COMBINED,
        description=f"'{COMBINED}', or a comma separated list of "
        f"{', '.join(PROVIDER_NAMES)}.",
    )
    include_params: bool = False
    format: Literal["json", "csv", "kml"] = "json"

    @field_validator("dataset_providers")
    @classmethod
    def _known_providers(cls, value):
        names = value.split(",")
        if names != [COMBINED] and not set(names) <= set(PROVIDER_NAMES):
            raise ValueError(
                f"Expected '{COMBINED}', or a comma separated list of "
                f"{', '.join(PROVIDER_NAMES)}."
            )
        return ",".join(dict.fromkeys(names))

    @property
    def provider_names(self):
        return self.dataset_providers.split(",")

    @property
    def explicit_commence_interval(self):
        if "commence_interval" in self.model_fields_set:
            return self.commence_interval
        return None

    def flight_profile(self, launch_altitude):
        if self.time_direction is TimeDirection.REVERSE:
            if self.profile != "standard":
                raise InvalidRequest(
                    "Reverse predictions are only available for the standard profile.",
                    "time_direction",
                )
            self._expect_profile_parameters()
            return ReverseProfile(self.ascent_rate)
        if self.profile == "standard":
            self._expect_profile_parameters("burst_altitude", "descent_rate")
            self._expect_above_launch("burst_altitude", launch_altitude)
            return StandardProfile(
                self.ascent_rate, self.burst_altitude, self.descent_rate
            )
        self._expect_profile_parameters("float_altitude", "conclude_datetime")
        self._expect_above_launch("float_altitude", launch_altitude)
        return FloatProfile(
            self.ascent_rate, self.float_altitude, self.conclude_datetime.timestamp()
        )

    def _expect_profile_parameters(self, *required):
        for name in _PROFILE_PARAMETERS:
            given = getattr(self, name) is not None
            if name in required and not given:
                raise InvalidRequest("Required for this prediction.", name)
            if name not in required and given:
                raise InvalidRequest("Does not apply to this prediction.", name)

    def _expect_above_launch(self, name, launch_altitude):
        if getattr(self, name) <= launch_altitude:
            raise InvalidRequest(
                f"Must be above the launch altitude of {launch_altitude:g} m.", name
            )
