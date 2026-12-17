import math
from bisect import bisect_right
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
        self._times = [sample.time for sample in self.samples]
        peak = max(sample.altitude for sample in self.samples)
        self._burst = next(
            index
            for index, sample in enumerate(self.samples)
            if sample.altitude >= peak - _PEAK_TOLERANCE
        )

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

    def stage_time(self, stage):
        return {
            "launch": self.launch,
            "burst": self.burst,
            "land": self.landing,
        }[stage].time

    def locate(self, reference):
        if isinstance(reference, str):
            sample = {
                "launch": self.launch,
                "burst": self.burst,
                "landing": self.landing,
            }[reference]
            return sample.latitude, sample.longitude
        return reference.latitude, reference.longitude

    def at(self, time):
        """The balloon at a time, held still on the ground outside the flight."""
        first, last = self.launch, self.landing
        if time < first.time:
            return _held(first, time)
        if time > last.time:
            return _held(last, time)
        after = bisect_right(self._times, time)
        if after == len(self.samples):
            return last
        before_sample, after_sample = self.samples[after - 1], self.samples[after]
        fraction = (time - before_sample.time) / (after_sample.time - before_sample.time)

        def between(a, b):
            return a + (b - a) * fraction

        longitude_change = geometry.wrap_degrees(
            after_sample.longitude - before_sample.longitude
        )
        return Sample(
            time,
            between(before_sample.latitude, after_sample.latitude),
            geometry.wrap_degrees(before_sample.longitude + longitude_change * fraction),
            between(before_sample.altitude, after_sample.altitude),
            between(before_sample.east, after_sample.east),
            between(before_sample.north, after_sample.north),
            between(before_sample.vertical, after_sample.vertical),
        )

    def between(self, start, end):
        if end < start:
            return []
        if end == start:
            return [self.at(start)]
        inside = [s for s in self.samples if start < s.time < end]
        return [self.at(start), *inside, self.at(end)]


def _held(sample, time):
    return Sample(time, sample.latitude, sample.longitude, sample.altitude, 0, 0, 0)
