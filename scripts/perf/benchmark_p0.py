"""Reusable P0 performance benchmark tool for backend endpoints (C01 & C09).

Supports two explicit modes:
1. ``live``: sends real HTTP requests to a running backend (for example
   http://127.0.0.1:8000 in Docker with workers=1). Never mutates business data
   and marks valid-token Auth as BLOCKED if no token env var is supplied.
2. ``controlled``: starts a dedicated single-worker Uvicorn process serving
   ``app.main:app`` with deterministic simulated synchronous blocking I/O
   latency (default 200ms) inside patched Supabase SDK/repository boundaries
   (without modifying backend production code) to quantify event-loop blocking.
"""

from __future__ import annotations

import argparse
import http.client
import json
import math
import multiprocessing
import os
import socket
import statistics
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from urllib.parse import urlsplit
from uuid import uuid4

REPO_ROOT = Path(__file__).resolve().parents[2]
BACKEND_DIR = REPO_ROOT / "backend"


@dataclass(frozen=True)
class SampleResult:
    status: int | None
    latency_ms: float
    error: str | None = None


def percentile(values: list[float], pct: float) -> float:
    """Compute nearest-rank percentile on a non-empty list of floats."""
    if not values:
        raise ValueError("values must not be empty")
    if pct <= 0:
        return min(values)
    if pct >= 100:
        return max(values)
    ordered = sorted(values)
    index = min(len(ordered) - 1, max(0, math.ceil((pct / 100.0) * len(ordered)) - 1))
    return ordered[index]


def summarize_samples(
    samples: list[SampleResult],
    *,
    expected_statuses: tuple[int, ...],
) -> dict[str, Any]:
    """Summarize latencies and separate expected auth 401s from system errors."""
    if not samples:
        return {
            "samples": 0,
            "min_ms": None,
            "median_ms": None,
            "p95_ms": None,
            "max_ms": None,
            "expected_statuses": list(expected_statuses),
            "expected_count": 0,
            "expected_401_count": 0,
            "unexpected_401_count": 0,
            "unexpected_error_count": 0,
            "error_rate": 0.0,
            "status_counts": {},
            "exception_count": 0,
        }

    latencies = [s.latency_ms for s in samples]
    status_counts: dict[str, int] = {}
    expected_count = 0
    expected_401_count = 0
    unexpected_401_count = 0
    unexpected_error_count = 0
    exception_count = 0

    for sample in samples:
        if sample.error is not None or sample.status is None:
            exception_count += 1
            unexpected_error_count += 1
            key = f"exc:{sample.error or 'error'}"
            status_counts[key] = status_counts.get(key, 0) + 1
            continue

        key = str(sample.status)
        status_counts[key] = status_counts.get(key, 0) + 1
        if sample.status in expected_statuses:
            expected_count += 1
            if sample.status == 401:
                expected_401_count += 1
        else:
            unexpected_error_count += 1
            if sample.status == 401:
                unexpected_401_count += 1

    total = len(samples)
    return {
        "samples": total,
        "min_ms": round(min(latencies), 2),
        "median_ms": round(statistics.median(latencies), 2),
        "p95_ms": round(percentile(latencies, 95), 2),
        "max_ms": round(max(latencies), 2),
        "expected_statuses": list(expected_statuses),
        "expected_count": expected_count,
        "expected_401_count": expected_401_count,
        "unexpected_401_count": unexpected_401_count,
        "unexpected_error_count": unexpected_error_count,
        "error_rate": round(unexpected_error_count / total, 4),
        "status_counts": status_counts,
        "exception_count": exception_count,
    }


def _http_request(
    base_url: str,
    method: str,
    path: str,
    *,
    headers: dict[str, str] | None = None,
    body: bytes | None = None,
    timeout: float = 30.0,
) -> SampleResult:
    parsed = urlsplit(base_url)
    host = parsed.hostname or "127.0.0.1"
    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    conn_cls = (
        http.client.HTTPSConnection if parsed.scheme == "https" else http.client.HTTPConnection
    )
    prefix = parsed.path.rstrip("/")
    target_path = f"{prefix}{path}" if prefix else path
    req_headers = {"Connection": "close"}
    if headers:
        req_headers.update(headers)

    conn = conn_cls(host, port, timeout=timeout)
    started = time.perf_counter()
    try:
        conn.request(method, target_path, body=body, headers=req_headers)
        resp = conn.getresponse()
        resp.read()
        elapsed_ms = (time.perf_counter() - started) * 1000.0
        return SampleResult(status=resp.status, latency_ms=elapsed_ms)
    except Exception as exc:  # noqa: BLE001
        elapsed_ms = (time.perf_counter() - started) * 1000.0
        return SampleResult(status=None, latency_ms=elapsed_ms, error=type(exc).__name__)
    finally:
        conn.close()


