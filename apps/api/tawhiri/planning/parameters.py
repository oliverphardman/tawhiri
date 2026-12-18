import math
from dataclasses import dataclass, field
from datetime import UTC, datetime
from enum import Enum

from tawhiri.planning import geometry, proximity

_STATIONARY = 1e-6


class Kind(Enum):
    LINEAR = "linear"
    ANGLE = "angle"
    POSITION = "position"


@dataclass(frozen=True)
class Parameter:
    name: str
    kind: Kind
    unit: str
    scale: float
    measure: object
    description: str
    names: dict = field(default_factory=dict)

    def __call__(self, sample, track, qualifier):
        return self.measure(sample, track, qualifier)


def _moment(sample):
    return datetime.fromtimestamp(sample.time, UTC)


def _course(sample, track, reference):
    if sample.speed < _STATIONARY:
        return None
    return math.degrees(math.atan2(sample.east, sample.north)) % 360


def _distance(sample, track, reference):
    return geometry.distance_km(
        *track.locate(reference), sample.latitude, sample.longitude
    )


def _bearing(sample, track, reference):
    if _distance(sample, track, reference) < _STATIONARY:
        return None
    return geometry.bearing(*track.locate(reference), sample.latitude, sample.longitude)


def _time_of_day(sample, track, reference):
    moment = _moment(sample)
    return moment.hour * 60 + moment.minute + moment.second / 60


_PARAMETERS = (
    Parameter(
        "altitude",
        Kind.LINEAR,
        "m",
        1000,
        lambda s, t, r: s.altitude,
        "Metres above sea level.",
    ),
    Parameter(
        "latitude", Kind.LINEAR, "deg", 0.1, lambda s, t, r: s.latitude, "-90 to 90."
    ),
    Parameter(
        "longitude", Kind.LINEAR, "deg", 0.1, lambda s, t, r: s.longitude, "-180 to 180."
    ),
    Parameter(
        "vertical_speed",
        Kind.LINEAR,
        "m/s",
        1,
        lambda s, t, r: s.vertical,
        "Up is positive.",
    ),
    Parameter(
        "ascent_rate",
        Kind.LINEAR,
        "m/s",
        1,
        lambda s, t, r: max(s.vertical, 0.0),
        "Speed upwards, zero when not rising.",
    ),
    Parameter(
        "descent_rate",
        Kind.LINEAR,
        "m/s",
        1,
        lambda s, t, r: max(-s.vertical, 0.0),
        "Speed downwards, zero when not falling.",
    ),
    Parameter(
        "ground_speed",
        Kind.LINEAR,
        "m/s",
        1,
        lambda s, t, r: s.speed,
        "Horizontal speed.",
    ),
    Parameter(
        "east_velocity",
        Kind.LINEAR,
        "m/s",
        1,
        lambda s, t, r: s.east,
        "East is positive.",
    ),
    Parameter(
        "north_velocity",
        Kind.LINEAR,
        "m/s",
        1,
        lambda s, t, r: s.north,
        "North is positive.",
    ),
    Parameter(
        "course",
        Kind.ANGLE,
        "deg",
        10,
        _course,
        "Direction of travel, 0 to 360 from north.",
    ),
    Parameter(
        "distance",
        Kind.LINEAR,
        "km",
        10,
        _distance,
        "Distance from the reference, the launch point by default.",
    ),
    Parameter(
        "bearing",
        Kind.ANGLE,
        "deg",
        10,
        _bearing,
        "Direction from the reference, the launch point by default, 0 to 360.",
    ),
    Parameter(
        "proximity",
        Kind.LINEAR,
        "km",
        10,
        lambda s, t, target: proximity.distance_km(target, s.latitude, s.longitude),
        "Distance to the nearest of the target, zero when at it. Needs a target.",
    ),
    Parameter(
        "position",
        Kind.POSITION,
        "",
        1,
        lambda s, t, r: (s.latitude, s.longitude),
        "Where the balloon is. Use with inside or outside and a circle or polygon.",
    ),
    Parameter(
        "time_of_day", Kind.LINEAR, "min", 60, _time_of_day, "Minutes after 00:00 UTC."
    ),
    Parameter(
        "weekday",
        Kind.LINEAR,
        "",
        1,
        lambda s, t, r: _moment(s).weekday(),
        "UTC day, 0 for Monday to 6 for Sunday.",
    ),
    Parameter(
        "stage",
        Kind.LINEAR,
        "",
        1,
        lambda s, t, r: t.stage_of(s),
        "Ascent, float or descent, in that order. A float is a stretch at the "
        "highest altitude, and descent starts at burst when there is none.",
        {"ascent": 0, "float": 1, "descent": 2},
    ),
    Parameter(
        "elapsed_time",
        Kind.LINEAR,
        "s",
        600,
        lambda s, t, r: s.time - t.launch.time,
        "Seconds since launch.",
    ),
    Parameter(
        "flight_duration",
        Kind.LINEAR,
        "s",
        600,
        lambda s, t, r: t.duration,
        "Seconds from launch to landing.",
    ),
    Parameter(
        "peak_altitude",
        Kind.LINEAR,
        "m",
        1000,
        lambda s, t, r: t.peak_altitude,
        "The highest altitude of the flight.",
    ),
    Parameter(
        "path_length",
        Kind.LINEAR,
        "km",
        10,
        lambda s, t, r: t.path_length_km,
        "Distance flown along the path.",
    ),
)

PARAMETERS = {parameter.name: parameter for parameter in _PARAMETERS}
