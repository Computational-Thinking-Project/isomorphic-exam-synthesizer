"""Real scheduling at the newly offloaded review lifecycle boundaries."""

import asyncio
import threading
from uuid import UUID, uuid4

import pytest

from app.services.review.service import session_lock_registry
from services.test_review_flow import State


@pytest.mark.asyncio
async def test_cancel_during_reservation_waits_then_settles_without_dispatch():
    state = State()
    started, release = threading.Event(), threading.Event()
    original = state.rpc
    loop_thread = threading.get_ident()

    def rpc(role, name, params):
        assert threading.get_ident() != loop_thread
        if name == "review_reserve_regeneration":
            started.set()
            assert release.wait(3)
        return original(role, name, params)

    state.rpc = rpc
    task = asyncio.create_task(state.service().reject_question(state.sid, state.qid, "owner"))
    try:
        async with asyncio.timeout(2):
            while not started.is_set():
                await asyncio.sleep(0.005)
        task.cancel()
        await asyncio.sleep(0.01)
        assert not task.done()
        assert session_lock_registry.get_lock(UUID(state.sid)).locked()
    finally:
        release.set()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert not session_lock_registry.get_lock(UUID(state.sid)).locked()
    assert state.provider_calls == state.charges == 0
    assert len(state.operations) == 1
    operation = next(iter(state.operations.values()))
    assert operation["operation_status"] == "failed"
    assert any(name == "review_fail_regeneration" for _, name, _ in state.calls)


@pytest.mark.asyncio
async def test_real_offloaded_review_preserves_rpc_order_and_one_charge():
    state = State()
    await state.service().reject_question(state.sid, state.qid, "owner", str(uuid4()))
    names = [name for _, name, _ in state.calls]
    assert names.index("review_reserve_regeneration") < names.index("review_acquire_attempt")
    assert names.index("review_acquire_attempt") < names.index("review_complete_regeneration")
    assert state.provider_calls == state.charges == state.complete_calls == 1
