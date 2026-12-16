import os
import tempfile
from abc import ABC, abstractmethod
from datetime import UTC, datetime
from io import BytesIO
from pathlib import Path

_PARTIAL_SUFFIX = ".partial"


class BlobStore(ABC):
    refresh_seconds = 0

    @abstractmethod
    def list(self, prefix):
        """Yield the name and modification time of every blob below a directory."""

    @abstractmethod
    def read(self, name, start=0, length=None):
        """Return bytes of a blob, raising FileNotFoundError if it does not exist."""

    @abstractmethod
    def write(self, name, data):
        """Replace a blob atomically."""

    @abstractmethod
    def delete(self, name): ...


class DirectoryStore(BlobStore):
    def __init__(self, directory):
        self.directory = Path(directory)

    def list(self, prefix):
        for path in (self.directory / prefix).rglob("*"):
            try:
                if path.is_file():
                    modified = datetime.fromtimestamp(path.stat().st_mtime, UTC)
                    yield path.relative_to(self.directory).as_posix(), modified
            except FileNotFoundError:
                continue

    def read(self, name, start=0, length=None):
        with open(self.directory / name, "rb") as handle:
            handle.seek(start)
            return handle.read(-1 if length is None else length)

    def write(self, name, data):
        path = self.directory / name
        path.parent.mkdir(parents=True, exist_ok=True)
        handle, partial = tempfile.mkstemp(dir=path.parent, suffix=_PARTIAL_SUFFIX)
        try:
            with open(handle, "wb") as output:
                output.write(data)
            os.chmod(partial, 0o644)
            os.replace(partial, path)
        finally:
            Path(partial).unlink(missing_ok=True)

    def delete(self, name):
        path = self.directory / name
        path.unlink(missing_ok=True)
        for parent in path.parents:
            if parent == self.directory:
                break
            try:
                parent.rmdir()
            except OSError:
                break


class S3Store(BlobStore):
    refresh_seconds = 60

    def __init__(self, bucket, prefix="", client=None):
        if client is None:
            client = _s3_client()
        self._client = client
        self._bucket = bucket
        self._prefix = f"{prefix.strip('/')}/" if prefix.strip("/") else ""

    def list(self, prefix):
        pages = self._client.get_paginator("list_objects_v2").paginate(
            Bucket=self._bucket, Prefix=f"{self._prefix}{prefix}/"
        )
        for page in pages:
            for item in page.get("Contents", ()):
                yield item["Key"].removeprefix(self._prefix), item["LastModified"]

    def read(self, name, start=0, length=None):
        arguments = {"Bucket": self._bucket, "Key": self._prefix + name}
        if start or length is not None:
            end = "" if length is None else start + length - 1
            arguments["Range"] = f"bytes={start}-{end}"
        try:
            return self._client.get_object(**arguments)["Body"].read()
        except self._client.exceptions.NoSuchKey as error:
            raise FileNotFoundError(name) from error

    def write(self, name, data):
        self._client.upload_fileobj(BytesIO(data), self._bucket, self._prefix + name)

    def delete(self, name):
        self._client.delete_object(Bucket=self._bucket, Key=self._prefix + name)


def _s3_client():
    try:
        import boto3
        from botocore.config import Config
    except ImportError as error:
        raise RuntimeError("S3 storage needs the 's3' extra to be installed.") from error
    return boto3.client("s3", config=Config(max_pool_connections=32))


def open_store(location):
    if location.startswith("s3://"):
        bucket, _, prefix = location.removeprefix("s3://").partition("/")
        return S3Store(bucket, prefix)
    return DirectoryStore(location)
