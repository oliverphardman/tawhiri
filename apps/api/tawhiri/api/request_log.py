import json
import logging
from urllib.parse import parse_qsl

# A child of uvicorn's logger, which is the one configured to emit at INFO.
logger = logging.getLogger("uvicorn.error.requests")

MAX_BODY_BYTES = 8192
_VIEWER_ADDRESS = b"cloudfront-viewer-address"


def viewer_ip(scope):
    for name, value in scope["headers"]:
        if name == _VIEWER_ADDRESS:
            return value.decode("latin-1").rsplit(":", 1)[0].strip("[]")
    client = scope.get("client")
    return client[0] if client else None


class RequestLogMiddleware:
    def __init__(self, app, *, skip_paths=()):
        self.app = app
        self.skip_paths = frozenset(skip_paths)

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["path"] in self.skip_paths:
            await self.app(scope, receive, send)
            return

        body = b""
        if scope["method"] == "POST":
            messages = []
            more = True
            while more:
                message = await receive()
                messages.append(message)
                body += message.get("body", b"")
                more = message["type"] == "http.request" and message.get(
                    "more_body", False
                )
            replay = iter(messages)

            async def receive():
                return next(replay, {"type": "http.disconnect"})

        logger.info(
            json.dumps(
                {
                    "method": scope["method"],
                    "path": scope["path"],
                    "params": parse_qsl(scope["query_string"].decode("latin-1")),
                    "body": body[:MAX_BODY_BYTES].decode("utf-8", "replace"),
                    "body_truncated": len(body) > MAX_BODY_BYTES,
                    "ip": viewer_ip(scope),
                }
            )
        )
        await self.app(scope, receive, send)
