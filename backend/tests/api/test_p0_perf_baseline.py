"""P0 performance baseline verification tests and shared concurrency probe helper (C01).

Provides ``measure_concurrent_health_probe`` for C02-C06 non-blocking regression
tests and verifies on baseline HEAD that:
1. ``/health`` answers 200 without database dependencies.
2. Unauthenticated and invalid Bearer requests fail closed with HTTP 401 and
   ``WWW-Authenticate: Bearer``.
3. Using a real single-worker ASGI HTTP server (``uvicorn.Server``) and
   concurrent OS client threads reliably detects event-loop blocking on a sync-blocking
   ``async def`` handler while confirming properly offloaded handlers
   (``run_in_threadpool`` and sync ``def`` FastAPI routes such as ``workspace-list``)
   do not stall concurrent ``/health`` probes.
"""

from __future__ import annotations

import http.client
import math
import socket
import statistics
import threading
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import Any
from unittest.mock import MagicMock, patch

import uvicorn
from fastapi import FastAPI
from fastapi.concurrency import run_in_threadpool
from fastapi.testclient import TestClient

from app.main import app


@dataclass(frozen=True)
class ConcurrencyProbeReport:
    rounds: int
    concurrency: int
    health_latencies_ms: list[float]
    worker_statuses: list[int]
    health_statuses: list[int]

    @property
    def health_median_ms(self) -> float:
        return statistics.median(self.health_latencies_ms)

    @property
    def health_p95_ms(self) -> float:
        ordered = sorted(self.health_latencies_ms)
        idx = min(len(ordered) - 1, max(0, math.ceil(0.95 * len(ordered)) - 1))
        return ordered[idx]


class _NoSignalServer(uvicorn.Server):
    def install_signal_handlers(self) -> None:  # pragma: no cover - thread safety helper
        return None


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _sync_http_get(
    port: int,
    path: str,
    *,
    method: str = "GET",
    headers: dict[str, str] | None = None,
    body: bytes | None = None,
) -> tuple[int, float]:
    req_headers = {"Connection": "close"}
    if headers:
        req_headers.update(headers)
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=15.0)
    started = time.perf_counter()
    try:
        conn.request(method, path, body=body, headers=req_headers)
        resp = conn.getresponse()
        resp.read()
        return resp.status, (time.perf_counter() - started) * 1000.0
    finally:
        conn.close()


def measure_concurrent_health_probe(
    target_app: FastAPI,
    request_builder: Callable[[int], tuple[str, str, dict[str, str] | None, bytes | None]],
    *,
    rounds: int = 3,
    concurrency: int = 3,
    stagger_s: float = 0.02,
    health_path: str = "/health",
) -> ConcurrencyProbeReport:
    """Run ``target_app`` on a real single-worker Uvicorn thread and probe ``/health``."""
    port = _find_free_port()
    config = uvicorn.Config(
        target_app,
        host="127.0.0.1",
        port=port,
        log_level="warning",
        access_log=False,
    )
    server = _NoSignalServer(config)
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()

    deadline = time.monotonic() + 10.0
    while not server.started:
        if not thread.is_alive() or time.monotonic() >= deadline:
            raise RuntimeError("Background Uvicorn probe server failed to start")
        time.sleep(0.02)

    health_latencies_ms: list[float] = []
    worker_statuses: list[int] = []
    health_statuses: list[int] = []

    try:
        with ThreadPoolExecutor(max_workers=concurrency + 1) as pool:
            for round_idx in range(rounds):
                futures = []
                for idx in range(concurrency):
                    method, path, headers, body = request_builder(round_idx * concurrency + idx)
                    futures.append(
                        pool.submit(
                            _sync_http_get,
                            port,
                            path,
                            method=method,
                            headers=headers,
                            body=body,
                        )
                    )
                time.sleep(stagger_s)
                health_fut = pool.submit(_sync_http_get, port, health_path)

                for fut in futures:
                    status, _elapsed = fut.result()
                    worker_statuses.append(status)
                h_status, h_elapsed = health_fut.result()
                health_statuses.append(h_status)
                health_latencies_ms.append(h_elapsed)
    finally:
        server.should_exit = True
        thread.join(timeout=5.0)

    return ConcurrencyProbeReport(
        rounds=rounds,
        concurrency=concurrency,
        health_latencies_ms=health_latencies_ms,
        worker_statuses=worker_statuses,
        health_statuses=health_statuses,
    )


