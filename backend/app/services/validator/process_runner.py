"""
Isolated Process Runner with Hard Timeout and Resource Reclamation.

Executes a function in a separate, isolated OS process with a strict timeout.
Ensures thorough process cleanup (terminate -> kill -> join) upon timeout,
preventing GIL deadlocks, IPC pipe deadlocks, and orphan background tasks.
"""

import collections
import logging
import multiprocessing
import queue
import threading
import time
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, Optional, Tuple

logger = logging.getLogger(__name__)

DEFAULT_TIMEOUT_SECONDS: float = 5.0


@dataclass
class ProcessResult:
    """Outcome of an isolated process execution."""

    success: bool
    data: Any = None
    error: Optional[str] = None
    timed_out: bool = False
    duration_sec: float = 0.0
    exit_code: Optional[int] = None
    metadata: Dict[str, Any] = field(default_factory=dict)


def _worker_wrapper(
    target_func: Callable,
    args: Tuple[Any, ...],
    kwargs: Dict[str, Any],
    result_queue: Any,
) -> None:
    """
    Top-level worker entrypoint for multiprocessing.
    Executes the target function and places the serialized result in the queue.
    """
    try:
        result = target_func(*args, **kwargs)
        result_queue.put((True, result, None))
    except Exception as exc:
        result_queue.put((False, None, f"{type(exc).__name__}: {str(exc)}"))


def _persistent_worker_loop(req_queue: Any, res_queue: Any) -> None:
    """Long-lived isolated worker loop; reuses interpreter and imported modules."""
    while True:
        try:
            item = req_queue.get()
        except (EOFError, OSError):
            break
        if item is None:
            break
        target_func, args, kwargs = item
        try:
            result = target_func(*args, **kwargs)
            res_queue.put((True, result, None))
        except Exception as exc:
            res_queue.put((False, None, f"{type(exc).__name__}: {str(exc)}"))


class _WorkerSlot:
    """One persistent spawned OS worker process with isolated request/result queues."""

    def __init__(self, start_method: str | None = "spawn") -> None:
        self._ctx = multiprocessing.get_context(start_method)
        self.req_queue = self._ctx.Queue()
        self.res_queue = self._ctx.Queue()
        self.process = self._ctx.Process(  # type: ignore[attr-defined]
            target=_persistent_worker_loop,
            args=(self.req_queue, self.res_queue),
            daemon=True,
        )
        self._stop_lock = threading.Lock()
        self._stopped = False
        self._exit_code: int | None = None
        self.tainted = False
        self.process.start()
        self._pid: int | None = self.process.pid

    @property
    def pid(self) -> int | None:
        return self._pid

    def is_alive(self) -> bool:
        with self._stop_lock:
            if self._stopped:
                return False
            try:
                return self.process.is_alive()
            except ValueError:
                return False

    def stop(self, *, force: bool = False) -> int | None:
        with self._stop_lock:
            if self._stopped:
                return self._exit_code
            if force:
                self.tainted = True
            exit_code: int | None = None
            reaped = False
            try:
                if not force and self.process.is_alive():
                    try:
                        self.req_queue.put_nowait(None)
                    except Exception:
                        pass
                    self.process.join(timeout=0.5)
                if self.process.is_alive():
                    logger.warning("Stopping validation worker process %s.", self._pid)
                    self.process.terminate()
                    self.process.join(timeout=0.5)
                    if self.process.is_alive():
                        self.process.kill()
                        self.process.join(timeout=0.5)
                if self.process.is_alive():
                    raise RuntimeError(f"Validation process {self._pid} could not be reaped.")
                exit_code = self.process.exitcode
                reaped = True
            finally:
                for q in (self.req_queue, self.res_queue):
                    try:
                        q.close()
                        q.cancel_join_thread()
                    except Exception:
                        pass
                if reaped:
                    self._exit_code = exit_code
                    self._stopped = True
                    if hasattr(self.process, "close"):
                        try:
                            self.process.close()
                        except Exception:
                            pass
            return exit_code


