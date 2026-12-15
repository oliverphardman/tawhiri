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

    Solve from initial conditions `t`, `lat`, `lng` and `alt`, using models
    and termination criteria from `chain`, an iterable of (model, terminator)
    pairs which make up each stage of the flight.

tawhiri.interpolate module
--------------------------

.. module:: tawhiri.interpolate

.. function:: make_interpolator(dataset, warnings)

    Return a function ``f(hour, lat, lng, alt)`` giving the (u, v) wind
    components from `dataset`.

.. seealso:: implementation
.. seealso:: wind_data
