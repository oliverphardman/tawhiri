import os
from dataclasses import dataclass

from tawhiri import limits


@dataclass(frozen=True)
class Settings:
    data: str = "/srv/tawhiri-data"
    cache_megabytes: int = 512
    max_window_days: int = limits.DEFAULT_MAX_WINDOW_DAYS
    cdn_distribution_id: str | None = None

    def __post_init__(self):
        if self.max_window_days < 1:
            raise ValueError("TAWHIRI_MAX_WINDOW_DAYS must be at least 1.")
        if self.cache_megabytes < 1:
            raise ValueError("TAWHIRI_CACHE_MB must be at least 1.")

    @classmethod
    def from_environment(cls):
        return cls(
            data=os.environ.get("TAWHIRI_DATA", cls.data),
            cdn_distribution_id=os.environ.get("TAWHIRI_CDN_DISTRIBUTION_ID") or None,
            cache_megabytes=int(os.environ.get("TAWHIRI_CACHE_MB", cls.cache_megabytes)),
            max_window_days=int(
                os.environ.get("TAWHIRI_MAX_WINDOW_DAYS", cls.max_window_days)
            ),
        )
