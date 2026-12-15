import csv
from io import StringIO
from xml.etree import ElementTree

import pytest
from fastapi.testclient import TestClient
from synthetic import GROUND_ALTITUDE, FlatElevation

from tawhiri import limits
from tawhiri.api.app import create_app
from tawhiri.api.schemas import PredictionResponse, Problem
from tawhiri.wind import NoaaProvider, ProviderRegistry

URL = "/api/v2/predictions"
STANDARD = {
    "launch_latitude": 52.2,
    "launch_longitude": 0.1,
    "ascent_rate": 5,
    "burst_altitude": 30000,
    "descent_rate": 6,
    "commence_window_start_time": "01:00",
}
UNTIMED = {k: v for k, v in STANDARD.items() if k != "commence_window_start_time"}
FLOAT = {
    "profile": "float",
    "launch_latitude": 52.2,
    "launch_longitude": 0.1,
    "ascent_rate": 5,
    "float_altitude": 12000,
    "conclude_datetime": "2026-01-01T03:00:00Z",
}


def get(client, parameters, **changes):
    merged = parameters | changes
    return client.get(URL, params={k: v for k, v in merged.items() if v is not None})


def predictions_of(response):
    assert response.status_code == 200, response.text
    PredictionResponse.model_validate(response.json())
    return response.json()["output"]["predictions"]


def assert_problem(response, status, parameter=None):
    assert response.status_code == status, response.text
    assert response.headers["content-type"] == "application/problem+json"
    problem = Problem.model_validate(response.json())
    assert problem.status == status
    if parameter:
        assert [error.parameter for error in problem.errors] == [parameter]
    return problem


def test_params_are_omitted_by_default(client):
    assert "params" not in get(client, STANDARD).json()


def test_params_are_included_with_resolved_values(client):
    params = get(client, STANDARD, include_params="true").json()["params"]

    assert params["launch_altitude"] == GROUND_ALTITUDE
    assert params["dataset"] == "2026-01-01T00:00:00Z"
    assert params["commence_window_start_date"] == "2026-01-01"
    assert params["commence_interval"] == 3600
    assert "float_altitude" not in params


def test_commences_now_when_no_date_or_time_is_given(client):
    (prediction,) = predictions_of(get(client, STANDARD, commence_window_start_time=None))

    assert prediction["commence_datetime"] == "2026-01-01T01:00:00Z"


def test_today_without_a_time_commences_now(client):
    response = get(
        client,
        STANDARD,
        commence_window_start_date="2026-01-01",
        commence_window_start_time=None,
    )

    (prediction,) = predictions_of(response)
    assert prediction["commence_datetime"] == "2026-01-01T01:00:00Z"


def test_window_yields_one_prediction_per_interval(client):
    response = get(
        client, STANDARD, commence_window_end_time="03:00", commence_interval=3600
    )

    assert [p["commence_datetime"] for p in predictions_of(response)] == [
        "2026-01-01T01:00:00Z",
        "2026-01-01T02:00:00Z",
        "2026-01-01T03:00:00Z",
    ]


def test_trajectory_interval_sets_point_spacing(client):
    response = get(client, STANDARD, trajectory_prediction_interval=600)

    points = predictions_of(response)[0]["trajectory"]["points"]
    assert [p["datetime"] for p in points[:3]] == [
        "2026-01-01T01:00:00Z",
        "2026-01-01T01:10:00Z",
        "2026-01-01T01:20:00Z",
    ]


def test_accepts_negative_longitude(client):
    response = get(client, STANDARD, launch_longitude=-0.1, include_params="true")

    assert response.status_code == 200
    assert response.json()["params"]["launch_longitude"] == -0.1


def test_commencement_outside_forecast_is_reported_in_place(client):
    response = get(
        client,
        STANDARD,
        commence_window_start_time="20:00",
        commence_window_start_date="2026-01-08",
        commence_window_end_date="2026-01-09",
    )

    inside, outside = predictions_of(response)
    assert inside["trajectory"]["points"]
    assert "trajectory" not in outside
    assert outside["error"]["title"] == "Prediction failed"


