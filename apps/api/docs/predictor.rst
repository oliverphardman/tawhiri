Design of the predictor
=======================

.. highlight:: python

Overview
--------

The basic idea is to do something along the lines of::

    while not k(time, lat, lon, alt):
        lat_dot, lon_dot, alt_dot = f(time, lat, lon, alt):
        lat += lat_dot * dt
        lon += lon_dot * dt
        alt += alt_dot * dt

where

  - `f` is a **motion**: wind drift plus a vertical rate,
  - `k` is a **terminator**.

Both are compiled classes in ``tawhiri.models``, so the solver calls them without
Python overhead.

Purity
~~~~~~

Motions and terminators must be `pure <http://en.wikipedia.org/wiki/Pure_function>`_,
apart from the wind field's record of which warnings apply.

Coordinates
~~~~~~~~~~~

Positions are latitude, longitude and metres above sea level. Wind arrives in metres
per second and is converted to degrees per second straight away, so the rest of the
code works in one coordinate system. Time is an absolute UNIX timestamp.

Motions
-------

``Motion(wind, vertical)`` returns the rates of change of latitude, longitude (both
in degrees per second) and altitude (in metres per second). ``vertical`` is one of:

* ``ConstantRate``: ascent, or level flight at zero
* ``DragDescent``: descent under a parachute

Terminators
-----------

A terminator returns true when a stage should stop:

* ``AltitudeReached``
* ``GroundReached``
* ``TimeReached``

Chaining
--------

A flight is a chain of (motion, terminator) stages, each starting where the last one
ended (see :meth:`tawhiri.solver.solve`). Each
:class:`tawhiri.prediction.profiles.FlightProfile` produces the chain for one kind of
flight. The standard profile ascends at a constant rate until it reaches the burst
altitude, then descends under drag until it reaches the ground.
