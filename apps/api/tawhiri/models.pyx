# Copyright 2014 (C) Adam Greig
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
# cython: language_level=3
# cython: cdivision=True

from libc.math cimport M_PI, cos, exp, pow, sqrt

from tawhiri.interpolate cimport WindField

_DEGREES = 180.0 / M_PI
_EARTH_RADIUS = 6371009.0


cdef class Vertical:
    cdef double rate(self, double alt):
        raise NotImplementedError

    def __call__(self, double alt):
        return self.rate(alt)


cdef class ConstantRate(Vertical):
    cdef double value

    def __init__(self, value):
        self.value = value

    cdef double rate(self, double alt):
        return self.value


cdef class DragDescent(Vertical):
    # Air density model: http://www.grc.nasa.gov/WWW/K-12/airplane/atmosmet.html
    cdef double drag_coefficient

    def __init__(self, sea_level_descent_rate):
        self.drag_coefficient = sea_level_descent_rate * 1.1045

    cdef double rate(self, double alt):
        cdef double temperature, pressure, density

        if alt > 25000:
            temperature = -131.21 + 0.00299 * alt
            pressure = 2.488 * pow((temperature + 273.1) / 216.6, -11.388)
        elif alt > 11000:
            temperature = -56.46
            pressure = 22.65 * exp(1.73 - 0.000157 * alt)
        else:
            temperature = 15.04 - 0.00649 * alt
            pressure = 101.29 * pow((temperature + 273.1) / 288.08, 5.256)
        density = pressure / (0.2869 * (temperature + 273.1))
        return -self.drag_coefficient / sqrt(density)


cdef class Motion:
    def __init__(self, WindField wind, Vertical vertical):
        self.wind = wind
        self.vertical = vertical

    cdef Vector rates(self, double t, Vector y) except *:
        cdef double u, v, radius
        cdef Vector rates

        (<WindField> self.wind).velocity(t, y.lat, y.lng, y.alt, &u, &v)
        radius = _EARTH_RADIUS + y.alt
        rates.lat = _DEGREES * v / radius
        rates.lng = _DEGREES * u / (radius * cos(y.lat * M_PI / 180.0))
        rates.alt = self.vertical.rate(y.alt)
        return rates

    def __call__(self, double t, double lat, double lng, double alt):
        cdef Vector rates = self.rates(t, Vector(lat, lng, alt))
        return rates.lat, rates.lng, rates.alt


cdef class Terminator:
    cdef bint reached(self, double t, Vector y) except -1:
        raise NotImplementedError

    def __call__(self, double t, double lat, double lng, double alt):
        return self.reached(t, Vector(lat, lng, alt))


cdef class AltitudeReached(Terminator):
    cdef double altitude

    def __init__(self, altitude):
        self.altitude = altitude

    cdef bint reached(self, double t, Vector y) except -1:
        return y.alt >= self.altitude


cdef class GroundReached(Terminator):
    cdef object elevation

    def __init__(self, elevation):
        self.elevation = elevation

    cdef bint reached(self, double t, Vector y) except -1:
        return y.alt <= 0 or self.elevation.get(y.lat, y.lng) > y.alt


cdef class TimeReached(Terminator):
    cdef double time

    def __init__(self, time):
        self.time = time

    cdef bint reached(self, double t, Vector y) except -1:
        return t > self.time
