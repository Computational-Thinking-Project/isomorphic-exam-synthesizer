import asyncio
import time
from datetime import date, datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock
from uuid import uuid4

import httpx
import pytest
from google.genai import errors, types

from app.core.config import Settings
from app.services.ai import gateway as module
from app.services.ai.gateway import GatewayError, GeminiGateway, RequestBudget, RequestContext
from app.services.generation.attempts import AttemptPermit, DurableAttemptBudget
from app.services.observability.ai_instrumentation import make_gemini_attempt_observer
from app.services.observability.runtime_registry import RuntimeRegistry


@pytest.fixture
def pool(monkeypatch):
    clients = []

    def create(**kwargs):
        client = SimpleNamespace(
            aio=SimpleNamespace(
                models=SimpleNamespace(generate_content=AsyncMock(return_value="response")),
                aclose=AsyncMock(),
            ),
            close=Mock(),
        )
        clients.append((kwargs, client))
        return client

    monkeypatch.setattr(module.genai, "Client", create)
    return clients


def settings(**kwargs):
    values = {
        "GEMINI_API_KEY": "",
        "GEMINI_API_KEY_1": "test-one",
        "GEMINI_API_KEY_2": "test-two",
        "GEMINI_API_KEY_3": "",
        "GEMINI_API_KEY_4": "",
    }
    values.update(kwargs)
    return Settings(_env_file=None, **values)


def context(budget, seconds=1):
    return RequestContext(time.monotonic() + seconds, budget.reserve)


@pytest.mark.asyncio
async def test_durable_grants_cover_provider_failure_and_retry_without_refund(pool):
    permits = []

    async def acquire(op, attempt):
        permits.append(attempt)
        return AttemptPermit(operation_id=op, attempt_id=attempt, dispatch_permitted=True,
                             calls_used=len(permits), remaining_calls=30-len(permits), replayed=False)

    gateway = GeminiGateway(settings())
    budget = DurableAttemptBudget(4, uuid4(), acquire)
    pool[0][1].aio.models.generate_content.side_effect = errors.ClientError(429, {})
    with pytest.raises(GatewayError, match="API_RATE_LIMIT"):
        await send(gateway, context(budget))
    assert await send(gateway, context(budget)) == "response"
    assert budget.used == len(set(permits)) == 2
    assert [c.aio.models.generate_content.await_count for _, c in pool] == [1, 1]
    await gateway.aclose()


@pytest.mark.asyncio
async def test_cancellation_after_grant_keeps_charge_and_propagates(pool):
    entered = asyncio.Event()

    async def transport(**kwargs):
        entered.set()
        await asyncio.Event().wait()

    async def acquire(op, attempt):
        return AttemptPermit(operation_id=op, attempt_id=attempt, dispatch_permitted=True,
                             calls_used=1, remaining_calls=29, replayed=False)

    gateway = GeminiGateway(settings())
    pool[0][1].aio.models.generate_content.side_effect = transport
    budget = DurableAttemptBudget(4, uuid4(), acquire)
    task = asyncio.create_task(send(gateway, context(budget)))
    await entered.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert budget.used == 1
    assert pool[0][1].aio.models.generate_content.await_count == 1
    await gateway.aclose()


@pytest.mark.asyncio
@pytest.mark.parametrize("outcome", ["deny", "replay", "error", "expired"])
async def test_no_transport_without_valid_timely_initial_permit(pool, outcome):
    calls = 0

    async def acquire(op, attempt):
        nonlocal calls
        calls += 1
        if outcome == "error":
            raise OSError("database transport lost")
        if outcome == "expired":
            # Force expiry after grant without a scheduler/timing race.
            object.__setattr__(ctx, "deadline", time.monotonic() - 1)
        return AttemptPermit(operation_id=op, attempt_id=attempt,
                             dispatch_permitted=outcome != "deny", calls_used=1,
                             remaining_calls=29, replayed=outcome == "replay")

    gateway = GeminiGateway(settings())
    budget = DurableAttemptBudget(4, uuid4(), acquire)
    ctx = context(budget)
    with pytest.raises(GatewayError):
        await send(gateway, ctx)
    assert calls == 1
    assert budget.used == (1 if outcome == "expired" else 0)
    for _, client in pool:
        client.aio.models.generate_content.assert_not_awaited()
    await gateway.aclose()


async def send(gateway, ctx):
    return await gateway.generate_content(
        contents="data", config=types.GenerateContentConfig(), context=ctx
    )


@pytest.mark.asyncio
async def test_rate_limited_key_is_skipped_on_next_request_and_budget_counts(pool):
    events = []
    gateway = GeminiGateway(settings(), attempt_observer=lambda: events.append)
    budget = RequestBudget(3)
    pool[0][1].aio.models.generate_content.side_effect = errors.ClientError(429, {})
    with pytest.raises(GatewayError, match="API_RATE_LIMIT"):
        await send(gateway, context(budget))
    assert await send(gateway, context(budget)) == "response"
    assert budget.used == 2
    assert [c.aio.models.generate_content.await_count for _, c in pool] == [1, 1]
    assert all(args["http_options"].retry_options.attempts == 1 for args, _ in pool)
    assert [(event.outcome, event.error_code) for event in events] == [
        ("error", "API_RATE_LIMIT"),
        ("success", None),
    ]
    assert len({event.attempt_id for event in events}) == 2
    assert all(event.model == gateway.model and event.stage is None for event in events)
    assert all(event.duration_seconds >= 0 for event in events)
    await gateway.aclose()


@pytest.mark.asyncio
async def test_expired_job_does_not_reserve_or_send_even_if_sdk_returns_immediately(pool):
    gateway = GeminiGateway(settings())
    budget = RequestBudget(3)
    with pytest.raises(GatewayError, match="JOB_DEADLINE"):
        await send(gateway, context(budget, seconds=-1))
    assert budget.used == 0
    for _, client in pool:
        client.aio.models.generate_content.assert_not_awaited()
    await gateway.aclose()


