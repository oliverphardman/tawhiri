import argparse
import logging
import time

from tawhiri.config import Settings
from tawhiri.dataset import ForecastStore
from tawhiri.ingest.ecmwf import EcmwfSource
from tawhiri.ingest.elevation import ElevationIngestor
from tawhiri.ingest.http import Downloader
from tawhiri.ingest.invalidation import CdnInvalidator, DataListener
from tawhiri.ingest.metoffice import MetOfficeSource
from tawhiri.ingest.noaa import NoaaSource
from tawhiri.ingest.pipeline import Ingestor
from tawhiri.providers import PROVIDER_NAMES
from tawhiri.storage import open_store

logger = logging.getLogger("tawhiri.ingest")


def _listener(settings):
    if not settings.cdn_distribution_id:
        return DataListener()
    import boto3

    return CdnInvalidator(settings.cdn_distribution_id, boto3.client("cloudfront"))


def _ingestors(settings, blobs, names, listener):
    downloader = Downloader()
    sources = (
        NoaaSource(downloader),
        EcmwfSource(downloader, horizon_hours=(settings.max_window_days + 1) * 24),
        MetOfficeSource(downloader),
    )
    return [
        Ingestor(source, ForecastStore(blobs, source.provider.name), listener=listener)
        for source in sources
        if source.provider.name in names
    ]


def _ensure_elevation(elevation):
    try:
        if not elevation.is_built():
            elevation.build()
    except Exception:
        logger.exception("Elevation download failed")
        return False
    return True


def _update(elevation, ingestors, listener):
    succeeded = _ensure_elevation(elevation)
    for ingestor in ingestors:
        try:
            ingestor.update()
        except Exception:
            logger.exception("Update failed")
            succeeded = False
    try:
        listener.flush()
    except Exception:
        logger.exception("Cache invalidation failed")
        succeeded = False
    return succeeded


def _parser():
    parser = argparse.ArgumentParser(
        prog="tawhiri-ingest", description="Download the data Tawhiri predicts from."
    )
    parser.add_argument("--verbose", action="store_true")
    commands = parser.add_subparsers(dest="command", required=True)
    for name, description in (
        ("wind", "Fetch the latest forecasts, and any missing elevation, once."),
        ("daemon", "Keep fetching forecasts as they are published."),
    ):
        command = commands.add_parser(name, help=description)
        command.add_argument(
            "--provider",
            action="append",
            choices=PROVIDER_NAMES,
            help="Repeat for several. Defaults to all.",
        )
        if name == "daemon":
            command.add_argument(
                "--poll-seconds", type=int, default=600, help="Default: %(default)s."
            )
    commands.add_parser("elevation", help="Rebuild the ground elevation dataset.")
    return parser


def main(arguments=None):
    options = _parser().parse_args(arguments)
    logging.basicConfig(
        level=logging.DEBUG if options.verbose else logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    for noisy in ("httpx2", "botocore", "boto3", "s3transfer", "urllib3"):
        logging.getLogger(noisy).setLevel(logging.WARNING)
    settings = Settings.from_environment()
    blobs = open_store(settings.data)
    elevation = ElevationIngestor(Downloader(), blobs)
    if options.command == "elevation":
        elevation.build()
        return 0
    listener = _listener(settings)
    ingestors = _ingestors(settings, blobs, options.provider or PROVIDER_NAMES, listener)
    if options.command == "wind":
        return 0 if _update(elevation, ingestors, listener) else 1
    while True:
        _update(elevation, ingestors, listener)
        time.sleep(options.poll_seconds)
