from pathlib import Path

import yaml

from tawhiri.api.app import create_app

OPENAPI_PATH = Path(__file__).resolve().parent.parent / "docs" / "openapi.yaml"


def render():
    return yaml.safe_dump(create_app().openapi(), sort_keys=False, width=88)


if __name__ == "__main__":
    OPENAPI_PATH.write_text(render())
