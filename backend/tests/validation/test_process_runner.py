"""
Unit tests for Isolated Process Runner with Hard Timeout.
"""

import asyncio
import multiprocessing
import socket
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import pytest

import app.services.validator.process_runner as process_runner
from app.services.validator.pipeline import CandidateValidator
from app.services.validator.process_runner import (
    IsolatedWorkerPool,
    ProcessResult,
    run_with_timeout,
)


def _fast_add(a: int, b: int) -> int:
    return a + b


def _marked_task(seconds):
    from app.services.validator.progress import mark

    mark("logic")
    time.sleep(seconds)


def test_progress_survives_worker_timeout_and_resets_on_reuse(monkeypatch):
    pool = IsolatedWorkerPool(max_workers=1)
    try:
        first = pool.run(_marked_task, args=(0,), timeout=10)
        assert "logic_ms" in first.metadata["timing"]
        reused = pool.run(_fast_add, args=(1, 2), timeout=3)
        assert "logic_ms" not in reused.metadata["timing"]
        assert reused.metadata["timing"]["worker"] == "reused"
        blocked = pool.run(_marked_task, args=(5,), timeout=1)
        assert blocked.timed_out and blocked.metadata["timing"]["last_stage"] == "logic"
        assert pool.run(_fast_add, args=(1, 2), timeout=10).data == 3
        monkeypatch.setattr(pool, "_acquire_slot", lambda **kwargs: None)
        waiting = pool.run(_fast_add, args=(1, 2), timeout=1)
        assert waiting.timed_out and waiting.metadata["timing"]["last_stage"] == "slot_wait"
    finally:
        pool.close(force=True)


def _slow_task(sleep_sec: float) -> str:
    time.sleep(sleep_sec)
    return "done"


def _failing_task():
    raise ValueError("Explicit test failure.")


def _infinite_loop():
    while True:
        time.sleep(0.05)


class TestProcessRunner:
    def test_fast_execution_success(self):
        result: ProcessResult = run_with_timeout(_fast_add, args=(10, 20), timeout=3.0)
        assert result.success is True
        assert result.data == 30
        assert result.timed_out is False
        assert result.error is None
        assert result.duration_sec >= 0.0

    def test_function_exception_handling(self):
        result: ProcessResult = run_with_timeout(_failing_task, timeout=3.0)
        assert result.success is False
        assert result.timed_out is False
        assert "ValueError" in str(result.error)
        assert "Explicit test failure" in str(result.error)

    def test_hard_timeout_reclamation(self):
        # Set a short timeout (0.3s) on an infinite loop
        start = time.perf_counter()
        result: ProcessResult = run_with_timeout(_infinite_loop, timeout=0.3)
        duration = time.perf_counter() - start

        assert result.success is False
        assert result.timed_out is True
        assert "timed out" in str(result.error).lower()
        # Ensure timeout didn't hang indefinitely (should terminate within ~1s)
        assert duration < 2.0

    def test_slow_task_killed_and_reaped(self):
        # 2-second task with 0.2-second timeout
        result: ProcessResult = run_with_timeout(_slow_task, args=(2.0,), timeout=0.2)
        assert result.timed_out is True
        assert result.success is False
        assert result.exit_code is not None


def _generate_large_payload(size_bytes: int) -> str:
    return "X" * size_bytes


def test_large_payload_no_pipe_buffer_deadlock():
    """Regression test for pipe buffer deadlock when returning large payloads (>128 KiB)."""
    large_size = 256 * 1024  # 256 KiB
    result: ProcessResult = run_with_timeout(
        _generate_large_payload, args=(large_size,), timeout=5.0
    )
    assert result.success is True
    assert result.timed_out is False
    assert len(result.data) == large_size


def _fast_task_with_lingering_thread() -> str:
    import threading

    def _lingering():
        time.sleep(2.0)

    t = threading.Thread(target=_lingering, daemon=False)
    t.start()
    return "done_fast"


