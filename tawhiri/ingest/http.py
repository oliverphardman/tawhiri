import logging
import time
from http import HTTPStatus

import httpx2

logger = logging.getLogger(__name__)

_RETRIED = {
    HTTPStatus.REQUEST_TIMEOUT,
    HTTPStatus.TOO_MANY_REQUESTS,
    HTTPStatus.INTERNAL_SERVER_ERROR,
    HTTPStatus.BAD_GATEWAY,
    HTTPStatus.SERVICE_UNAVAILABLE,
    HTTPStatus.GATEWAY_TIMEOUT,
}


class DownloadError(Exception):
    pass


class _Retry(Exception):
    pass


class Downloader:
    def __init__(self, client=None, attempts=8, sleep=time.sleep):
        self._client = client or httpx2.Client(
            follow_redirects=True,
            timeout=120,
            headers={"User-Agent": "tawhiri-ingest"},
        )
        self._attempts = attempts
        self._sleep = sleep

    def exists(self, url):
        def head():
            response = self._client.head(url)
            if response.status_code == HTTPStatus.NOT_FOUND:
                return False
            self._check(response, HTTPStatus.OK)
            return True

        return self._retrying(url, head)

    def get(self, url, start=None, end=None):
        headers, expected = {}, HTTPStatus.OK
        if start is not None:
            headers["Range"] = f"bytes={start}-{'' if end is None else end - 1}"
            expected = HTTPStatus.PARTIAL_CONTENT

        def fetch():
            response = self._client.get(url, headers=headers)
            self._check(response, expected)
            return response.content

        return self._retrying(url, fetch)

    def download(self, url, path):
        def fetch():
            with self._client.stream("GET", url) as response:
                self._check(response, HTTPStatus.OK)
                with open(path, "wb") as handle:
                    for chunk in response.iter_bytes():
                        handle.write(chunk)
            return path

        return self._retrying(url, fetch)

    @staticmethod
    def _check(response, expected):
        if response.status_code in _RETRIED:
            raise _Retry(f"HTTP {response.status_code}")
        if response.status_code != expected:
            raise DownloadError(f"HTTP {response.status_code} from {response.url}")

    def _retrying(self, url, action):
        for attempt in range(1, self._attempts + 1):
            try:
                return action()
            except (_Retry, httpx2.TransportError) as error:
                if attempt == self._attempts:
                    raise DownloadError(f"Giving up on {url}: {error}") from error
                logger.debug("Retrying %s after %s", url, error)
                self._sleep(min(2**attempt, 60))
