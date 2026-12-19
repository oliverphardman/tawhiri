from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from synthetic import RUN_TIME, FlatElevation, run_directory, write_dataset

from tawhiri.api.app import create_app
from tawhiri.config import Settings
from tawhiri.records.dispatch import InlineDispatcher

NOW = RUN_TIME + timedelta(hours=1)


def client_for(directory, *, elevation=None, now=NOW, drafter=None, **settings):
    app = create_app(
        Settings(data=str(directory), **settings),
        elevation=elevation or FlatElevation(),
        clock=lambda: now,
        dispatcher=InlineDispatcher,
        drafter=drafter,
    )
    return TestClient(app, raise_server_exceptions=False)


@pytest.fixture(scope="session")
def dataset_directory(tmp_path_factory):
    directory = tmp_path_factory.mktemp("datasets")
    write_dataset(directory)
    yield directory
    for file in run_directory(directory).iterdir():
        file.unlink()


@pytest.fixture(scope="session")
def client(dataset_directory):
    return client_for(dataset_directory)