def measure_sequential(
    base_url: str,
    method: str,
    path: str,
    *,
    samples: int,
    warmup: int = 3,
    headers: dict[str, str] | None = None,
    body_factory: Any = None,
    expected_statuses: tuple[int, ...] = (200,),
) -> dict[str, Any]:
    for _ in range(warmup):
        req_headers = dict(headers or {})
        body = body_factory() if body_factory else None
        if body is not None and "Content-Type" not in req_headers:
            req_headers["Content-Type"] = "application/json"
        _http_request(base_url, method, path, headers=req_headers, body=body)

    results: list[SampleResult] = []
    for _ in range(samples):
        req_headers = dict(headers or {})
        body = body_factory() if body_factory else None
        if body is not None and "Content-Type" not in req_headers:
            req_headers["Content-Type"] = "application/json"
        results.append(
            _http_request(base_url, method, path, headers=req_headers, body=body)
        )
    return summarize_samples(results, expected_statuses=expected_statuses)


def measure_concurrent_with_health(
    base_url: str,
    method: str,
    path: str,
    *,
    rounds: int,
    concurrency: int = 3,
    stagger_ms: float = 15.0,
    headers_factory: Any = None,
    body_factory: Any = None,
    expected_statuses: tuple[int, ...] = (200,),
) -> dict[str, Any]:
    health_samples: list[SampleResult] = []
    worker_samples: list[SampleResult] = []
    round_durations_ms: list[float] = []

    with ThreadPoolExecutor(max_workers=concurrency + 1) as pool:
        for round_idx in range(rounds):
            round_started = time.perf_counter()
            futures = []
            for idx in range(concurrency):
                req_headers = (
                    headers_factory(round_idx, idx)
                    if headers_factory
                    else {}
                )
                body = body_factory(round_idx, idx) if body_factory else None
                if body is not None and "Content-Type" not in req_headers:
                    req_headers["Content-Type"] = "application/json"
                futures.append(
                    pool.submit(
                        _http_request,
                        base_url,
                        method,
                        path,
                        headers=req_headers,
                        body=body,
                    )
                )

            if stagger_ms > 0:
                time.sleep(stagger_ms / 1000.0)
            health_future = pool.submit(_http_request, base_url, "GET", "/health")

            for fut in futures:
                worker_samples.append(fut.result())
            health_samples.append(health_future.result())
            round_durations_ms.append((time.perf_counter() - round_started) * 1000.0)

    return {
        "rounds": rounds,
        "concurrency": concurrency,
        "stagger_ms": stagger_ms,
        "health_during_load": summarize_samples(health_samples, expected_statuses=(200,)),
        "concurrent_requests": summarize_samples(
            worker_samples, expected_statuses=expected_statuses
        ),
        "round_wall_ms": {
            "median_ms": round(statistics.median(round_durations_ms), 2),
            "p95_ms": round(percentile(round_durations_ms, 95), 2),
            "max_ms": round(max(round_durations_ms), 2),
        },
    }


