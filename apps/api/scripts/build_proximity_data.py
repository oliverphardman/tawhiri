"""Builds the files in tawhiri/planning/data from public datasets.

Run it from apps/api with the ingest extra installed:

    python scripts/build_proximity_data.py [DOWNLOAD_DIR]

Downloads are kept in DOWNLOAD_DIR (default: build/proximity) and reused.
"""

import csv
import http.client
import json
import math
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from itertools import pairwise
from pathlib import Path

import numpy as np

from tawhiri.planning.proximity import Mask, PointIndex

DATA_DIR = Path(__file__).resolve().parent.parent / "tawhiri" / "planning" / "data"
USER_AGENT = "tawhiri-data-build/1.0"
NATURAL_EARTH = (
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson"
)
NATURAL_EARTH_FILES = {
    "land": "ne_10m_land.geojson",
    "lakes": "ne_10m_lakes.geojson",
    "rivers": "ne_10m_rivers_lake_centerlines.geojson",
    "coast": "ne_10m_coastline.geojson",
}
OUR_AIRPORTS = "https://davidmegginson.github.io/ourairports-data/airports.csv"
OVERPASS = "https://overpass-api.de/api/interpreter"
OVERPASS_QUERY = (
    '[out:csv(::lat,::lon;false;",")][timeout:900];'
    'nwr["military"~"^(base|airfield|naval_base|barracks)$"];out center;'
)
WIKIDATA = "https://query.wikidata.org/sparql"
TALL_BUILDING_CLASSES = (
    "wd:Q11303 wd:Q41176 wd:Q12518 wd:Q1021645 wd:Q27686 wd:Q1244442 wd:Q811979 "
    "wd:Q1497364"
)
TALL_BUILDING_BANDS_M = (150, 200, 250, 300, 10_000)
DOWNLOAD_ATTEMPTS = 20
RETRY_SECONDS = 60

SPACING_KM = 5.0
SNAP_DEGREES = 0.05
MASK_WIDTH, MASK_HEIGHT = 7200, 3600
AIRPORT_TYPES = {"large_airport", "medium_airport", "small_airport"}


def download(url, path, form=None, accept=lambda body: True):
    if path.exists():
        return path
    data = None if form is None else urllib.parse.urlencode(form).encode()
    for attempt in range(1, DOWNLOAD_ATTEMPTS + 1):
        request = urllib.request.Request(
            url, data, {"User-Agent": USER_AGENT, "Accept": "*/*"}
        )
        try:
            with urllib.request.urlopen(request, timeout=900) as response:
                body = response.read()
            if accept(body):
                path.write_bytes(body)
                return path
        except (OSError, http.client.HTTPException) as error:
            print(f"{path.name}: attempt {attempt} failed: {error}", file=sys.stderr)
        time.sleep(RETRY_SECONDS)
    raise SystemExit(f"Could not download {path.name}.")


def military_bases(folder):
    path = download(
        OVERPASS,
        folder / "military.csv",
        {"data": OVERPASS_QUERY},
        lambda body: body[:1].isdigit() or body.startswith(b"-"),
    )
    return read_points(path)


def tall_buildings(folder):
    points = []
    for low, high in pairwise(TALL_BUILDING_BANDS_M):
        query = f"""SELECT ?item ?lat ?lon WHERE {{
          VALUES ?class {{ {TALL_BUILDING_CLASSES} }}
          ?item wdt:P31 ?class .
          ?item p:P2048/psn:P2048/wikibase:quantityAmount ?height .
          FILTER(?height >= {low} && ?height < {high})
          ?item p:P625/psv:P625 ?place .
          ?place wikibase:geoLatitude ?lat ; wikibase:geoLongitude ?lon .
        }}"""
        path = download(
            WIKIDATA,
            folder / f"tall_{low}.csv",
            {"query": query, "format": "csv"},
            lambda body: body.startswith(b"item,"),
        )
        points.extend(read_points(path, skip=1, first=1))
    return points


def read_points(path, skip=0, first=0):
    with path.open(newline="") as handle:
        rows = list(csv.reader(handle))[skip:]
    return [(float(row[first]), float(row[first + 1])) for row in rows if row]


def location(row):
    return float(row["latitude_deg"]), float(row["longitude_deg"])


def read_airports(path):
    with path.open(newline="", encoding="utf-8") as handle:
        rows = [
            row
            for row in csv.DictReader(handle)
            if row["type"] in AIRPORT_TYPES and row["scheduled_service"] == "yes"
        ]
    return (
        [location(row) for row in rows],
        [location(row) for row in rows if row["type"] == "large_airport"],
    )


