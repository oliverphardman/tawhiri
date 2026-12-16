import json
from dataclasses import asdict, dataclass
from datetime import UTC, datetime

VARIABLES = ("height", "wind_u", "wind_v")
ELEMENT_SIZE = 4
TILE_DEGREES = 5.0
_RUN_FORMAT = "%Y%m%d%H"
_MANIFEST = "manifest.json"


def format_run(run_time):
    return run_time.strftime(_RUN_FORMAT)


def parse_run(text):
    """The run time a stamp names, or None if it is not one."""
    try:
        parsed = datetime.strptime(text, _RUN_FORMAT)
    except ValueError:
        return None
    return parsed.replace(tzinfo=UTC)


@dataclass(frozen=True)
class Grid:
    """A forecast grid, stored as square tiles that share their edge points."""

    hours: tuple
    pressures: tuple
    resolution: float
    tile_degrees: float = TILE_DEGREES

    def __post_init__(self):
        cells = self.tile_degrees / self.resolution
        if cells < 1 or not cells.is_integer() or 180 % self.tile_degrees:
            raise ValueError(
                f"{self.tile_degrees} degree tiles do not fit a "
                f"{self.resolution} degree grid."
            )

    @property
    def shape(self):
        return (
            len(self.hours),
            len(self.pressures),
            len(VARIABLES),
            round(180 / self.resolution) + 1,
            round(360 / self.resolution),
        )

    @property
    def tile_cells(self):
        return round(self.tile_degrees / self.resolution)

    @property
    def tile_counts(self):
        return round(180 / self.tile_degrees), round(360 / self.tile_degrees)

    @property
    def tile_shape(self):
        points = self.tile_cells + 1
        return len(self.pressures), len(VARIABLES), points, points

    @property
    def tile_size(self):
        levels, variables, rows, columns = self.tile_shape
        return ELEMENT_SIZE * levels * variables * rows * columns


class ForecastStore:
    """The runs of one provider. A run is visible once its manifest is written."""

    def __init__(self, blobs, provider_name):
        self._blobs = blobs
        self._prefix = f"wind/{provider_name}"

    def run_times(self):
        published = (
            self._run_time(name)
            for name, _ in self._blobs.list(self._prefix)
            if name.endswith(f"/{_MANIFEST}")
        )
        return sorted(filter(None, published), reverse=True)

    def grid(self, run_time):
        manifest = json.loads(self._blobs.read(self._name(run_time, _MANIFEST)))
        return Grid(
            tuple(manifest["hours"]),
            tuple(manifest["pressures"]),
            manifest["resolution"],
            manifest["tile_degrees"],
        )

    def read_tile(self, run_time, grid, step, row, column):
        _, columns = grid.tile_counts
        start = (row * columns + column) * grid.tile_size
        data = self._blobs.read(self._step(run_time, step), start, grid.tile_size)
        if len(data) != grid.tile_size:
            raise ValueError(f"Truncated forecast step {self._step(run_time, step)}")
        return data

    def write_step(self, run_time, step, tiles):
        self._blobs.write(self._step(run_time, step), tiles)

    def publish(self, run_time, grid):
        manifest = json.dumps(asdict(grid)).encode()
        self._blobs.write(self._name(run_time, _MANIFEST), manifest)

    def unpublish(self, run_time):
        self._blobs.delete(self._name(run_time, _MANIFEST))

    def clean(self, older_than):
        """Delete unpublished runs that nothing has written to since `older_than`."""
        runs = {}
        for name, modified in self._blobs.list(self._prefix):
            runs.setdefault(name.rpartition("/")[0], []).append((name, modified))
        for run, blobs in runs.items():
            published = any(name == f"{run}/{_MANIFEST}" for name, _ in blobs)
            if not published and all(modified < older_than for _, modified in blobs):
                for name, _ in blobs:
                    self._blobs.delete(name)

    def _name(self, run_time, name):
        return f"{self._prefix}/{format_run(run_time)}/{name}"

    def _step(self, run_time, step):
        return self._name(run_time, f"{step:03d}.tiles")

    @staticmethod
    def _run_time(name):
        return parse_run(name.split("/")[-2])