def test_worker_termination_guaranteed_even_on_success():
    """Regression test: worker process is fully terminated and reaped even if a lingering thread was left."""
    res = run_with_timeout(_fast_task_with_lingering_thread, timeout=3.0)
    assert res.success is True
    assert res.data == "done_fast"
    assert res.exit_code is not None


def test_cancel_signal_reaps_spawned_worker():
    before = {child.pid for child in multiprocessing.active_children()}
    signal = threading.Event()
    with ThreadPoolExecutor(max_workers=1) as pool:
        future = pool.submit(
            run_with_timeout,
            _infinite_loop,
            timeout=5,
            start_method="spawn",
            cancel_signal=signal,
        )
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            if {child.pid for child in multiprocessing.active_children()} - before:
                break
            time.sleep(0.01)
        assert {child.pid for child in multiprocessing.active_children()} - before
        signal.set()
        result = future.result(timeout=2)
    assert not result.success and not result.timed_out
    assert result.metadata["pid"] not in {child.pid for child in multiprocessing.active_children()}


def _return_pid(value):
    import os

    return os.getpid(), value


def test_isolated_worker_pool_reuses_warm_worker_and_replaces_on_timeout():
    before = {child.pid for child in multiprocessing.active_children()}
    pool = IsolatedWorkerPool(max_workers=2, start_method="spawn")
    try:
        r1 = pool.run(_return_pid, args=("first",), timeout=10.0)
        assert r1.success is True
        pid1, val1 = r1.data
        assert val1 == "first"

        t0 = time.perf_counter()
        r2 = pool.run(_return_pid, args=("second",), timeout=10.0)
        warm_elapsed = time.perf_counter() - t0
        assert r2.success is True
        pid2, val2 = r2.data
        assert val2 == "second"
        assert pid2 == pid1
        assert warm_elapsed < 1.0

        timed = pool.run(_infinite_loop, timeout=0.3)
        assert timed.timed_out is True and not timed.success
        assert timed.metadata["pid"] not in {child.pid for child in multiprocessing.active_children()}

        r3 = pool.run(_return_pid, args=("after_timeout",), timeout=10.0)
        assert r3.success is True
        pid3, val3 = r3.data
        assert val3 == "after_timeout"
        assert pid3 != pid1
    finally:
        pool.close()
    assert {child.pid for child in multiprocessing.active_children()} - before == set()


def _crash_worker():
    import os

    os._exit(1)


def test_isolated_worker_pool_cancel_crash_concurrency_and_busy_shutdown():
    before = {child.pid for child in multiprocessing.active_children()}
    pool = IsolatedWorkerPool(max_workers=3, start_method="spawn")
    try:
        # 1. Abnormal worker exit (os._exit(1)) is isolated and slot is replaced
        crashed = pool.run(_crash_worker, timeout=5.0)
        assert not crashed.success
        assert crashed.metadata["pid"] not in {child.pid for child in multiprocessing.active_children()}

        # 2. Cancellation mid-execution reaps the worker and never reuses it
        sig = threading.Event()
        with ThreadPoolExecutor(max_workers=3) as ex:
            fut = ex.submit(pool.run, _infinite_loop, timeout=5.0, cancel_signal=sig)
            time.sleep(0.3)
            sig.set()
            cancelled_res = fut.result(timeout=5.0)
        assert not cancelled_res.success and not cancelled_res.timed_out
        assert cancelled_res.metadata["pid"] not in {child.pid for child in multiprocessing.active_children()}

        # 3. 3 concurrent validations stay bounded and succeed
        with ThreadPoolExecutor(max_workers=3) as ex:
            futs = [ex.submit(pool.run, _return_pid, args=(i,), timeout=10.0) for i in range(3)]
            results = [f.result(timeout=10.0) for f in futs]
        assert all(r.success for r in results)
        assert len({r.metadata["pid"] for r in results}) <= 3

        # 4. Shutdown while all 3 workers are busy reaps every OS process
        with ThreadPoolExecutor(max_workers=3) as ex:
            busy = [ex.submit(pool.run, _infinite_loop, timeout=15.0) for _ in range(3)]
            deadline = time.monotonic() + 5.0
            while time.monotonic() < deadline:
                if len({child.pid for child in multiprocessing.active_children()} - before) == 3:
                    break
                time.sleep(0.02)
            assert pool.close(timeout_seconds=0.2, force=True) is True
            busy_results = [f.result(timeout=5.0) for f in busy]
        assert all(not r.success for r in busy_results)
    finally:
        pool.close(timeout_seconds=1.0, force=True)
    assert {child.pid for child in multiprocessing.active_children()} - before == set()


