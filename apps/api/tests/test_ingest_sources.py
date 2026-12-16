import json
import zipfile
from datetime import UTC, datetime, timedelta

import eccodes
import netCDF4
import numpy as np
import pytest
import tifffile

from tawhiri.cache import ByteCache
from tawhiri.elevation import ElevationDataset, ElevationLayout
from tawhiri.ingest.ecmwf import EcmwfSource
from tawhiri.ingest.elevation import ElevationIngestor
from tawhiri.ingest.grib import decode
from tawhiri.ingest.http import DownloadError
from tawhiri.ingest.metoffice import MetOfficeSource
from tawhiri.ingest.noaa import NoaaSource
from tawhiri.ingest.regrid import Resampler
from tawhiri.storage import DirectoryStore

RUN = datetime(2026, 1, 1, 0, tzinfo=UTC)
RESOLUTION = 30.0
ROWS, COLUMNS = 7, 12
LATITUDES = np.arange(ROWS) * RESOLUTION - 90
LONGITUDES = np.arange(COLUMNS) * RESOLUTION
NOAA_NAMES = {"gh": "HGT", "u": "UGRD", "v": "VGRD"}


def expected_field(offset):
    return offset + LATITUDES[:, None] + LONGITUDES[None, :] / 1000


def grib(short_name, level, step, first_longitude=0.0):
    handle = eccodes.codes_grib_new_from_samples("regular_ll_pl_grib2")
    longitudes = (first_longitude + LONGITUDES) % 360
    settings = {
        "Ni": COLUMNS,
        "Nj": ROWS,
        "latitudeOfFirstGridPointInDegrees": 90.0,
        "latitudeOfLastGridPointInDegrees": -90.0,
        "longitudeOfFirstGridPointInDegrees": first_longitude,
        "longitudeOfLastGridPointInDegrees": longitudes[-1],
        "iDirectionIncrementInDegrees": RESOLUTION,
        "jDirectionIncrementInDegrees": RESOLUTION,
        "bitsPerValue": 24,
        "stepRange": str(step),
        "level": level,
    }
    for key, value in settings.items():
        eccodes.codes_set(handle, key, value)
    eccodes.codes_set(handle, "shortName", short_name)
    values = level + LATITUDES[::-1, None] + longitudes[None, :] / 1000
    eccodes.codes_set_values(handle, values.ravel())
    content = eccodes.codes_get_message(handle)
    eccodes.codes_release(handle)
    return content


class FakeDownloader:
    def __init__(self, files=None):
        self.files = files or {}

    def exists(self, url):
        return url in self.files

    def get(self, url, start=None, end=None):
        return self.files[url][start:end]

    def download(self, url, path):
        path.write_bytes(self.files[url])
        return path


class SmallNoaa(NoaaSource):
    pressures = (1000, 875)
    resolution = RESOLUTION
    tile_degrees = 90.0

    def hours(self, run_time):
        return (0, 3)


class SmallEcmwf(EcmwfSource):
    pressures = (1000, 850)
    resolution = RESOLUTION
    tile_degrees = 90.0


def noaa_files(source):
    files = {}
    for kind, level in (("pgrb2", 1000), ("pgrb2b", 875)):
        for hour in source.hours(RUN):
            url = source._url(RUN, kind, hour)
            content, index = b"", []
            for number, short_name in enumerate(("gh", "u", "v"), 1):
                name = NOAA_NAMES[short_name]
                index.append(f"{number}:{len(content)}:d=x:{name}:{level} mb:anl:")
                content += grib(short_name, level, hour)
            index.append(f"4:{len(content)}:d=x:TMP:{level} mb:anl:")
            files[url] = content + b"trailing"
            files[url + ".idx"] = "\n".join(index).encode()
    return files


def ecmwf_files(source, run_time=RUN):
    files = {}
    for hour in source.hours(run_time):
        url = source._url(run_time, hour)
        content, index = b"", []
        for level in source.pressures:
            for short_name in ("gh", "u", "v"):
                message = grib(short_name, level, hour, first_longitude=180.0)
                index.append(
                    {
                        "levtype": "pl",
                        "param": short_name,
                        "levelist": str(level),
                        "_offset": len(content),
                        "_length": len(message),
                    }
                )
                content += message
        index.append({"levtype": "sfc", "param": "msl", "_offset": 0, "_length": 1})
        files[url + ".grib2"] = content
        files[url + ".index"] = "\n".join(map(json.dumps, index)).encode()
    return files


