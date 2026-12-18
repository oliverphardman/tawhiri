import logging

from tawhiri.records import identifiers
from tawhiri.records.flights import build_flight, forecast_datasets
from tawhiri.records.models import FlightSetRecord, SetMember

logger = logging.getLogger(__name__)


class FlightRecorder:
    """Keeps the flights that are predicted so they can be asked for again."""

    def __init__(self, repository, clock):
        self._repository = repository
        self._clock = clock

    def record_predictions(self, profile, parameters_of, forecast, predictions):
        """Returns the flight identifiers, and the set's if there is more than one.

        Predictions are answered even if keeping them fails.
        """
        flights = [
            build_flight(profile, parameters_of(p), forecast, p) for p in predictions
        ]
        ids = [flight.id for flight in flights]
        set_id = identifiers.flight_set_id(ids) if len(ids) > 1 else None
        try:
            self._repository.save_flights(flights)
            if set_id:
                self._repository.save_flight_set(
                    FlightSetRecord(
                        id=set_id,
                        datasets=forecast_datasets(forecast),
                        members=[SetMember(i) for i in ids],
                        created=self._clock().timestamp(),
                        attributions=forecast.attributions,
                    )
                )
        except Exception:
            logger.exception("Cannot keep the flights that were predicted")
        return ids, set_id
