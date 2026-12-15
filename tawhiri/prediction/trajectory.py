import math
from typing import NamedTuple


class Point(NamedTuple):
    time: float
    latitude: float
    longitude: float
    altitude: float


_TIME_TOLERANCE = 1e-3


def resample(leg, interval):
    start, end = leg[0][0], leg[-1][0]
    direction = math.copysign(1.0, end - start)
    duration = abs(end - start)
    resampled = [Point(*leg[0])]
    segment = 0
    elapsed = interval
    while elapsed < duration - _TIME_TOLERANCE:
        t = start + direction * elapsed
        while (leg[segment + 1][0] - t) * direction < 0:
            segment += 1
        resampled.append(_interpolate(leg[segment], leg[segment + 1], t))
        elapsed += interval
    resampled.append(Point(*leg[-1]))
    return resampled


def _interpolate(before, after, t):
    t1, lat1, lng1, alt1 = before
    t2, lat2, lng2, alt2 = after
    fraction = (t - t1) / (t2 - t1)
    longitude_change = (lng2 - lng1 + 180.0) % 360.0 - 180.0
    return Point(
        t,
        lat1 + fraction * (lat2 - lat1),
        (lng1 + fraction * longitude_change) % 360.0,
        alt1 + fraction * (alt2 - alt1),
    )


def join_stages(stages):
    points = list(stages[0])
    for stage in stages[1:]:
        points.extend(stage[1:])
    return points


def signed_longitude(point):
    t, latitude, longitude, altitude = point
    return Point(t, latitude, (longitude + 180.0) % 360.0 - 180.0, altitude)
