"""
Unit tests for Isolated Process Runner with Hard Timeout.
"""

import multiprocessing
import threading
import time
from concurrent.futures import ThreadPoolExecutor

from app.services.validator.process_runner import (
    IsolatedWorkerPool,
    ProcessResult,
    run_with_timeout,
)


def _fast_add(a: int, b: int) -> int:
    return a + b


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
