"""Shared async transport: each SDK dispatch is one accounted Gemini request.

Content repair and ordinary retries belong to the caller. This module handles
503 failover across keys, cools a key after two consecutive completed 503
responses, waits for cooling keys within the caller deadline, and bounds
concurrency, waiting and transport time. Flags and quota counters are process-local.

Keys are used in turn, each within its own requests-per-minute and per-day quota
(Gemini counts quota per Google Cloud project; the pool assumes one project per
key). Choosing a key holds a pending slot on it; the minute window counts the
send time, which is stamped only after the request budget is reserved and the key
is checked again. A request waits for a free key before it reserves budget, so
waiting never costs a request; if no key frees up before the job deadline it fails
fast with ``API_RATE_LIMIT`` instead of being sent into a certain 429.

The counters live in this process: they fit one Uvicorn worker with one shared
gateway. Requests made with the same keys outside this gateway (CLI scripts,
legacy clients) are not counted.
"""

import asyncio
import logging
import math
import time
from collections import deque
from collections.abc import AsyncIterator, Awaitable, Callable, Iterator
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from typing import Any, Literal, Protocol
from uuid import UUID, uuid4

import httpx
from google import genai
from google.genai import errors, types

from app.core.config import Settings

logger = logging.getLogger(__name__)

GeminiAttemptOutcome = Literal["success", "error", "timeout", "cancelled"]
_OBSERVABLE_ERROR_CODES = {
    "API_AUTH",
    "API_CLIENT",
    "API_RATE_LIMIT",
    "API_REQUEST",
    "API_SERVICE_UNAVAILABLE",
    "API_TIMEOUT",
    "API_TRANSPORT",
    "JOB_DEADLINE",
}


@dataclass(frozen=True)
class GeminiAttemptEvent:
    attempt_id: UUID
    model: str
    stage: str | None
    duration_seconds: float
    outcome: GeminiAttemptOutcome
    error_code: str | None


GeminiAttemptCompletion = Callable[[GeminiAttemptEvent], None]
GeminiAttemptObserver = Callable[[], GeminiAttemptCompletion]


class GatewayError(RuntimeError):
    def __init__(self, code: str, *, retryable: bool = False):
        super().__init__(code)
        self.code = code
        self.retryable = retryable


class _ProviderUnavailable(GatewayError):
    def __init__(self):
        super().__init__("API_SERVICE_UNAVAILABLE")


class RequestBudget:
    """Atomic budget for a local job; DB-backed reservation can replace reserve."""

    def __init__(self, limit: int):
        if limit < 1:
            raise ValueError("Request budget must be positive")
        self.limit = limit
        self.used = 0
        self._lock = asyncio.Lock()

    async def reserve(self) -> None:
        async with self._lock:
            if self.used >= self.limit:
                raise GatewayError("REQUEST_BUDGET_EXHAUSTED")
            self.used += 1


@dataclass
class RouteState:
    fallback: bool = False


@dataclass(frozen=True)
class RequestContext:
    # Absolute monotonic time, shared across retries and all job stages.
    deadline: float
    reserve_request: Callable[[], Awaitable[None]]
    priority: Literal["standard", "initial", "review"] = "standard"
    route: RouteState = field(default_factory=RouteState, compare=False)


@dataclass(frozen=True)
class ThinkingConfig:
    thinking_budget: int


@dataclass(frozen=True)
class JsonRequest:
    system_instruction: str
    response_json_schema: dict[str, Any]
    max_output_tokens: int
    thinking_config: ThinkingConfig | None = None
    response_mime_type: str = "application/json"
    response_schema: None = None


class JsonGateway(Protocol):
    @property
    def model(self) -> str: ...

    @property
    def credential_count(self) -> int: ...

    async def generate_content(self, *, contents: str, config: JsonRequest, context: RequestContext) -> Any: ...
    async def aclose(self) -> None: ...


def gemini_config(request: JsonRequest) -> types.GenerateContentConfig:
    return types.GenerateContentConfig(
        system_instruction=request.system_instruction,
        response_json_schema=request.response_json_schema,
        response_mime_type=request.response_mime_type,
        max_output_tokens=request.max_output_tokens,
        thinking_config=(types.ThinkingConfig(thinking_budget=request.thinking_config.thinking_budget)
                         if request.thinking_config else None),
    )