@pytest.mark.asyncio
async def test_all_keys_cool_down_without_spinning_or_spending_budget(pool):
    gateway = GeminiGateway(settings())
    for _, client in pool:
        client.aio.models.generate_content.side_effect = errors.ClientError(429, {})
    budget = RequestBudget(10)
    ctx = context(budget, seconds=0.05)
    for _ in range(2):
        with pytest.raises(GatewayError, match="API_RATE_LIMIT"):
            await send(gateway, ctx)
    # Both keys rest past the deadline: fail fast as a quota error, not a timeout.
    with pytest.raises(GatewayError, match="API_RATE_LIMIT") as caught:
        await send(gateway, ctx)
    assert caught.value.retryable
    assert budget.used == 2
    await gateway.aclose()


@pytest.mark.asyncio
async def test_auth_disables_key_and_errors_never_include_sdk_secret(pool):
    events = []
    gateway = GeminiGateway(settings(), attempt_observer=lambda: events.append)
    budget = RequestBudget(10)
    for _, client in pool:
        client.aio.models.generate_content.side_effect = errors.ClientError(
            403, {"error": {"message": "secret-credential-url"}}
        )
    for index in range(2):
        with pytest.raises(GatewayError, match="API_AUTH") as caught:
            await send(gateway, context(budget))
        assert "secret-credential" not in str(caught.value)
        assert caught.value.retryable is (index == 0)
    with pytest.raises(GatewayError, match="API_NO_AVAILABLE_KEYS"):
        await send(gateway, context(budget))
    assert budget.used == 2
    assert [event.error_code for event in events] == ["API_AUTH", "API_AUTH"]
    assert "secret-credential" not in repr(events)
    await gateway.aclose()


@pytest.mark.asyncio
async def test_concurrent_requests_respect_global_limit_and_atomic_budget(pool):
    active = maximum = 0

    async def slow(**kwargs):
        nonlocal active, maximum
        active += 1
        maximum = max(maximum, active)
        try:
            await asyncio.sleep(0.01)
            return "response"
        finally:
            active -= 1

    gateway = GeminiGateway(settings(GEMINI_MAX_CONCURRENCY=2))
    for _, client in pool:
        client.aio.models.generate_content.side_effect = slow
    budget = RequestBudget(5)
    ctx = context(budget)
    results = await asyncio.gather(*(send(gateway, ctx) for _ in range(10)), return_exceptions=True)
    assert maximum == 2
    assert budget.used == 5
    assert results.count("response") == 5
    assert all(isinstance(r, GatewayError) for r in results if r != "response")
    await gateway.aclose()


@pytest.mark.asyncio
async def test_deadline_while_queued_spends_no_extra_request(pool):
    started = asyncio.Event()
    release = asyncio.Event()

    async def slow(**kwargs):
        started.set()
        await release.wait()
        return "response"

    observer = Mock(return_value=Mock())
    gateway = GeminiGateway(settings(GEMINI_MAX_CONCURRENCY=1), attempt_observer=observer)
    pool[0][1].aio.models.generate_content.side_effect = slow
    budget = RequestBudget(3)
    first = asyncio.create_task(send(gateway, context(budget)))
    await started.wait()
    with pytest.raises(GatewayError, match="JOB_DEADLINE"):
        await send(gateway, context(budget, seconds=0.01))
    assert budget.used == 1
    release.set()
    await first
    observer.assert_called_once_with()
    observer.return_value.assert_called_once()
    await gateway.aclose()


@pytest.mark.asyncio
async def test_reservation_rejection_or_expiry_after_reservation_does_not_open_observation(
    pool, monkeypatch
):
    observer = Mock()
    gateway = GeminiGateway(settings(), attempt_observer=observer)
    budget = RequestBudget(1)
    deadline = time.monotonic() + 10
    clock = Mock(return_value=deadline - 1)
    monkeypatch.setattr(module, "time", SimpleNamespace(monotonic=clock))

    async def reserve_then_expire():
        await budget.reserve()
        clock.return_value = deadline

    with pytest.raises(GatewayError, match="JOB_DEADLINE"):
        await send(gateway, RequestContext(deadline, reserve_then_expire))
    clock.return_value = deadline - 1
    with pytest.raises(GatewayError, match="REQUEST_BUDGET_EXHAUSTED"):
        await send(gateway, RequestContext(deadline, budget.reserve))
    assert budget.used == 1
    observer.assert_not_called()
    for _, client in pool:
        client.aio.models.generate_content.assert_not_awaited()
    await gateway.aclose()


@pytest.mark.asyncio
@pytest.mark.parametrize("timeout_code", ["API_TIMEOUT", "JOB_DEADLINE"])
async def test_timeout_and_cancel_release_capacity_and_cleanup(pool, timeout_code):
    registry = RuntimeRegistry()
    registry.start()
    observe_registry = make_gemini_attempt_observer(registry)
    events = []
    started = asyncio.Event()

    def observe():
        finish_registry = observe_registry()

        def complete(event):
            events.append(event)
            finish_registry(event)

        return complete

    sdk_timeout = 0.05 if timeout_code == "API_TIMEOUT" else 1
    job_timeout = 0.05 if timeout_code == "JOB_DEADLINE" else 1
    gateway = GeminiGateway(
        settings(GEMINI_REQUEST_TIMEOUT_SECONDS=sdk_timeout), attempt_observer=observe
    )

    async def slow(**kwargs):
        started.set()
        await asyncio.Event().wait()

    for _, client in pool:  # keys rotate, so every key behaves the same here
        client.aio.models.generate_content.side_effect = slow
    budget = RequestBudget(5)
    with pytest.raises(GatewayError, match=timeout_code) as caught:
        await send(gateway, context(budget, seconds=job_timeout))
    assert caught.value.retryable is (timeout_code == "API_TIMEOUT")
    started.clear()
    task = asyncio.create_task(send(gateway, context(budget)))
    await started.wait()
    assert registry.snapshot().gemini_call_count == 2
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    for _, client in pool:
        client.aio.models.generate_content.side_effect = None
    assert await send(gateway, context(budget)) == "response"
    await gateway.aclose()
    await gateway.aclose()
    for _, client in pool:
        client.aio.aclose.assert_awaited_once()
        client.close.assert_called_once()
    with pytest.raises(GatewayError, match="GATEWAY_CLOSED"):
        await send(gateway, context(budget))
    assert [(event.outcome, event.error_code) for event in events] == [
        ("timeout", timeout_code),
        ("cancelled", None),
        ("success", None),
    ]
    snapshot = registry.snapshot()
    assert snapshot.gemini_call_count == budget.used == 3
    assert snapshot.gemini_error_rate == 0.5


