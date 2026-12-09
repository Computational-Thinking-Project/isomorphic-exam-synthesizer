"""Ownership checks must remain enforced while unrelated requests can run."""

import time
from unittest.mock import patch

from fastapi import HTTPException

from app.api.dependencies import get_current_user, get_user_db
from app.main import app
from app.models.schemas import CurrentUser
from tests.api.test_p0_perf_baseline import measure_concurrent_health_probe


def test_session_detail_offloads_ownership_and_preserves_denial():
    def deny(*args, **kwargs):
        time.sleep(0.08)
        raise HTTPException(403, "Access denied")

    saved = app.dependency_overrides.copy()
    app.dependency_overrides[get_current_user] = lambda: CurrentUser(
        id="owner", email="owner@example.test", access_token="fixture"
    )
    app.dependency_overrides[get_user_db] = lambda: object()
    try:
        with patch("app.api.routes.sessions.assert_ownership", side_effect=deny):
            report = measure_concurrent_health_probe(
                app, lambda _: ("GET", "/api/sessions/other-session", None, None),
                rounds=2, stagger_s=0.015,
            )
        assert report.worker_statuses == [403] * 6
        assert report.health_statuses == [200] * 2
        assert report.health_p95_ms < 50
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(saved)
