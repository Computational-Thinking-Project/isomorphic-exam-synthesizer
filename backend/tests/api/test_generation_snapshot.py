import asyncio
from datetime import datetime, timezone
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.dependencies import get_current_user, get_user_db
from app.api.routes.generation_snapshot import create_generation_snapshot_router
from app.models.generation_events import GenerationEventData
from app.models.schemas import CurrentUser
from app.services.generation.events import GenerationEventBroker


class SnapshotDB:
    def __init__(self, session_id, snapshot_id, next_status, unstable_reads=3):
        self.session_id = session_id
        self.snapshot_id = snapshot_id
        self.calls = []
        self.status = "generating" if next_status == "generated" else "partial_generated"
        self.updated_at = "2026-11-10T09:00:00+00:00"
        self.next_status = next_status
        self.unstable_reads = unstable_reads

    def rpc(self, name, params):
        self.calls.append((name, params))
        assert name == "load_generation_completed_results"
        result = {
            "session_id": str(self.session_id),
            "snapshot_id": str(self.snapshot_id),
            "context": {"n_versions": 2, "confirmed_sources": [{"question_no": 1}]},
            "completed": [{
                "version_index": 1, "question_no": 1, "is_success": True,
                "result_kind": "CONFIRMED_SOURCE_FALLBACK",
            }],
            "failures": [{"version_index": 2, "question_no": 1, "is_success": False}],
            "fallback_receipts": [{"version_index": 2, "question_no": 1}],
            "generation_error_code": "ERR_GENERATION_INCOMPLETE",
        }

        def execute():
            if self.next_status is not None and len(self.calls) <= self.unstable_reads:
                self.status = self.next_status
                self.updated_at = f"2026-11-10T09:00:0{len(self.calls)}+00:00"
            return SimpleNamespace(data=result)

        return SimpleNamespace(execute=execute)

    def table(self, name):
        assert name == "exam_sessions"
        return self

    def select(self, *args):
        return self

    def eq(self, *args):
        return self

    def limit(self, *args):
        return self

    def execute(self):
        return SimpleNamespace(
            data=[
                {
                    "id": str(self.session_id),
                    "status": self.status,
                    "updated_at": self.updated_at,
                }
            ]
        )


@pytest.mark.parametrize(
    ("next_status", "unstable_reads", "expect_status"),
    [
        (None, 0, 200),
        ("generated", 1, 200),
        ("partial_generated", 1, 200),
        ("generated", 3, 409),
        ("partial_generated", 3, 409),
    ],
    ids=[
        "stable",
        "transient-finish-during-read-recovers",
        "transient-same-status-new-revision-recovers",
        "persistent-finish-during-read-409",
        "persistent-same-status-new-revision-409",
    ],
)
def test_snapshot_retries_transient_revision_drift_and_rejects_persistent_conflict(
    monkeypatch, next_status, unstable_reads, expect_status
):
    session_id, user_id, snapshot_id = uuid4(), uuid4(), uuid4()
    db = SnapshotDB(session_id, snapshot_id, next_status, unstable_reads=unstable_reads)
    broker = GenerationEventBroker()
    asyncio.run(
        broker.publish(
            session_id,
            "progress",
            GenerationEventData(
                timestamp=datetime.now(timezone.utc),
                status="generating",
                percent_complete=0,
            ),
        )
    )
    app = FastAPI()
    app.include_router(create_generation_snapshot_router(broker), prefix="/api/sessions")
    app.dependency_overrides[get_current_user] = lambda: CurrentUser(
        id=str(user_id), email="fixture@example.test", access_token="fixture"
    )
    app.dependency_overrides[get_user_db] = lambda: db
    monkeypatch.setattr("app.api.routes.generation_snapshot.assert_ownership", lambda *a, **k: None)
    with TestClient(app) as client:
        response = client.get(f"/api/sessions/{session_id}/generation-snapshot")
    expected_calls = 1 if next_status is None else (2 if unstable_reads == 1 else 3)
    assert len(db.calls) == expected_calls
    if expect_status == 409:
        assert response.status_code == 409
        assert response.json()["detail"]["code"] == "ERR_CONFIG_CONFLICT"
        return
    assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
    data = response.json()
    assert data["session_status"] == ("generated" if next_status == "generated" else "partial_generated")
    assert data["generation_error_code"] == "ERR_GENERATION_INCOMPLETE"
    assert data["progress"]["completed_count"] == 1
    assert data["progress"]["total_count"] == 2
    assert data["progress"]["percent_complete"] == 50
    assert data["question_statuses"]["1-1"]["status"] == "done"
    assert data["question_statuses"]["2-1"]["status"] == "failed"
    assert data["stream_epoch"] == broker.epoch
    assert data["resume_after_event_id"] == 1
