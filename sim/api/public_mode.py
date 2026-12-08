"""Bounded, anonymous demo access for a public TES dashboard."""

from __future__ import annotations

import math
import os
import re
import time
from collections import deque
from collections.abc import Iterator
from contextlib import contextmanager
from threading import Lock, Semaphore
from typing import Awaitable, Callable

from fastapi import HTTPException, Request, Response
from fastapi.responses import JSONResponse

from sim.api.models import SessionRunRequest
from sim.api.storage.base import RunStore

_WINDOW_SECONDS = 60.0
_MAX_REQUESTS_PER_WINDOW = 120
_MAX_BODY_BYTES = 8_000
_MAX_STORED_RUNS = 200
_VERIFY_PATH = re.compile(r"/runs/[0-9a-f]{32}/verify\Z")
_ALLOWED_POST_PATHS = frozenset({"/sessions/run", "/runs/diff", "/benchmarks/compare"})


def public_mode_enabled() -> bool:
    """Return whether bounded public access was explicitly enabled."""

    return os.environ.get("TES_PUBLIC_MODE", "0").strip() == "1"


class PublicRequestGate:
    """One-process request budget for the single-instance public demo."""

    def __init__(self) -> None:
        self._recent: deque[float] = deque()
        self._lock = Lock()

    def allow(self, now: float | None = None) -> bool:
        moment = time.monotonic() if now is None else now
        with self._lock:
            while self._recent and self._recent[0] <= moment - _WINDOW_SECONDS:
                self._recent.popleft()
            if len(self._recent) >= _MAX_REQUESTS_PER_WINDOW:
                return False
            self._recent.append(moment)
            return True


def validate_public_session(payload: SessionRunRequest) -> None:
    """Reject work outside the bounded public demo envelope."""

    if (
        payload.scenario != "calm_market"
        or payload.mode == "queued"
        or payload.steps > 40
        or payload.participants > 16
        or len(payload.symbols) != 1
        or payload.symbols[0] != "DEFAULT"
        or payload.depth_levels > 8
        or payload.initial_price > 1_000_000
        or payload.initial_cash > 1_000_000_000
        or not math.isfinite(payload.volatility)
        or payload.volatility > 1.0
        or payload.stream_events
        or payload.stream_snapshots
    ):
        raise HTTPException(status_code=422, detail="session exceeds public demo limits")


class PublicRunGate:
    """Allow one bounded run at a time and cap shared storage growth."""

    def __init__(self) -> None:
        self._slot = Semaphore(1)

    @contextmanager
    def claim(self, payload: SessionRunRequest, store: RunStore) -> Iterator[None]:
        validate_public_session(payload)
        if not self._slot.acquire(blocking=False):
            raise HTTPException(status_code=429, detail="a public demo run is already executing")
        try:
            if len(store.list_runs()) >= _MAX_STORED_RUNS:
                raise HTTPException(status_code=503, detail="public demo run capacity reached")
            yield
        finally:
            self._slot.release()


async def guard_public_request(
    request: Request,
    call_next: Callable[[Request], Awaitable[Response]],
    budget: PublicRequestGate,
) -> Response:
    """Restrict public HTTP methods and bound request size and frequency."""

    if request.url.path != "/health" and not budget.allow():
        return JSONResponse(status_code=429, content={"error": {"message": "public demo rate limit reached"}})
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        if request.method != "POST" or (
            request.url.path not in _ALLOWED_POST_PATHS
            and _VERIFY_PATH.fullmatch(request.url.path) is None
        ):
            return JSONResponse(status_code=403, content={"error": {"message": "public demo operation is disabled"}})
        content_length = request.headers.get("content-length")
        if content_length is not None and (not content_length.isdecimal() or int(content_length) > _MAX_BODY_BYTES):
            return JSONResponse(status_code=413, content={"error": {"message": "request body is too large"}})
        if len(await request.body()) > _MAX_BODY_BYTES:
            return JSONResponse(status_code=413, content={"error": {"message": "request body is too large"}})
    return await call_next(request)
