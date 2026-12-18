from datetime import datetime

from tawhiri.errors import RecordExpired, RecordNotFound


class RecordService:
    def __init__(self, repository, catalogue):
        self._repository = repository
        self._catalogue = catalogue

    def flight(self, flight_id):
        found = self._repository.flights([flight_id])
        if flight_id not in found:
            raise RecordNotFound("No such flight exists, or it has expired.")
        return found[flight_id]

    def flight_set(self, set_id):
        record = self._repository.flight_set(set_id)
        if record is None:
            raise RecordNotFound("No such flight set exists, or it has expired.")
        used = {
            name: datetime.fromisoformat(run) for name, run in record.datasets.items()
        }
        if self._catalogue.is_outdated(used):
            raise RecordExpired(
                "A newer forecast has replaced the one these flights were predicted "
                "from. Predict them again."
            )
        flights = self._repository.flights([m.flight_id for m in record.members])
        return record, [
            (member, flights[member.flight_id])
            for member in record.members
            if member.flight_id in flights
        ]
