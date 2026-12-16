Data
====

``tawhiri-ingest`` downloads everything the predictor reads. The predictor never
downloads anything itself.

.. code:: bash

    $ uv sync --extra ingest
    $ uv run tawhiri-ingest daemon      # keep running

The daemon downloads the elevation data first if it is missing;
``tawhiri-ingest elevation`` rebuilds it.
``tawhiri-ingest wind`` fetches the latest forecasts once, and ``--provider``
limits either command to some providers.

Forecasts
---------

.. list-table::
   :header-rows: 1

   * - Provider
     - Model
     - Stored as
     - Forecast
     - Size per run
   * - ``noaa``
     - GFS
     - 0.5°, 47 levels to 1 hPa
     - 192 h, every 3 h
     - 12 GB
   * - ``ecmwf``
     - IFS open data
     - 0.25°, 14 levels to 10 hPa
     - up to 360 h (00/12 UTC) or 144 h (06/18 UTC)
     - up to 17 GB
   * - ``metoffice``
     - Global 10 km
     - resampled to 0.25°, 37 levels to 0.4 hPa
     - 168 h (00/12 UTC) or 66 h (06/18 UTC), every 3 h
     - up to 28 GB

ECMWF has no levels between 50 and 10 hPa. Its forecast is every 3 hours to 144
hours and every 6 hours after that, and is limited to one day more than
``TAWHIRI_MAX_WINDOW_DAYS``. The Met Office data is licensed CC BY-SA 4.0 and the
ECMWF data CC BY 4.0, so responses credit the providers used.

Retention
---------

For each provider the latest run is kept, and, if that run is a short one, the
latest long run as well. A prediction uses the newest run covering each moment of
a flight. A run is published by writing its manifest last, so the predictor never
sees part of one. A superseded or abandoned run is removed an hour or more later.
Allow about 140 GB for all three providers, including room for the next runs, and
the elevation data.

Files
-----

``TAWHIRI_DATA`` is a directory, or an S3 location such as ``s3://bucket/prefix``,
holding::

    wind/<provider>/<YYYYMMDDHH>/manifest.json
    wind/<provider>/<YYYYMMDDHH>/<step>.tiles
    elevation/manifest.json
    elevation/<chunk>.tiles

A forecast's manifest lists its forecast hours, pressure levels, grid spacing and
tile size. There is one ``.tiles`` file per forecast hour, holding tiles of 5° by
5° end to end, so that one tile is read with a single range request. A tile is an
array of 32-bit floats with axes pressure level, variable (height, eastward wind,
northward wind), latitude and longitude, and repeats its neighbours' first row and
column so that interpolating never needs two tiles.

Only the tiles a flight passes through are read, and each process keeps the most
recently used ones in memory.

Elevation
---------

The elevation data is 16-bit heights from
`Viewfinder Panoramas <https://viewfinderpanoramas.org>`_, 7.5 GB in all, in 24
files of blocks about 1° square.

Interpolation
-------------

:mod:`tawhiri.interpolate` finds the two pressure levels around an altitude and
interpolates the wind along time, latitude, longitude and altitude. See
:doc:`implementation` for details.
