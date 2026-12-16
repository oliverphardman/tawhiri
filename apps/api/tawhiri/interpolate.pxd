cdef class WindField:
    cdef list sources
    cdef readonly unsigned int missing, above_top, in_gap
    cdef readonly bint above_all
    cdef readonly long evaluations

    cdef int velocity(self, double t, double lat, double lng, double alt,
                      double *u_out, double *v_out) except -1