def run_live_benchmarks(
    *,
    base_url: str,
    health_samples: int,
    samples: int,
    concurrency: int,
    stagger_ms: float,
    token_env: str,
) -> dict[str, Any]:
    token_val = os.environ.get(token_env, "").strip()
    invalid_headers = {"Authorization": "Bearer perf-invalid-baseline-token"}

    report: dict[str, Any] = {
        "mode": "live",
        "timestamp_utc": datetime.now(UTC).isoformat(),
        "base_url": base_url,
        "workers_note": "Target container expected to run single Uvicorn worker unless configured otherwise",
        "scenarios": {},
    }

    report["scenarios"]["idle_health"] = {
        "status": "MEASURED",
        "endpoint": "GET /health",
        **measure_sequential(base_url, "GET", "/health", samples=health_samples),
    }

    report["scenarios"]["auth_invalid_single"] = {
        "status": "MEASURED",
        "endpoint": "GET /api/users/me (invalid Bearer token -> expected 401)",
        **measure_sequential(
            base_url,
            "GET",
            "/api/users/me",
            samples=samples,
            warmup=2,
            headers=invalid_headers,
            expected_statuses=(401,),
        ),
    }

    report["scenarios"]["auth_invalid_concurrent_plus_health"] = {
        "status": "MEASURED",
        "endpoint": f"{concurrency}x concurrent GET /api/users/me (invalid token) + GET /health",
        **measure_concurrent_with_health(
            base_url,
            "GET",
            "/api/users/me",
            rounds=samples,
            concurrency=concurrency,
            stagger_ms=stagger_ms,
            headers_factory=lambda _r, _i: dict(invalid_headers),
            expected_statuses=(401,),
        ),
    }

    if not token_val:
        blocked_reason = (
            f"No valid test account/token available in env {token_env}; "
            "shared Supabase DB must not be mutated with synthetic accounts."
        )
        report["scenarios"]["auth_valid_single"] = {
            "status": "BLOCKED",
            "reason": blocked_reason,
        }
        report["scenarios"]["auth_valid_concurrent_plus_health"] = {
            "status": "BLOCKED",
            "reason": blocked_reason,
        }
        report["scenarios"]["p0_02_live_authenticated"] = {
            "status": "BLOCKED",
            "reason": blocked_reason,
        }
    else:
        valid_headers = {"Authorization": f"Bearer {token_val}"}
        report["scenarios"]["auth_valid_single"] = {
            "status": "MEASURED",
            "endpoint": "GET /api/users/me (valid Bearer token from env)",
            **measure_sequential(
                base_url,
                "GET",
                "/api/users/me",
                samples=samples,
                warmup=2,
                headers=valid_headers,
                expected_statuses=(200,),
            ),
        }
        report["scenarios"]["auth_valid_concurrent_plus_health"] = {
            "status": "MEASURED",
            "endpoint": f"{concurrency}x concurrent GET /api/users/me (valid token) + GET /health",
            **measure_concurrent_with_health(
                base_url,
                "GET",
                "/api/users/me",
                rounds=samples,
                concurrency=concurrency,
                stagger_ms=stagger_ms,
                headers_factory=lambda _r, _i: dict(valid_headers),
                expected_statuses=(200,),
            ),
        }

    return report


# ---------------------------------------------------------------------------
# Controlled single-worker Uvicorn server with deterministic sync blocking I/O
# ---------------------------------------------------------------------------

CONTROLLED_SESSION_ID = "00000000-0000-4000-8000-000000000001"
CONTROLLED_QUESTION_ID = "11111111-1111-4111-8111-111111111101"
CONTROLLED_VERSION_ID = "22222222-2222-4222-8222-222222222201"
CONTROLLED_SOURCE_Q_ID = "33333333-3333-4333-8333-333333333301"
CONTROLLED_SOURCE_REVISION = "66666666-6666-4666-8666-666666666601"
CONTROLLED_USER_ID = "00000000-0000-4000-8000-000000000099"


def _build_controlled_fixtures() -> dict[str, Any]:
    identity_permutations = {
        "question_order": [1],
        "display_to_canonical": {"1": 1},
        "canonical_to_display": {"1": 1},
        "option_permutations": {"1": {"A": "A", "B": "B", "C": "C", "D": "D"}},
    }
    session_row = {
        "id": CONTROLLED_SESSION_ID,
        "user_id": CONTROLLED_USER_ID,
        "title": "Perf Controlled Session",
        "subject": "Toan",
        "grade": 12,
        "status": "reviewed",
        "is_finalized": True,
        "created_at": "2026-12-08T00:00:00Z",
        "updated_at": "2026-12-08T00:00:00Z",
    }
    return {
        "session_row": session_row,
        "source_questions": [
            {
                "id": CONTROLLED_SOURCE_Q_ID,
                "session_id": CONTROLLED_SESSION_ID,
                "question_no": 1,
                "raw_content": "Solve x + 1 = 2",
                "options": ["1", "2", "3", "4"],
                "correct_key": "A",
                "solution_md": "x = 1",
                "has_missing_answer": False,
            }
        ],
        "source_preview": {
            "session": session_row,
            "source_revision": CONTROLLED_SOURCE_REVISION,
            "source_questions": [
                {
                    "id": CONTROLLED_SOURCE_Q_ID,
                    "session_id": CONTROLLED_SESSION_ID,
                    "question_no": 1,
                    "raw_content": "Solve x + 1 = 2",
                    "options": ["1", "2", "3", "4"],
                    "correct_key": "A",
                    "solution_md": "x = 1",
                    "has_missing_answer": False,
                }
            ],
        },
        "draft_state": {
            "title": "Perf Controlled Session",
            "metadata": {},
            "save_action": None,
            "new_display_name": None,
            "new_tags": [],
            "source_bank_item_id": None,
            "append_available": False,
        },
        "exam_versions": [
            {
                "id": CONTROLLED_VERSION_ID,
                "session_id": CONTROLLED_SESSION_ID,
                "version_code": "101",
                "is_finalized": True,
                "shuffle_seed": 123456,
                "permutations": identity_permutations,
            }
        ],
        "version_questions": [
            {
                "id": CONTROLLED_QUESTION_ID,
                "version_id": CONTROLLED_VERSION_ID,
                "source_question_id": CONTROLLED_SOURCE_Q_ID,
                "question_no": 1,
                "canonical_question_no": 1,
                "content": "Solve x + 1 = 2.",
                "options": ["1", "2", "3", "4"],
                "correct_key": "A",
                "solution_md": "Because x = 1, the answer is A.",
                "canonical_options": ["1", "2", "3", "4"],
                "canonical_correct_key": "A",
                "canonical_solution_md": "Because x = 1, the answer is A.",
                "status": "approved",
                "is_current": True,
                "is_reverted": False,
                "updated_at": "2026-12-08T00:00:00Z",
                "exam_versions": {"session_id": CONTROLLED_SESSION_ID},
            }
        ],
        "generation_configs": [
            {
                "id": "44444444-4444-4444-8444-444444444401",
                "session_id": CONTROLLED_SESSION_ID,
                "n_versions": 1,
            }
        ],
        "users": [
            {
                "id": CONTROLLED_USER_ID,
                "email": "perf@example.test",
                "name": "Perf Teacher",
                "created_at": "2026-12-08T00:00:00Z",
            }
        ],
    }


