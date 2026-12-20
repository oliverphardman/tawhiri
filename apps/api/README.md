# Tawhiri API

## API

Version 2 is described by [docs/openapi.yaml](docs/openapi.yaml), with
behaviour that the specification cannot express in [docs/api.rst](docs/api.rst).
A running server also serves interactive documentation at `/api/v2/docs`, and an
[MCP server](docs/mcp.rst) for AI assistants at `/api/v2/mcp`.

## Setup

Needs [uv](https://docs.astral.sh/uv/), Python 3.11 or later and a C compiler.

```bash
uv sync --all-extras
uv run tawhiri-ingest daemon      # keep running; fetches elevation and forecasts
uv run uvicorn --factory tawhiri.api.app:create_app
```

Run these from this directory. To use Docker instead, see the
[repository README](../../README.md).

`uv sync` also rebuilds the Cython extensions after a `.pyx` file changes. Allow
about 140 GB of space for all three forecast providers; see
[docs/wind_data.rst](docs/wind_data.rst).

| Environment variable          | Default                                                                 |
| ----------------------------- | ----------------------------------------------------------------------- |
| `TAWHIRI_DATA`                | `/srv/tawhiri-data`, a directory or `s3://bucket/prefix`                |
| `TAWHIRI_CACHE_MB`            | `512`, memory each process uses to keep data it has read                |
| `TAWHIRI_MAX_WINDOW_DAYS`     | `14`, how far ahead a time may be requested                             |
| `TAWHIRI_CDN_DISTRIBUTION_ID` | unset; a CloudFront distribution the downloader invalidates on new data |
| `TAWHIRI_ASSISTANT_MODEL`     | unset; a Bedrock model or inference profile id that drafts plans        |

Storing the data in S3 needs the `s3` extra and the usual AWS credentials.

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
