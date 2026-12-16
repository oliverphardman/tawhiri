Introduction
============

The project has two parts:

* the predictor: a public API for flight path predictions.
* the ingestion service: watches for new forecasts and builds the datasets the
  predictor reads. See :doc:`wind_data`.

Setup
-----

Needs `uv <https://docs.astral.sh/uv/>`_, Python 3.11 or later and a C compiler.

.. code:: bash

    $ uv sync --all-extras
    $ uv run uvicorn --factory tawhiri.api.app:create_app

``uv sync`` also rebuilds the Cython extensions after a ``.pyx`` file changes.

With Docker:

.. code:: bash

    $ docker compose run --rm elevation
    $ docker compose up -d

Configuration
-------------

.. list-table::
   :header-rows: 1

   * - Environment variable
     - Default
   * - ``TAWHIRI_WIND_DATASET_DIR``
     - ``/srv/tawhiri-datasets``
   * - ``TAWHIRI_ELEVATION_DATASET``
     - ``/srv/ruaumoko-dataset``
   * - ``TAWHIRI_MAX_WINDOW_DAYS``
     - ``14``, how far ahead a time may be requested