@pytest.mark.asyncio
@pytest.mark.parametrize("failure_phase", ["start", "finish"])
async def test_observer_failure_preserves_sdk_response_and_error(pool, caplog, failure_phase):
    failure = RuntimeError("private observer data")
    complete = Mock(side_effect=failure if failure_phase == "finish" else None)
    observer = Mock(
        return_value=complete, side_effect=failure if failure_phase == "start" else None
    )
    gateway = GeminiGateway(settings(), attempt_observer=observer)
    budget = RequestBudget(2)
    assert await send(gateway, context(budget)) == "response"
    sdks = [client.aio.models.generate_content for _, client in pool]
    for sdk in sdks:
        sdk.side_effect = httpx.ReadError("private transport data")
    with pytest.raises(GatewayError, match="API_TRANSPORT") as caught:
        await send(gateway, context(budget))
    assert caught.value.retryable
    assert sum(sdk.await_count for sdk in sdks) == observer.call_count == budget.used == 2
    if failure_phase == "finish":
        assert [call.args[0].error_code for call in complete.call_args_list] == [
            None,
            "API_TRANSPORT",
        ]
    else:
        complete.assert_not_called()
    assert caplog.messages.count(f"Gemini attempt observer could not {failure_phase}.") == 2
    assert "private" not in caplog.text
    await gateway.aclose()


# --- Key rotation and per-key quota (RPM / RPD) ---------------------------------


class FakeClock:
    """Monotonic clock for quota windows; starts at real time so job deadlines stay valid."""

    def __init__(self):
        self.now = time.monotonic()
        self.slept = []

    def monotonic(self):
        return self.now

    async def sleep(self, seconds):
        self.slept.append(round(seconds, 3))
        self.now += seconds


@pytest.fixture
def clock(monkeypatch):
    fake = FakeClock()
    monkeypatch.setattr(module, "time", SimpleNamespace(monotonic=fake.monotonic))
    return fake


def calls(pool):
    order = []
    for number, (_, client) in enumerate(pool, start=1):
        async def answer(*, number=number, **kwargs):
            order.append(number)
            return "response"

        client.aio.models.generate_content.side_effect = answer
    return order


def deadline_context(budget, clock, seconds=600):
    return RequestContext(clock.now + seconds, budget.reserve)


def quota_error(*, daily=False, retry_delay=None):
    details = []
    if daily:
        details.append({
            "@type": "type.googleapis.com/google.rpc.QuotaFailure",
            "violations": [{"quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier"}],
        })
    if retry_delay:
        details.append({"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": retry_delay})
    return errors.ClientError(429, {"error": {"code": 429, "status": "RESOURCE_EXHAUSTED", "details": details}})


@pytest.mark.asyncio
async def test_keys_rotate_in_order_and_skip_a_disabled_key(pool, clock):
    gateway = GeminiGateway(settings(GEMINI_API_KEY_3="test-three"))
    order = calls(pool)
    budget = RequestBudget(20)
    for _ in range(6):
        await send(gateway, deadline_context(budget, clock))
    assert order == [1, 2, 3, 1, 2, 3]
    pool[1][1].aio.models.generate_content.side_effect = errors.ClientError(403, {})
    await send(gateway, deadline_context(budget, clock))  # key 1
    with pytest.raises(GatewayError, match="API_AUTH"):
        await send(gateway, deadline_context(budget, clock))  # key 2 is rejected and disabled
    order.clear()
    for _ in range(4):
        await send(gateway, deadline_context(budget, clock))
    assert order == [3, 1, 3, 1]
    await gateway.aclose()


@pytest.mark.asyncio
async def test_full_key_passes_to_the_next_and_all_full_waits_without_budget(pool, clock):
    gateway = GeminiGateway(settings(GEMINI_KEY_RPM=2))
    gateway._sleep = clock.sleep
    order = calls(pool)
    budget = RequestBudget(10)
    for _ in range(4):
        await send(gateway, deadline_context(budget, clock))
    assert order == [1, 2, 1, 2] and clock.slept == []
    # Both keys used 2/2 this minute: the 5th request waits for the window, then goes out.
    await send(gateway, deadline_context(budget, clock))
    assert clock.slept == [60.0]
    assert order == [1, 2, 1, 2, 1]
    assert budget.used == 5
    await gateway.aclose()


@pytest.mark.asyncio
async def test_wait_past_the_deadline_fails_fast_without_sending_or_budget(pool, clock):
    gateway = GeminiGateway(settings(GEMINI_API_KEY_2="", GEMINI_KEY_RPM=1))
    order = calls(pool)
    budget = RequestBudget(10)
    await send(gateway, deadline_context(budget, clock))
    with pytest.raises(GatewayError, match="API_RATE_LIMIT") as caught:
        await send(gateway, deadline_context(budget, clock, seconds=10))
    assert caught.value.retryable
    assert order == [1] and budget.used == 1
    await gateway.aclose()


@pytest.mark.asyncio
async def test_daily_limit_skips_keys_until_the_next_pacific_day(pool, clock, monkeypatch):
    day = {"value": date(2026, 12, 4)}
    monkeypatch.setattr(module, "_pacific_day", lambda now=None: day["value"])
    gateway = GeminiGateway(settings(GEMINI_KEY_RPD=2))
    order = calls(pool)
    budget = RequestBudget(10)
    for _ in range(4):
        clock.now += 61  # stay clear of the minute window
        await send(gateway, deadline_context(budget, clock))
    with pytest.raises(GatewayError, match="API_RATE_LIMIT") as caught:
        await send(gateway, deadline_context(budget, clock))
    assert caught.value.retryable  # callers keep their usual retry/fallback path
    assert order == [1, 2, 1, 2] and budget.used == 4
    day["value"] = date(2026, 12, 5)
    await send(gateway, deadline_context(budget, clock))
    assert order[-1] == 1 and budget.used == 5
    await gateway.aclose()


