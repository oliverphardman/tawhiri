Flight plans
============

``POST /api/v2/plans/search`` looks for flights that satisfy a set of rules. It takes
the parameters of an ordinary prediction, but each may be given as ``{"min": ..,
"max": ..}`` instead of a number, and the search chooses a value within it. The
launch time is searched too, across a window. The diagrams in ``diagrams/plan_search.puml``
and ``diagrams/plan_rules.puml`` show the flow and the classes.

Adjustable parameters
---------------------

``ascent_rate``, and for the standard profile ``burst_altitude`` and ``descent_rate``,
or for the float profile ``float_altitude`` and ``float_duration`` (seconds). The
launch position is fixed. ``window`` takes ``start_date``, ``end_date``,
``start_time``, ``end_time``, ``weekdays`` and ``interval`` with the meaning they have
for a prediction, plus the weekday filter.

Rules
-----

A plan has up to 10 rules. A rule is ``{"if": [...], "then": [...]}``: when every
``if`` condition holds, every ``then`` condition must hold too. A rule without an
``if`` always applies. Each list has up to 10 conditions, which are chained with AND.

A condition is ``parameter``, ``comparator`` and ``value``, with optional ``when``,
``where``, ``reference`` and ``quantifier``.

``when`` picks the part of the flight that is tested:

``{"kind": "relative", "start": {"stage": "land", "offset": 0}}``
    One moment: ``launch``, ``burst`` or ``land``, plus an offset in seconds that may
    be negative. Adding ``end`` makes it the span between two moments.
``{"kind": "absolute", "start_time": "10:00", "end_time": "14:00"}``
    The parts of the flight within those UTC times of day, optionally only on the given
    ``dates`` or ``weekdays``. Without them every day applies.

``where`` limits the test to the parts of the flight inside a region. A region is
``{"shape": "circle", "center": "launch", "min_km": 0, "max_km": 10}``, where the
centre is ``launch``, ``burst``, ``landing`` or ``{"latitude", "longitude"}``, or
``{"shape": "polygon", "vertices": [{"latitude", "longitude"}, ...]}``. Polygons are
drawn in latitude and longitude, so large ones are approximate.

``quantifier`` says whether the test must hold at ``all`` of the selected points or at
``any`` of them. It defaults to ``any`` in an ``if`` and ``all`` in a ``then``. With no
points selected, ``all`` holds and ``any`` does not.

Parameters
----------

Altitudes are in metres, speeds in m/s, distances in km, angles in degrees and times
in seconds unless stated.

============================== ===================================================
``altitude``                   Above sea level.
``latitude``, ``longitude``    Position, longitude -180 to 180.
``vertical_speed``             Up is positive.
``ascent_rate``                Upward speed, zero when not rising.
``descent_rate``               Downward speed, zero when not falling.
``ground_speed``               Horizontal speed.
``east_velocity``              East is positive. ``>= 0`` means only drifting east.
``north_velocity``             North is positive.
``course``                     Direction of travel, an angle.
``distance``                   From the ``reference``, the launch point by default.
``bearing``                    From the ``reference``, an angle.
``position``                   Compared with a region.
``time_of_day``                Minutes after 00:00 UTC. Also takes ``"HH:MM"``.
``weekday``                    0 for Monday to 6 for Sunday.
``elapsed_time``               Since launch.
``flight_duration``            Launch to landing.
``peak_altitude``              The highest point.
``path_length``                Distance flown along the path.
============================== ===================================================

Comparators
-----------

``lt``, ``lte``, ``gt``, ``gte``, ``eq`` and ``neq`` take a number.
``between`` and ``not_between`` take ``[low, high]``, inclusive. For angles the range
runs clockwise, so ``[300, 60]`` is the arc through north. ``inside`` and ``outside``
take a region and apply to ``position``. Angles take only ``between``, ``not_between``,
``eq`` and ``neq``.

Examples
--------

Land within 5 km of the launch site::

    {"then": [{"parameter": "distance", "comparator": "lte", "value": 5,
               "when": {"kind": "relative", "start": {"stage": "land"}}}]}

Only drift easterly::

    {"then": [{"parameter": "east_velocity", "comparator": "gte", "value": 0}]}

Land inside a drawn area::

    {"then": [{"parameter": "position", "comparator": "inside",
               "value": {"shape": "polygon", "vertices": [...]},
               "when": {"kind": "relative", "start": {"stage": "land"}}}]}

Search
------

For each launch time the search first tries the middle of every range, then an even
grid across the ranges, least adjusted values first, and finally nudges the best
attempt towards satisfying the rules. It stops at the first flight that passes.
``adjustment`` in each result is 0 when nothing moved from the middle of its range and
1 at the limits, and results are ordered by it, then by time.

A search spends at most 2,000 predictions, 500,000 trajectory points and 20 seconds. Each
launch time is tried at most 64 times, fewer when the window is large. When a limit is
reached the flights found so far are returned with a warning.