def test_isolated_worker_pool_close_concurrent_with_acquire_blocks_new_workers():
    before = {child.pid for child in multiprocessing.active_children()}
    pool = IsolatedWorkerPool(max_workers=2, start_method="spawn")
    results: list[object] = []

    def try_run():
        try:
            results.append(pool.run(_return_pid, args=("late",), timeout=5.0))
        except RuntimeError as exc:
            results.append(exc)

    t_close = threading.Thread(target=lambda: pool.close(timeout_seconds=1.0, force=True))
    t_run = threading.Thread(target=try_run)
    t_close.start()
    t_run.start()
    t_close.join(timeout=5.0)
    t_run.join(timeout=5.0)
    assert len(results) == 1
    assert {child.pid for child in multiprocessing.active_children()} - before == set()


def _tcp_wait_worker(port: int) -> int:
    import os
    import socket

    pid = os.getpid()
    with socket.create_connection(("127.0.0.1", port), timeout=10.0) as conn:
        conn.settimeout(30.0)
        conn.sendall(f"{pid}\n".encode("ascii"))
        while True:
            chunk = conn.recv(16)
            if not chunk or b"GO" in chunk:
                break
    return pid


def _open_tcp_gate() -> tuple[socket.socket, int]:
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.bind(("127.0.0.1", 0))
    srv.listen(8)
    srv.settimeout(10.0)
    return srv, int(srv.getsockname()[1])


def _accept_worker_ready(srv: socket.socket) -> tuple[socket.socket, int]:
    conn, _ = srv.accept()
    conn.settimeout(10.0)
    buf = b""
    while not buf.endswith(b"\n"):
        chunk = conn.recv(64)
        if not chunk:
            break
        buf += chunk
    return conn, int(buf.decode("ascii").strip())


def _child_pids(before: set[int]) -> set[int]:
    return {child.pid for child in multiprocessing.active_children()} - before


def test_f173_07_close_when_all_workers_idle():
    before = _child_pids(set())
    pool = IsolatedWorkerPool(max_workers=2, start_method="spawn")
    srv, port = _open_tcp_gate()
    try:
        with ThreadPoolExecutor(max_workers=2) as ex:
            futs = [ex.submit(pool.run, _tcp_wait_worker, args=(port,), timeout=10.0) for _ in range(2)]
            c1, pid1 = _accept_worker_ready(srv)
            c2, pid2 = _accept_worker_ready(srv)
            try:
                assert pid1 != pid2
                assert {pid1, pid2} <= _child_pids(before)
            finally:
                for c in (c1, c2):
                    try:
                        c.sendall(b"GO")
                    finally:
                        c.close()
            results = [f.result(timeout=10.0) for f in futs]
        assert all(r.success for r in results)
        assert {pid1, pid2} <= _child_pids(before)
        assert pool.close(timeout_seconds=5.0, force=True) is True
        assert _child_pids(before) == set()
        with pytest.raises(RuntimeError, match="closed"):
            pool.run(_return_pid, args=("after_close",), timeout=5.0)
        assert _child_pids(before) == set()
    finally:
        srv.close()
        pool.close(timeout_seconds=1.0, force=True)


def test_f173_07_close_while_worker_executing():
    before = _child_pids(set())
    pool = IsolatedWorkerPool(max_workers=1, start_method="spawn")
    srv, port = _open_tcp_gate()
    conn = None
    try:
        with ThreadPoolExecutor(max_workers=1) as ex:
            fut = ex.submit(pool.run, _tcp_wait_worker, args=(port,), timeout=15.0)
            conn, pid = _accept_worker_ready(srv)
            assert pid in _child_pids(before)
            assert pool.close(timeout_seconds=0.2, force=True) is True
            res = fut.result(timeout=5.0)
        assert res.success is False
        assert pid not in _child_pids(before)
        assert _child_pids(before) == set()
    finally:
        if conn is not None:
            conn.close()
        srv.close()
        pool.close(timeout_seconds=1.0, force=True)


