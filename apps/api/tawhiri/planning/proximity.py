import math
import struct
import zlib
from array import array
from dataclasses import dataclass
from functools import cache
from importlib import resources
from operator import itemgetter
from typing import Literal

from tawhiri.planning import geometry

_COORDINATES = 3
_MASK_HEADER = struct.Struct("<II")


def _unit_vector(latitude, longitude):
    phi, lam = math.radians(latitude), math.radians(longitude)
    return (
        math.cos(phi) * math.cos(lam),
        math.cos(phi) * math.sin(lam),
        math.sin(phi),
    )


def _arrange(vectors, low, high, axis):
    """Orders vectors so that each range's middle one splits it along the axis."""
    if high - low < 2:
        return
    vectors[low:high] = sorted(vectors[low:high], key=itemgetter(axis))
    middle = (low + high) // 2
    following = (axis + 1) % _COORDINATES
    _arrange(vectors, low, middle, following)
    _arrange(vectors, middle + 1, high, following)


class PointIndex:
    """The nearest of a set of points, found with a k-d tree over unit vectors.

    The tree is implicit: each range of the arrays has its middle point as the
    root, with the lower coordinates before it and the higher after.
    """

    def __init__(self, axes):
        self._axes = axes
        self._count = len(axes[0]) if axes else 0
        if not self._count:
            raise ValueError("A point index needs at least one point.")

    @classmethod
    def build(cls, points):
        vectors = [_unit_vector(*point) for point in points]
        _arrange(vectors, 0, len(vectors), 0)
        return cls(tuple(array("f", axis) for axis in zip(*vectors, strict=True)))

    @classmethod
    def decode(cls, data):
        flat = array("f")
        flat.frombytes(zlib.decompress(data))
        size = len(flat) // _COORDINATES
        return cls(tuple(flat[axis * size : (axis + 1) * size] for axis in range(3)))

    def encode(self):
        flat = array("f")
        for axis in self._axes:
            flat.extend(axis)
        return zlib.compress(flat.tobytes(), 9)

    def nearest_km(self, latitude, longitude):
        target = _unit_vector(latitude, longitude)
        best = math.inf
        pending = [(0, self._count, 0, 0.0)]
        while pending:
            low, high, axis, bound = pending.pop()
            if low >= high or bound >= best:
                continue
            middle = (low + high) // 2
            best = min(
                best,
                sum(
                    (candidate[middle] - ordinate) ** 2
                    for candidate, ordinate in zip(self._axes, target, strict=True)
                ),
            )
            gap = self._axes[axis][middle] - target[axis]
            following = (axis + 1) % _COORDINATES
            lower = (low, middle, following, bound)
            upper = (middle + 1, high, following, bound)
            near, far = (lower, upper) if gap >= 0 else (upper, lower)
            pending.append((*far[:3], gap * gap))
            pending.append(near)
        return 2 * geometry.EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(best) / 2))


class Mask:
    """A bitmap of the globe, one bit per cell, north to south and west to east."""

    def __init__(self, width, height, bits):
        if width % 8 or len(bits) != width * height // 8:
            raise ValueError("The mask does not fit its size.")
        self._width = width
        self._height = height
        self._bits = bits

    @classmethod
    def decode(cls, data):
        raw = zlib.decompress(data)
        width, height = _MASK_HEADER.unpack_from(raw)
        return cls(width, height, raw[_MASK_HEADER.size :])

    def encode(self):
        return zlib.compress(_MASK_HEADER.pack(self._width, self._height) + self._bits, 9)

    def contains(self, latitude, longitude):
        row = min(int((90 - latitude) * self._height / 180), self._height - 1)
        column = int((longitude + 180) % 360 * self._width / 360)
        index = row * self._width + column
        return bool(self._bits[index >> 3] >> (7 - (index & 7)) & 1)


@dataclass(frozen=True)
class Feature:
    """Places to measure from, and areas that count as being at them."""

    points: PointIndex
    areas: tuple[Mask, ...] = ()

    def distance_km(self, latitude, longitude):
        if any(area.contains(latitude, longitude) for area in self.areas):
            return 0.0
        return self.points.nearest_km(latitude, longitude)


@dataclass(frozen=True)
class Source:
    points: str
    attribution: str
    areas: tuple[str, ...] = ()


_OUR_AIRPORTS = "Airport locations from OurAirports, in the public domain."
_NATURAL_EARTH = "Water from Natural Earth, in the public domain."
_WIKIDATA = "Building locations from Wikidata, in the public domain."
_OPENSTREETMAP = (
    "Contains information from OpenStreetMap contributors, made available under the "
    "Open Database Licence (openstreetmap.org/copyright)."
)

SOURCES = {
    "airport": Source("airports", _OUR_AIRPORTS),
    "busy_airport": Source("busy_airports", _OUR_AIRPORTS),
    "lakes_rivers": Source("lakes_rivers", _NATURAL_EARTH, ("lakes",)),
    "water": Source("water", _NATURAL_EARTH, ("lakes", "sea")),
    "military_base": Source("military_bases", _OPENSTREETMAP),
    "tall_building": Source("tall_buildings", _WIKIDATA),
}
Target = Literal[*SOURCES]


def _read(name):
    return (resources.files(__package__) / "data" / f"{name}.bin").read_bytes()


@cache
def _feature(target):
    source = SOURCES[target]
    return Feature(
        PointIndex.decode(_read(source.points)),
        tuple(Mask.decode(_read(area)) for area in source.areas),
    )


def distance_km(target, latitude, longitude):
    return _feature(target).distance_km(latitude, longitude)


def attributions(targets):
    return list(dict.fromkeys(SOURCES[target].attribution for target in sorted(targets)))