def _run_controlled_server(port: int, delay_ms: float) -> None:
    """Entrypoint for the single-worker Uvicorn child process."""
    if str(BACKEND_DIR) not in sys.path:
        sys.path.insert(0, str(BACKEND_DIR))

    os.environ.setdefault("ENVIRONMENT", "test")
    os.environ.setdefault("SUPABASE_URL", "https://mock.supabase.co")
    os.environ.setdefault("SUPABASE_ANON_KEY", "mock-anon-key")
    os.environ.setdefault("SUPABASE_SERVICE_ROLE_KEY", "mock-service-role-key")
    os.environ["EXT04_REHEARSAL_ENABLED"] = "true"
    os.environ["EXT04_FINALIZE_ENABLED"] = "true"
    os.environ["EXT04_BANK_ENABLED"] = "true"
    os.environ["PRIVATE_EXPORT_ENABLED"] = "true"

    from copy import deepcopy
    from unittest.mock import patch

    import app.main as main_mod
    import uvicorn
    from app.api import dependencies as deps_mod
    from app.core import database as db_mod
    from app.main import app
    from app.services.generation import recovery as recovery_mod
    from app.services.shuffler.service import generate_deterministic_seed

    fixtures = _build_controlled_fixtures()
    fixtures["exam_versions"][0]["shuffle_seed"] = generate_deterministic_seed(
        CONTROLLED_SESSION_ID, "101"
    )[0]
    fixtures["version_questions"][0].update(
        {
            "has_warning": False,
            "regenerated_from_id": None,
            "validation_report": {
                "is_valid": True,
                "math_verified": True,
                "requires_teacher_review": False,
                "checks": [],
                "warnings": [],
            },
        }
    )
    fixtures["answer_keys"] = [
        {
            "version_id": CONTROLLED_VERSION_ID,
            "question_no": 1,
            "correct_option": "A",
            "display_no": 1,
            "display_correct_key": "A",
            "canonical_question_no": 1,
        }
    ]
    delay_s = delay_ms / 1000.0
    delay_state = {"auth_ms": 0.0, "db_ms": delay_ms}

    @app.post("/__perf/config")
    def set_perf_delay(payload: dict[str, float]) -> dict[str, float]:
        delay_state["auth_ms"] = float(payload.get("auth_ms", 0.0))
        delay_state["db_ms"] = float(payload.get("db_ms", delay_ms))
        return dict(delay_state)

    def maybe_sleep(kind: str) -> None:
        ms = delay_state[kind]
        if ms > 0:
            time.sleep(ms / 1000.0)

    class DelayedQuery:
        def __init__(self, table_name: str) -> None:
            self.table_name = table_name
            self.filters: list[tuple[str, Any]] = []
            self.maximum: int | None = None
            self.columns: list[str] | None = None
            self.single_mode = False

        def select(self, *args: Any, **_kwargs: Any) -> DelayedQuery:
            if args and isinstance(args[0], str):
                parts = [c.strip() for c in args[0].split(",") if c.strip()]
                if "*" not in parts and not any("(" in p for p in parts):
                    self.columns = parts
            return self

        def eq(self, field: str, value: Any) -> DelayedQuery:
            self.filters.append((field, value))
            return self

        def in_(self, field: str, values: list[Any]) -> DelayedQuery:
            self.filters.append((field, values))
            return self

        def is_(self, field: str, value: Any) -> DelayedQuery:
            self.filters.append((field, None if value == "null" else value))
            return self

        def order(self, *_args: Any, **_kwargs: Any) -> DelayedQuery:
            return self

        def limit(self, value: int) -> DelayedQuery:
            self.maximum = value
            return self

        def maybe_single(self) -> DelayedQuery:
            self.single_mode = True
            return self

        def update(self, *_args: Any, **_kwargs: Any) -> DelayedQuery:
            return self

        def insert(self, *_args: Any, **_kwargs: Any) -> DelayedQuery:
            return self

        def execute(self) -> SimpleNamespace:
            maybe_sleep("db_ms")
            table_map = {
                "exam_sessions": [fixtures["session_row"]],
                "source_questions": fixtures["source_questions"],
                "exam_versions": fixtures["exam_versions"],
                "version_questions": fixtures["version_questions"],
                "answer_keys": fixtures["answer_keys"],
                "generation_configs": fixtures["generation_configs"],
                "users": fixtures["users"],
                "question_blueprints": [],
                "source_confirmations": [],
            }
            rows = deepcopy(table_map.get(self.table_name, []))
            filtered: list[dict[str, Any]] = []
            for row in rows:
                ok = True
                for field, expected in self.filters:
                    if field == "exam_versions.session_id":
                        actual = CONTROLLED_SESSION_ID
                    else:
                        actual = row.get(field)
                    if isinstance(expected, list):
                        if actual not in expected:
                            ok = False
                            break
                    elif actual != expected:
                        ok = False
                        break
                if ok:
                    filtered.append(row)
            if self.maximum is not None:
                filtered = filtered[: self.maximum]
            if self.columns is not None:
                filtered = [
                    {col: r.get(col) for col in self.columns if col in r}
                    for r in filtered
                ]
            if self.single_mode:
                return SimpleNamespace(data=filtered[0] if filtered else None, count=len(filtered))
            return SimpleNamespace(data=filtered, count=len(filtered))

    class DelayedRPC:
        def __init__(self, name: str, params: dict[str, Any] | None = None) -> None:
            self.name = name
            self.params = params or {}

        def execute(self) -> SimpleNamespace:
            maybe_sleep("db_ms")
            if self.name == "get_session_source_preview":
                return SimpleNamespace(data=deepcopy(fixtures["source_preview"]))
            if self.name == "ext04_draft_state":
                return SimpleNamespace(data=deepcopy(fixtures["draft_state"]))
            if self.name == "get_generation_source_snapshot":
                return SimpleNamespace(data=None)
            if self.name == "workspace_exam_list":
                return SimpleNamespace(
                    data={"view": "round", "total": 0, "page": 1, "page_size": 20, "items": []}
                )
            if self.name == "ext04_preview_context":
                return SimpleNamespace(
                    data={
                        "title": "Perf Controlled Session",
                        "metadata": {},
                        "bank_item_id": None,
                        "bank_display_name": "Perf Controlled Session",
                        "save_action": "create_new",
                        "version_mapping": [
                            {
                                "version_id": CONTROLLED_VERSION_ID,
                                "public_version_code": "101",
                            }
                        ],
                        "preview_revision": "rev-preview-1",
                    }
                )
            if self.name == "get_source_artifacts":
                return SimpleNamespace(
                    data={
                        "confirmation": {
                            "confirmation_id": "55555555-5555-4555-8555-555555555501",
                            "session_id": CONTROLLED_SESSION_ID,
                            "actor_id": CONTROLLED_USER_ID,
                            "confirmed_at": "2026-12-08T00:00:00Z",
                            "status": "blueprinted",
                            "total_questions": 1,
                            "total_blueprints": 1,
                            "canonical_status": "pending",
                            "replayed": False,
                            "sources": [
                                {
                                    "source_question_id": CONTROLLED_SOURCE_Q_ID,
                                    "source_revision_id": CONTROLLED_SOURCE_REVISION,
                                    "confirmed_input": {"question_no": 1},
                                    "source_fingerprint": "a" * 64,
                                }
                            ],
                        },
                        "pending_source_question_ids": [],
                        "ready": True,
                        "production": [
                            {
                                "source_question_id": CONTROLLED_SOURCE_Q_ID,
                                "source_revision_id": CONTROLLED_SOURCE_REVISION,
                                "status": "ready",
                                "expires_at": None,
                                "error_code": None,
                            }
                        ],
                        "supported_modes": [],
                    }
                )
            if self.name == "review_accept_question":
                return SimpleNamespace(
                    data={
                        "session_id": CONTROLLED_SESSION_ID,
                        "session_status": "reviewed",
                        "replayed": False,
                        "previous_question_id": CONTROLLED_QUESTION_ID,
                        "question_id": CONTROLLED_QUESTION_ID,
                        "question_status": "approved",
                        "invalidated_version_ids": [],
                        "progress": {
                            "expected_slots": 1,
                            "current_slots": 1,
                            "approved_slots": 1,
                            "regenerating_slots": 0,
                            "missing_slots": 0,
                            "duplicate_slots": 0,
                            "ready": True,
                        },
                        "revert_contract": None,
                    }
                )
            if self.name == "review_session_progress":
                return SimpleNamespace(
                    data={
                        "session_id": CONTROLLED_SESSION_ID,
                        "expected_slots": 1,
                        "current_slots": 1,
                        "approved_slots": 1,
                        "regenerating_slots": 0,
                        "missing_slots": 0,
                        "duplicate_slots": 0,
                        "ready": True,
                    }
                )
            return SimpleNamespace(data={})

    class DelayedSupabaseClient:
        def __init__(self) -> None:
            self.auth = self

        def get_user(self, token: str) -> SimpleNamespace:
            maybe_sleep("auth_ms")
            if token == "invalid-token":
                return SimpleNamespace(user=None)
            return SimpleNamespace(
                user=SimpleNamespace(
                    id=CONTROLLED_USER_ID,
                    email="perf@example.test",
                    user_metadata={"name": "Perf Teacher"},
                )
            )

        def table(self, name: str) -> DelayedQuery:
            return DelayedQuery(name)

        def rpc(self, name: str, params: dict[str, Any] | None = None) -> DelayedRPC:
            return DelayedRPC(name, params)

    fake_client = DelayedSupabaseClient()

    # Keep unused variable quiet while proving delay_s configured cleanly
    _ = delay_s

    with (
        patch.object(deps_mod, "get_supabase_client", return_value=fake_client),
        patch.object(deps_mod, "get_authenticated_client", return_value=fake_client),
        patch.object(deps_mod, "get_service_role_client", return_value=fake_client),
        patch.object(db_mod, "get_supabase_client", return_value=fake_client),
        patch.object(db_mod, "get_authenticated_client", return_value=fake_client),
        patch.object(db_mod, "get_service_role_client", return_value=fake_client),
        patch.object(main_mod, "get_service_role_client", return_value=fake_client),
        patch.object(recovery_mod, "get_service_role_client", return_value=fake_client),
    ):
        config = uvicorn.Config(
            app,
            host="127.0.0.1",
            port=port,
            workers=1,
            log_level="warning",
            access_log=False,
        )
        server = uvicorn.Server(config)
        server.run()