def test_f173_07_close_while_worker_starting_reaps_before_returning_true(monkeypatch):
    before = _child_pids(set())
    pool = IsolatedWorkerPool(max_workers=1, start_method="spawn")
    orig_slot_cls = process_runner._WorkerSlot
    spawn_started = threading.Event()
    allow_spawn_return = threading.Event()
    stop_entered = threading.Event()
    allow_stop_finish = threading.Event()
    created_slots: list[object] = []

    def gated_slot_factory(start_method: str | None = "spawn"):
        slot = orig_slot_cls(start_method)
        orig_stop = slot.stop

        def gated_stop(*, force: bool = False):
            stop_entered.set()
            assert allow_stop_finish.wait(timeout=10.0)
            return orig_stop(force=force)

        slot.stop = gated_stop  # type: ignore[method-assign]
        created_slots.append(slot)
        spawn_started.set()
        assert allow_spawn_return.wait(timeout=10.0)
        return slot

    monkeypatch.setattr(process_runner, "_WorkerSlot", gated_slot_factory)

    run_outcomes: list[object] = []
    close_outcomes: list[bool] = []

    def run_task():
        try:
            run_outcomes.append(pool.run(_return_pid, args=("starting",), timeout=10.0))
        except Exception as exc:
            run_outcomes.append(exc)

    def close_task():
        close_outcomes.append(pool.close(timeout_seconds=5.0, force=True))

    t_run = threading.Thread(target=run_task)
    t_close = threading.Thread(target=close_task)
    try:
        t_run.start()
        assert spawn_started.wait(timeout=10.0)
        pid = created_slots[0].pid  # type: ignore[attr-defined]
        assert pid in _child_pids(before)

        t_close.start()
        # Allow close() to reach its wait loop before releasing spawn construction.
        deadline = time.monotonic() + 2.0
        while not pool._closed and time.monotonic() < deadline:
            time.sleep(0.005)
        assert pool._closed is True

        allow_spawn_return.set()
        assert stop_entered.wait(timeout=10.0)

        # While the newly started slot is still being stopped, process is alive and close() must wait.
        assert pid in _child_pids(before)
        t_close.join(timeout=0.15)
        assert t_close.is_alive() is True
    finally:
        allow_spawn_return.set()
        allow_stop_finish.set()
        t_run.join(timeout=10.0)
        t_close.join(timeout=10.0)

    assert close_outcomes == [True]
    assert len(run_outcomes) == 1 and isinstance(run_outcomes[0], RuntimeError)
    assert _child_pids(before) == set()


def test_f173_07_close_waits_for_slot_in_reaping():
    before = _child_pids(set())
    pool = IsolatedWorkerPool(max_workers=1, start_method="spawn")
    srv, port = _open_tcp_gate()
    conn = None
    reaping_entered = threading.Event()
    allow_reap_finish = threading.Event()
    try:
        warm = pool.run(_return_pid, args=("warm",), timeout=10.0)
        assert warm.success is True
        slot = next(iter(pool._idle))
        pid = slot.pid
        orig_stop = slot.stop

        def gated_stop(*, force: bool = False):
            reaping_entered.set()
            assert allow_reap_finish.wait(timeout=10.0)
            return orig_stop(force=force)

        slot.stop = gated_stop  # type: ignore[method-assign]
        cancel_signal = threading.Event()
        run_results: list[ProcessResult] = []
        close_results: list[bool] = []

        t_run = threading.Thread(
            target=lambda: run_results.append(
                pool.run(_tcp_wait_worker, args=(port,), timeout=10.0, cancel_signal=cancel_signal)
            )
        )
        t_close = threading.Thread(
            target=lambda: close_results.append(pool.close(timeout_seconds=5.0, force=True))
        )

        t_run.start()
        conn, active_pid = _accept_worker_ready(srv)
        assert active_pid == pid
        cancel_signal.set()
        assert reaping_entered.wait(timeout=10.0)

        # Process is still alive in slot.stop(); non-forced short close must return False,
        # and forced close must wait until reaping completes.
        assert pid in _child_pids(before)
        assert pool.close(timeout_seconds=0.05, force=False) is False

        t_close.start()
        t_close.join(timeout=0.15)
        assert t_close.is_alive() is True
        assert pid in _child_pids(before)

        allow_reap_finish.set()
        t_close.join(timeout=10.0)
        t_run.join(timeout=10.0)

        assert close_results == [True]
        assert len(run_results) == 1 and run_results[0].success is False
        assert _child_pids(before) == set()
    finally:
        allow_reap_finish.set()
        if conn is not None:
            conn.close()
        srv.close()
        pool.close(timeout_seconds=1.0, force=True)