@pytest.mark.asyncio
async def test_daily_quota_429_rests_the_key_until_midnight(pool, clock, monkeypatch):
    day = {"value": date(2026, 12, 4)}
    monkeypatch.setattr(module, "_pacific_day", lambda now=None: day["value"])
    gateway = GeminiGateway(settings())
    order = calls(pool)
    pool[0][1].aio.models.generate_content.side_effect = quota_error(daily=True)
    budget = RequestBudget(20)
    with pytest.raises(GatewayError, match="API_RATE_LIMIT"):
        await send(gateway, deadline_context(budget, clock))
    for _ in range(3):
        clock.now += 3600  # far beyond any minute cooldown
        await send(gateway, deadline_context(budget, clock))
    assert order == [2, 2, 2]
    day["value"] = date(2026, 12, 5)
    pool[0][1].aio.models.generate_content.side_effect = None
    assert await send(gateway, deadline_context(budget, clock)) == "response"
    assert pool[0][1].aio.models.generate_content.await_count == 2
    await gateway.aclose()


@pytest.mark.asyncio
# Without a usable RetryInfo the key rests until its minute window clears
# (60 s after the request just sent), never less than the configured cooldown.
@pytest.mark.parametrize(("retry_delay", "rest"), [("7s", 7.0), (None, 60.0), ("bad", 60.0)])
async def test_minute_429_rests_for_retry_delay_or_cooldown(pool, clock, retry_delay, rest):
    gateway = GeminiGateway(settings())
    pool[0][1].aio.models.generate_content.side_effect = quota_error(retry_delay=retry_delay)
    budget = RequestBudget(5)
    with pytest.raises(GatewayError, match="API_RATE_LIMIT"):
        await send(gateway, deadline_context(budget, clock))
    assert gateway._credentials[0].available_at - clock.now == pytest.approx(rest)
    assert gateway._credentials[0].day_exhausted is None
    await gateway.aclose()


@pytest.mark.asyncio
async def test_request_that_never_leaves_does_not_use_key_quota(pool, clock):
    gateway = GeminiGateway(settings(GEMINI_API_KEY_2="", GEMINI_KEY_RPM=1))
    order = calls(pool)

    async def refuse():
        raise GatewayError("REQUEST_BUDGET_EXHAUSTED")

    with pytest.raises(GatewayError, match="REQUEST_BUDGET_EXHAUSTED"):
        await send(gateway, RequestContext(clock.now + 600, refuse))
    # The refused request gave its slot back, so the only slot this minute is free.
    await send(gateway, deadline_context(RequestBudget(1), clock, seconds=10))
    assert order == [1]
    assert gateway._credentials[0].day_count == 1
    await gateway.aclose()


@pytest.mark.parametrize(
    ("utc", "pacific"),
    [
        (datetime(2026, 12, 4, 7, 59, tzinfo=timezone.utc), date(2026, 12, 3)),  # PST, UTC-8
        (datetime(2026, 12, 4, 8, 0, tzinfo=timezone.utc), date(2026, 12, 4)),
        (datetime(2026, 7, 1, 6, 59, tzinfo=timezone.utc), date(2026, 6, 30)),  # PDT, UTC-7
        (datetime(2026, 7, 1, 7, 0, tzinfo=timezone.utc), date(2026, 7, 1)),
    ],
)
def test_pacific_day_follows_daylight_saving(utc, pacific):
    assert module._pacific_day(utc) == pacific


def waiting_sleep(clock):
    """Fake sleep: short waits advance the clock; an open-ended wait (a key blocked only
    by another request's pending slot) blocks until the gateway wakes it."""

    async def sleep(seconds):
        clock.slept.append(round(seconds, 3))
        if seconds > 100:
            await asyncio.Event().wait()
        clock.now += seconds

    return sleep


def held_reserve(budget, clock, *, takes=0.0):
    """A reservation that waits for ``release`` and takes ``takes`` seconds, like a DB grant."""
    release = asyncio.Event()

    async def reserve():
        await release.wait()
        clock.now += takes
        await budget.reserve()

    return reserve, release


@pytest.mark.asyncio
async def test_minute_window_counts_the_send_not_the_selection(pool, clock):
    # A1: one slot per minute; the first request needs 50 s to reserve its budget.
    gateway = GeminiGateway(settings(GEMINI_API_KEY_2="", GEMINI_KEY_RPM=1))
    gateway._sleep = waiting_sleep(clock)
    sent_at = []

    async def answer(**kwargs):
        sent_at.append(clock.now)
        return "response"

    pool[0][1].aio.models.generate_content.side_effect = answer
    budget = RequestBudget(5)
    reserve, release = held_reserve(budget, clock, takes=50)
    first = asyncio.create_task(send(gateway, RequestContext(clock.now + 600, reserve)))
    await asyncio.sleep(0)
    second = asyncio.create_task(send(gateway, deadline_context(budget, clock)))
    for _ in range(5):
        await asyncio.sleep(0)
    assert sent_at == []  # the pending slot keeps the second request off the key
    release.set()
    await asyncio.gather(first, second)
    assert sent_at[1] - sent_at[0] == pytest.approx(60.0)
    assert budget.used == 2
    await gateway.aclose()


