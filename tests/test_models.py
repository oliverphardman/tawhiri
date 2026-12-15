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

from unittest.mock import Mock

import pytest

from tawhiri import models


@pytest.mark.parametrize("rate", [0.0, 1.0, -1.0])
def test_constant_ascent(rate):
    assert models.make_constant_ascent(rate)(0, 0, 0, 0) == (0.0, 0.0, rate)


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
    dlat, dlng, rate = models.make_drag_descent(sea_level_rate)(0, 0, 0, altitude)

    assert (dlat, dlng) == (0.0, 0.0)
    assert rate == pytest.approx(expected)


def test_wind_velocity():
    get_wind = Mock(return_value=(3.0, -5.0))

    dlat, dlng, dalt = models.make_wind_velocity(get_wind)(10.0, 52.0, 0.5, 1000.0)

    get_wind.assert_called_with(10.0, 52.0, 0.5, 1000.0)
    assert dlat == pytest.approx(-4.495895997e-5)
    assert dlng == pytest.approx(4.381527359e-5)
    assert dalt == 0.0


@pytest.mark.parametrize("altitude, terminates", [(29999, False), (30000, True)])
def test_burst_termination(altitude, terminates):
    assert bool(models.make_burst_termination(30000)(0, 0, 0, altitude)) is terminates


@pytest.mark.parametrize(
    "altitude, terminates", [(23.1, False), (22.9, True), (-5, True)]
)
def test_elevation_data_termination(altitude, terminates):
    dataset = Mock(**{"get.return_value": 23.0})

    assert models.make_elevation_data_termination(dataset)(0, 52, 0.5, altitude) is (
        terminates
    )


@pytest.mark.parametrize("time, terminates", [(10, False), (11, True)])
def test_time_termination(time, terminates):
    assert bool(models.make_time_termination(10.0)(time, 0, 0, 0)) is terminates


def test_linear_model():
    parts = [Mock(return_value=(n, n, n)) for n in (1, 2, 3)]

    assert models.make_linear_model(parts)(0, 0, 0, 0) == (6, 6, 6)
