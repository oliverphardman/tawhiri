from datetime import UTC, timedelta

import pytest
from fastapi.testclient import TestClient
from synthetic import RUN_TIME, FlatElevation, write_dataset

from tawhiri.api.app import create_app
from tawhiri.dataset import Dataset
from tawhiri.wind import NoaaProvider, ProviderRegistry

NOW = RUN_TIME.replace(tzinfo=UTC) + timedelta(hours=1)


@pytest.fixture(scope="session")
def dataset_directory(tmp_path_factory):
    directory = tmp_path_factory.mktemp("datasets")
    write_dataset(directory)
    yield directory
    (directory / Dataset.filename(RUN_TIME, directory="")).unlink()


@pytest.fixture(scope="session")
def client(dataset_directory):
    app = create_app(
        providers=ProviderRegistry([NoaaProvider(str(dataset_directory))]),
        elevation=FlatElevation(),
        clock=lambda: NOW,
    )
    return TestClient(app, raise_server_exceptions=False)