def _find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _wait_for_server(
    base_url: str,
    proc: multiprocessing.Process,
    timeout_s: float = 20.0,
) -> None:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        if not proc.is_alive():
            raise RuntimeError(
                f"Controlled Uvicorn process exited early with code {proc.exitcode}"
            )
        res = _http_request(base_url, "GET", "/health", timeout=2.0)
        if res.status == 200:
            return
        time.sleep(0.1)
    raise RuntimeError(f"Controlled Uvicorn server failed to start on {base_url}")


def _set_controlled_delays(base_url: str, *, auth_ms: float, db_ms: float) -> None:
    payload = json.dumps({"auth_ms": auth_ms, "db_ms": db_ms}).encode("utf-8")
    res = _http_request(
        base_url,
        "POST",
        "/__perf/config",
        headers={"Content-Type": "application/json"},
        body=payload,
    )
    if res.status != 200:
        raise RuntimeError(f"Failed to configure controlled delays: {res}")


def run_controlled_benchmarks(
    *,
    samples: int,
    delay_ms: float,
    concurrency: int,
    stagger_ms: float,
) -> dict[str, Any]:
    port = _find_free_port()
    base_url = f"http://127.0.0.1:{port}"
    ctx = multiprocessing.get_context("spawn")
    proc = ctx.Process(target=_run_controlled_server, args=(port, delay_ms), daemon=True)
    proc.start()

    try:
        _wait_for_server(base_url, proc)

        valid_headers = {"Authorization": "Bearer valid-controlled-token"}
        invalid_headers = {"Authorization": "Bearer invalid-token"}

        report: dict[str, Any] = {
            "mode": "controlled",
            "timestamp_utc": datetime.now(UTC).isoformat(),
            "base_url": base_url,
            "uvicorn_workers": 1,
            "simulated_blocking_delay_ms": delay_ms,
            "concurrency": concurrency,
            "rounds_per_scenario": samples,
            "scenarios": {},
        }

        _set_controlled_delays(base_url, auth_ms=0.0, db_ms=0.0)
        report["scenarios"]["idle_health"] = {
            "endpoint": "GET /health",
            **measure_sequential(base_url, "GET", "/health", samples=50),
        }

        # P0-01 isolated: auth sleeps delay_ms, downstream users query sleeps 0ms
        _set_controlled_delays(base_url, auth_ms=delay_ms, db_ms=0.0)
        report["scenarios"]["p0_01_auth_valid_single"] = {
            "endpoint": "GET /api/users/me (simulated sync auth delay)",
            **measure_sequential(
                base_url,
                "GET",
                "/api/users/me",
                samples=samples,
                warmup=2,
                headers=valid_headers,
                expected_statuses=(200,),
            ),
        }
        report["scenarios"]["p0_01_auth_valid_concurrent_plus_health"] = {
            "endpoint": f"{concurrency}x GET /api/users/me (valid auth delay) + GET /health",
            **measure_concurrent_with_health(
                base_url,
                "GET",
                "/api/users/me",
                rounds=samples,
                concurrency=concurrency,
                stagger_ms=stagger_ms,
                headers_factory=lambda _r, _i: dict(valid_headers),
                expected_statuses=(200,),
            ),
        }
        report["scenarios"]["p0_01_auth_invalid_concurrent_plus_health"] = {
            "endpoint": f"{concurrency}x GET /api/users/me (invalid auth delay -> 401) + GET /health",
            **measure_concurrent_with_health(
                base_url,
                "GET",
                "/api/users/me",
                rounds=samples,
                concurrency=concurrency,
                stagger_ms=stagger_ms,
                headers_factory=lambda _r, _i: dict(invalid_headers),
                expected_statuses=(401,),
            ),
        }

        # P0-02 isolated: auth sleeps 0ms, downstream DB/RPC sleeps delay_ms
        _set_controlled_delays(base_url, auth_ms=0.0, db_ms=delay_ms)

        report["scenarios"]["control_offloaded_def_workspace_list"] = {
            "endpoint": f"{concurrency}x GET /api/sessions/workspace-list?view=round (def route control) + GET /health",
            **measure_concurrent_with_health(
                base_url,
                "GET",
                "/api/sessions/workspace-list?view=round",
                rounds=samples,
                concurrency=concurrency,
                stagger_ms=stagger_ms,
                headers_factory=lambda _r, _i: dict(valid_headers),
                expected_statuses=(200,),
            ),
        }

        report["scenarios"]["p0_02a_get_session_detail"] = {
            "endpoint": f"{concurrency}x GET /api/sessions/{{id}} + GET /health",
            **measure_concurrent_with_health(
                base_url,
                "GET",
                f"/api/sessions/{CONTROLLED_SESSION_ID}",
                rounds=samples,
                concurrency=concurrency,
                stagger_ms=stagger_ms,
                headers_factory=lambda _r, _i: dict(valid_headers),
                expected_statuses=(200,),
            ),
        }

        report["scenarios"]["p0_02b_source_artifacts_status"] = {
            "endpoint": f"{concurrency}x GET /api/sessions/{{id}}/source-artifacts + GET /health",
            **measure_concurrent_with_health(
                base_url,
                "GET",
                f"/api/sessions/{CONTROLLED_SESSION_ID}/source-artifacts",
                rounds=samples,
                concurrency=concurrency,
                stagger_ms=stagger_ms,
                headers_factory=lambda _r, _i: dict(valid_headers),
                expected_statuses=(200,),
            ),
        }

        report["scenarios"]["p0_02c_review_accept"] = {
            "endpoint": f"{concurrency}x POST /api/sessions/{{id}}/questions/{{qid}}/accept + GET /health",
            **measure_concurrent_with_health(
                base_url,
                "POST",
                f"/api/sessions/{CONTROLLED_SESSION_ID}/questions/{CONTROLLED_QUESTION_ID}/accept",
                rounds=samples,
                concurrency=concurrency,
                stagger_ms=stagger_ms,
                headers_factory=lambda _r, _i: {
                    **valid_headers,
                    "Idempotency-Key": str(uuid4()),
                },
                expected_statuses=(200,),
            ),
        }

        report["scenarios"]["p0_02c_finalize_preview"] = {
            "endpoint": f"{concurrency}x GET /api/sessions/{{id}}/finalize/preview + GET /health",
            **measure_concurrent_with_health(
                base_url,
                "GET",
                f"/api/sessions/{CONTROLLED_SESSION_ID}/finalize/preview",
                rounds=samples,
                concurrency=concurrency,
                stagger_ms=stagger_ms,
                headers_factory=lambda _r, _i: dict(valid_headers),
                expected_statuses=(200,),
            ),
        }

        report["scenarios"]["p0_02d_users_me"] = {
            "endpoint": f"{concurrency}x GET /api/users/me (DB query blocking) + GET /health",
            **measure_concurrent_with_health(
                base_url,
                "GET",
                "/api/users/me",
                rounds=samples,
                concurrency=concurrency,
                stagger_ms=stagger_ms,
                headers_factory=lambda _r, _i: dict(valid_headers),
                expected_statuses=(200,),
            ),
        }

        return report
    finally:
        proc.terminate()
        proc.join(timeout=5)
        if proc.is_alive():
            proc.kill()