def features(path):
    return json.loads(path.read_text())["features"]


def polygon_rings(path):
    for feature in features(path):
        geometry = feature["geometry"]
        polygons = (
            [geometry["coordinates"]]
            if geometry["type"] == "Polygon"
            else geometry["coordinates"]
        )
        for polygon in polygons:
            yield from polygon


def line_strings(path):
    for feature in features(path):
        geometry = feature["geometry"]
        if geometry["type"] == "LineString":
            yield geometry["coordinates"]
        else:
            yield from geometry["coordinates"]


def along(line):
    for (lon_a, lat_a), (lon_b, lat_b) in pairwise(line):
        gap = (lon_b - lon_a + 180) % 360 - 180
        km = 111.195 * math.hypot(lat_b - lat_a, gap * math.cos(math.radians(lat_a)))
        steps = max(1, math.ceil(km / SPACING_KM))
        for step in range(steps):
            fraction = step / steps
            yield lat_a + (lat_b - lat_a) * fraction, lon_a + gap * fraction
    lon, lat = line[-1]
    yield lat, lon


def thin(points, snap=SNAP_DEGREES):
    kept = {}
    for latitude, longitude in points:
        kept.setdefault(
            (round(latitude / snap), round(longitude / snap)), (latitude, longitude)
        )
    return sorted(kept.values())


def outlines(lines, rings):
    return [point for ring in (*lines, *rings) for point in along(ring)]


def rasterise(rings):
    """Fills the rings, taking overlaps as holes, at the mask's resolution."""
    step = 360 / MASK_WIDTH
    rows, crossings = [], []
    for ring in rings:
        for (lon_a, lat_a), (lon_b, lat_b) in pairwise(ring):
            y_a, y_b = (90 - lat_a) / step, (90 - lat_b) / step
            first = math.ceil(min(y_a, y_b) - 0.5)
            last = math.ceil(max(y_a, y_b) - 0.5)
            if first >= last:
                continue
            covered = np.arange(max(first, 0), min(last, MASK_HEIGHT))
            x_a, x_b = (lon_a + 180) / step, (lon_b + 180) / step
            rows.append(covered)
            crossings.append(x_a + (covered + 0.5 - y_a) * (x_b - x_a) / (y_b - y_a))
    rows, crossings = np.concatenate(rows), np.concatenate(crossings)
    order = np.lexsort((crossings, rows))
    rows, crossings = rows[order], crossings[order]
    columns = np.clip(np.ceil(crossings - 0.5).astype(int), 0, MASK_WIDTH)
    change = np.zeros((MASK_HEIGHT, MASK_WIDTH + 1), dtype=np.int16)
    np.add.at(change, (rows, columns), 1)
    return np.cumsum(change[:, :MASK_WIDTH], axis=1) % 2 == 1


def mask_of(filled):
    return Mask(MASK_WIDTH, MASK_HEIGHT, np.packbits(filled).tobytes())


def write_points(name, points):
    path = DATA_DIR / f"{name}.bin"
    path.write_bytes(PointIndex.build(points).encode())
    print(f"{path.name}: {len(points)} points, {path.stat().st_size // 1024} KiB")


def write_mask(name, mask):
    path = DATA_DIR / f"{name}.bin"
    path.write_bytes(mask.encode())
    print(f"{path.name}: {path.stat().st_size // 1024} KiB")


def main():
    folder = Path(sys.argv[1] if len(sys.argv) > 1 else "build/proximity")
    folder.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    airports = download(OUR_AIRPORTS, folder / "airports.csv")
    sources = {
        name: download(f"{NATURAL_EARTH}/{file}", folder / file)
        for name, file in NATURAL_EARTH_FILES.items()
    }
    every_airport, busy_airport = read_airports(airports)
    write_points("airports", thin(every_airport, 0.001))
    write_points("busy_airports", thin(busy_airport, 0.001))
    write_points("military_bases", thin(military_bases(folder), 0.005))
    write_points("tall_buildings", thin(tall_buildings(folder), 0.0005))

    lake_rings = list(polygon_rings(sources["lakes"]))
    rivers = list(line_strings(sources["rivers"]))
    coast = list(line_strings(sources["coast"]))
    write_points("lakes_rivers", thin(outlines(rivers, lake_rings)))
    write_points("water", thin(outlines([*rivers, *coast], lake_rings)))

    write_mask("lakes", mask_of(rasterise(lake_rings)))
    write_mask("sea", mask_of(~rasterise(polygon_rings(sources["land"]))))


if __name__ == "__main__":
    main()
