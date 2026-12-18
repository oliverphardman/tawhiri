import math
from dataclasses import dataclass

from tawhiri.planning import geometry

_PEAK_TOLERANCE = 1e-6


@dataclass(frozen=True)
class Sample:
    time: float
    latitude: float
    longitude: float
    altitude: float
    east: float
    north: float
    vertical: float

    @property
    def speed(self):
        return math.hypot(self.east, self.north)


def _with_velocities(points):
    count = len(points)
    samples = []
    for index, point in enumerate(points):
        before = points[max(index - 1, 0)]
        after = points[min(index + 1, count - 1)]
        elapsed = after.time - before.time
        if elapsed <= 0:
            east = north = vertical = 0.0
        else:
            north = (
                math.radians(after.latitude - before.latitude)
                * geometry.EARTH_RADIUS_M
                / elapsed
            )
            east = (
                math.radians(geometry.wrap_degrees(after.longitude - before.longitude))
                * math.cos(math.radians(point.latitude))
                * geometry.EARTH_RADIUS_M
                / elapsed
            )
            vertical = (after.altitude - before.altitude) / elapsed
        samples.append(
            Sample(
                point.time,
                point.latitude,
                point.longitude,
                point.altitude,
                east,
                north,
                vertical,
            )
        )
    return samples


class FlightTrack:
    """A flight's trajectory, with the velocity at each point."""

    def __init__(self, points):
        self.samples = _with_velocities(points)
        peak = max(sample.altitude for sample in self.samples)
        at_peak = [
            index
            for index, sample in enumerate(self.samples)
            if sample.altitude >= peak - _PEAK_TOLERANCE
        ]
        self._burst, self._peak_end = at_peak[0], at_peak[-1]

    @property
    def launch(self):
        return self.samples[0]

    @property
    def burst(self):
        return self.samples[self._burst]

    @property
    def landing(self):
        return self.samples[-1]

    @property
    def duration(self):
        return self.landing.time - self.launch.time

    @property
    def peak_altitude(self):
        return self.burst.altitude

    @property
    def path_length_km(self):
        return sum(
            geometry.distance_km(a.latitude, a.longitude, b.latitude, b.longitude)
            for a, b in zip(self.samples, self.samples[1:], strict=False)
        )

    def stage_of(self, sample):
        """0 for ascent, 1 for float and 2 for descent."""
        if sample.time < self.burst.time:
            return 0
        if (
            sample.time > self.samples[self._peak_end].time
            or self._peak_end == self._burst
        ):
            return 2
        return 1

    def locate(self, reference):
        if isinstance(reference, str):
            sample = {
                "launch": self.launch,
                "burst": self.burst,
                "landing": self.landing,
            }[reference]
            return sample.latitude, sample.longitude
        return reference.latitude, reference.longitude
