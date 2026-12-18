import json
import logging
import os
from abc import ABC, abstractmethod
from concurrent.futures import ThreadPoolExecutor

logger = logging.getLogger(__name__)

_THREADS = 2


class PlanDispatcher(ABC):
    @abstractmethod
    def dispatch(self, plan_id, token): ...


class ThreadDispatcher(PlanDispatcher):
    def __init__(self, run):
        self._run = run
        self._executor = ThreadPoolExecutor(_THREADS)

    def dispatch(self, plan_id, token):
        self._executor.submit(self._run, plan_id, token)


class InlineDispatcher(PlanDispatcher):
    def __init__(self, run):
        self._run = run

    def dispatch(self, plan_id, token):
        self._run(plan_id, token)


class LambdaDispatcher(PlanDispatcher):
    """Has this function invoke itself, so the plan has an invocation to run in."""

    def __init__(self, function_name, client=None):
        self._function_name = function_name
        self._client = client or _lambda_client()

    def dispatch(self, plan_id, token):
        self._client.invoke(
            FunctionName=self._function_name,
            InvocationType="Event",
            Payload=json.dumps({"plan_id": plan_id, "token": token}).encode(),
        )


def _lambda_client():
    try:
        import boto3
    except ImportError as error:
        raise RuntimeError(
            "Lambda dispatch needs the 's3' extra to be installed."
        ) from error
    return boto3.client("lambda")


def open_dispatcher(run):
    function_name = os.environ.get("AWS_LAMBDA_FUNCTION_NAME")
    return LambdaDispatcher(function_name) if function_name else ThreadDispatcher(run)
