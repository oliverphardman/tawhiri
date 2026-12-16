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
     - 9.5 GB
   * - ``ecmwf``
     - IFS open data
     - 0.25°, 14 levels to 10 hPa
     - up to 360 h (00/12 UTC) or 144 h (06/18 UTC)
     - up to 15 GB
   * - ``metoffice``
     - Global 10 km
     - resampled to 0.25°, 37 levels to 0.4 hPa
     - 168 h (00/12 UTC) or 66 h (06/18 UTC), every 3 h
     - up to 25 GB

ECMWF has no levels between 50 and 10 hPa. Its forecast is every 3 hours to 144
hours and every 6 hours after that, and is limited to one day more than
``TAWHIRI_MAX_WINDOW_DAYS``. The Met Office data is licensed CC BY-SA 4.0 and the
ECMWF data CC BY 4.0, so responses credit the providers used.

Retention
---------

For each provider the latest run is kept, and, if that run is a short one, the
latest long run as well. A prediction uses the newest run covering each moment of
a flight. A new run is written beside the old ones and published by a rename, so
the predictor never sees part of a file. Allow about 130 GB for all three
providers, including room to download the next runs, and the elevation data.

Files
-----

``TAWHIRI_WIND_DATASET_DIR`` holds a directory per provider with two files per
run: ``YYYYMMDDHH.wind``, an array of 32-bit floats, and ``YYYYMMDDHH.json``,
which lists its forecast hours, pressure levels and grid spacing. The array's
axes are hour, pressure level, variable (height, eastward wind, northward wind),
latitude from -90 and longitude from 0.

The array is memory mapped, so only what a flight passes through is read.

Elevation
---------

``TAWHIRI_ELEVATION_DATASET`` is 24 tiles of 16-bit heights from
`Viewfinder Panoramas <https://viewfinderpanoramas.org>`_, in the format of
Ruaumoko, 7.5 GB in all.

Interpolation
-------------

:mod:`tawhiri.interpolate` finds the two pressure levels around an altitude and
interpolates the wind along time, latitude, longitude and altitude. See
:doc:`implementation` for details.