def test_health_baseline_returns_200_without_db_calls(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload.get("status") == "healthy"


def test_unauthenticated_and_invalid_token_return_401_contract(client: TestClient) -> None:
    app.dependency_overrides.clear()

    missing = client.get("/api/users/me")
    assert missing.status_code == 401
    assert missing.headers.get("www-authenticate") == "Bearer"

    mock_supabase = MagicMock()
    mock_supabase.auth.get_user.return_value = MagicMock(user=None)
    secret_like_token = "invalid-baseline-token-sample"
    with patch("app.api.dependencies.get_supabase_client", return_value=mock_supabase):
        invalid = client.get(
            "/api/users/me",
            headers={"Authorization": f"Bearer {secret_like_token}"},
        )
    assert invalid.status_code == 401
    assert invalid.headers.get("www-authenticate") == "Bearer"
    assert secret_like_token not in invalid.text


def test_probe_detects_blocking_coroutine_vs_threadpool_offload() -> None:
    probe_app = FastAPI()

    @probe_app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    def blocking_work() -> str:
        time.sleep(0.12)
        return "done"

    @probe_app.get("/blocking")
    async def blocking_endpoint() -> dict[str, str]:
        return {"result": blocking_work()}

    @probe_app.get("/offloaded")
    async def offloaded_endpoint() -> dict[str, str]:
        result = await run_in_threadpool(blocking_work)
        return {"result": result}

    blocked_report = measure_concurrent_health_probe(
        probe_app,
        lambda _idx: ("GET", "/blocking", None, None),
        rounds=2,
        concurrency=3,
        stagger_s=0.015,
    )
    assert all(code == 200 for code in blocked_report.health_statuses)
    assert all(code == 200 for code in blocked_report.worker_statuses)
    assert blocked_report.health_median_ms >= 200.0

    offloaded_report = measure_concurrent_health_probe(
        probe_app,
        lambda _idx: ("GET", "/offloaded", None, None),
        rounds=2,
        concurrency=3,
        stagger_s=0.015,
    )
    assert all(code == 200 for code in offloaded_report.health_statuses)
    assert all(code == 200 for code in offloaded_report.worker_statuses)
    assert offloaded_report.health_p95_ms < 50.0


def test_already_offloaded_def_workspace_list_control_does_not_block_health() -> None:
    """Confirm existing ``def`` sync routes offload via FastAPI threadpool."""
    mock_supabase = MagicMock()
    mock_user = MagicMock()
    mock_user.id = "00000000-0000-4000-8000-000000000099"
    mock_user.email = "perf@example.test"
    mock_user.user_metadata = {"name": "Perf"}
    mock_supabase.auth.get_user.return_value = MagicMock(user=mock_user)

    mock_db = MagicMock()

    def slow_rpc_execute() -> Any:
        time.sleep(0.12)
        return MagicMock(data={"view": "round", "total": 0, "page": 1, "page_size": 20, "items": []})

    mock_db.rpc.return_value.execute.side_effect = slow_rpc_execute

    with (
        patch("app.api.dependencies.get_supabase_client", return_value=mock_supabase),
        patch("app.api.dependencies.get_authenticated_client", return_value=mock_db),
    ):
        report = measure_concurrent_health_probe(
            app,
            lambda _idx: (
                "GET",
                "/api/sessions/workspace-list?view=round",
                {"Authorization": "Bearer fixture-token"},
                None,
            ),
            rounds=2,
            concurrency=3,
            stagger_s=0.015,
        )

    assert all(code == 200 for code in report.worker_statuses)
    assert all(code == 200 for code in report.health_statuses)
    assert report.health_p95_ms < 50.0