def test_flight_leaving_the_forecast_area_is_not_a_server_error(client):
    response = get(client, STANDARD, launch_latitude=89.9999, burst_altitude=40000)

    assert response.status_code == 200, response.text


def test_no_commencement_within_the_forecast_is_a_bad_request(client):
    response = get(client, STANDARD, commence_window_start_date="2026-01-12")

    assert "forecast" in assert_problem(response, 400).detail


@pytest.mark.parametrize(
    "parameter, value",
    [
        ("launch_latitude", 91),
        ("launch_latitude", "nan"),
        ("launch_longitude", 360),
        ("launch_altitude", "inf"),
        ("ascent_rate", 0.1),
        ("ascent_rate", None),
        ("descent_rate", "fast"),
        ("burst_altitude", 100),
        ("burst_altitude", None),
        ("float_altitude", 20000),
        ("commence_window_start_date", "2026-01-01T00:00:00Z"),
        ("commence_window_start_date", "1767225600"),
        ("commence_window_start_date", "9999-12-31"),
        ("commence_window_start_date", "2025-12-31"),
        ("commence_window_start_time", "00:59"),
        ("commence_window_end_date", "2025-12-31"),
        ("commence_window_end_date", "2100-12-31"),
        ("commence_window_start_time", "25:00"),
        ("commence_window_start_time", "3600"),
        ("commence_window_start_time", "01:00+01:00"),
        ("commence_interval", 299),
        ("trajectory_prediction_interval", 4),
        ("trajectory_prediction_interval", 3601),
        ("dataset", "1767225600"),
        ("dataset", "2026-01-01T00:00:00"),
        ("dataset_providers", "gfs"),
        ("dataset_providers", "combined,noaa"),
        ("dataset_providers", "ecmwf"),
        ("dataset_providers", "noaa,metoffice"),
        ("time_direction", 0),
        ("format", "xml"),
        ("include_params", "maybe"),
        ("profile", "reverse_profile"),
        ("launch_datetime", "2026-01-01T00:00:00Z"),
    ],
)
def test_invalid_parameter_is_a_bad_request(client, parameter, value):
    assert_problem(get(client, STANDARD, **{parameter: value}), 400, parameter)


def test_end_time_requires_start_time(client):
    response = get(
        client,
        STANDARD,
        commence_window_start_time=None,
        commence_window_end_time="03:00",
    )

    assert_problem(response, 400, "commence_window_start_time")


def test_interval_must_fit_the_window(client):
    response = get(
        client, STANDARD, commence_window_end_time="01:30", commence_interval=3600
    )

    assert_problem(response, 400, "commence_interval")


def test_default_interval_may_exceed_the_window(client):
    response = get(client, STANDARD, commence_window_end_time="01:30")

    assert len(predictions_of(response)) == 1


def test_too_many_commencements_is_a_bad_request(client):
    response = get(
        client,
        STANDARD,
        commence_window_start_time=None,
        commence_window_end_date="2026-01-05",
        commence_interval=300,
    )

    assert str(limits.MAX_COMMENCEMENTS) in assert_problem(response, 400).detail


def test_too_many_points_is_a_bad_request(client, monkeypatch):
    monkeypatch.setattr(limits, "MAX_TRAJECTORY_POINTS", 10)

    assert "points" in assert_problem(get(client, STANDARD), 400).detail


def test_commencement_after_conclusion_is_reported_in_place(client):
    response = get(
        client,
        FLOAT,
        commence_window_start_time="01:00",
        commence_window_end_time="04:00",
    )

    results = predictions_of(response)
    assert ["error" in result for result in results] == [False, False, True, True]


def test_failed_predictions_count_towards_the_point_limit(client, monkeypatch):
    monkeypatch.setattr(limits, "MAX_TRAJECTORY_POINTS", 100)

    response = get(client, FLOAT, conclude_datetime="2026-01-14T00:00:00Z")

    assert "points" in assert_problem(response, 400).detail