@pytest.mark.asyncio
async def test_key_rate_limited_while_reserving_is_checked_again_before_sending(pool, clock):
    # A2: B gets a 429 while A is still reserving on the same key; A must not send
    # into the rest period, and must not reserve budget a second time.
    gateway = GeminiGateway(settings(GEMINI_API_KEY_2=""))
    gateway._sleep = waiting_sleep(clock)
    model = pool[0][1].aio.models.generate_content
    model.side_effect = [quota_error(retry_delay="30s"), "response"]
    budget = RequestBudget(5)
    reserve, release = held_reserve(budget, clock)
    first = asyncio.create_task(send(gateway, RequestContext(clock.now + 600, reserve)))
    await asyncio.sleep(0)
    with pytest.raises(GatewayError, match="API_RATE_LIMIT"):
        await send(gateway, deadline_context(budget, clock))
    rested_until = gateway._credentials[0].available_at
    release.set()
    assert await first == "response"
    assert clock.now >= rested_until
    assert model.await_count == 2 and budget.used == 2
    await gateway.aclose()


@pytest.mark.asyncio
async def test_key_disabled_while_reserving_is_not_used(pool, clock):
    gateway = GeminiGateway(settings(GEMINI_API_KEY_2=""))
    model = pool[0][1].aio.models.generate_content
    model.side_effect = errors.ClientError(403, {})
    budget = RequestBudget(5)
    reserve, release = held_reserve(budget, clock)
    first = asyncio.create_task(send(gateway, RequestContext(clock.now + 600, reserve)))
    await asyncio.sleep(0)
    with pytest.raises(GatewayError, match="API_AUTH"):
        await send(gateway, deadline_context(budget, clock))
    release.set()
    with pytest.raises(GatewayError, match="API_NO_AVAILABLE_KEYS"):
        await first
    assert model.await_count == 1
    assert gateway._credentials[0].pending == 0
    await gateway.aclose()


@pytest.mark.asyncio
async def test_shorter_retry_delay_never_cuts_a_longer_rest(pool, clock):
    # A3: two 429s on one key; the later, shorter one keeps the longer rest.
    gateway = GeminiGateway(settings())
    entry = gateway._credentials[0]
    gateway._rate_limited(entry, quota_error(retry_delay="60s").details)
    clock.now += 1
    gateway._rate_limited(entry, quota_error(retry_delay="7s").details)
    assert entry.available_at - clock.now == pytest.approx(59.0)
    await gateway.aclose()


@pytest.mark.asyncio
async def test_released_slot_wakes_a_waiting_request(pool, clock):
    # A4: B waits behind A's pending slot; A's budget is refused, so B goes at once.
    gateway = GeminiGateway(settings(GEMINI_API_KEY_2="", GEMINI_KEY_RPM=1))
    gateway._sleep = waiting_sleep(clock)
    order = calls(pool)
    budget = RequestBudget(5)
    release = asyncio.Event()

    async def refuse():
        await release.wait()
        raise GatewayError("REQUEST_BUDGET_EXHAUSTED")

    first = asyncio.create_task(send(gateway, RequestContext(clock.now + 600, refuse)))
    await asyncio.sleep(0)
    second = asyncio.create_task(send(gateway, deadline_context(budget, clock)))
    for _ in range(5):
        await asyncio.sleep(0)
    start = clock.now
    release.set()
    with pytest.raises(GatewayError, match="REQUEST_BUDGET_EXHAUSTED"):
        await first
    assert await second == "response"
    assert order == [1] and clock.now == start
    assert gateway._credentials[0].day_count == 1
    await gateway.aclose()


@pytest.mark.asyncio
async def test_503_failover_visits_four_keys_and_accounts_single_budget(pool):
    events = []
    gateway = GeminiGateway(settings(GEMINI_API_KEY="test-zero", GEMINI_API_KEY_3="test-three"),
                            attempt_observer=lambda: events.append)
    for _, client in pool[:3]:
        client.aio.models.generate_content.side_effect = errors.ServerError(503, {})
    budget = RequestBudget(1)
    assert await send(gateway, context(budget)) == "response"
    assert budget.used == 1
    assert [c.aio.models.generate_content.await_count for _, c in pool] == [1, 1, 1, 1]
    assert [e.error_code for e in events] == ["API_SERVICE_UNAVAILABLE"] * 3 + [None]
    assert [e.outcome for e in events] == ["error"] * 3 + ["success"]
    assert all(e.pending == 0 for e in gateway._credentials)
    await gateway.aclose()


@pytest.mark.asyncio
@pytest.mark.parametrize("key_count", [1, 4])
async def test_all_503_wait_then_recover_without_new_context(pool, clock, key_count):
    cfg = settings(GEMINI_API_KEY_2="") if key_count == 1 else settings(
        GEMINI_API_KEY="test-zero", GEMINI_API_KEY_3="test-three")
    gateway = GeminiGateway(cfg)
    gateway._sleep = clock.sleep
    for _, client in pool:
        client.aio.models.generate_content.side_effect = [
            errors.ServerError(503, {}), errors.ServerError(503, {}), "response"]
    budget = RequestBudget(1)
    assert await send(gateway, deadline_context(budget, clock)) == "response"
    assert budget.used == 1
    assert clock.slept == [5.0]
    assert [c.aio.models.generate_content.await_count for _, c in pool] == [3] + [2] * (key_count - 1)
    assert gateway._credentials[0].consecutive_503s == 0
    await gateway.aclose()


@pytest.mark.asyncio
@pytest.mark.parametrize("key_count", [1, 4])
async def test_persistent_503_stops_at_bounded_failover_without_leaks(pool, clock, key_count, caplog):
    cfg = settings(GEMINI_API_KEY_2="") if key_count == 1 else settings(
        GEMINI_API_KEY="test-zero", GEMINI_API_KEY_3="test-three")
    gateway = GeminiGateway(cfg)
    gateway._sleep = clock.sleep
    for _, client in pool:
        client.aio.models.generate_content.side_effect = errors.ServerError(
            503, {"message": "secret-provider-detail"})
    budget = RequestBudget(4 * key_count + 1)
    with pytest.raises(GatewayError, match="API_SERVICE_UNAVAILABLE") as caught:
        await send(gateway, deadline_context(budget, clock))
    assert not caught.value.retryable
    assert budget.used == 1
    assert sum(c.aio.models.generate_content.await_count for _, c in pool) == 4 * key_count + 1
    assert all(e.pending == 0 for e in gateway._credentials)
    assert gateway._semaphore._value == cfg.GEMINI_MAX_CONCURRENCY
    assert "secret" not in caplog.text and "test-zero" not in caplog.text
    await gateway.aclose()


