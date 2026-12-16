import logging
import time

logger = logging.getLogger(__name__)

# Longer than the API takes to notice a new run, so that it is not cached again as old.
_SETTLE_SECONDS = 90
_PATHS = ("/api/v2/datasets/latest",)


class DataListener:
    """Told when the published forecasts change. This one has nobody to tell."""

    def changed(self):
        pass

    def flush(self):
        pass


class CdnInvalidator(DataListener):
    """Removes the list of latest datasets from the CDN's cache once it has changed."""

    def __init__(self, distribution_id, client, sleep=time.sleep):
        self._distribution_id = distribution_id
        self._client = client
        self._sleep = sleep
        self._pending = False

    def changed(self):
        self._pending = True

    def flush(self):
        if not self._pending:
            return
        self._sleep(_SETTLE_SECONDS)
        self._client.create_invalidation(
            DistributionId=self._distribution_id,
            InvalidationBatch={
                "Paths": {"Quantity": len(_PATHS), "Items": list(_PATHS)},
                "CallerReference": str(time.time_ns()),
            },
        )
        self._pending = False
        logger.info("Invalidated %s", ", ".join(_PATHS))
