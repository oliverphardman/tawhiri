# T&#257;whirim&#257;tea

[![Documentation Status](https://readthedocs.org/projects/tawhiri/badge/?version=latest)](https://readthedocs.org/projects/tawhiri/?badge=latest)

## Introduction

Tawhiri is the name given to the next version of the CUSF Landing Prediction
Software, which will probably be different enough from the current version
(see below) to warrant a new name.

The name comes from a
[M&#257;ori](http://en.wikipedia.org/wiki/M%C4%81ori_people)
god of weather, which rather aptly
&ldquo;drove Tangaroa and his progeny into the sea &rdquo;
[(WP)](http://en.wikipedia.org/wiki/Tawhiri).

This repository is a fork of the original [CUSF repository](https://github.com/cuspaceflight/tawhiri) with the following additions:
* Docker container build scripts.
* Reverse predictions, allowing estimation of balloon launch sites.
* KML and CSV formatted responses.

### SondeHub Tawhiri Instance
An instance of this predictor is used within the [SondeHub](https://sondehub.org) Radiosonde and Amateur balloon tracking database and mapping system, with its API available at https://api.v2.sondehub.org/tawhiri (the v1 API).

Please note this API is intended for use by the SondeHub and SondeHub-Amateur tracker websites, for other internal SondeHub use, and limited use by other amateur high-altitude-ballooning applications (e.g. ChaseMapper). If you intend to use this API heavily, or in a commercial setting, please [contact us](https://github.com/projecthorus/sondehub-infra/wiki#contacts) to discuss options. Heavy use of this API may result in it rate limiting or IP blocks. 


## More information

Please see the [CUSF wiki](http://www.cusf.co.uk/wiki/), which contains pages
on [Tawhiri](http://www.cusf.co.uk/wiki/tawhiri:start) and [prediction in
general](http://www.cusf.co.uk/wiki/landing_predictor).

[More detailed API and setup documentation](http://tawhiri.cusf.co.uk/).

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

Or with Docker:

```bash
docker compose run --rm elevation
docker compose up -d
```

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
uv run pytest
uv run ruff check .
uv run python scripts/export_openapi.py
```

## Data sources

NOAA GFS data is in the public domain. ECMWF open data is licensed under
CC BY 4.0, and Met Office data is British Crown copyright, licensed under
CC BY-SA 4.0.

## License

Tawhiri is Copyright 2014 (see AUTHORS & individual files) and licensed under
the [GNU GPL 3](http://gplv3.fsf.org/) (see LICENSE).
