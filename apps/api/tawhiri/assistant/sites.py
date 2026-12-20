import json
from importlib import resources


def load_sites():
    return json.loads(
        resources.files(__package__).joinpath("sites.json").read_text(encoding="utf-8")
    )