def test_extreme_altitude_is_not_a_server_error(client):
    response = get(client, STANDARD, burst_altitude=100_000)

    assert response.status_code == 200, response.text


@pytest.mark.parametrize(
    "changes, parameter",
    [
        ({"conclude_datetime": None}, "conclude_datetime"),
        ({"conclude_datetime": "2025-12-31T00:00:00Z"}, "conclude_datetime"),
        ({"conclude_datetime": "2026-01-16T00:00:00Z"}, "conclude_datetime"),
        ({"burst_altitude": 30000}, "burst_altitude"),
        ({"time_direction": -1, "launch_altitude": 500}, "time_direction"),
    ],
)
def test_invalid_float_request(client, changes, parameter):
    assert_problem(get(client, FLOAT, **changes), 400, parameter)


@pytest.mark.parametrize(
    "changes, parameter",
    [
        ({"launch_altitude": None}, "launch_altitude"),
        ({"burst_altitude": 30000}, "burst_altitude"),
    ],
)
def test_invalid_reverse_request(client, changes, parameter):
    reverse = STANDARD | {
        "time_direction": -1,
        "launch_altitude": 8000,
        "burst_altitude": None,
        "descent_rate": None,
    }

    assert_problem(get(client, reverse, **changes), 400, parameter)


def test_unknown_dataset_is_not_found(client):
    assert_problem(get(client, STANDARD, dataset="2025-01-01T00:00:00Z"), 404)


def test_explicit_dataset_accepts_an_offset(client):
    response = get(client, STANDARD, dataset="2026-01-01T01:00:00+01:00")

    assert response.status_code == 200, response.text


def test_csv_output(client):
    response = get(client, STANDARD, format="csv")

    rows = list(csv.DictReader(StringIO(response.text)))
    assert response.headers["content-type"].startswith("text/csv")
    assert response.headers["content-disposition"] == (
        'attachment; filename="2026-01-01_52.2000_0.1000_standard.csv"'
    )
    assert rows[0]["commence_datetime"] == "2026-01-01T01:00:00Z"
    assert rows[0]["error"] == ""


def test_kml_output(client):
    response = get(client, STANDARD, format="kml")

    namespace = {"kml": "http://www.opengis.net/kml/2.2"}
    root = ElementTree.fromstring(response.content)
    names = [
        element.text for element in root.findall(".//kml:Placemark/kml:name", namespace)
    ]
    assert names == ["Flight path", "Start", "Apex", "End"]


def test_elevation(client):
    response = client.get("/api/v2/elevation", params={"latitude": 52, "longitude": 0})

    assert response.json() == {
        "latitude": 52,
        "longitude": 0,
        "altitude": GROUND_ALTITUDE,
    }


def test_latest_dataset(client):
    assert client.get("/api/v2/datasets/latest").json() == {
        "provider": "noaa",
        "dataset": "2026-01-01T00:00:00Z",
        "forecast_start": "2026-01-01T00:00:00Z",
        "forecast_end": "2026-01-09T00:00:00Z",
    }


def test_unknown_route_is_a_problem(client):
    assert_problem(client.get("/api/v1/"), 404)


def test_missing_wind_data_is_unavailable(tmp_path):
    app = create_app(
        providers=ProviderRegistry([NoaaProvider(str(tmp_path))]),
        elevation=FlatElevation(),
    )

    assert_problem(TestClient(app).get(URL, params=UNTIMED), 503)


def test_unexpected_errors_do_not_leak_details(dataset_directory):
    class BrokenElevation:
        def get(self, lat, lng):
            raise RuntimeError("secret detail")

    app = create_app(
        providers=ProviderRegistry([NoaaProvider(str(dataset_directory))]),
        elevation=BrokenElevation(),
    )
    client = TestClient(app, raise_server_exceptions=False)

    problem = assert_problem(client.get(URL, params=UNTIMED), 500)

    assert "secret" not in problem.detail
