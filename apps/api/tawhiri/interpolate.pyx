# Copyright 2014 (C) Adam Greig, Daniel Richman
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
# cython: boundscheck=False
# cython: wraparound=False
# cython: cdivision=True

cdef enum:
    VAR_HEIGHT = 0
    VAR_U = 1
    VAR_V = 2

cdef struct Corner:
    const float *tile
    long offset
    double weight

cdef struct Sample:
    double u, v, top
    bint above_top, in_gap


class RangeError(ValueError):
    def __init__(self, variable, value):
        self.variable = variable
        self.value = value
        super().__init__(f"{variable}={value}")


cdef class Forecast:
    # `load_tile(step, row, column)` returns a tile as bytes of floats, ordered by level,
    # variable, latitude and longitude, including the first points of the next tiles.

    cdef object load_tile
    cdef const double[::1] hours
    cdef readonly double start, end
    cdef double resolution
    cdef long levels, latitudes, longitudes, cells, points, columns, gap_level
    cdef long keys[2]
    cdef list held

    def __init__(self, load_tile, start, hours, levels, resolution, tile_cells,
                 gap_level=-1):
        self.load_tile = load_tile
        self.hours = hours
        self.start = start
        self.end = start + hours[len(hours) - 1] * 3600.0
        self.resolution = resolution
        self.levels = levels
        self.latitudes = <long> (180 / resolution + 1.5)
        self.longitudes = <long> (360 / resolution + 0.5)
        self.cells = tile_cells
        self.points = tile_cells + 1
        self.columns = self.longitudes // tile_cells
        self.gap_level = gap_level
        self.keys[0] = self.keys[1] = -1
        self.held = [None, None]

    cdef const float *tile(self, long step, long row, long column) except NULL:
        # Consecutive steps use different slots, so both ends of an interval stay loaded.
        cdef long slot = step & 1
        cdef long key = (step * self.latitudes + row) * self.columns + column
        if self.keys[slot] != key:
            self.held[slot] = self.load_tile(step, row, column)
            self.keys[slot] = key
        return <const float *> <const char *> <bytes> self.held[slot]

    cdef int sample(self, double t, double lat, double lng, double alt,
                    Sample *out) except -1:
        cdef Corner[8] corners
        cdef long level
        cdef double lower, upper, lerp

        self.surround(t, lat, lng, corners)
        level = self.search(corners, alt)
        lower = self.interpolate(corners, VAR_HEIGHT, level)
        upper = self.interpolate(corners, VAR_HEIGHT, level + 1)
        lerp = (upper - alt) / (upper - lower) if lower != upper else 0.5

        out.above_top = lerp < 0
        out.top = upper
        out.in_gap = level == self.gap_level and 0 < lerp < 1
        out.u = (self.interpolate(corners, VAR_U, level) * lerp
                 + self.interpolate(corners, VAR_U, level + 1) * (1 - lerp))
        out.v = (self.interpolate(corners, VAR_V, level) * lerp
                 + self.interpolate(corners, VAR_V, level + 1) * (1 - lerp))
        return 0

    cdef int surround(self, double t, double lat, double lng,
                      Corner *out) except -1:
        cdef double hour, hour_lerp, a, lat_lerp, lng_lerp
        cdef long before, after, middle, lat_index, lng_index, i, j, k
        cdef long row, column, origin
        cdef const float *tile

        hour = (t - self.start) / 3600.0
        before, after = 0, self.hours.shape[0] - 1
        if not self.hours[before] <= hour <= self.hours[after]:
            raise RangeError("hour", hour)
        while after - before > 1:
            middle = (before + after) // 2
            if self.hours[middle] <= hour:
                before = middle
            else:
                after = middle
        hour_lerp = (hour - self.hours[before]) / (self.hours[after] - self.hours[before])

        a = (lat + 90) / self.resolution
        lat_index = <long> a
        if a < 0 or lat_index >= self.latitudes - 1:
            raise RangeError("lat", lat)
        lat_lerp = a - lat_index

        a = lng / self.resolution
        lng_index = <long> a
        if a < 0 or lng_index >= self.longitudes:
            raise RangeError("lng", lng)
        lng_lerp = a - lng_index

        row = lat_index // self.cells
        column = lng_index // self.cells
        origin = (lat_index - row * self.cells) * self.points
        origin += lng_index - column * self.cells

        for i in range(2):
            tile = self.tile(after if i else before, row, column)
            for j in range(2):
                for k in range(2):
                    out[4 * i + 2 * j + k] = Corner(
                        tile,
                        origin + j * self.points + k,
                        (hour_lerp if i else 1 - hour_lerp)
                        * (lat_lerp if j else 1 - lat_lerp)
                        * (lng_lerp if k else 1 - lng_lerp),
                    )
        return 0

    cdef double interpolate(self, Corner *corners, long variable, long level):
        cdef long layer = (level * 3 + variable) * self.points * self.points
        cdef double result = 0
        cdef long i
        for i in range(8):
            result += corners[i].weight * corners[i].tile[layer + corners[i].offset]
        return result

    # The highest level below the target, excluding the topmost level.
    cdef long search(self, Corner *corners, double target):
        cdef long lower = 0, upper = self.levels - 2, middle
        while lower < upper:
            middle = (lower + upper + 1) // 2
            if target <= self.interpolate(corners, VAR_HEIGHT, middle):
                upper = middle - 1
            else:
                lower = middle
        return lower


cdef class WindField:
    # A source is a list of forecasts, newest first. Flags are bit masks of sources.

    def __init__(self, sources):
        self.sources = sources

    def __call__(self, double t, double lat, double lng, double alt):
        cdef double u, v
        self.velocity(t, lat, lng, alt, &u, &v)
        return u, v

    cdef int velocity(self, double t, double lat, double lng, double alt,
                      double *u_out, double *v_out) except -1:
        cdef Forecast forecast, candidate
        cdef Sample sample
        cdef unsigned int bit, excluded_above = 0, absent = 0
        cdef long i = 0, covering = 0, gapped = 0
        cdef double u = 0, v = 0, gap_u = 0, gap_v = 0
        cdef double best_u = 0, best_v = 0, best_top = 0
        cdef bint found_above = False

        self.evaluations += 1
        for forecasts in self.sources:
            bit = 1 << i
            i += 1
            forecast = None
            for candidate in forecasts:
                if candidate.start <= t <= candidate.end:
                    forecast = candidate
                    break
            if forecast is None:
                absent |= bit
                continue
            forecast.sample(t, lat, lng, alt, &sample)
            if sample.above_top:
                excluded_above |= bit
                if not found_above or sample.top > best_top:
                    found_above = True
                    best_u, best_v, best_top = sample.u, sample.v, sample.top
            elif sample.in_gap:
                self.in_gap |= bit
                gapped += 1
                gap_u += sample.u
                gap_v += sample.v
            else:
                covering += 1
                u += sample.u
                v += sample.v

        if not (covering or gapped or found_above):
            raise RangeError("hour", t)
        self.missing |= absent
        if covering:
            self.above_top |= excluded_above
            u_out[0], v_out[0] = u / covering, v / covering
        elif gapped:
            self.above_top |= excluded_above
            u_out[0], v_out[0] = gap_u / gapped, gap_v / gapped
        else:
            self.above_all = True
            u_out[0], v_out[0] = best_u, best_v
        return 0