def test_f173_07_worker_timeout_concurrent_with_close():
    before = _child_pids(set())
    pool = IsolatedWorkerPool(max_workers=1, start_method="spawn")
    srv, port = _open_tcp_gate()
    conn = None
    stop_entered = threading.Event()
    allow_stop_finish = threading.Event()
    try:
        warm = pool.run(_return_pid, args=("warm",), timeout=10.0)
        assert warm.success is True
        slot = next(iter(pool._idle))
        pid = slot.pid
        orig_stop = slot.stop

        def gated_stop(*, force: bool = False):
            stop_entered.set()
            assert allow_stop_finish.wait(timeout=10.0)
            return orig_stop(force=force)

        slot.stop = gated_stop  # type: ignore[method-assign]
        run_results: list[ProcessResult] = []
        close_results: list[bool] = []

        t_run = threading.Thread(
            target=lambda: run_results.append(pool.run(_tcp_wait_worker, args=(port,), timeout=0.25))
        )
        t_close = threading.Thread(
            target=lambda: close_results.append(pool.close(timeout_seconds=5.0, force=True))
        )

        t_run.start()
        conn, active_pid = _accept_worker_ready(srv)
        assert active_pid == pid
        assert stop_entered.wait(timeout=10.0)

        t_close.start()
        t_close.join(timeout=0.15)
        assert t_close.is_alive() is True

        allow_stop_finish.set()
        t_close.join(timeout=10.0)
        t_run.join(timeout=10.0)

        assert close_results == [True]
        assert len(run_results) == 1
        assert run_results[0].timed_out is True and run_results[0].success is False
        assert _child_pids(before) == set()
    finally:
        allow_stop_finish.set()
        if conn is not None:
            conn.close()
        srv.close()
        pool.close(timeout_seconds=1.0, force=True)


def test_f173_07_worker_cancel_concurrent_with_close():
    before = _child_pids(set())
    pool = IsolatedWorkerPool(max_workers=1, start_method="spawn")
    srv, port = _open_tcp_gate()
    conn = None
    try:
        cancel_signal = threading.Event()
        barrier = threading.Barrier(2)
        run_results: list[ProcessResult] = []
        close_results: list[bool] = []

        t_run = threading.Thread(
            target=lambda: run_results.append(
                pool.run(_tcp_wait_worker, args=(port,), timeout=15.0, cancel_signal=cancel_signal)
            )
        )

        def trigger_cancel():
            barrier.wait(timeout=5.0)
            cancel_signal.set()

        def trigger_close():
            barrier.wait(timeout=5.0)
            close_results.append(pool.close(timeout_seconds=5.0, force=True))

        t_run.start()
        conn, pid = _accept_worker_ready(srv)
        assert pid in _child_pids(before)

        t_cancel = threading.Thread(target=trigger_cancel)
        t_close = threading.Thread(target=trigger_close)
        t_cancel.start()
        t_close.start()
        t_cancel.join(timeout=10.0)
        t_close.join(timeout=10.0)
        t_run.join(timeout=10.0)

        assert close_results == [True]
        assert len(run_results) == 1
        assert run_results[0].success is False and run_results[0].timed_out is False
        assert _child_pids(before) == set()
    finally:
        if conn is not None:
            conn.close()
        srv.close()
        pool.close(timeout_seconds=1.0, force=True)


