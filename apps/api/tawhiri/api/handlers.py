from dataclasses import dataclass, replace

from tawhiri.api.fields import TimeDirection
from tawhiri.errors import InvalidRequest
from tawhiri.prediction.schedule import build_schedule, require_within_window
from tawhiri.prediction.service import Position, PredictionJob, PredictionService
from tawhiri.timestamps import format_datetime, format_timestamp


@dataclass(frozen=True)
class Result:
    predictions: list
    parameters: dict
    attributions: list
    flight_ids: list
    flight_set_id: str | None


class PredictionHandler:
    def __init__(self, catalogue, elevation, max_window, clock, recorder):
        self._catalogue = catalogue
        self._elevation = elevation
        self._max_window = max_window
        self._clock = clock
        self._recorder = recorder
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
        if pinned := query.pinned_runs:
            forecast = self._catalogue.select_versions(pinned)
        else:
            forecast = self._catalogue.select(query.provider_names, query.dataset)
        predictions = self._service.predict(
            PredictionJob(
                origin=Position(query.launch_latitude, query.launch_longitude, altitude),
                profile=profile,
                forecast=forecast,
                commencements=commencements,
                interval=query.trajectory_prediction_interval,
            )
        )
        # Age warnings would change a response that is otherwise permanent.
        chosen = query.dataset is not None or pinned
        if not chosen and (stale := forecast.stale_warnings(now)):
            predictions = [replace(p, warnings=p.warnings + stale) for p in predictions]
        parameters = self._resolved_parameters(query, now, altitude, forecast)
        flight_ids, flight_set_id = self._recorder.record_predictions(
            self._flight_profile(query),
            lambda prediction: self._flight_parameters(query, altitude, prediction),
            forecast,
            predictions,
        )
        return Result(
            predictions, parameters, forecast.attributions, flight_ids, flight_set_id
        )

    @staticmethod
    def _flight_profile(query):
        if query.time_direction is TimeDirection.REVERSE:
            return "reverse"
        return query.profile

    @staticmethod
    def _flight_parameters(query, altitude, prediction):
        parameters = {
            "launch_latitude": query.launch_latitude,
            "launch_longitude": query.launch_longitude,
            "launch_altitude": altitude,
            "ascent_rate": query.ascent_rate,
            "trajectory_prediction_interval": query.trajectory_prediction_interval,
        }
        if query.burst_altitude is not None:
            parameters["burst_altitude"] = query.burst_altitude
        if query.descent_rate is not None:
            parameters["descent_rate"] = query.descent_rate
        if query.float_altitude is not None:
            parameters["float_altitude"] = query.float_altitude
            parameters["float_duration"] = (
                query.conclude_datetime.timestamp() - prediction.commencement
            )
        return parameters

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
            datasets={
                name: format_datetime(run_time)
                for name, run_time in forecast.run_times.items()
            },
        )
        if query.dataset_versions:
            parameters["dataset_providers"] = ",".join(forecast.run_times)
        return parameters