def written(source, workspace, run_time=RUN):
    values = np.zeros(source.grid(run_time).shape, dtype=np.float32)
    for step, hour in enumerate(source.hours(run_time)):
        source.write_step(run_time, hour, values[step], workspace)
    return values


@pytest.mark.parametrize("first_longitude", [0.0, 180.0])
def test_grib_is_oriented_south_to_north_from_greenwich(first_longitude):
    identity, field = decode(grib("u", 500, 3, first_longitude), RESOLUTION)

    assert identity == ("u", 500, 3)
    np.testing.assert_allclose(field, expected_field(500), atol=1e-3)


def test_grib_on_an_unexpected_grid_is_rejected():
    with pytest.raises(DownloadError):
        decode(grib("u", 500, 3), 0.5)


@pytest.mark.parametrize(
    "source_type, files", [(SmallNoaa, noaa_files), (SmallEcmwf, ecmwf_files)]
)
def test_grib_sources_fill_every_cell(tmp_path, source_type, files):
    arguments = [384] if source_type is SmallEcmwf else []
    downloader = FakeDownloader()
    source = source_type(downloader, *arguments)
    if source_type is SmallEcmwf:
        source.hours = lambda run_time: (0, 3)
    downloader.files = files(source)

    assert source.is_published(RUN)
    values = written(source, tmp_path)

    for level, pressure in enumerate(source.pressures):
        for variable in range(3):
            np.testing.assert_allclose(
                values[1, level, variable], expected_field(pressure), atol=1e-3
            )


def test_missing_field_in_an_index_is_rejected(tmp_path):
    downloader = FakeDownloader()
    source = SmallNoaa(downloader)
    downloader.files = noaa_files(source)
    index = source._url(RUN, "pgrb2", 0) + ".idx"
    downloader.files[index] = downloader.files[index].split(b"\n", 1)[1]

    with pytest.raises(DownloadError, match="of 6 fields"):
        written(source, tmp_path)


def test_a_field_that_does_not_match_its_index_is_rejected(tmp_path):
    downloader = FakeDownloader()
    source = SmallNoaa(downloader)
    downloader.files = noaa_files(source)
    url = source._url(RUN, "pgrb2", 3)
    downloader.files[url] = downloader.files[source._url(RUN, "pgrb2", 0)]

    with pytest.raises(DownloadError, match="Expected"):
        written(source, tmp_path)


def test_noaa_levels_match_the_original_dataset():
    assert len(NoaaSource.pressures) == 47
    assert NoaaSource(None).grid(RUN).shape == (65, 47, 3, 361, 720)


@pytest.mark.parametrize(
    "hour, horizon, last, count",
    [(0, 360, 360, 85), (12, 240, 240, 65), (6, 360, 144, 49), (18, 96, 96, 33)],
)
def test_ecmwf_forecast_hours(hour, horizon, last, count):
    hours = EcmwfSource(None, horizon).hours(RUN.replace(hour=hour))

    assert (hours[-1], len(hours)) == (last, count)


@pytest.mark.parametrize("hour, last, count", [(0, 168, 53), (6, 66, 23)])
def test_met_office_forecast_hours(hour, last, count):
    hours = MetOfficeSource(None).hours(RUN.replace(hour=hour))

    assert (hours[-1], len(hours)) == (last, count)


def test_resampling_interpolates_and_wraps_around():
    latitudes = np.array([-67.5, -22.5, 22.5, 67.5])
    longitudes = np.array([-135.0, -45.0, 45.0, 135.0])
    field = (latitudes[:, None] + np.array([0.0, 10.0, 20.0, 30.0])[None, :]).astype(
        np.float32
    )

    result = Resampler(latitudes, longitudes, 45.0)(field)

    assert result.shape == (5, 8)
    assert result[2, 0] == pytest.approx(15)
    assert result[2, 1] == pytest.approx(20)
    assert result[2, 4] == pytest.approx(15)
    assert result[0, 1] == pytest.approx(-47.5)
    assert result[4, 1] == pytest.approx(87.5)