_WINDOW_SECONDS = 60.0
# 503 tries per key before a request gives up. Two tries earn a key one cooldown, so four
# rounds outlast a short outage. A teacher waiting for one question gets the short limit.
_FAILOVER_ROUNDS = 4
_REVIEW_FAILOVER_ROUNDS = 2


def _pacific_day(now: datetime | None = None) -> date:
    """Calendar day in US Pacific time, when Gemini resets its per-day quota.

    Uses the US daylight-saving rule directly, so no time zone database is needed
    (Windows and slim images may have none).
    """
    utc = now or datetime.now(timezone.utc)
    # PDT runs from the second Sunday of March 02:00 PST (10:00 UTC)
    # to the first Sunday of November 02:00 PDT (09:00 UTC).
    march = datetime(utc.year, 3, 8, 10, tzinfo=timezone.utc)
    start = march + timedelta(days=(6 - march.weekday()) % 7)
    november = datetime(utc.year, 11, 1, 9, tzinfo=timezone.utc)
    end = november + timedelta(days=(6 - november.weekday()) % 7)
    return (utc + timedelta(hours=-7 if start <= utc < end else -8)).date()


def _error_details(details: Any) -> Iterator[dict[str, Any]]:
    error = details.get("error") if isinstance(details, dict) else None
    items = error.get("details") if isinstance(error, dict) else None
    for item in items if isinstance(items, list) else []:
        if isinstance(item, dict):
            yield item


def _is_daily_quota(details: Any) -> bool:
    """True when a 429 names a per-day quota (google.rpc.QuotaFailure quotaId)."""
    return any(
        "PerDay" in str(violation.get("quotaId", ""))
        for item in _error_details(details)
        for violation in item.get("violations") or []
        if isinstance(violation, dict)
    )


def _retry_delay(details: Any) -> float | None:
    """Seconds from google.rpc.RetryInfo ``retryDelay`` (e.g. "35s"), if any."""
    for item in _error_details(details):
        raw = item.get("retryDelay")
        if isinstance(raw, str) and raw.endswith("s"):
            try:
                value = float(raw[:-1])
            except ValueError:
                continue
            if math.isfinite(value) and 0 < value <= 3600:
                return value
    return None


@dataclass
class _Credential:
    client: genai.Client
    number: int  # 1-based position in the pool; safe to log, unlike the key
    available_at: float = 0
    disabled: bool = False
    sent: deque[float] = field(default_factory=deque)  # monotonic send times, last minute
    pending: int = 0  # chosen, not yet sent; holds a minute slot until sent or released
    day: date | None = None
    day_count: int = 0  # chosen today, pending included
    day_exhausted: date | None = None
    unavailable_until: float = 0.0
    consecutive_503s: int = 0


@dataclass
class _Reservation:
    credential: _Credential
    day: date
    active: bool = True