def test_f173_07_close_idempotent_and_concurrent_calls():
    before = _child_pids(set())
    pool = IsolatedWorkerPool(max_workers=2, start_method="spawn")
    srv, port = _open_tcp_gate()
    try:
        with ThreadPoolExecutor(max_workers=2) as ex:
            futs = [ex.submit(pool.run, _tcp_wait_worker, args=(port,), timeout=10.0) for _ in range(2)]
            c1, _ = _accept_worker_ready(srv)
            c2, _ = _accept_worker_ready(srv)
            for c in (c1, c2):
                c.sendall(b"GO")
                c.close()
            for f in futs:
                assert f.result(timeout=10.0).success is True

        slots = list(pool._idle)
        assert len(slots) == 2
        gated_slot = slots[0]
        stop_entered = threading.Event()
        allow_stop_finish = threading.Event()
        orig_stop = gated_slot.stop

        def gated_stop(*, force: bool = False):
            stop_entered.set()
            assert allow_stop_finish.wait(timeout=10.0)
            return orig_stop(force=force)

        gated_slot.stop = gated_stop  # type: ignore[method-assign]
        c_res1: list[bool] = []
        c_res2: list[bool] = []
        t1 = threading.Thread(target=lambda: c_res1.append(pool.close(timeout_seconds=5.0, force=True)))
        t2 = threading.Thread(target=lambda: c_res2.append(pool.close(timeout_seconds=5.0, force=True)))
        t1.start()
        assert stop_entered.wait(timeout=10.0)
        t2.start()

        t1.join(timeout=0.15)
        t2.join(timeout=0.15)
        assert t1.is_alive() is True
        assert t2.is_alive() is True

        allow_stop_finish.set()
        t1.join(timeout=10.0)
        t2.join(timeout=10.0)

        assert c_res1 == [True]
        assert c_res2 == [True]
        assert pool.close(timeout_seconds=1.0, force=True) is True
        assert _child_pids(before) == set()
    finally:
        srv.close()
        pool.close(timeout_seconds=1.0, force=True)


def test_f173_07_reap_failure_never_reports_success_and_aclose_reflects_it():
    before = _child_pids(set())

    # 1. Pool-level reap failure: slot stays tracked and close() keeps returning False until reaped.
    pool = IsolatedWorkerPool(max_workers=1, start_method="spawn")
    warm = pool.run(_return_pid, args=("warm",), timeout=10.0)
    assert warm.success is True
    slot = next(iter(pool._idle))
    pid = slot.pid
    orig_stop = slot.stop

    def failing_stop(*, force: bool = False):
        raise RuntimeError("simulated reap failure")

    slot.stop = failing_stop  # type: ignore[method-assign]
    try:
        assert pool.close(timeout_seconds=0.2, force=True) is False
        assert pid in _child_pids(before)
        assert pool.close(timeout_seconds=0.2, force=True) is False
        assert pid in _child_pids(before)
    finally:
        slot.stop = orig_stop  # type: ignore[method-assign]
        assert pool.close(timeout_seconds=5.0, force=True) is True
    assert _child_pids(before) == set()

    # 2. CandidateValidator.aclose() reflects failed reclamation and succeeds once stop recovers.
    async def _exercise_validator():
        validator = CandidateValidator(timeout=5)
        res = await asyncio.to_thread(validator._pool.run, _return_pid, args=("val_warm",), timeout=10.0)
        assert res.success is True
        v_slot = next(iter(validator._pool._idle))
        v_pid = v_slot.pid
        v_orig_stop = v_slot.stop
        v_slot.stop = failing_stop  # type: ignore[method-assign]
        try:
            assert await validator.aclose(timeout_seconds=0.2) is False
            assert v_pid in _child_pids(before)
            assert await validator.aclose(timeout_seconds=0.2) is False
        finally:
            v_slot.stop = v_orig_stop  # type: ignore[method-assign]
            assert await validator.aclose(timeout_seconds=5.0) is True
        assert _child_pids(before) == set()

    asyncio.run(_exercise_validator())


