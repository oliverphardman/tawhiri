API
===

The API is described by the OpenAPI file `openapi.yaml <openapi.yaml>`_. A
running server also serves it at ``/api/v2/openapi.json``, with interactive
documentation at ``/api/v2/docs``.

No need to present authentication, but **please identify yourself through your
User-Agent header.** Ideally it should be in the format:
``<AppName>:<your website/email>``

Without a proper user agent set, we may ban your IP. There are no strict rate
limits, but we will ban pisstakers. If that's a problem, `consider hosting Tawhiri
yourself! <https://github.com/oliverphardman/tawhiri-batch>`_

This page covers what the specification cannot express.

Endpoints
---------

``GET /api/v2/predictions``
    Predict one flight, or one per commencement time in a window.
``POST /api/v2/plans``
    Start a search for flights that satisfy rules, adjusting parameter ranges within a
    launch window. See :doc:`flight_plans`.
``POST /api/v2/plan-drafts``
    Turn a description of a flight into the plan request fields it mentions. See :doc:`flight_plans`.
``GET /api/v2/plans/{id}``
    How a plan's search is going, and its flight set when it is complete.
``GET /api/v2/flight-sets/{id}``
    Flights predicted together, by a plan or one request for several launch times.
``GET /api/v2/flights/{id}``
    One flight, from any prediction.
``GET /api/v2/elevation``
    Ground elevation at a location.
``GET /api/v2/datasets/latest``
    The latest forecast of each provider.

Dataset providers
-----------------

``dataset_providers`` is ``combined`` (the default), one of ``noaa``, ``ecmwf`` or
``metoffice``, or a comma separated list of them. Where several cover a position,
their wind is averaged. ``combined`` uses whichever have data; a listed provider
without data is a 503 error.

A provider is left out of the average above its highest level, outside its
forecast period, and, for ECMWF, between 50 and 10 hPa. If it is the only one
there, its data is extrapolated or interpolated instead. Each case adds a
warning to the prediction, as does a forecast more than 24 hours old.

``dataset`` selects a forecast run time. ``combined`` then uses the providers
that have that run.

Caching
-------

``datasets/latest`` gives each provider a ``version``. Pass them as
``dataset_versions=noaa:<version>,ecmwf:<version>``, in place of the two
parameters above, with ``commence_window_start_date`` and
``commence_window_start_time``, and the response is marked as permanent. A
version stops being served (404) once newer data replaces it, so ask for the
latest again. These predictions carry no warning about the forecast's age.

Other predictions are marked ``no-store``. ``datasets/latest`` and ``elevation``
may be cached for an hour.

Profiles
--------

All predictions need ``launch_latitude``, ``launch_longitude`` and
``ascent_rate``. Parameters belonging to another kind of prediction are
rejected.

.. list-table::
   :header-rows: 1

   * - Prediction
     - Also needs
   * - ``profile=standard``
     - ``burst_altitude``, ``descent_rate``
   * - ``profile=float``
     - ``float_altitude``, ``conclude_datetime``
   * - ``time_direction=-1``
     - ``launch_altitude``

With ``time_direction=-1`` the position and commencement time describe a balloon
observed on its way up. Its path is traced back to the ground, so points are in
reverse time order and the last one estimates the launch site.

Commencement times
------------------

All times are UTC.

.. list-table::
   :header-rows: 1

   * - Parameters given
     - Commencements
   * - none, or today's date
     - now
   * - a future start date
     - 00:00 on that date
   * - end date
     - every ``commence_interval`` until the end of the end date, from 00:00 on a
       future start date, or from now if the start date is today or not given
   * - start time
     - at that time, on each date from the start date to the end date
   * - start and end time
     - every ``commence_interval`` between them, inclusive, on each date. The
       window crosses midnight if the end time is earlier than the start time.

The start date defaults to today. A request for a commencement in the past,
including a daily window that has already opened today, fails with status 400.
Times are accurate to the minute, so the current minute is allowed. A request
also fails with status 400 if its window or ``conclude_datetime`` ends more than
14 days from now. The server's operator can change that limit. A request may ask for at most 300 predictions
and 500,000 trajectory points.

A forecast begins at its run time, so a commencement before a chosen ``dataset``
cannot be predicted from it.

Responses
---------

JSON responses hold one entry per commencement in ``output.predictions``. An
entry that could not be predicted has ``error`` in place of ``trajectory``. If no
commencement is covered by the forecast, the whole request fails with status 400.

``output.attributions`` credits the providers used, as their licences require.
KML carries the same text.

``format=csv`` and ``format=kml`` return the same predictions as attachments.

Errors
------

Errors use the ``application/problem+json`` format of RFC 9457. Invalid
parameters are listed in ``errors``.

.. list-table::
   :header-rows: 1

   * - Status
     - Meaning
   * - 400
     - A parameter is invalid, or nothing requested can be predicted
   * - 404
     - The requested dataset does not exist
   * - 503
     - Wind or elevation data is unavailable