class IsolatedWorkerPool:
    """Bounded pool of warm spawned worker processes with hard timeout/kill isolation.

    Healthy workers are reused across calls to eliminate per-call interpreter startup
    and SymPy import overhead. Any worker that times out, is cancelled, or errors
    at the IPC/process level is terminated, killed, and reaped immediately before
    returning to the caller.
    """

    def __init__(self, max_workers: int = 3, *, start_method: str | None = "spawn") -> None:
        if max_workers < 1:
            raise ValueError("max_workers must be positive.")
        self.max_workers = max_workers
        self._start_method = start_method
        self._lock = threading.Lock()
        self._cond = threading.Condition(self._lock)
        self._idle: collections.deque[_WorkerSlot] = collections.deque()
        self._in_use: set[_WorkerSlot] = set()
        self._starting = 0
        self._closed = False

    def _acquire_slot(self) -> _WorkerSlot:
        stale: list[_WorkerSlot] = []
        slot: _WorkerSlot | None = None
        need_spawn = False
        with self._cond:
            if self._closed:
                raise RuntimeError("Worker pool is closed.")
            while self._idle:
                candidate = self._idle.popleft()
                if not candidate.tainted and candidate.is_alive():
                    slot = candidate
                    self._in_use.add(slot)
                    break
                candidate.tainted = True
                stale.append(candidate)
            if slot is None:
                if len(self._in_use) + self._starting >= self.max_workers:
                    raise RuntimeError("Worker pool capacity exceeded.")
                self._starting += 1
                need_spawn = True
        for dead in stale:
            try:
                dead.stop(force=True)
            except Exception:
                pass
        if need_spawn:
            created: _WorkerSlot | None = None
            try:
                created = _WorkerSlot(self._start_method)
                with self._cond:
                    if self._closed:
                        raise RuntimeError("Worker pool is closed.")
                    self._in_use.add(created)
                    slot = created
                    created = None
            finally:
                with self._cond:
                    self._starting -= 1
                    self._cond.notify_all()
                if created is not None:
                    try:
                        created.stop(force=True)
                    except Exception:
                        pass
        assert slot is not None
        return slot

    def _release_slot(self, slot: _WorkerSlot, *, healthy: bool) -> int | None:
        reap = not healthy or slot.tainted
        with self._cond:
            self._in_use.discard(slot)
            if (
                not reap
                and not self._closed
                and not slot.tainted
                and slot.is_alive()
                and len(self._idle) < self.max_workers
            ):
                self._idle.append(slot)
                self._cond.notify_all()
                return None
            reap = True
            slot.tainted = True
            self._cond.notify_all()
        return slot.stop(force=not healthy)

    def run(
        self,
        target_func: Callable,
        args: Tuple[Any, ...] = (),
        kwargs: Optional[Dict[str, Any]] = None,
        timeout: float = DEFAULT_TIMEOUT_SECONDS,
        *,
        cancel_signal: threading.Event | None = None,
    ) -> ProcessResult:
        if kwargs is None:
            kwargs = {}
        start_time = time.perf_counter()
        if cancel_signal is not None and cancel_signal.is_set():
            return ProcessResult(success=False, error="Execution cancelled before start.")

        slot = self._acquire_slot()
        pid = slot.pid
        got_result = False
        result_tuple = None
        cancelled = False
        timed_out = False
        worker_error: str | None = None
        healthy = False
        exit_code: int | None = None

        try:
            if cancel_signal is not None and cancel_signal.is_set():
                cancelled = True
            else:
                slot.req_queue.put((target_func, args, kwargs))
                while not got_result:
                    if self._closed or (cancel_signal is not None and cancel_signal.is_set()):
                        cancelled = True
                        break
                    remaining = timeout - (time.perf_counter() - start_time)
                    if remaining <= 0:
                        timed_out = True
                        break
                    try:
                        poll_timeout = min(remaining, 0.05 if cancel_signal is not None else 0.25)
                        result_tuple = slot.res_queue.get(timeout=poll_timeout)
                        got_result = True
                    except queue.Empty:
                        if self._closed:
                            cancelled = True
                            break
                        if not slot.is_alive():
                            worker_error = "Worker exited without returning a result."
                            break
                    except (EOFError, OSError, ValueError) as exc:
                        worker_error = f"Worker result could not be read: {exc}"
                        break

                elapsed = time.perf_counter() - start_time
                if got_result and elapsed > timeout:
                    timed_out = True
                if got_result and not timed_out and not cancelled and not slot.tainted and slot.is_alive():
                    healthy = True
                else:
                    slot.tainted = True
        except Exception as exc:
            slot.tainted = True
            worker_error = f"Worker pool dispatch failed: {exc}"
        finally:
            exit_code = self._release_slot(slot, healthy=healthy)

        duration = time.perf_counter() - start_time
        if cancelled:
            return ProcessResult(
                success=False,
                error="Execution cancelled.",
                duration_sec=duration,
                exit_code=exit_code,
                metadata={"pid": pid},
            )
        if timed_out:
            return ProcessResult(
                success=False,
                timed_out=True,
                error=f"Execution timed out after {timeout:.1f}s.",
                duration_sec=duration,
                exit_code=exit_code,
                metadata={"pid": pid},
            )
        if result_tuple is not None:
            success, data, err = result_tuple
            return ProcessResult(
                success=success,
                data=data,
                error=err,
                timed_out=False,
                duration_sec=duration,
                exit_code=exit_code,
                metadata={"pid": pid},
            )
        return ProcessResult(
            success=False,
            timed_out=False,
            error=worker_error or f"Process terminated with exit code {exit_code} without returning data.",
            duration_sec=duration,
            exit_code=exit_code,
            metadata={"pid": pid},
        )

    def close(self, timeout_seconds: float = 5.0, *, force: bool = True) -> bool:
        """Close pool, wait for active workers, force-reap if needed, and report full reclamation."""
        deadline = time.monotonic() + max(0.0, timeout_seconds)
        with self._cond:
            self._closed = True
            idle = list(self._idle)
            self._idle.clear()
            self._cond.notify_all()

        all_reaped = True
        for slot in idle:
            try:
                slot.stop(force=False)
            except Exception:
                all_reaped = False

        with self._cond:
            while self._in_use or self._starting > 0:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    break
                self._cond.wait(timeout=remaining)
            active = list(self._in_use)

        if active and force:
            for slot in active:
                slot.tainted = True
                try:
                    slot.stop(force=True)
                except Exception:
                    all_reaped = False
            with self._cond:
                drain_until = min(deadline, time.monotonic() + 0.5)
                while self._in_use or self._starting > 0:
                    remaining = drain_until - time.monotonic()
                    if remaining <= 0:
                        break
                    self._cond.wait(timeout=remaining)

        with self._cond:
            if self._idle or self._starting > 0:
                all_reaped = False
            for slot in self._in_use:
                if slot.is_alive():
                    all_reaped = False
        return all_reaped