def test_f173_07_tainted_worker_never_reused():
    before = _child_pids(set())
    pool = IsolatedWorkerPool(max_workers=1, start_method="spawn")
    srv, port = _open_tcp_gate()
    conn = None
    try:
        r1 = pool.run(_return_pid, args=("first",), timeout=10.0)
        assert r1.success is True
        pid1 = r1.data[0]
        slot1 = next(iter(pool._idle))
        slot1.tainted = True

        # Idle tainted slot must be reaped and replaced, never reused.
        with ThreadPoolExecutor(max_workers=1) as ex:
            fut = ex.submit(pool.run, _tcp_wait_worker, args=(port,), timeout=10.0)
            conn, pid2 = _accept_worker_ready(srv)
            assert pid2 != pid1
            assert pid1 not in _child_pids(before)
            slot2 = next(iter(pool._in_use))
            slot2.tainted = True
            conn.sendall(b"GO")
            conn.close()
            conn = None
            r2 = fut.result(timeout=10.0)
        assert r2.success is True and r2.data == pid2

        # Active tainted slot must NOT return to _idle even though the task succeeded.
        assert pid2 not in _child_pids(before)
        r3 = pool.run(_return_pid, args=("third",), timeout=10.0)
        assert r3.success is True
        pid3 = r3.data[0]
        assert pid3 != pid2
    finally:
        if conn is not None:
            conn.close()
        srv.close()
        pool.close(timeout_seconds=5.0, force=True)
    assert _child_pids(before) == set()


def test_f173_07_no_capacity_overshoot_during_concurrent_reap_and_acquire():
    before = _child_pids(set())
    pool = IsolatedWorkerPool(max_workers=1, start_method="spawn")
    srv, port = _open_tcp_gate()
    conn = None
    reaping_entered = threading.Event()
    allow_reap_finish = threading.Event()
    try:
        warm = pool.run(_return_pid, args=("warm",), timeout=10.0)
        assert warm.success is True
        slot1 = next(iter(pool._idle))
        pid1 = slot1.pid
        orig_stop = slot1.stop

        def gated_stop(*, force: bool = False):
            reaping_entered.set()
            assert allow_reap_finish.wait(timeout=10.0)
            return orig_stop(force=force)

        slot1.stop = gated_stop  # type: ignore[method-assign]
        cancel_signal = threading.Event()
        res1: list[ProcessResult] = []
        res2: list[ProcessResult] = []

        t1 = threading.Thread(
            target=lambda: res1.append(
                pool.run(_tcp_wait_worker, args=(port,), timeout=10.0, cancel_signal=cancel_signal)
            )
        )
        t2 = threading.Thread(
            target=lambda: res2.append(pool.run(_return_pid, args=("replacement",), timeout=10.0))
        )

        t1.start()
        conn, active_pid = _accept_worker_ready(srv)
        assert active_pid == pid1
        cancel_signal.set()
        assert reaping_entered.wait(timeout=10.0)

        t2.start()
        t2.join(timeout=0.2)
        # While slot1 is still being reaped, max_workers=1 must prevent spawning a second live worker.
        assert t2.is_alive() is True
        assert pool._starting == 0
        assert _child_pids(before) == {pid1}

        allow_reap_finish.set()
        t1.join(timeout=10.0)
        t2.join(timeout=10.0)

        assert len(res1) == 1 and res1[0].success is False
        assert len(res2) == 1 and res2[0].success is True
        assert res2[0].data[0] != pid1
        assert pid1 not in _child_pids(before)
        assert pool.close(timeout_seconds=5.0, force=True) is True
        assert _child_pids(before) == set()
    finally:
        allow_reap_finish.set()
        if conn is not None:
            conn.close()
        srv.close()
        pool.close(timeout_seconds=1.0, force=True)