@pytest.mark.asyncio
async def test_outage_longer_than_one_cooldown_is_survived(pool, clock):
    gateway = GeminiGateway(settings(GEMINI_API_KEY_2=""))
    gateway._sleep = clock.sleep
    pool[0][1].aio.models.generate_content.side_effect = [errors.ServerError(503, {})] * 4 + ["response"]
    budget = RequestBudget(1)
    assert await send(gateway, deadline_context(budget, clock)) == "response"
    assert budget.used == 1 and clock.slept == [5.0, 5.0]
    await gateway.aclose()


@pytest.mark.asyncio
async def test_teacher_waiting_for_one_question_gets_the_short_limit(pool, clock):
    gateway = GeminiGateway(settings(GEMINI_API_KEY_2=""))
    gateway._sleep = clock.sleep
    model = pool[0][1].aio.models.generate_content
    model.side_effect = errors.ServerError(503, {})
    review = RequestContext(clock.now + 600, RequestBudget(1).reserve, priority="review")
    with pytest.raises(GatewayError, match="API_SERVICE_UNAVAILABLE"):
        await send(gateway, review)
    assert model.await_count == 3
    await gateway.aclose()


@pytest.mark.asyncio
async def test_503_failover_preserves_budget_and_deadline_errors(pool):
    gateway = GeminiGateway(settings())
    pool[0][1].aio.models.generate_content.side_effect = errors.ServerError(503, {})
    budget = RequestBudget(1)
    assert await send(gateway, context(budget)) == "response"
    assert budget.used == 1
    assert [c.aio.models.generate_content.await_count for _, c in pool] == [1, 1]
    with pytest.raises(GatewayError, match="REQUEST_BUDGET_EXHAUSTED"):
        await send(gateway, context(budget))
    assert pool[1][1].aio.models.generate_content.await_count == 1
    assert all(e.pending == 0 for e in gateway._credentials)
    with pytest.raises(GatewayError, match="JOB_DEADLINE"):
        await send(gateway, context(RequestBudget(2), seconds=-1))
    await gateway.aclose()


@pytest.mark.asyncio
async def test_503_flag_during_reservation_reselects_without_double_charge(pool):
    gateway = GeminiGateway(settings())
    budget = RequestBudget(1)
    async def reserve():
        await budget.reserve()
        gateway._credentials[0].unavailable_until = time.monotonic() + gateway._cooldown
        gateway._notify()
    ctx = RequestContext(time.monotonic() + 2, reserve)
    assert await send(gateway, ctx) == "response"
    assert budget.used == 1
    assert [c.aio.models.generate_content.await_count for _, c in pool] == [0, 1]
    assert all(e.pending == 0 for e in gateway._credentials)
    await gateway.aclose()


@pytest.mark.asyncio
async def test_old_day_release_does_not_refund_new_day_quota(pool, monkeypatch):
    today = [date(2026, 12, 9)]
    monkeypatch.setattr(module, "_pacific_day", lambda: today[0])
    gateway = GeminiGateway(settings(GEMINI_API_KEY_2="", GEMINI_KEY_RPD=1))
    deadline = time.monotonic() + 2
    old = await gateway._select(deadline)
    today[0] = date(2026, 12, 10)
    current = await gateway._select(deadline)
    gateway._release(old)
    gateway._release(old)  # cancellation cleanup is idempotent
    assert current.credential.day_count == 1 and current.credential.pending == 1
    entry = await gateway._dispatch(current, deadline)
    await gateway._send(entry, "offline", types.GenerateContentConfig())
    with pytest.raises(GatewayError, match="API_RATE_LIMIT"):
        await send(gateway, context(RequestBudget(1)))
    assert pool[0][1].aio.models.generate_content.await_count == 1
    assert entry.pending == 0 and entry.day_count == 1
    await gateway.aclose()


@pytest.mark.asyncio
@pytest.mark.parametrize("new_day_already_used", [False, True])
async def test_dispatch_transfers_old_hold_into_new_day_quota(pool, monkeypatch, new_day_already_used):
    today = [date(2026, 12, 9)]
    monkeypatch.setattr(module, "_pacific_day", lambda: today[0])
    gateway = GeminiGateway(settings(GEMINI_API_KEY_2="", GEMINI_KEY_RPD=1))
    deadline = time.monotonic() + 2
    old = await gateway._select(deadline)
    today[0] = date(2026, 12, 10)
    if new_day_already_used:
        await send(gateway, context(RequestBudget(1)))
        with pytest.raises(GatewayError, match="API_RATE_LIMIT"):
            await gateway._dispatch(old, deadline)
    else:
        entry = await gateway._dispatch(old, deadline)
        await gateway._send(entry, "offline", types.GenerateContentConfig())
        with pytest.raises(GatewayError, match="API_RATE_LIMIT"):
            await send(gateway, context(RequestBudget(1)))
    assert pool[0][1].aio.models.generate_content.await_count == 1
    assert gateway._credentials[0].day_count == 1 and gateway._credentials[0].pending == 0
    await gateway.aclose()


@pytest.mark.asyncio
async def test_cooling_key_can_recover_while_other_key_daily_quota_is_spent(pool, clock):
    gateway = GeminiGateway(settings())
    gateway._sleep = clock.sleep
    pool[0][1].aio.models.generate_content.side_effect = [
        errors.ServerError(503, {}), errors.ServerError(503, {}), "response"]
    gateway._credentials[1].day_exhausted = module._pacific_day()
    budget = RequestBudget(1)
    assert await send(gateway, deadline_context(budget, clock)) == "response"
    assert budget.used == 1 and clock.slept == [5.0]
    pool[1][1].aio.models.generate_content.assert_not_awaited()
    await gateway.aclose()