def run_with_timeout(
    target_func: Callable,
    args: Tuple[Any, ...] = (),
    kwargs: Optional[Dict[str, Any]] = None,
    timeout: float = DEFAULT_TIMEOUT_SECONDS,
    *,
    start_method: str | None = None,
    cancel_signal: threading.Event | None = None,
) -> ProcessResult:
    """
    Run `target_func(*args, **kwargs)` inside an isolated process with a hard timeout.

    Guarantees:
    - Reads from IPC queue before waiting on process join, preventing pipe buffer deadlocks
      on large payloads (>64-128 KiB).
    - If execution finishes within timeout, returns ProcessResult with `success=True/False`.
    - Always reaps and guarantees termination of worker processes in every branch (success,
      timeout, error), preventing orphan processes or zombie threads.
    - If execution exceeds timeout:
        1. Calls `process.terminate()`
        2. Waits up to 0.5s
        3. Calls `process.kill()` if still running
        4. Calls `process.join()` to avoid zombie/leaked processes
        5. Returns ProcessResult with `timed_out=True`.
    """
    if kwargs is None:
        kwargs = {}

    start_time = time.perf_counter()
    ctx = multiprocessing.get_context(start_method)
    res_queue = ctx.Queue()

    process = ctx.Process(  # type: ignore[attr-defined]
        target=_worker_wrapper,
        args=(target_func, args, kwargs, res_queue),
        daemon=True,
    )

    got_result = False
    result_tuple = None
    cancelled = False
    timed_out = False
    worker_error: str | None = None
    started = False

    try:
        if cancel_signal is not None and cancel_signal.is_set():
            return ProcessResult(success=False, error="Execution cancelled before start.")
        process.start()
        started = True

        # Read before joining: a large result can block the worker on the queue.
        # Polling is opt-in so an async caller can stop the actual process promptly.
        while not got_result:
            if cancel_signal is not None and cancel_signal.is_set():
                cancelled = True
                break
            remaining = timeout - (time.perf_counter() - start_time)
            if remaining <= 0:
                timed_out = True
                break
            try:
                result_tuple = res_queue.get(
                    timeout=min(remaining, 0.05) if cancel_signal is not None else remaining
                )
                got_result = True
            except queue.Empty:
                if not process.is_alive():
                    worker_error = "Worker exited without returning a result."
                    break
            except (EOFError, OSError, ValueError) as exc:
                worker_error = f"Worker result could not be read: {exc}"
                break

        elapsed = time.perf_counter() - start_time
        if got_result and elapsed > timeout:
            timed_out = True

        # Do not report completion until the OS worker has actually stopped.
        process.join(timeout=0.5 if got_result else 0)
        if process.is_alive():
            logger.warning("Stopping validation process %s.", process.pid)
            process.terminate()
            process.join(timeout=0.5)
            if process.is_alive():
                process.kill()
                process.join(timeout=0.5)
        if process.is_alive():
            raise RuntimeError(f"Validation process {process.pid} could not be reaped.")

        exit_code = process.exitcode
        duration = time.perf_counter() - start_time
        if cancelled:
            return ProcessResult(
                success=False,
                error="Execution cancelled.",
                duration_sec=duration,
                exit_code=exit_code,
                metadata={"pid": process.pid},
            )
        if timed_out:
            return ProcessResult(
                success=False,
                timed_out=True,
                error=f"Execution timed out after {timeout:.1f}s.",
                duration_sec=duration,
                exit_code=exit_code,
                metadata={"pid": process.pid},
            )

        if result_tuple is not None:
            success, data, err = result_tuple
            return ProcessResult(
                success=success,
                data=data,
                error=err,
                timed_out=False,
                duration_sec=duration,
                exit_code=exit_code,
                metadata={"pid": process.pid},
            )

        # Fallback in case result was placed just as process exited
        try:
            success, data, err = res_queue.get(timeout=0.2)
            return ProcessResult(
                success=success,
                data=data,
                error=err,
                timed_out=False,
                duration_sec=duration,
                exit_code=exit_code,
            )
        except (queue.Empty, EOFError, OSError, ValueError) as exc:
            err_msg = (
                worker_error
                or f"Process terminated with exit code {exit_code} without returning data: {exc}"
            )
            return ProcessResult(
                success=False,
                timed_out=False,
                error=err_msg,
                duration_sec=duration,
                exit_code=exit_code,
                metadata={"pid": process.pid},
            )

    finally:
        if started and process.is_alive():
            process.terminate()
            process.join(timeout=0.5)
            if process.is_alive():
                process.kill()
                process.join(timeout=0.5)
        try:
            res_queue.close()
            res_queue.cancel_join_thread()
        except Exception:
            pass

        if hasattr(process, "close"):
            try:
                process.close()
            except Exception:
                pass
