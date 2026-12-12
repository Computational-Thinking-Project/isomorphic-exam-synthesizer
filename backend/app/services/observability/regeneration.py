"""Request-local regeneration diagnostics. Never pass payloads or exception messages."""

import logging
import re
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from hashlib import sha256
from time import monotonic
from uuid import UUID, uuid4

from starlette.types import ASGIApp, Message, Receive, Scope, Send

logger = logging.getLogger(__name__)
logger.setLevel(logging.INFO)
# Uvicorn configures its own handlers, leaving the root logger without an INFO sink.
if not logger.hasHandlers():
    logger.addHandler(logging.StreamHandler())


@dataclass
class Trace:
    request: str
    operation: str = "-"
    error: str = "-"


_current: ContextVar[Trace | None] = ContextVar("regeneration_trace", default=None)


@contextmanager
def operation_scope(operation: UUID) -> Iterator[None]:
    # Direct service callers have no ASGI middleware.
    trace = _current.get()
    token = None
    if trace is None:
        trace = Trace(uuid4().hex[:16])
        token = _current.set(trace)
    trace.operation = sha256(operation.bytes).hexdigest()[:16]
    try:
        yield
    finally:
        if token is not None:
            _current.reset(token)


def safe_code(value: object) -> str:
    return value if isinstance(value, str) and re.fullmatch(r"[A-Z][A-Z0-9_]{0,63}", value) else "UNKNOWN"


def record_error(code: str) -> None:
    trace = _current.get()
    if trace:
        trace.error = safe_code(code)


def event(name: str, *, warning: bool = False, **fields: str | int) -> None:
    trace = _current.get()
    if trace:
        logger.log(
            logging.ERROR if name == "failure" else logging.WARNING if warning else logging.INFO,
            "regenerate request=%s operation=%s event=%s %s",
            trace.request, trace.operation, name,
            " ".join(f"{key}={value}" for key, value in fields.items()),
        )


class RegenerationTraceMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (scope["type"] != "http" or scope["method"] != "POST"
                or not re.fullmatch(r"/api/sessions/[^/]+/questions/[^/]+/reject", scope["path"])):
            await self.app(scope, receive, send)
            return

        trace = Trace(uuid4().hex[:16])
        token = _current.set(trace)
        start = monotonic()
        status = 0

        async def capture(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, capture)
        finally:
            event("response", warning=not status or status >= 400,
                  status=status or "unconfirmed", code=trace.error,
                  elapsed_ms=int((monotonic() - start) * 1000))
            _current.reset(token)
