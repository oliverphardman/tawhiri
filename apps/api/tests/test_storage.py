from datetime import UTC, datetime
from io import BytesIO

import boto3
import pytest
from botocore.response import StreamingBody
from botocore.stub import ANY, Stubber

from tawhiri.cache import ByteCache
from tawhiri.storage import DirectoryStore, S3Store, open_store


def test_directory_blobs_are_replaced_and_read_in_part(tmp_path):
    store = DirectoryStore(tmp_path)
    store.write("a/b/c", b"old")
    store.write("a/b/c", b"0123456789")

    assert store.read("a/b/c") == b"0123456789"
    assert store.read("a/b/c", 2, 3) == b"234"
    assert [name for name, _ in store.list("a")] == ["a/b/c"]


def test_directory_blobs_can_be_deleted(tmp_path):
    store = DirectoryStore(tmp_path)
    store.write("a/b/c", b"data")
    store.write("a/d", b"data")

    store.delete("a/b/c")
    store.delete("a/b/c")

    with pytest.raises(FileNotFoundError):
        store.read("a/b/c")
    assert [path.name for path in (tmp_path / "a").iterdir()] == ["d"]


def test_a_failed_directory_write_leaves_nothing(tmp_path):
    with pytest.raises(TypeError):
        DirectoryStore(tmp_path).write("name", object())

    assert list(tmp_path.iterdir()) == []


@pytest.fixture
def s3():
    client = boto3.client(
        "s3",
        region_name="eu-west-2",
        aws_access_key_id="test",
        aws_secret_access_key="test",
    )
    with Stubber(client) as stubber:
        yield S3Store("bucket", "data/", client), stubber
        stubber.assert_no_pending_responses()


def body(content):
    return {"Body": StreamingBody(BytesIO(content), len(content))}


def test_s3_reads_a_range(s3):
    store, stubber = s3
    stubber.add_response(
        "get_object",
        body(b"234"),
        {"Bucket": "bucket", "Key": "data/a", "Range": "bytes=2-4"},
    )

    assert store.read("a", 2, 3) == b"234"


def test_s3_missing_objects_are_reported(s3):
    store, stubber = s3
    stubber.add_client_error("get_object", "NoSuchKey")

    with pytest.raises(FileNotFoundError):
        store.read("a")


def test_s3_listing_strips_the_prefix(s3):
    store, stubber = s3
    modified = datetime(2026, 1, 1, tzinfo=UTC)
    stubber.add_response(
        "list_objects_v2",
        {"Contents": [{"Key": "data/wind/a", "LastModified": modified}]},
        {"Bucket": "bucket", "Prefix": "data/wind/"},
    )

    assert list(store.list("wind")) == [("wind/a", modified)]


def test_s3_writes_and_deletes(s3):
    store, stubber = s3
    stubber.add_response(
        "put_object",
        {},
        {"Bucket": "bucket", "Key": "data/a", "Body": ANY, "ChecksumAlgorithm": ANY},
    )
    stubber.add_response("delete_object", {}, {"Bucket": "bucket", "Key": "data/a"})

    store.write("a", b"content")
    store.delete("a")


def test_locations_choose_the_store(tmp_path, monkeypatch):
    monkeypatch.setenv("AWS_DEFAULT_REGION", "eu-west-2")

    assert isinstance(open_store(str(tmp_path)), DirectoryStore)
    assert isinstance(open_store("s3://bucket/prefix"), S3Store)


def test_the_cache_evicts_the_least_recently_used():
    cache = ByteCache(8)
    cache.get("a", lambda: b"1234")
    cache.get("b", lambda: b"1234")
    cache.get("a", lambda: pytest.fail("cached"))
    cache.get("c", lambda: b"1234")

    assert cache.keys() == ["a", "c"]