def netcdf(path, name, pressures, value):
    latitudes = np.arange(6) * 30 - 75.0
    longitudes = np.arange(12) * 30 - 165.0
    with netCDF4.Dataset(path, "w") as file:
        axes = (
            ("pressure", [p * 100 for p in pressures]),
            ("latitude", latitudes),
            ("longitude", longitudes),
        )
        for dimension, points in axes:
            file.createDimension(dimension, len(points))
            file.createVariable(dimension, "f4", (dimension,))[:] = points
        variable = file.createVariable(name, "f4", ("pressure", "latitude", "longitude"))
        variable[:] = np.full((len(pressures), 6, 12), value)
    return path.read_bytes()


class SmallMetOffice(MetOfficeSource):
    pressures = (1000, 0.4)
    resolution = RESOLUTION
    tile_degrees = 90.0

    def hours(self, run_time):
        return (0, 3)


def met_office_files(source, directory, pressures):
    fields = (
        ("geopotential_height_on_pressure_levels", "geopotential_height", 1234),
        ("wind_speed_on_pressure_levels", "wind_speed", 10),
        ("wind_direction_on_pressure_levels", "wind_from_direction", 270),
    )
    return {
        source._url(RUN, hour, parameter): netcdf(
            directory / "source.nc", name, pressures, value
        )
        for hour in source.hours(RUN)
        for parameter, name, value in fields
    }


def test_met_office_wind_is_converted_to_components(tmp_path):
    downloader = FakeDownloader()
    source = SmallMetOffice(downloader)
    downloader.files = met_office_files(source, tmp_path, source.pressures)

    assert source.is_published(RUN)
    values = written(source, tmp_path)

    np.testing.assert_allclose(values[:, :, 0], 1234)
    np.testing.assert_allclose(values[:, :, 1], 10, atol=1e-5)
    np.testing.assert_allclose(values[:, :, 2], 0, atol=1e-5)


def test_met_office_level_changes_are_rejected(tmp_path):
    downloader = FakeDownloader()
    source = SmallMetOffice(downloader)
    downloader.files = met_office_files(source, tmp_path, (1000, 10))

    with pytest.raises(DownloadError, match="pressure levels"):
        written(source, tmp_path)


def test_met_office_url_names_the_valid_time():
    url = MetOfficeSource(None, "https://mo")._url(RUN, 27, "wind_speed")

    valid = (RUN + timedelta(hours=27)).strftime("%Y%m%dT%H%MZ")
    assert url == f"https://mo/20260101T0000Z/{valid}-PT0027H00M-wind_speed.nc"


def elevation_archives(directory, dtype=np.int16):
    files = {}
    for number, chunk in enumerate("ABCDEFGHIJKLMNOPQRSTUVWX"):
        image = directory / f"15-{chunk}.tif"
        tifffile.imwrite(image, np.full((4, 5), number - 2, dtype=dtype))
        archive = directory / "archive.zip"
        with zipfile.ZipFile(archive, "w") as pack:
            pack.write(image, image.name)
        files[f"https://dem/15-{chunk}.zip"] = archive.read_bytes()
    return files


LAYOUT = ElevationLayout(chunk_size=(5, 4), block=1)


def elevation_ingestor(downloader, directory, layout=LAYOUT):
    blobs = DirectoryStore(directory)
    return ElevationIngestor(downloader, blobs, "https://dem", layout), blobs


def test_elevation_chunks_can_be_read_back(tmp_path):
    downloader = FakeDownloader(elevation_archives(tmp_path))
    ingestor, blobs = elevation_ingestor(downloader, tmp_path / "out")
    assert not ingestor.is_built()

    ingestor.build()

    assert ingestor.is_built()
    dataset = ElevationDataset(blobs, ByteCache(2**20), LAYOUT)
    assert dataset.get(89, -179) == -2
    assert dataset.get(-89, 150) == 21


@pytest.mark.parametrize("chunk_size, dtype", [((9, 9), np.int16), ((5, 4), np.float32)])
def test_unexpected_elevation_tiles_are_rejected(tmp_path, chunk_size, dtype):
    downloader = FakeDownloader(elevation_archives(tmp_path, dtype))
    layout = ElevationLayout(chunk_size=chunk_size, block=1)
    ingestor, _ = elevation_ingestor(downloader, tmp_path / "out", layout)

    with pytest.raises(DownloadError):
        ingestor.build()

    assert not ingestor.is_built()


def test_corrupt_elevation_archive(tmp_path):
    downloader = FakeDownloader({"https://dem/15-A.zip": b"not a zip"})
    ingestor, _ = elevation_ingestor(downloader, tmp_path, None)

    with pytest.raises(DownloadError, match="unreadable"):
        ingestor.build()