class GeminiGateway:
    def __init__(self, config: Settings, *, attempt_observer: GeminiAttemptObserver | None = None):
        keys = config.get_gemini_api_keys()
        if not keys:
            raise GatewayError("API_KEY_MISSING")
        self.model = config.GEMINI_MODEL
        self.thinking_budget = config.GEMINI_THINKING_BUDGET
        self._timeout = config.GEMINI_REQUEST_TIMEOUT_SECONDS
        self._cooldown = config.GEMINI_KEY_COOLDOWN_SECONDS
        self._rpm = config.GEMINI_KEY_RPM
        self._rpd = config.GEMINI_KEY_RPD
        self._semaphore = asyncio.Semaphore(config.GEMINI_MAX_CONCURRENCY)
        self._waiting_review = 0
        self._review_admitted = asyncio.Event()
        self._review_admitted.set()
        self._selection_lock = asyncio.Lock()
        self._quota_changed = asyncio.Event()
        self._next = 0
        self._sleep = asyncio.sleep  # tests replace it to drive a fake clock
        self._closed = False
        self._attempt_observer = attempt_observer
        self._credentials = [
            _Credential(
                genai.Client(
                    api_key=key,
                    http_options=types.HttpOptions(
                        timeout=int(self._timeout * 1000),
                        retry_options=types.HttpRetryOptions(attempts=1),
                    ),
                ),
                number=number,
            )
            for number, key in enumerate(keys, start=1)
        ]

    @property
    def credential_count(self) -> int:
        return len(self._credentials)

    def _unavailable(self, entry: _Credential, now: float) -> bool:
        if entry.unavailable_until and now >= entry.unavailable_until:
            entry.unavailable_until = 0.0
            entry.consecutive_503s = 0
        return now < entry.unavailable_until

    @asynccontextmanager
    async def _provider_slot(self, context: RequestContext) -> AsyncIterator[None]:
        if context.priority == "review":
            self._waiting_review += 1
            self._review_admitted.clear()
            try:
                await self._semaphore.acquire()
            finally:
                self._waiting_review -= 1
                if self._waiting_review == 0:
                    self._review_admitted.set()
        else:
            while True:
                await self._semaphore.acquire()
                if context.priority != "initial" or self._waiting_review == 0:
                    break
                self._semaphore.release()
                await self._review_admitted.wait()
        try:
            yield
        finally:
            self._semaphore.release()

    def _notify(self) -> None:
        """Wake requests waiting for quota: a slot was released or a send time recorded."""
        self._quota_changed.set()
        self._quota_changed = asyncio.Event()

    async def _wait(self, seconds: float) -> None:
        """Sleep up to ``seconds``, or less if quota frees up first."""
        changed = asyncio.ensure_future(self._quota_changed.wait())
        sleeper = asyncio.ensure_future(self._sleep(seconds))
        try:
            await asyncio.wait({changed, sleeper}, return_when=asyncio.FIRST_COMPLETED)
        finally:
            for task in (changed, sleeper):
                task.cancel()

    def _free_at(self, entry: _Credential, now: float, today: date) -> float | None:
        """When ``entry`` may take a request; ``math.inf`` while only pending slots block it;
        None while its daily quota is spent."""
        if entry.day_exhausted == today or (entry.day == today and entry.day_count >= self._rpd):
            return None
        while entry.sent and entry.sent[0] <= now - _WINDOW_SECONDS:
            entry.sent.popleft()
        free = entry.available_at
        over = len(entry.sent) + entry.pending - self._rpm
        if over >= 0:
            # The (over+1)-th oldest send must leave the window; pending slots
            # leave only when they are sent or released.
            free = max(free, entry.sent[over] + _WINDOW_SECONDS if over < len(entry.sent) else math.inf)
        return free

    async def _select(self, deadline: float) -> _Reservation:
        """Take the next key in turn with quota left and hold one pending slot on it."""
        while True:
            if self._closed:
                raise GatewayError("GATEWAY_CLOSED")
            async with self._selection_lock:
                if all(entry.disabled for entry in self._credentials):
                    raise GatewayError("API_NO_AVAILABLE_KEYS")
                now = time.monotonic()
                today = _pacific_day()
                count = len(self._credentials)
                if now >= deadline:
                    raise GatewayError("JOB_DEADLINE")
                waits = []
                for step in range(count):
                    entry = self._credentials[(self._next + step) % count]
                    if entry.disabled:
                        continue
                    cooling = self._unavailable(entry, now)
                    free = self._free_at(entry, now, today)
                    if free is None:
                        continue
                    reason = "API_RATE_LIMIT"
                    if cooling and entry.unavailable_until > free:
                        free = entry.unavailable_until
                        reason = "API_SERVICE_UNAVAILABLE"
                    if free > now:
                        waits.append((free, reason))
                        continue
                    self._next = entry.number % count
                    if entry.day != today:
                        entry.day, entry.day_count = today, 0
                    entry.day_count += 1
                    entry.pending += 1
                    return _Reservation(entry, today)
                if not waits:
                    logger.warning("Every Gemini key has used its daily quota.")
                    raise GatewayError("API_RATE_LIMIT", retryable=True)
                ready_at, wait_error = min(waits, key=lambda item: item[0])
                if ready_at >= deadline and math.isfinite(ready_at):
                    # Cooling keys wait within the caller deadline; quota waits
                    # retain their existing rate-limit classification.
                    raise GatewayError(wait_error, retryable=wait_error == "API_RATE_LIMIT")
            # A key blocked only by pending slots frees up when one is sent or released.
            if wait_error == "API_SERVICE_UNAVAILABLE":
                logger.info("Gemini pool waiting for cooldown; wait_seconds=%.3f", ready_at - now)
            await self._wait(min(ready_at, deadline) - now)

    def _release(self, reservation: _Reservation) -> None:
        """Release this hold once, without debiting a different quota day."""
        if not reservation.active:
            return
        reservation.active = False
        entry = reservation.credential
        entry.pending -= 1
        if entry.day == reservation.day:
            entry.day_count -= 1
        self._notify()

    async def _dispatch(self, reservation: _Reservation, deadline: float) -> _Credential:
        """Recheck the hold at dispatch, transferring quota atomically across days.

        Budget is already reserved. Moving a hold to another key never reserves
        again; every actual provider call still has its own reservation.
        """
        held: _Reservation | None = reservation
        try:
            while True:
                async with self._selection_lock:
                    entry = reservation.credential
                    now, today = time.monotonic(), _pacific_day()
                    permitted = (
                        not entry.disabled
                        and not self._unavailable(entry, now)
                        and entry.available_at <= now
                        and entry.day_exhausted != today
                    )
                    if permitted and reservation.day != today:
                        if entry.day != today:
                            entry.day, entry.day_count = today, 0
                        if entry.day_count >= self._rpd:
                            permitted = False
                        else:
                            entry.day_count += 1
                            reservation.day = today
                    if permitted:
                        entry.pending -= 1
                        reservation.active = False
                        entry.sent.append(now)
                        held = None
                        self._notify()
                        return entry
                    self._release(reservation)
                    held = None
                if time.monotonic() >= deadline:
                    raise GatewayError("JOB_DEADLINE")
                reservation = await self._select(deadline)
                held = reservation
        except BaseException:
            if held is not None:
                self._release(held)
            raise

    def _rate_limited(self, entry: _Credential, details: Any) -> None:
        now = time.monotonic()
        if _is_daily_quota(details):
            entry.day_exhausted = _pacific_day()
            logger.warning(
                "Gemini key %d hit its daily quota after %d requests today; skipped until midnight Pacific.",
                entry.number,
                entry.day_count,
            )
            return
        delay = _retry_delay(details)
        if delay is None:
            window = entry.sent[0] + _WINDOW_SECONDS - now if entry.sent else 0
            delay = max(self._cooldown, window)
        # Concurrent 429s on one key: a shorter rest never cuts a longer one.
        entry.available_at = max(entry.available_at, now + delay)
        logger.warning(
            "Gemini key %d was rate limited with %d requests in the last minute; resting %.0f s.",
            entry.number,
            len(entry.sent),
            entry.available_at - now,
        )

    async def generate_content(
        self, *, contents: types.ContentListUnion, config: types.GenerateContentConfig | JsonRequest, context: RequestContext
    ) -> types.GenerateContentResponse:
        if isinstance(config, JsonRequest):
            config = gemini_config(config)
        # Reserve the caller's logical budget at most once per call; 503 failover
        # across keys is bounded without consuming additional caller permits.
        reserved = False
        failovers = 0
        rounds = _REVIEW_FAILOVER_ROUNDS if context.priority == "review" else _FAILOVER_ROUNDS
        max_failovers = rounds * len(self._credentials)
        while True:
            try:
                return await self._generate_once(
                    contents=contents,
                    config=config,
                    context=context,
                    reserve=not reserved,
                )
            except _ProviderUnavailable:
                reserved = True
                failovers += 1
                if failovers > max_failovers:
                    raise GatewayError("API_SERVICE_UNAVAILABLE", retryable=False) from None
            except GatewayError as exc:
                if reserved and exc.code == "JOB_DEADLINE":
                    raise GatewayError("API_SERVICE_UNAVAILABLE", retryable=False) from None
                raise

    async def _generate_once(
        self,
        *,
        contents: types.ContentListUnion,
        config: types.GenerateContentConfig,
        context: RequestContext,
        reserve: bool = True,
    ) -> types.GenerateContentResponse:
        if self._closed:
            raise GatewayError("GATEWAY_CLOSED")
        completion = None
        attempt_id = None
        started_at = 0.0
        outcome: GeminiAttemptOutcome = "cancelled"
        error_code = None
        try:
            async with asyncio.timeout_at(context.deadline):
                async with self._provider_slot(context):
                    reservation = await self._select(context.deadline)
                    try:
                        if time.monotonic() >= context.deadline:
                            raise GatewayError("JOB_DEADLINE")
                        if reserve:
                            # Reserve immediately before transport, never when merely queued.
                            await context.reserve_request()
                            if time.monotonic() >= context.deadline:
                                raise GatewayError("JOB_DEADLINE")
                    except BaseException:
                        self._release(reservation)
                        raise
                    # From here _dispatch owns the pending slot, including on failure.
                    entry = await self._dispatch(reservation, context.deadline)
                    if self._attempt_observer is not None:
                        try:
                            attempt_id = uuid4()
                            completion = self._attempt_observer()
                            started_at = time.monotonic()
                        except Exception:
                            logger.warning("Gemini attempt observer could not start.")
                    response = await self._send(entry, contents, config)
        except TimeoutError:
            outcome = "timeout"
            error_code = "JOB_DEADLINE"
            raise GatewayError(error_code, retryable=False) from None
        except GatewayError as exc:
            outcome = "timeout" if exc.code == "API_TIMEOUT" else "error"
            error_code = exc.code if exc.code in _OBSERVABLE_ERROR_CODES else "API_CLIENT"
            raise
        else:
            outcome = "success"
            return response
        finally:
            if completion is not None and attempt_id is not None:
                try:
                    completion(
                        GeminiAttemptEvent(
                            attempt_id=attempt_id,
                            model=self.model,
                            stage=None,
                            duration_seconds=time.monotonic() - started_at,
                            outcome=outcome,
                            error_code=error_code,
                        )
                    )
                except Exception:
                    logger.warning("Gemini attempt observer could not finish.")

    async def _send(
        self, entry: _Credential, contents: types.ContentListUnion, config: types.GenerateContentConfig
    ) -> types.GenerateContentResponse:
        try:
            async with asyncio.timeout(self._timeout):
                response = await entry.client.aio.models.generate_content(
                    model=self.model, contents=contents, config=config
                )
        except errors.APIError as exc:
            status = exc.code
            if status == 503:
                now = time.monotonic()
                # A response can outlive cooldown without another selection.
                # Normalize expiry before counting it in the new streak.
                self._unavailable(entry, now)
                entry.consecutive_503s += 1
                if entry.consecutive_503s >= 2:
                    entry.unavailable_until = max(entry.unavailable_until, now + self._cooldown)
                logger.warning(
                    "Gemini provider unavailable: model=%s status=503 credential=%d cooldown_seconds=%.3f streak=%d",
                    self.model, entry.number, self._cooldown if entry.consecutive_503s >= 2 else 0,
                    entry.consecutive_503s,
                )
                self._notify()
                raise _ProviderUnavailable() from None
            # Streaks are ordered by completed provider responses. An older
            # in-flight success/error must not clear an active cooldown flag.
            entry.consecutive_503s = 0
            if status in {401, 403}:
                entry.disabled = True
                self._notify()
                raise GatewayError(
                    "API_AUTH", retryable=any(not key.disabled for key in self._credentials)
                ) from None
            if status == 429:
                self._rate_limited(entry, exc.details)
            raise GatewayError(
                "API_RATE_LIMIT" if status == 429 else "API_REQUEST",
                retryable=status in {408, 429, 500, 502, 503, 504},
            ) from None
        except TimeoutError:
            raise GatewayError("API_TIMEOUT", retryable=True) from None
        except (httpx.TransportError, OSError):
            raise GatewayError("API_TRANSPORT", retryable=True) from None
        except GatewayError:
            raise
        except Exception:
            # SDK exceptions may contain credentials or request URLs.
            raise GatewayError("API_CLIENT") from None
        else:
            entry.consecutive_503s = 0
            return response

    async def aclose(self) -> None:
        if self._closed:
            return
        self._closed = True
        try:
            await asyncio.gather(*(entry.client.aio.aclose() for entry in self._credentials))
        finally:
            for entry in self._credentials:
                entry.client.close()

    async def __aenter__(self) -> "GeminiGateway":
        if self._closed:
            raise GatewayError("GATEWAY_CLOSED")
        return self

    async def __aexit__(self, *_: object) -> None:
        await self.aclose()
