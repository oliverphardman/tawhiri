from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from synthetic import FlatElevation

from tawhiri import limits
from tawhiri.api.app import create_app
from tawhiri.config import Settings
from tawhiri.wind import NoaaProvider, ProviderRegistry


def test_window_defaults_to_14_days(monkeypatch):
    monkeypatch.delenv("TAWHIRI_MAX_WINDOW_DAYS", raising=False)

    assert Settings.from_environment().max_window_days == 14
    assert limits.DEFAULT_MAX_WINDOW_DAYS == 14


@pytest.mark.parametrize("value", ["0", "-1", "a fortnight", ""])
def test_invalid_window_is_rejected_at_startup(monkeypatch, value):
    monkeypatch.setenv("TAWHIRI_MAX_WINDOW_DAYS", value)

    with pytest.raises(ValueError):
        Settings.from_environment()


def test_environment_sets_the_window(monkeypatch, dataset_directory):
    monkeypatch.setenv("TAWHIRI_MAX_WINDOW_DAYS", "1")
    now = NoaaProvider(str(dataset_directory)).open().run_time + timedelta(hours=1)
    app = create_app(
        providers=ProviderRegistry([NoaaProvider(str(dataset_directory))]),
        elevation=FlatElevation(),
        clock=lambda: now,
    )

    response = TestClient(app).get(
        "/api/v2/predictions",
        params={
            "launch_latitude": 52,
            "launch_longitude": 0,
            "ascent_rate": 5,
            "burst_altitude": 30000,
            "descent_rate": 6,
            "commence_window_start_date": "2026-01-03",
        },
    )

    assert response.status_code == 400
    assert "within 1 days" in response.json()["detail"]