@pytest.mark.asyncio
@pytest.mark.parametrize("stop", ["deny", "cancel"])
async def test_503_failover_cannot_bypass_durable_permit_or_cancellation(pool, stop):
    events, grants = [], []
    async def acquire(op, attempt):
        grants.append(attempt)
        if stop == "cancel":
            raise asyncio.CancelledError()
        return AttemptPermit(operation_id=op, attempt_id=attempt, dispatch_permitted=False,
            calls_used=1, remaining_calls=29, replayed=False)
    gateway = GeminiGateway(settings(), attempt_observer=lambda: events.append)
    pool[0][1].aio.models.generate_content.side_effect = errors.ServerError(503, {})
    budget = DurableAttemptBudget(4, uuid4(), acquire)
    if stop == "cancel":
        with pytest.raises(asyncio.CancelledError):
            await send(gateway, context(budget))
    else:
        with pytest.raises(GatewayError, match="REVIEW_QUOTA_EXHAUSTED"):
            await send(gateway, context(budget))
    assert budget.used == 0 and len(grants) == 1 and len(events) == 0
    assert [c.aio.models.generate_content.await_count for _, c in pool] == [0, 0]
    assert all(e.pending == 0 for e in gateway._credentials)
    await gateway.aclose()


@pytest.mark.asyncio
async def test_inflight_success_does_not_clear_another_requests_503_flag(pool):
    gateway = GeminiGateway(settings(GEMINI_API_KEY_2="", GEMINI_MAX_CONCURRENCY=2))
    started, release = asyncio.Event(), asyncio.Event()
    calls = 0

    async def response(**kwargs):
        nonlocal calls
        calls += 1
        if calls == 1:
            started.set()
            await release.wait()
            return "response"
        raise errors.ServerError(503, {})

    pool[0][1].aio.models.generate_content.side_effect = response
    budget = RequestBudget(5)
    first = asyncio.create_task(send(gateway, context(budget)))
    await started.wait()
    try:
        with pytest.raises(GatewayError, match="API_SERVICE_UNAVAILABLE"):
            await send(gateway, context(budget, seconds=0.1))
        assert gateway._credentials[0].consecutive_503s == 2
    finally:
        release.set()
    assert await first == "response"
    assert gateway._credentials[0].consecutive_503s == 0
    with pytest.raises(GatewayError, match="API_SERVICE_UNAVAILABLE"):
        await send(gateway, context(budget, seconds=0.1))
    assert calls == 3 and budget.used == 2
    assert gateway._credentials[0].unavailable_until > time.monotonic()
    await gateway.aclose()


@pytest.mark.asyncio
async def test_mixed_503_and_auth_does_not_retry_disabled_keys(pool, clock):
    gateway = GeminiGateway(settings())
    gateway._sleep = clock.sleep
    pool[0][1].aio.models.generate_content.side_effect = [
        errors.ServerError(503, {}), errors.ServerError(503, {}), "response"]
    pool[1][1].aio.models.generate_content.side_effect = errors.ClientError(403, {})
    budget = RequestBudget(4)
    with pytest.raises(GatewayError, match="API_AUTH"):
        await send(gateway, deadline_context(budget, clock))
    assert await send(gateway, deadline_context(budget, clock)) == "response"
    assert budget.used == 2 and gateway._credentials[1].disabled
    assert [c.aio.models.generate_content.await_count for _, c in pool] == [3, 1]
    assert clock.slept == [5.0]
    await gateway.aclose()


@pytest.mark.asyncio
async def test_concurrent_503_waiters_do_not_leak_slots(pool, clock):
    gateway = GeminiGateway(settings(GEMINI_API_KEY_2="", GEMINI_MAX_CONCURRENCY=2))
    gateway._sleep = clock.sleep

    async def unavailable(**kwargs):
        await asyncio.sleep(0)
        raise errors.ServerError(503, {})

    pool[0][1].aio.models.generate_content.side_effect = unavailable
    budget = RequestBudget(6)
    results = await asyncio.gather(*(send(gateway, deadline_context(budget, clock))
                                    for _ in range(3)), return_exceptions=True)
    assert all(isinstance(r, GatewayError) and r.code == "API_SERVICE_UNAVAILABLE" for r in results)
    assert budget.used == 3
    assert pool[0][1].aio.models.generate_content.await_count == 15  # three requests, five tries each
    assert gateway._credentials[0].pending == 0
    assert gateway._semaphore._value == 2
    await gateway.aclose()


@pytest.mark.asyncio
async def test_non503_response_breaks_streak_without_cooling_after_first_503(pool):
    gateway = GeminiGateway(settings(GEMINI_API_KEY_2=""))
    entry = gateway._credentials[0]
    sdk = pool[0][1].aio.models.generate_content
    sdk.side_effect = [errors.ServerError(503, {}), errors.ServerError(500, {}),
                       errors.ServerError(503, {}), "response"]
    for code in ["API_SERVICE_UNAVAILABLE", "API_REQUEST", "API_SERVICE_UNAVAILABLE"]:
        with pytest.raises(GatewayError, match=code):
            await gateway._send(entry, "offline", types.GenerateContentConfig())
        assert entry.unavailable_until == 0
    assert entry.consecutive_503s == 1
    await gateway._send(entry, "offline", types.GenerateContentConfig())
    assert entry.consecutive_503s == 0
    await gateway.aclose()


@pytest.mark.asyncio
async def test_cooldown_wait_cancel_is_free_and_releases_concurrency(pool):
    gateway = GeminiGateway(settings(GEMINI_API_KEY_2=""))
    entry = gateway._credentials[0]
    entry.unavailable_until = time.monotonic() + 5
    waiting = asyncio.Event()

    async def sleep(seconds):
        waiting.set()
        await asyncio.Event().wait()

    gateway._sleep = sleep
    budget = RequestBudget(1)
    task = asyncio.create_task(send(gateway, context(budget, seconds=10)))
    await waiting.wait()
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert budget.used == entry.pending == 0
    assert pool[0][1].aio.models.generate_content.await_count == 0
    assert gateway._semaphore._value == 3
    await gateway.aclose()


