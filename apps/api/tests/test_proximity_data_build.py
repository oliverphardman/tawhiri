import numpy as np
import pytest
from build_proximity_data import (
    MASK_HEIGHT,
    MASK_WIDTH,
    along,
    mask_of,
    rasterise,
    read_airports,
    thin,
)

SQUARE = [(10, 20), (30, 20), (30, 40), (10, 40), (10, 20)]
HOLE = [(15, 25), (25, 25), (25, 35), (15, 35), (15, 25)]


def test_a_ring_fills_the_cells_inside_it():
    mask = mask_of(rasterise([SQUARE]))

    assert mask.contains(30, 20) is True
    assert mask.contains(30, 0) is False
    assert mask.contains(-30, 20) is False


def test_a_ring_inside_another_is_a_hole():
    mask = mask_of(rasterise([SQUARE, HOLE]))

    assert mask.contains(30, 20) is False
    assert mask.contains(30, 12) is True


def test_the_filled_area_matches_the_ring():
    filled = rasterise([SQUARE])
    cell_degrees = 360 / MASK_WIDTH

    assert filled.shape == (MASK_HEIGHT, MASK_WIDTH)
    assert np.count_nonzero(filled) * cell_degrees**2 == pytest.approx(20 * 20, rel=0.01)


def test_a_line_is_followed_at_close_spacing():
    points = list(along([(0, 0), (0, 1)]))

    assert points[0] == (0, 0)
    assert points[-1] == (1, 0)
    assert len(points) > 20


def test_a_line_crossing_the_antimeridian_goes_the_short_way():
    longitudes = [longitude for _, longitude in along([(179.5, 0), (-179.5, 0)])]

    assert all(abs(longitude) > 179 for longitude in longitudes)


def test_thinning_keeps_one_point_in_a_cell():
    assert thin([(1.0, 1.0), (1.001, 1.001), (2.0, 2.0)], 0.05) == [
        (1.0, 1.0),
        (2.0, 2.0),
    ]


def test_only_airports_with_scheduled_service_are_read(tmp_path):
    path = tmp_path / "airports.csv"
    path.write_text(
        "type,scheduled_service,latitude_deg,longitude_deg\n"
        "large_airport,yes,1,2\n"
        "medium_airport,yes,3,4\n"
        "small_airport,no,5,6\n"
        "heliport,yes,7,8\n"
    )

    everything, busy = read_airports(path)

    assert everything == [(1, 2), (3, 4)]
    assert busy == [(1, 2)]
