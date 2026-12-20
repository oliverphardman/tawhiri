from datetime import UTC, datetime

import pytest
from botocore.exceptions import ClientError
from conftest import client_for

from tawhiri.api import caching
from tawhiri.assistant.drafter import PlanDrafter
from tawhiri.assistant.sites import load_sites
from tawhiri.errors import AssistantFailed, AssistantUnavailable

NOW = datetime(2026, 1, 1, 9, 30, tzinfo=UTC)

STANDARD_PLAN = {
    "profile": "standard",
    "launch_latitude": 51.7,
    "launch_longitude": -1.96,
    "ascent_rate": 5,
    "burst_altitude": {"min": 28000, "max": 32000},
    "descent_rate": 6,
}


class FakeRuntime:
    def __init__(self, *plans):
        self.plans = list(plans)
        self.calls = []

    def converse(self, **request):
        self.calls.append(request)
        plan = self.plans.pop(0)
        call = {"toolUseId": "call", "name": "submit_plan", "input": plan}
        content = [{"text": plan}] if isinstance(plan, str) else [{"toolUse": call}]
        return {"output": {"message": {"role": "assistant", "content": content}}}


def drafter(*plans):
    runtime = FakeRuntime(*plans)
    return PlanDrafter(runtime, "model-id", lambda: NOW), runtime


def test_returns_the_validated_patch():
    plan = drafter(STANDARD_PLAN)[0].draft("A standard flight from Cirencester")

    assert plan.launch_latitude == 51.7
    assert plan.burst_altitude.min == 28000
    assert plan.descent_rate.is_fixed


def test_a_description_may_mention_only_some_fields():
    patch = drafter({"launch_latitude": 51.7, "launch_longitude": -1.96})[0].draft(
        "From Cirencester"
    )

    assert patch.model_dump(exclude_unset=True) == {
        "launch_latitude": 51.7,
        "launch_longitude": -1.96,
    }


def test_gives_the_model_the_schema_the_prompt_and_today():
    instance, runtime = drafter(STANDARD_PLAN)

    instance.draft("Launch from Reading tomorrow")

    (call,) = runtime.calls
    assert call["modelId"] == "model-id"
    assert call["messages"][0]["content"] == [{"text": "Launch from Reading tomorrow"}]
    assert "2026-01-01" in call["system"][0]["text"]
    tool = call["toolConfig"]["tools"][0]["toolSpec"]
    assert "launch_latitude" in tool["inputSchema"]["json"]["properties"]
    assert call["toolConfig"]["toolChoice"] == {"tool": {"name": tool["name"]}}


def test_reports_what_was_wrong_to_the_model_and_retries():
    invalid = {**STANDARD_PLAN, "launch_latitude": 951}
    instance, runtime = drafter(invalid, STANDARD_PLAN)

    plan = instance.draft("Launch from Reading")

    assert plan.launch_latitude == 51.7
    result = runtime.calls[1]["messages"][-1]["content"][0]["toolResult"]
    assert result["status"] == "error"
    assert "launch_latitude" in result["content"][0]["text"]


def test_fails_when_the_model_keeps_returning_an_invalid_plan():
    invalid = {**STANDARD_PLAN, "launch_latitude": 951}
    instance, _ = drafter(invalid, invalid)

    with pytest.raises(AssistantFailed, match="launch_latitude"):
        instance.draft("Launch from Reading")


def test_reports_a_refusal_from_bedrock_as_unavailable():
    class Refusing:
        def converse(self, **request):
            raise ClientError(
                {
                    "Error": {
                        "Code": "ThrottlingException",
                        "Message": "Slow down 123456789012",
                    }
                },
                "Converse",
            )

    instance = PlanDrafter(Refusing(), "model-id", lambda: NOW)

    with pytest.raises(AssistantUnavailable, match="ThrottlingException") as raised:
        instance.draft("Launch from Reading")

    assert "Slow down ************" in str(raised.value)


def test_fails_when_the_model_does_not_submit_a_plan():
    with pytest.raises(AssistantFailed):
        drafter("I cannot help with that.")[0].draft("Hello")


def post(dataset_directory, prompt, *plans):
    client = client_for(dataset_directory, drafter=drafter(*plans)[0] if plans else None)
    return client.post("/api/v2/plan-drafts", json={"prompt": prompt})


def test_endpoint_returns_only_the_fields_the_description_mentions(dataset_directory):
    mentioned = {"launch_longitude": -1.96, "window": {"start_time": "10:00"}}

    response = post(dataset_directory, "A flight", mentioned)

    assert response.status_code == 200
    assert response.headers["cache-control"] == caching.NEVER
    assert response.json() == {
        "launch_longitude": -1.96,
        "window": {"start_time": "10:00:00"},
    }


def test_endpoint_leaves_out_fields_the_model_nulled(dataset_directory):
    response = post(
        dataset_directory, "A flight", {"launch_latitude": 51.7, "rules": None}
    )

    assert response.json() == {"launch_latitude": 51.7}


def test_endpoint_is_unavailable_without_a_model(dataset_directory):
    response = post(dataset_directory, "A flight")

    assert response.status_code == 503
    assert response.headers["content-type"] == "application/problem+json"


def test_endpoint_reports_an_unusable_answer(dataset_directory):
    assert post(dataset_directory, "A flight", "No", "No").status_code == 502


@pytest.mark.parametrize("prompt", ["", "   ", "x" * 1001])
def test_endpoint_rejects_prompts_that_are_empty_or_too_long(dataset_directory, prompt):
    assert post(dataset_directory, prompt).status_code == 400


def test_tells_the_model_where_the_launch_sites_are():
    instance, runtime = drafter(STANDARD_PLAN)

    instance.draft("Launch from Reading")

    system = runtime.calls[0]["system"][0]["text"]
    assert "Reading (51.4661533, -0.9822075)" in system
    assert "Cirencester (51.711128, -1.962302)" in system


def test_the_bundled_sites_are_the_ones_the_web_app_lists():
    assert [site["name"] for site in load_sites()] == ["Cirencester", "Reading"]
