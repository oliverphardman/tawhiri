import random

import pytest
from pydantic import ValidationError

from tawhiri.planning import geometry, proximity
from tawhiri.planning.conditions import Condition
from tawhiri.planning.proximity import SOURCES, Feature, Mask, PointIndex
from tawhiri.planning.track import FlightTrack
from tawhiri.prediction.trajectory import Point

START = 1_767_225_600.0


def scatter(count, seed=1):
    generator = random.Random(seed)
    return [
        (generator.uniform(-90, 90), generator.uniform(-180, 180)) for _ in range(count)
    ]


def nearest_by_search(points, latitude, longitude):
    return min(geometry.distance_km(latitude, longitude, *point) for point in points)


def test_the_nearest_point_is_the_nearest_of_all():
    points = scatter(2000)
    index = PointIndex.build(points)
    for latitude, longitude in scatter(100, seed=2):
        assert index.nearest_km(latitude, longitude) == pytest.approx(
            nearest_by_search(points, latitude, longitude), abs=0.01
        )


def test_an_index_survives_encoding():
    points = scatter(300)
    index = PointIndex.decode(PointIndex.build(points).encode())
    assert index.nearest_km(10, 20) == pytest.approx(
        nearest_by_search(points, 10, 20), abs=0.01
    )


def test_distance_wraps_around_the_antimeridian():
    index = PointIndex.build([(0, 179.5)])
    assert index.nearest_km(0, -179.5) == pytest.approx(111.19, abs=0.01)


def test_distance_to_a_pole_ignores_longitude():
    index = PointIndex.build([(90, 0)])
    assert index.nearest_km(89, 120) == pytest.approx(111.19, abs=0.01)


def test_a_point_is_zero_km_from_itself():
    assert PointIndex.build([(51.5, -0.1)]).nearest_km(51.5, -0.1) == pytest.approx(
        0, abs=0.01
    )


def test_an_index_needs_a_point():
    with pytest.raises(ValueError, match="at least one point"):
        PointIndex.build([])


def bits(*rows):
    return bytes(int(row, 2) for row in rows)


@pytest.fixture
def mask():
    """Eight cells by two: the northern row is set in its first and last cells."""
    return Mask(8, 2, bits("10000001", "00000000"))


@pytest.mark.parametrize(
    ("latitude", "longitude", "contained"),
    [
        (45, -170, True),
        (45, 170, True),
        (45, 0, False),
        (-45, -170, False),
        (90, -180, True),
        (-90, 179.9, False),
        (45, 190, True),
    ],
)
def test_a_mask_says_where_it_is_set(mask, latitude, longitude, contained):
    assert mask.contains(latitude, longitude) is contained


def test_a_mask_survives_encoding(mask):
    assert Mask.decode(mask.encode()).contains(45, -170) is True


def test_a_mask_must_fit_its_size():
    with pytest.raises(ValueError, match="does not fit"):
        Mask(8, 2, b"\x00")


def test_inside_an_area_the_distance_is_zero(mask):
    feature = Feature(PointIndex.build([(0, 0)]), (mask,))
    assert feature.distance_km(45, -170) == 0
    assert feature.distance_km(-45, 0) == pytest.approx(5003.8, abs=0.1)


@pytest.mark.parametrize(
    ("target", "latitude", "longitude", "least", "most"),
    [
        ("airport", 51.47, -0.45, 0, 3),
        ("busy_airport", 51.47, -0.45, 0, 3),
        ("busy_airport", 52.0, -1.0, 40, 50),
        ("water", 51.5, -30.0, 0, 0),
        ("water", 20.0, 10.0, 750, 850),
        ("oceans", 51.5, -30.0, 0, 0),
        ("oceans", 20.0, 10.0, 1300, 1500),
        ("oceans", 47.5, -87.5, 550, 700),
        ("oceans", 51.47, -0.45, 40, 80),
        ("military_base", 36.95, -76.3, 0, 15),
        ("tall_building", 25.197, 55.274, 0, 2),
    ],
)
def test_the_shipped_data_places_known_features(target, latitude, longitude, least, most):
    assert least <= proximity.distance_km(target, latitude, longitude) <= most


def test_every_target_has_data():
    for target in SOURCES:
        assert proximity.distance_km(target, 0, 0) >= 0


@pytest.fixture
def track():
    return FlightTrack(
        [
            Point(START + 600 * index, 50.0, 0.1 * index, 1000.0 * index)
            for index in range(4)
        ]
    )


def condition(**fields):
    return Condition.model_validate(
        {"parameter": "proximity", "comparator": "lte", "value": 10, **fields}
    )


def test_proximity_is_measured_to_the_target_at_each_point(track, monkeypatch):
    seen = []

    def distance(target, latitude, longitude):
        seen.append((target, latitude, longitude))
        return 4.0

    monkeypatch.setattr(proximity, "distance_km", distance)
    outcome = condition(target="airport").evaluate(track, track.samples)
    assert outcome.holds is True
    assert seen[1] == ("airport", 50.0, pytest.approx(0.1))


def test_proximity_fails_when_the_target_is_too_far(track, monkeypatch):
    monkeypatch.setattr(proximity, "distance_km", lambda *_: 25.0)
    outcome = condition(target="water", comparator="lte").evaluate(track, track.samples)
    assert outcome.holds is False
    assert outcome.shortfall == pytest.approx(1.5)


def test_proximity_may_be_required_at_least(track, monkeypatch):
    monkeypatch.setattr(proximity, "distance_km", lambda *_: 25.0)
    assert (
        condition(target="water", comparator="gte").evaluate(track, track.samples).holds
    )


def test_proximity_needs_a_target():
    with pytest.raises(ValidationError, match="needs a target"):
        condition()


def test_only_proximity_has_a_target():
    with pytest.raises(ValidationError, match="Only proximity has a target"):
        Condition.model_validate(
            {"parameter": "altitude", "comparator": "lt", "value": 1, "target": "water"}
        )


def test_the_target_must_be_known():
    with pytest.raises(ValidationError):
        condition(target="volcano")
