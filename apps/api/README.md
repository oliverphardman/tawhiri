# Tawhiri API

## API

Version 2 is described by [docs/openapi.yaml](docs/openapi.yaml), with
behaviour that the specification cannot express in [docs/api.rst](docs/api.rst).
A running server also serves interactive documentation at `/api/v2/docs`.

## Setup

Needs [uv](https://docs.astral.sh/uv/), Python 3.11 or later and a C compiler.

```bash
uv sync --all-extras
uv run tawhiri-ingest elevation   # once, 7.5 GB
uv run tawhiri-ingest daemon      # keep running; fetches the forecasts
uv run uvicorn --factory tawhiri.api.app:create_app
```

Run these from this directory. To use Docker instead, see the
[repository README](../../README.md).

`uv sync` also rebuilds the Cython extensions after a `.pyx` file changes. Allow
about 130 GB of disk for all three forecast providers; see
[docs/wind_data.rst](docs/wind_data.rst).

| Environment variable | Default |
| --- | --- |
| `TAWHIRI_WIND_DATASET_DIR` | `/srv/tawhiri-datasets` |
| `TAWHIRI_ELEVATION_DATASET` | `/srv/ruaumoko-dataset` |
| `TAWHIRI_MAX_WINDOW_DAYS` | `14`, how far ahead a time may be requested |

### Development

```bash
pnpm run lint
pnpm run format
pnpm test
uv run python scripts/export_openapi.py
```

## Data sources

NOAA GFS data is in the public domain. ECMWF open data is licensed under
CC BY 4.0, and Met Office data is British Crown copyright, licensed under
CC BY-SA 4.0.

## More information

The [CUSF wiki](http://www.cusf.co.uk/wiki/) has pages on
[Tawhiri](http://www.cusf.co.uk/wiki/tawhiri:start) and
[prediction in general](http://www.cusf.co.uk/wiki/landing_predictor).
