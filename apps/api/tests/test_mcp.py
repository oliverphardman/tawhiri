import pytest
from conftest import client_for
from synthetic import GROUND_ALTITUDE
from test_api import STANDARD
from test_plans_api import BASE

URL = "/api/v2/mcp"
HEADERS = {"Accept": "application/json, text/event-stream"}
MILESTONES = {"launch", "apex", "landing"}


@pytest.fixture(scope="module")
def mcp(dataset_directory):
    with client_for(dataset_directory) as client:
        yield client


def rpc(client, method, params=None, request_id=1):
    response = client.post(
        URL,
        headers=HEADERS,
        json={"jsonrpc": "2.0", "id": request_id, "method": method, "params": params},
    )
    assert response.status_code == 200, response.text
    return response.json()


def call(client, tool, **arguments):
    result = rpc(client, "tools/call", {"name": tool, "arguments": arguments})["result"]
    return result["isError"], result[
        "structuredContent"
    ] if "structuredContent" in result else result["content"][0]["text"]


def test_lists_every_tool(mcp):
    tools = rpc(mcp, "tools/list")["result"]["tools"]

    assert {tool["name"] for tool in tools} == {
        "predict_flight",
        "get_flight",
        "create_plan",
        "get_plan",
        "get_flight_set",
        "get_elevation",
        "get_latest_dataset",
    }


def test_read_only_tools_are_marked(mcp):
    tools = {t["name"]: t for t in rpc(mcp, "tools/list")["result"]["tools"]}

    assert tools["get_plan"]["annotations"]["readOnlyHint"] is True
    assert tools["create_plan"]["annotations"]["readOnlyHint"] is False


def test_predicts_a_flight_with_milestones_only(mcp):
    failed, output = call(mcp, "predict_flight", query=STANDARD)

    assert not failed
    (flight,) = output["flights"]
    assert set(flight["milestones"]) == MILESTONES
    assert flight["milestones"]["launch"]["altitude"] == GROUND_ALTITUDE
    assert flight["milestones"]["apex"]["altitude"] == pytest.approx(30000, abs=100)
    assert flight["trajectory"] is None


def test_predicts_a_flight_with_every_point(mcp):
    _, output = call(mcp, "predict_flight", query=STANDARD, include_trajectory=True)

    (flight,) = output["flights"]
    assert flight["trajectory"]["points"][0] == flight["milestones"]["launch"]
    assert flight["trajectory"]["points"][-1] == flight["milestones"]["landing"]


def test_invalid_prediction_names_the_parameter(mcp):
    failed, message = call(mcp, "predict_flight", query={**STANDARD, "burst_altitude": 1})

    assert failed
    assert "burst_altitude" in message


def test_gets_a_predicted_flight(mcp):
    _, predicted = call(mcp, "predict_flight", query=STANDARD)
    flight_id = predicted["flights"][0]["id"]

    failed, flight = call(mcp, "get_flight", flight_id=flight_id)

    assert not failed
    assert flight["id"] == flight_id
    assert flight["milestones"] == predicted["flights"][0]["milestones"]


def test_unknown_flight_is_an_error(mcp):
    failed, message = call(
        mcp, "get_flight", flight_id="00000000-0000-4000-8000-000000000000"
    )

    assert failed
    assert "No such" in message


def test_searches_a_plan_to_its_flights(mcp):
    failed, plan = call(mcp, "create_plan", plan=BASE)
    assert not failed

    _, status = call(mcp, "get_plan", plan_id=plan["id"])
    assert status["status"] == "complete"

    _, flight_set = call(mcp, "get_flight_set", set_id=status["flight_set_id"])
    assert flight_set["plan_id"] == plan["id"]
    assert flight_set["summary"]["matched"] == len(flight_set["flights"]) > 0
    assert all(f["adjustment"] is not None for f in flight_set["flights"])
    assert all(f["trajectory"] is None for f in flight_set["flights"])


def test_invalid_plan_is_an_error(mcp):
    failed, _ = call(mcp, "create_plan", plan={**BASE, "ascent_rate": -1})

    assert failed


def test_gets_elevation(mcp):
    failed, elevation = call(mcp, "get_elevation", query={"latitude": 52, "longitude": 0})

    assert not failed
    assert elevation["altitude"] == GROUND_ALTITUDE


def test_gets_latest_dataset(mcp):
    failed, latest = call(mcp, "get_latest_dataset")

    assert not failed
    assert [d["provider"] for d in latest["datasets"]] == ["noaa"]


def test_rest_routes_are_unaffected(mcp):
    assert mcp.get("/api/v2/datasets/latest").status_code == 200
    assert mcp.get("/api/v2/nothing").status_code == 404
