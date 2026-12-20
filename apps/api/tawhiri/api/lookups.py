from tawhiri.api.schemas import DatasetResponse, ElevationResponse, ForecastDataset
from tawhiri.providers import COMBINED
from tawhiri.timestamps import format_datetime, format_timestamp


def elevation_at(elevation, latitude, longitude):
    return ElevationResponse(
        latitude=latitude,
        longitude=longitude,
        altitude=elevation.get(latitude, longitude % 360),
    )


def latest_datasets(catalogue, now):
    selection = catalogue.select([COMBINED])
    return DatasetResponse(
        datasets=[
            ForecastDataset(
                provider=source.provider.name,
                dataset=format_datetime(source.latest.run_time),
                version=source.version,
                forecast_start=format_timestamp(source.start),
                forecast_end=format_timestamp(source.end),
                stale=source.is_stale(now),
            )
            for source in selection.sources
        ]
    )
