from datetime import UTC, datetime

from tawhiri.api.fields import TimeDirection
from tawhiri.errors import InvalidRequest
from tawhiri.prediction.schedule import build_schedule, require_within_window
from tawhiri.prediction.service import Position, PredictionJob, PredictionService
from tawhiri.timestamps import format_datetime, format_timestamp


class PredictionHandler:
    def __init__(self, providers, elevation, max_window, clock=lambda: datetime.now(UTC)):
        self._providers = providers
        self._elevation = elevation
        self._max_window = max_window
        self._clock = clock
        self._service = PredictionService(elevation)

    def handle(self, query):
        now = self._clock()
        commencements = build_schedule(
            now,
            query.commence_window_start_date,
            query.commence_window_end_date,
            query.commence_window_start_time,
            query.commence_window_end_time,
            self._max_window,
        ).commencements(query.explicit_commence_interval)
        if query.conclude_datetime:
            require_within_window(
                query.conclude_datetime, now, self._max_window, "conclude_datetime"
            )
        altitude = self._launch_altitude(query)
        profile = query.flight_profile(altitude)
        if (
            query.conclude_datetime
            and query.conclude_datetime.timestamp() <= commencements[0]
        ):
            raise InvalidRequest(
                "Must be after the first commencement, "
                f"{format_timestamp(commencements[0])}.",
                "conclude_datetime",
            )
        forecast = self._providers.select(query.provider_names).open(query.dataset)
        predictions = self._service.predict(
            PredictionJob(
                origin=Position(query.launch_latitude, query.launch_longitude, altitude),
                profile=profile,
                forecast=forecast,
                commencements=commencements,
                interval=query.trajectory_prediction_interval,
            )
        )
        return predictions, self._resolved_parameters(query, now, altitude, forecast)

    def _launch_altitude(self, query):
        if query.launch_altitude is not None:
            return query.launch_altitude
        if query.time_direction is TimeDirection.REVERSE:
            raise InvalidRequest("Required when time_direction is -1.", "launch_altitude")
        return self._elevation.get(query.launch_latitude, query.launch_longitude % 360)

    def _resolved_parameters(self, query, now, altitude, forecast):
        parameters = query.model_dump(mode="json", exclude_none=True)
        start_date = query.commence_window_start_date or now.date()
        parameters.update(
            launch_altitude=altitude,
            commence_window_start_date=start_date.isoformat(),
            dataset=format_datetime(forecast.run_time),
        )
        return parameters