def check_nonblocking_sla(report: dict[str, Any], threshold_ms: float = 50.0) -> list[str]:
    """Return failing scenario names where concurrent /health P95 >= threshold_ms."""
    failures: list[str] = []
    for name, data in report.get("scenarios", {}).items():
        if name.startswith("control_"):
            continue
        health = data.get("health_during_load")
        if not health:
            continue
        p95 = health.get("p95_ms")
        if p95 is not None and p95 >= threshold_ms:
            failures.append(f"{name}: health P95={p95}ms >= {threshold_ms}ms")
    return failures


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="P0 backend performance benchmark runner")
    subparsers = parser.add_subparsers(dest="mode", required=True)

    live = subparsers.add_parser("live", help="Benchmark a running backend without mutating data")
    live.add_argument("--base-url", default="http://127.0.0.1:8000")
    live.add_argument("--health-samples", type=int, default=50)
    live.add_argument("--samples", type=int, default=30)
    live.add_argument("--concurrency", type=int, default=3)
    live.add_argument("--stagger-ms", type=float, default=15.0)
    live.add_argument("--token-env", default="PERF_AUTH_TOKEN")
    live.add_argument("--out-json", default="")

    ctrl = subparsers.add_parser(
        "controlled",
        help="Run single-worker Uvicorn with deterministic simulated blocking I/O",
    )
    ctrl.add_argument("--samples", type=int, default=30)
    ctrl.add_argument("--delay-ms", type=float, default=200.0)
    ctrl.add_argument("--concurrency", type=int, default=3)
    ctrl.add_argument("--stagger-ms", type=float, default=15.0)
    ctrl.add_argument("--out-json", default="")
    ctrl.add_argument(
        "--assert-nonblocking",
        action="store_true",
        help="Exit non-zero if any P0 endpoint degrades concurrent /health P95 >= 50ms",
    )
    ctrl.add_argument("--health-threshold-ms", type=float, default=50.0)
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    if args.mode == "live":
        report = run_live_benchmarks(
            base_url=args.base_url.rstrip("/"),
            health_samples=args.health_samples,
            samples=args.samples,
            concurrency=args.concurrency,
            stagger_ms=args.stagger_ms,
            token_env=args.token_env,
        )
        violations: list[str] = []
    else:
        report = run_controlled_benchmarks(
            samples=args.samples,
            delay_ms=args.delay_ms,
            concurrency=args.concurrency,
            stagger_ms=args.stagger_ms,
        )
        violations = (
            check_nonblocking_sla(report, threshold_ms=args.health_threshold_ms)
            if args.assert_nonblocking
            else []
        )
        report["nonblocking_sla_threshold_ms"] = args.health_threshold_ms
        report["nonblocking_sla_violations"] = violations

    encoded = json.dumps(report, indent=2, ensure_ascii=False)
    if args.out_json:
        out_path = Path(args.out_json)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(encoded + "\n", encoding="utf-8")

    print(encoded)
    if violations:
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
