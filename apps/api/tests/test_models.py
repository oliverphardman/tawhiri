# Copyright 2014 (C) Daniel Richman
#
# This file is part of Tawhiri.
#
# Tawhiri is free software: you can redistribute it and/or modify
# it under the terms of the GNU General Public License as published by
# the Free Software Foundation, either version 3 of the License, or
# (at your option) any later version.
#
# Tawhiri is distributed in the hope that it will be useful,
# but WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
# GNU General Public License for more details.
#
# You should have received a copy of the GNU General Public License
# along with Tawhiri.  If not, see <http://www.gnu.org/licenses/>.

from array import array
from unittest.mock import Mock

import pytest

from tawhiri import models
from tawhiri.interpolate import Forecast, WindField


def steady_wind(u, v):
    values = memoryview(bytearray(4 * 2 * 2 * 3 * 3 * 4)).cast("f", (2, 2, 3, 3, 4))
    for hour in range(2):
        for level in range(2):
            for lat in range(3):
                for lng in range(4):
                    values[hour, level, 0, lat, lng] = 10_000 * level
                    values[hour, level, 1, lat, lng] = u
                    values[hour, level, 2, lat, lng] = v
    return WindField([[Forecast(values, 0, array("d", [0, 1]), 90)]])


@pytest.mark.parametrize("rate", [0.0, 1.0, -1.0])
def test_constant_rate(rate):
    assert models.ConstantRate(rate)(1000) == rate


# Values from the old C predictor.
@pytest.mark.parametrize(
    "sea_level_rate, altitude, expected",
    [
        (1.0, 0.0, -0.99726781),
        (1.0, 1000.0, -1.04680502),
        (1.0, 20000.0, -3.70291569),
        (1.0, 40000.0, -17.72488295),
        (5.0, 0.0, -4.98633903),
        (5.0, 1000.0, -5.23402511),
        (5.0, 20000.0, -18.51457847),
        (5.0, 40000.0, -88.62441475),
        (10.0, 0.0, -9.97267806),
        (10.0, 1000.0, -10.46805022),
        (10.0, 20000.0, -37.02915694),
        (10.0, 40000.0, -177.24882949),
    ],
)
def test_drag_descent(sea_level_rate, altitude, expected):
    assert models.DragDescent(sea_level_rate)(altitude) == pytest.approx(expected)


def test_motion_drifts_with_the_wind():
    motion = models.Motion(steady_wind(3, -5), models.ConstantRate(2))

    dlat, dlng, dalt = motion(10.0, 52.0, 0.5, 1000.0)

    assert dlat == pytest.approx(-4.495895997e-5)
    assert dlng == pytest.approx(4.381527359e-5)
    assert dalt == 2.0


@pytest.mark.parametrize("altitude, terminates", [(29999, False), (30000, True)])
def test_altitude_termination(altitude, terminates):
    assert models.AltitudeReached(30000)(0, 0, 0, altitude) is terminates


@pytest.mark.parametrize(
    "altitude, terminates", [(23.1, False), (22.9, True), (-5, True)]
)
def test_ground_termination(altitude, terminates):
    dataset = Mock(**{"get.return_value": 23.0})

    assert models.GroundReached(dataset)(0, 52, 0.5, altitude) is terminates


@pytest.mark.parametrize("time, terminates", [(10, False), (11, True)])
def test_time_termination(time, terminates):
    assert models.TimeReached(10)(time, 0, 0, 0) is terminates
