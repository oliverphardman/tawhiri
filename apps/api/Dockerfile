FROM ghcr.io/astral-sh/uv:python3.13-trixie-slim AS source

RUN apt-get update && \
  apt-get install -y --no-install-recommends build-essential && \
  rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY pyproject.toml uv.lock setup.py README.md ./
COPY tawhiri ./tawhiri

FROM source AS build-api
RUN uv sync --locked --no-dev --no-editable --extra s3

FROM source AS build-ingest
RUN uv sync --locked --no-dev --no-editable --extra ingest --extra s3

FROM python:3.13-slim-trixie AS runtime

RUN useradd --system --uid 10001 tawhiri && \
  install -d -o tawhiri /srv/tawhiri-data
ENV PATH=/app/.venv/bin:$PATH \
  TAWHIRI_DATA=/srv/tawhiri-data
USER tawhiri

FROM runtime AS ingest
COPY --from=build-ingest /app/.venv /app/.venv
VOLUME /tmp
ENTRYPOINT ["tawhiri-ingest"]
CMD ["daemon"]

FROM runtime AS api
COPY --from=build-api /app/.venv /app/.venv
# Lets the same image run as a Lambda function; it does nothing elsewhere.
COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:1.1.0 /lambda-adapter /opt/extensions/lambda-adapter
EXPOSE 8000/tcp
HEALTHCHECK CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/v2/openapi.json', timeout=5)"]
CMD ["uvicorn", "--factory", "tawhiri.api.app:create_app", "--host", "0.0.0.0", "--port", "8000"]
