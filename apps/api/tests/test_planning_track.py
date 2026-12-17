import pytest

from tawhiri.planning.regions import Point
from tawhiri.planning.track import FlightTrack
from tawhiri.prediction.trajectory import Point as TrajectoryPoint

START = 1_767_225_600.0


def flight(*points):
    return FlightTrack([TrajectoryPoint(START + t, *rest) for t, *rest in points])


@pytest.fixture
def track():
    return flight(
        (0, 50.0, 0.0, 100.0),
        (600, 50.0, 0.1, 3100.0),
        (1200, 50.0, 0.2, 6100.0),
        (1800, 50.0, 0.3, 3100.0),
        (2400, 50.0, 0.4, 100.0),
    )


def test_stages_are_the_first_peak_and_last_points(track):
    assert track.launch.time == START
    assert track.burst.time == START + 1200
    assert track.landing.time == START + 2400
    assert track.peak_altitude == 6100
    assert track.duration == 2400


def test_the_first_point_of_a_float_is_the_burst():
    held = flight((0, 50, 0, 100), (600, 50, 0, 1100), (1200, 50, 0, 1100))
    assert held.burst.time == START + 600


def test_velocities_come_from_neighbouring_points(track):
    middle = track.samples[1]
    assert middle.east == pytest.approx(11.91, rel=0.01)
    assert middle.north == pytest.approx(0, abs=1e-9)
    assert middle.vertical == pytest.approx(5.0)
    assert track.samples[3].vertical == pytest.approx(-5.0)


def test_at_interpolates_between_points(track):
    sample = track.at(START + 300)
    assert sample.longitude == pytest.approx(0.05)
    assert sample.altitude == pytest.approx(1600)


def test_at_holds_still_outside_the_flight(track):
    before = track.at(START - 100)
    after = track.at(START + 9999)
    assert (before.altitude, before.speed, before.time) == (100, 0, START - 100)
    assert (after.longitude, after.speed) == (0.4, 0)


def test_between_includes_the_ends_and_the_points_inside(track):
    times = [s.time - START for s in track.between(START + 300, START + 1500)]
    assert times == [300, 600, 1200, 1500]


def test_between_a_reversed_span_is_empty(track):
    assert track.between(START + 10, START) == []


def test_between_equal_times_is_one_sample(track):
    assert len(track.between(START + 10, START + 10)) == 1


def test_locate_resolves_references(track):
    assert track.locate("launch") == (50.0, 0.0)
    assert track.locate("burst") == (50.0, 0.2)
    assert track.locate("landing") == (50.0, 0.4)
    assert track.locate(Point(latitude=1, longitude=2)) == (1, 2)


def test_path_length_sums_the_legs(track):
    assert track.path_length_km == pytest.approx(0.4 * 71.5, rel=0.01)


def test_longitude_is_continuous_across_the_antimeridian():
    track = flight((0, 0, 179.9, 0), (600, 0, -179.9, 1000))
    assert abs(track.at(START + 300).longitude) == pytest.approx(180, abs=1e-6)
    assert track.samples[0].east > 0


def test_at_the_ends_of_the_flight_it_is_still_moving(track):
    assert track.at(START).vertical == track.launch.vertical > 0
    assert track.at(START + 2400) == track.landing
