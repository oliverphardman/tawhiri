cdef struct Vector:
    double lat, lng, alt


cdef class Vertical:
    cdef double rate(self, double alt)


cdef class Motion:
    cdef object wind
    cdef Vertical vertical
    cdef Vector rates(self, double t, Vector y) except *


cdef class Terminator:
    cdef bint reached(self, double t, Vector y) except -1
