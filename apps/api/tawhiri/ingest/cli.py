import argparse
import fcntl
import logging
import time
from contextlib import contextmanager
from pathlib import Path

from tawhiri.config import Settings
from tawhiri.dataset import DatasetStore
from tawhiri.ingest.ecmwf import EcmwfSource
from tawhiri.ingest.elevation import ElevationIngestor
from tawhiri.ingest.http import Downloader
from tawhiri.ingest.metoffice import MetOfficeSource
from tawhiri.ingest.noaa import NoaaSource
from tawhiri.ingest.pipeline import Ingestor
from tawhiri.providers import PROVIDER_NAMES

logger = logging.getLogger("tawhiri.ingest")


def _ingestors(settings, names):
    downloader = Downloader()
    sources = (
        NoaaSource(downloader),
        EcmwfSource(downloader, horizon_hours=(settings.max_window_days + 1) * 24),
        MetOfficeSource(downloader),
    )
    root = Path(settings.wind_dataset_dir)
    return [
        Ingestor(source, DatasetStore(root / source.provider.name))
        for source in sources
        if source.provider.name in names
    ]


def _update(ingestors):
    succeeded = True
    for ingestor in ingestors:
        try:
            ingestor.update()
        except Exception:
            logger.exception("Update failed")
            succeeded = False
    return succeeded


def _ensure_elevation(path):
    if Path(path).exists():
        return
    try:
        ElevationIngestor(Downloader()).build(path)
    except Exception:
        logger.exception("Elevation download failed")


@contextmanager
def _exclusive(directory):
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    with open(directory / ".ingest.lock", "w") as handle:
        try:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise SystemExit("Another ingestion is already running.") from None
        yield


def _parser():
    parser = argparse.ArgumentParser(
        prog="tawhiri-ingest", description="Download the data Tawhiri predicts from."
    )
    parser.add_argument("--verbose", action="store_true")
    commands = parser.add_subparsers(dest="command", required=True)
    for name, description in (
        ("wind", "Fetch the latest forecasts once."),
        ("daemon", "Fetch forecasts as they are published, and any missing elevation."),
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
    commands.add_parser("elevation", help="Build the ground elevation dataset.")
    return parser


def main(arguments=None):
    options = _parser().parse_args(arguments)
    logging.basicConfig(
        level=logging.DEBUG if options.verbose else logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    logging.getLogger("httpx2").setLevel(logging.WARNING)
    settings = Settings.from_environment()
    if options.command == "elevation":
        ElevationIngestor(Downloader()).build(settings.elevation_dataset)
        return 0
    with _exclusive(settings.wind_dataset_dir):
        ingestors = _ingestors(settings, options.provider or PROVIDER_NAMES)
        if options.command == "wind":
            return 0 if _update(ingestors) else 1
        while True:
            _ensure_elevation(settings.elevation_dataset)
            _update(ingestors)
            time.sleep(options.poll_seconds)
