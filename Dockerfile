FROM ghcr.io/astral-sh/uv:python3.13-trixie-slim AS build

RUN apt-get update && \
  apt-get install -y --no-install-recommends build-essential && \
  rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY pyproject.toml uv.lock setup.py README.md ./
COPY tawhiri ./tawhiri
RUN uv sync --locked --no-dev --no-editable

FROM python:3.13-slim-trixie

RUN useradd --system tawhiri
COPY --from=build /app/.venv /app/.venv
ENV PATH=/app/.venv/bin:$PATH
USER tawhiri
EXPOSE 8000/tcp

CMD ["uvicorn", "--factory", "tawhiri.api.app:create_app", "--host", "0.0.0.0", "--port", "8000", "--workers", "12"]
