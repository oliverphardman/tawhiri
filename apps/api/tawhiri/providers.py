from dataclasses import dataclass


@dataclass(frozen=True)
class Gap:
    below_hpa: float
    above_hpa: float
    altitudes: str


@dataclass(frozen=True)
class Provider:
    name: str
    label: str
    attribution: str
    gap: Gap | None = None


NOAA = Provider("noaa", "NOAA", "Wind data from the NOAA Global Forecast System.")
ECMWF = Provider(
    "ecmwf",
    "ECMWF",
    "Contains ECMWF open data, licensed under CC BY 4.0.",
    Gap(50, 10, "~20.5 - 31 km"),
)
METOFFICE = Provider(
    "metoffice",
    "Met Office",
    "Contains British Crown copyright data from the Met Office, licensed under "
    "CC BY-SA 4.0, resampled by Tawhiri.",
)

PROVIDERS = (NOAA, ECMWF, METOFFICE)
COMBINED = "combined"
PROVIDER_NAMES = tuple(provider.name for provider in PROVIDERS)
