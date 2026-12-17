import pytest

from tawhiri.planning import geometry

SQUARE = [(0, 0), (0, 10), (10, 10), (10, 0)]


def test_distance_along_a_meridian_is_111_km_a_degree():
    assert geometry.distance_km(0, 0, 1, 0) == pytest.approx(111.19, abs=0.01)


def test_distance_across_the_antimeridian_is_short():
    assert geometry.distance_km(0, 179.5, 0, -179.5) == pytest.approx(111.19, abs=0.01)


@pytest.mark.parametrize(
    ("target", "expected"),
    [((1, 0), 0), ((0, 1), 90), ((-1, 0), 180), ((0, -1), 270)],
)
def test_bearing_follows_the_compass(target, expected):
    assert geometry.bearing(0, 0, *target) == pytest.approx(expected, abs=0.01)


@pytest.mark.parametrize(
    ("angle", "expected"), [(190, -170), (-190, 170), (360, 0), (180, -180)]
)
def test_wrap_degrees(angle, expected):
    assert geometry.wrap_degrees(angle) == expected


@pytest.mark.parametrize(
    ("point", "inside"),
    [((5, 5), True), ((11, 5), False), ((5, -1), False), ((9.9, 0.1), True)],
)
def test_polygon_contains(point, inside):
    assert geometry.polygon_contains(SQUARE, *point) is inside


def test_polygon_contains_across_the_antimeridian():
    around = [(-5, 175), (-5, -175), (5, -175), (5, 175)]
    assert geometry.polygon_contains(around, 0, 179)
    assert geometry.polygon_contains(around, 0, -179)
    assert not geometry.polygon_contains(around, 0, 0)


def test_polygon_edge_distance():
    distance = geometry.polygon_edge_distance_km(SQUARE, 5, 5)
    assert distance == pytest.approx(5 * 111.19 * 0.996, rel=0.01)
    assert geometry.polygon_edge_distance_km(SQUARE, 5, 0) == pytest.approx(0, abs=1e-6)
