from export_openapi import OPENAPI_PATH, render
from openapi_spec_validator import validate

from tawhiri.api.app import create_app


def test_specification_is_valid():
    validate(create_app().openapi())


def test_committed_specification_is_current():
    assert OPENAPI_PATH.read_text() == render(), (
        "Run: uv run python scripts/export_openapi.py"
    )
