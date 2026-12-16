import json
from datetime import datetime
from pathlib import Path

import pytest
from synthetic import GROUND_ALTITUDE

REFERENCE = json.loads(
    (Path(__file__).parent / "fixtures" / "v1_reference.json").read_text()
)
LAUNCH = {
    "launch_latitude": 52.2,
    "launch_longitude": 0.1,
    "launch_altitude": GROUND_ALTITUDE,
    "ascent_rate": 5,
    "commence_window_start_date": "2026-01-01",
}


def points_for(client, **parameters):
    response = client.get("/api/v2/predictions", params=parameters)
    assert response.status_code == 200, response.text
    (prediction,) = response.json()["output"]["predictions"]
    return prediction["trajectory"]


def assert_matches(points, stages):
    expected = stages[0] + stages[1][1:]
    assert len(points) == len(expected)
    for point, (time, latitude, longitude, altitude) in zip(
        points, expected, strict=True
    ):
        actual_time = datetime.fromisoformat(point["datetime"]).timestamp()
        assert actual_time == pytest.approx(time, abs=0.01)
        assert point["latitude"] == pytest.approx(latitude, abs=1e-6)
        assert point["longitude"] == pytest.approx(longitude, abs=1e-6)
        assert point["altitude"] == pytest.approx(altitude, abs=0.01)


def test_standard_profile_matches_v1(client):
    trajectory = points_for(
        client,
        **LAUNCH,
        commence_window_start_time="01:00",
        burst_altitude=30000,
        descent_rate=6,
    )

    assert_matches(trajectory["points"], REFERENCE["standard"])
    assert trajectory["apex"] == len(REFERENCE["standard"][0]) - 1


def test_float_profile_matches_v1(client):
    trajectory = points_for(
        client,
        **LAUNCH,
        profile="float",
        commence_window_start_time="01:00",
        float_altitude=12000,
        conclude_datetime="2026-01-01T03:00:00Z",
    )

    assert_matches(trajectory["points"], REFERENCE["float"])
    assert trajectory["apex"] is None


def test_reverse_prediction_reaches_the_same_launch_site_as_v1(client):
    trajectory = points_for(
        client,
        **LAUNCH | {"launch_longitude": 4.0, "launch_altitude": 8000},
        commence_window_start_time="02:00",
        time_direction=-1,
    )

    landing = trajectory["points"][-1]
    _, latitude, longitude, altitude = REFERENCE["reverse"][-1][-1]
    assert landing["latitude"] == pytest.approx(latitude, abs=1e-3)
    assert landing["longitude"] == pytest.approx(longitude, abs=1e-3)
    assert landing["altitude"] == pytest.approx(altitude, abs=5)
    assert trajectory["apex"] is None
    times = [point["datetime"] for point in trajectory["points"]]
    assert times == sorted(times, reverse=True)
