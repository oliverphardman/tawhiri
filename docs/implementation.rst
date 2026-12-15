Specific implementation details
===============================

Interpolation
-------------

Introduction
~~~~~~~~~~~~

Consider 2D linear interpolation: you know the values of some quantity at the four corners:

.. math::

    \begin{align*}
    f(0, 0) = a  &&
    f(0, 1) = b  &&
    f(1, 0) = c  &&
    f(1, 1) = d
    \text{,}
    \end{align*}

and you want an estimate for the value at (x, y).

You could first interpolate along the :math:`x` axis, estimating :math:`f(x, 0)` to be :math:`(1 - x)a + xc` and :math:`f(x, 1)` to be :math:`(1 - x)b + xd`.

(As an aside, you might think of :math:`(1 - x)` being a 'weight': how much of :math:`a` we should include in our estimate.)

Then, you could interpolate along the :math:`y` axis, to get

.. math::

    \begin{align*}
    f(x, y) &\approx (1 - y)((1 - x)a + xc) + y((1 - x)b + xd) \\
            &= (1 - x)(1 - y)a + (1 - x)y b + x(1 - y) c + xy d
    \text{.}
    \end{align*}

Note, either from the symmetry or just doing it by hand, that you'd get exactly the same thing if you interpolated along the :math:`y` axis first. You might interpret the quantity :math:`(1 - x)(1 - y)` as a weight for the top left corner, how much of it we should include in the answer.

Functions
~~~~~~~~~

``Forecast.surround`` selects the indices either side of a point in time, latitude
and longitude (but *not* altitude: see below), giving eight corners, each with a
weight: the product of the three numbers between 0 and 1 which represent how close
the point is to that corner along each axis. The 8 weights sum to 1.

``Forecast.interpolate`` uses them to give the value of a variable on one of the
pressure levels.

``Forecast.search`` binary searches for the two pressure levels between which the
altitude lies, and ``Forecast.sample`` interpolates the wind between those.

``WindField`` samples the newest forecast of each source that covers the time, and
averages the results.

Extrapolation
-------------

If the altitude is below the lowest level (quite common) or above the highest (rarer), we can switch to extrapolation by allowing the weight for altitude interpolation to go out of the range :math:`[0, 1]`.
