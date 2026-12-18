Flight plans
============

``POST /api/v2/plans`` looks for flights that satisfy a set of rules. It takes
the parameters of an ordinary prediction, but each may be given as ``{"min": ..,
"max": ..}`` instead of a number, and the search chooses a value within it. The
launch time is searched too, across a window. The diagrams in ``diagrams/plan_search.puml``,
``diagrams/plan_rules.puml`` and ``diagrams/records.puml`` show the flow and the classes.

Plans, flight sets and flights
------------------------------

A search can be slow, so the request only starts it. ``POST /api/v2/plans`` checks the
plan, answers ``201`` with its ``id`` and a ``Location``, and runs the search in the
background. ``GET /api/v2/plans/{id}`` shows the plan's ``status``: ``pending``,
``running``, ``complete`` or ``failed`` (with an ``error``). The request is returned
too, so a plan's link can fill in its form again. A plan that is neither complete nor
failed three minutes after it was last updated is reported as failed.

A complete plan names its ``flight_set_id``. ``GET /api/v2/flight-sets/{id}`` returns the
flights that were found, each with the ``adjustment`` and ``rules`` the plan gave it.
A flight set is also what ``GET /api/v2/predictions`` returns when it predicts more than
one launch time (``output.flight_set_id``). A flight set expires when a provider
publishes a forecast run later than the one it used, and is then ``410 Gone``.

Every flight has an ``id``, for predictions as well as plans. It is derived from the
profile, parameters, forecast versions and launch time, so predicting the same flight
again gives the same ``id``, and a plan's flight is the same as one predicted directly.
``GET /api/v2/flights/{id}`` returns it, whichever way it was predicted. Plans and flights
are kept for 30 days.

Plans, flight sets and flights are kept in three DynamoDB tables, or in memory when
``TAWHIRI_RECORDS`` is ``memory``. ``TAWHIRI_RECORDS=dynamodb://<prefix>`` names tables
``<prefix>-plans``, ``<prefix>-flight-sets`` and ``<prefix>-flights``, each keyed by
``id`` with ``expires_at`` as its time to live. In Lambda the function invokes itself
asynchronously to run a plan, passing the plan's id and a secret token made for that plan, which the worker
endpoint checks. Elsewhere plans run in
a thread of the server.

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
``if`` always applies. Each list has up to 10 conditions.

Conditions are joined by AND unless a condition has ``"join": "or"``, which joins it to
the one before. AND binds tighter than OR, so ``A, B, C or D`` means ``(A and B and C)
or D``. The first condition of a list cannot be joined with ``or``. A list holds when
any of its alternatives does, and its shortfall is that of the nearest one.

A condition is ``parameter``, ``comparator`` and ``value``, with optional ``when``,
``where``, ``reference``, ``quantifier`` and ``join``.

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
``position``                   Compared with a region or a point.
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

``north_of``, ``south_of``, ``east_of`` and ``west_of`` apply to ``position``. They take
a point, ``{"latitude": 52, "longitude": 0}``, or ``"launch"``, ``"burst"`` or
``"landing"``. East and west are measured the short way round the world.

Examples
--------

Land within 5 km of the launch site::

    {"then": [{"parameter": "distance", "comparator": "lte", "value": 5,
               "when": {"kind": "relative", "start": {"stage": "land"}}}]}

Only drift easterly::

    {"then": [{"parameter": "east_velocity", "comparator": "gte", "value": 0}]}

Land east of the launch site, or inside a drawn area::

    {"then": [{"parameter": "position", "comparator": "east_of", "value": "launch",
               "when": {"kind": "relative", "start": {"stage": "land"}}},
              {"parameter": "position", "comparator": "inside", "join": "or",
               "value": {"shape": "polygon", "vertices": [...]},
               "when": {"kind": "relative", "start": {"stage": "land"}}}]}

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
