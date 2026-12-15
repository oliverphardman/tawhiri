import pytest

from tawhiri.prediction.trajectory import join_stages, resample


def test_resample_keeps_the_ends_and_interpolates():
    leg = [(0, 50, 0, 0), (60, 51, 1, 600), (90, 52, 2, 900)]

    assert [p.time for p in resample(leg, 45)] == [0, 45, 90]
    assert resample(leg, 45)[1].altitude == pytest.approx(450)


def test_resample_follows_backwards_time():
    leg = [(120, 50, 0, 1200), (60, 50, 0, 600), (0, 50, 0, 0)]

    assert [p.altitude for p in resample(leg, 30)] == [1200, 900, 600, 300, 0]


def test_resample_takes_the_short_way_across_the_meridian():
    leg = [(0, 0, 359, 0), (60, 0, 1, 0)]

    assert resample(leg, 30)[1].longitude == pytest.approx(0)


def test_join_drops_shared_points():
    assert join_stages([[1, 2], [2, 3]]) == [1, 2, 3]
