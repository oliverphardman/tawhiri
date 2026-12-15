import os
from dataclasses import dataclass

from tawhiri import limits
from tawhiri.dataset import Dataset
from tawhiri.elevation import ElevationDataset


@dataclass(frozen=True)
class Settings:
    wind_dataset_dir: str = Dataset.DEFAULT_DIRECTORY
    elevation_dataset: str = ElevationDataset.DEFAULT_PATH
    max_window_days: int = limits.DEFAULT_MAX_WINDOW_DAYS

    def __post_init__(self):
        if self.max_window_days < 1:
            raise ValueError("TAWHIRI_MAX_WINDOW_DAYS must be at least 1.")

    @classmethod
    def from_environment(cls):
        return cls(
            wind_dataset_dir=os.environ.get(
                "TAWHIRI_WIND_DATASET_DIR", cls.wind_dataset_dir
            ),
            elevation_dataset=os.environ.get(
                "TAWHIRI_ELEVATION_DATASET", cls.elevation_dataset
            ),
            max_window_days=int(
                os.environ.get("TAWHIRI_MAX_WINDOW_DAYS", cls.max_window_days)
            ),
        )