@pytest.mark.asyncio
async def test_fourth_key_rotates_and_deduplicates_without_exposing_secrets(pool, clock):
    cfg = settings(GEMINI_API_KEY_4="test-four")
    assert cfg.GEMINI_KEY_COOLDOWN_SECONDS == 5
    assert "test-four" not in repr(cfg)
    gateway = GeminiGateway(cfg)
    order = calls(pool)
    budget = RequestBudget(6)
    for _ in range(6):
        await send(gateway, deadline_context(budget, clock))
    assert gateway.credential_count == 3
    assert order == [1, 2, 3, 1, 2, 3]
    await gateway.aclose()
    duplicate = GeminiGateway(settings(GEMINI_API_KEY_4=" test-one "))
    assert duplicate.credential_count == 2
    await duplicate.aclose()


@pytest.mark.asyncio
@pytest.mark.parametrize("failure", [httpx.ReadError("private"), TimeoutError()])
async def test_no_provider_response_does_not_reset_503_streak(pool, failure):
    gateway = GeminiGateway(settings(GEMINI_API_KEY_2=""))
    entry = gateway._credentials[0]
    pool[0][1].aio.models.generate_content.side_effect = [
        errors.ServerError(503, {}), failure, errors.ServerError(503, {})]
    for _ in range(3):
        with pytest.raises(GatewayError):
            await gateway._send(entry, "offline", types.GenerateContentConfig())
    assert entry.consecutive_503s == 2
    assert entry.unavailable_until > time.monotonic()
    await gateway.aclose()


@pytest.mark.asyncio
async def test_cooldown_longer_than_deadline_does_not_charge_or_send(pool):
    gateway = GeminiGateway(settings(GEMINI_API_KEY_2=""))
    gateway._credentials[0].unavailable_until = time.monotonic() + 5
    budget = RequestBudget(1)
    with pytest.raises(GatewayError, match="API_SERVICE_UNAVAILABLE"):
        await send(gateway, context(budget, seconds=0.05))
    assert budget.used == 0
    pool[0][1].aio.models.generate_content.assert_not_awaited()
    assert gateway._credentials[0].pending == 0
    await gateway.aclose()


@pytest.mark.asyncio
async def test_late_inflight_503_after_expiry_starts_new_streak(pool, clock):
    gateway = GeminiGateway(settings(GEMINI_API_KEY_2=""))
    entry = gateway._credentials[0]
    entry.consecutive_503s = 2
    entry.unavailable_until = clock.now + 5
    clock.now += 6
    pool[0][1].aio.models.generate_content.side_effect = errors.ServerError(503, {})
    with pytest.raises(GatewayError, match="API_SERVICE_UNAVAILABLE"):
        await gateway._send(entry, "offline", types.GenerateContentConfig())
    assert entry.consecutive_503s == 1 and entry.unavailable_until == 0
    await gateway.aclose()


@pytest.mark.asyncio
async def test_later_503_never_shortens_active_cooldown(pool, clock):
    gateway = GeminiGateway(settings(GEMINI_API_KEY_2=""))
    entry = gateway._credentials[0]
    entry.consecutive_503s = 2
    until = clock.now + 90
    entry.unavailable_until = until
    pool[0][1].aio.models.generate_content.side_effect = errors.ServerError(503, {})
    with pytest.raises(GatewayError, match="API_SERVICE_UNAVAILABLE"):
        await gateway._send(entry, "offline", types.GenerateContentConfig())
    assert entry.consecutive_503s == 3 and entry.unavailable_until == until
    await gateway.aclose()


@pytest.mark.asyncio
async def test_five_keys_503_burst_recovers_using_single_durable_permit(pool, clock):
    grants = []

    async def acquire(op, attempt):
        grants.append(attempt)
        return AttemptPermit(
            operation_id=op,
            attempt_id=attempt,
            dispatch_permitted=True,
            calls_used=len(grants),
            remaining_calls=30 - len(grants),
            replayed=False,
        )

    cfg = settings(GEMINI_API_KEY="k0", GEMINI_API_KEY_3="k3", GEMINI_API_KEY_4="k4")
    gateway = GeminiGateway(cfg)
    gateway._sleep = clock.sleep
    for idx, (_, client) in enumerate(pool):
        if idx == 0:
            client.aio.models.generate_content.side_effect = [errors.ServerError(503, {}), "response"]
        else:
            client.aio.models.generate_content.side_effect = errors.ServerError(503, {})
    budget = DurableAttemptBudget(4, uuid4(), acquire)
    assert await send(gateway, deadline_context(budget, clock, seconds=40)) == "response"
    assert budget.used == len(grants) == 1
    assert sum(c.aio.models.generate_content.await_count for _, c in pool) == 6
    await gateway.aclose()


@pytest.mark.asyncio
@pytest.mark.parametrize("cooldown_seconds", [5, 30])
async def test_five_keys_persistent_503_stops_with_service_unavailable_and_single_permit(
    pool, clock, cooldown_seconds
):
    grants = []

    async def acquire(op, attempt):
        grants.append(attempt)
        return AttemptPermit(
            operation_id=op,
            attempt_id=attempt,
            dispatch_permitted=True,
            calls_used=len(grants),
            remaining_calls=30 - len(grants),
            replayed=False,
        )

    cfg = settings(
        GEMINI_API_KEY="k0",
        GEMINI_API_KEY_3="k3",
        GEMINI_API_KEY_4="k4",
        GEMINI_KEY_COOLDOWN_SECONDS=cooldown_seconds,
    )
    gateway = GeminiGateway(cfg)
    gateway._sleep = clock.sleep
    for _, client in pool:
        client.aio.models.generate_content.side_effect = errors.ServerError(503, {})
    budget = DurableAttemptBudget(4, uuid4(), acquire)
    with pytest.raises(GatewayError, match="API_SERVICE_UNAVAILABLE"):
        await send(gateway, deadline_context(budget, clock, seconds=40))
    assert budget.used == len(grants) == 1
    assert all(e.pending == 0 for e in gateway._credentials)
    await gateway.aclose()
