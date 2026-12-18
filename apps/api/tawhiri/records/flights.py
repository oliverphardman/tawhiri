from tawhiri.records import identifiers
from tawhiri.records.models import FlightRecord
from tawhiri.timestamps import format_datetime


def forecast_datasets(forecast):
    return {
        name: format_datetime(run_time) for name, run_time in forecast.run_times.items()
    }


def build_flight(profile, parameters, forecast, prediction):
    failed = prediction.error is not None
    return FlightRecord(
        id=identifiers.flight_id(
            profile, parameters, forecast.versions, prediction.commencement
        ),
        profile=profile,
        commencement=prediction.commencement,
        parameters=parameters,
        datasets=forecast_datasets(forecast),
        attributions=forecast.attributions,
        warnings=prediction.warnings,
        trajectory=None
        if failed
        else {
            "apex": prediction.apex,
            "points": [
                [point.time, point.latitude, point.longitude, point.altitude]
                for point in prediction.points
            ],
        },
        error=prediction.error,
    )
