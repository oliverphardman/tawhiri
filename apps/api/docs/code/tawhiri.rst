tawhiri package
===============

See the class and request flow diagrams in ``docs/diagrams``.

tawhiri.models module
---------------------

.. automodule:: tawhiri.models
    :members:
    :undoc-members:
    :show-inheritance:

tawhiri.solver module
---------------------

.. module:: tawhiri.solver

.. function:: solve(t, lat, lng, alt, chain, dt=60.0)

    Solve from initial conditions `t`, `lat`, `lng` and `alt`, using motions
    and terminators from `chain`, an iterable of (motion, terminator)
    pairs which make up each stage of the flight.

tawhiri.interpolate module
--------------------------

.. module:: tawhiri.interpolate

.. class:: WindField(sources)

    A function ``f(t, lat, lng, alt)`` giving the (u, v) wind components,
    averaged over the sources that cover the position.

.. seealso:: implementation
.. seealso:: wind_data
