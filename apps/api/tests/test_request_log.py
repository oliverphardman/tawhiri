import json
import logging

import pytest
from conftest import client_for

from tawhiri.api.request_log import MAX_BODY_BYTES


@pytest.fixture
def client(dataset_directory):
    return client_for(dataset_directory)


def entries(caplog):
    return [
        json.loads(r.getMessage())
        for r in caplog.records
        if r.name == "uvicorn.error.requests"
    ]


@pytest.fixture(autouse=True)
def capture(caplog):
    caplog.set_level(logging.INFO, logger="uvicorn.error.requests")


def test_logs_params_and_cloudfront_ip(client, caplog):
    client.get(
        "/api/v2/elevation?latitude=52&longitude=0",
        headers={"CloudFront-Viewer-Address": "203.0.113.7:51234"},
    )
    (entry,) = entries(caplog)
    assert entry["method"] == "GET"
    assert entry["path"] == "/api/v2/elevation"
    assert entry["params"] == [["latitude", "52"], ["longitude", "0"]]
    assert entry["ip"] == "203.0.113.7"
    assert entry["body"] == ""


def test_parses_ipv6_viewer_address(client, caplog):
    client.get(
        "/api/v2/datasets/latest",
        headers={"CloudFront-Viewer-Address": "[2001:db8::1]:443"},
    )
    assert entries(caplog)[0]["ip"] == "2001:db8::1"


def test_falls_back_to_socket_peer(client, caplog):
    client.get("/api/v2/datasets/latest")
    assert entries(caplog)[0]["ip"] == "testclient"


def test_logs_post_body_and_still_delivers_it(client, caplog):
    response = client.post("/api/v2/plan-drafts", json={"prompt": "a launch"})
    (entry,) = entries(caplog)
    assert json.loads(entry["body"]) == {"prompt": "a launch"}
    assert response.status_code != 422


def test_truncates_long_bodies(client, caplog):
    client.post("/api/v2/plan-drafts", content="x" * (MAX_BODY_BYTES + 10))
    (entry,) = entries(caplog)
    assert len(entry["body"]) == MAX_BODY_BYTES
    assert entry["body_truncated"] is True


def test_skips_internal_plan_run(client, caplog):
    client.post("/api/v2/internal/plans/run", json={})
    assert entries(caplog) == []
