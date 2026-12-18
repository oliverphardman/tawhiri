from dataclasses import dataclass
from enum import Enum

from tawhiri.planning import geometry
from tawhiri.planning.parameters import Kind

_EQUALITY_TOLERANCE = 1e-6


class Shape(Enum):
    NUMBER = "number"
    RANGE = "range"
    REGION = "region"
    POINT = "point"


def _offset(kind, actual, expected):
    if kind is Kind.ANGLE:
        return geometry.wrap_degrees(actual - expected)
    return actual - expected


def _arc(actual, low, high):
    """How far round the arc from low to high the angle is, and the arc's width."""
    return (actual - low) % 360, (high - low) % 360


def _outside_range(kind, actual, bounds):
    low, high = bounds
    if kind is Kind.ANGLE:
        along, width = _arc(actual, low, high)
        return 0.0 if along <= width else min(along - width, 360 - along)
    return max(low - actual, actual - high, 0.0)


@dataclass(frozen=True)
class Comparator:
    name: str
    shape: Shape
    kinds: frozenset
    holds: object
    shortfall: object
    description: str


def _ordered(name, holds, shortfall, description):
    return Comparator(
        name, Shape.NUMBER, frozenset({Kind.LINEAR}), holds, shortfall, description
    )


def _equality(name, wanted, description):
    def holds(kind, actual, expected):
        return (abs(_offset(kind, actual, expected)) <= _EQUALITY_TOLERANCE) is wanted

    def shortfall(kind, actual, expected):
        gap = abs(_offset(kind, actual, expected))
        return gap if wanted else max(0.0, _EQUALITY_TOLERANCE - gap)

    return Comparator(
        name,
        Shape.NUMBER,
        frozenset({Kind.LINEAR, Kind.ANGLE}),
        holds,
        shortfall,
        description,
    )


def _range(name, wanted, description):
    def holds(kind, actual, bounds):
        return (_outside_range(kind, actual, bounds) == 0.0) is wanted

    def shortfall(kind, actual, bounds):
        if wanted:
            return _outside_range(kind, actual, bounds)
        low, high = bounds
        if _outside_range(kind, actual, bounds) > 0:
            return 0.0
        if kind is Kind.ANGLE:
            along, width = _arc(actual, low, high)
            return min(along, width - along)
        return min(actual - low, high - actual)

    return Comparator(
        name,
        Shape.RANGE,
        frozenset({Kind.LINEAR, Kind.ANGLE}),
        holds,
        shortfall,
        description,
    )


def _region(name, wanted, description):
    def holds(kind, actual, expected):
        region, track = expected
        return region.contains(*actual, track) is wanted

    def shortfall(kind, actual, expected):
        region, track = expected
        if region.contains(*actual, track) is wanted:
            return 0.0
        return region.edge_distance_km(*actual, track)

    return Comparator(
        name, Shape.REGION, frozenset({Kind.POSITION}), holds, shortfall, description
    )


def _direction(name, kilometres_towards, description):
    def holds(kind, actual, expected):
        return kilometres_towards(actual, _located(expected)) > 0

    def shortfall(kind, actual, expected):
        return max(0.0, -kilometres_towards(actual, _located(expected)))

    return Comparator(
        name, Shape.POINT, frozenset({Kind.POSITION}), holds, shortfall, description
    )


def _located(expected):
    reference, track = expected
    return track.locate(reference)


_COMPARATORS = (
    _ordered(
        "lt",
        lambda k, a, e: a < e,
        lambda k, a, e: max(0.0, a - e),
        "Less than.",
    ),
    _ordered(
        "lte",
        lambda k, a, e: a <= e,
        lambda k, a, e: max(0.0, a - e),
        "Less than or equal to.",
    ),
    _ordered(
        "gt",
        lambda k, a, e: a > e,
        lambda k, a, e: max(0.0, e - a),
        "Greater than.",
    ),
    _ordered(
        "gte",
        lambda k, a, e: a >= e,
        lambda k, a, e: max(0.0, e - a),
        "Greater than or equal to.",
    ),
    _equality("eq", True, "Equal to."),
    _equality("neq", False, "Not equal to."),
    _range("between", True, "Within a range, inclusive. Angles run clockwise."),
    _range("not_between", False, "Outside a range."),
    _region("inside", True, "Inside a circle or polygon."),
    _region("outside", False, "Outside a circle or polygon."),
    _direction(
        "north_of",
        lambda actual, point: geometry.north_offset_km(actual[0], point[0]),
        "Further north than a point.",
    ),
    _direction(
        "south_of",
        lambda actual, point: -geometry.north_offset_km(actual[0], point[0]),
        "Further south than a point.",
    ),
    _direction(
        "east_of",
        lambda actual, point: geometry.east_offset_km(actual[0], actual[1], point[1]),
        "Further east than a point, within half the world.",
    ),
    _direction(
        "west_of",
        lambda actual, point: -geometry.east_offset_km(actual[0], actual[1], point[1]),
        "Further west than a point, within half the world.",
    ),
)

COMPARATORS = {comparator.name: comparator for comparator in _COMPARATORS}
