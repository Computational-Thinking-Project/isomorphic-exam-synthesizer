"""Slow user settings/statistics must not stall unrelated health requests."""

import time
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest

from app.api.dependencies import get_current_user, get_user_db
from app.main import app
from app.models.schemas import CurrentUser
from tests.api.test_p0_perf_baseline import measure_concurrent_health_probe


@pytest.mark.parametrize("path", ["/me", "/me/statistics", "/me/settings"])
def test_user_reads_do_not_block_health(path):
    db = MagicMock()

    def execute():
        time.sleep(0.08)
        return SimpleNamespace(data=[])

    db.rpc.return_value.execute.side_effect = execute
    db.table.return_value.select.return_value.eq.return_value.execute.side_effect = execute
    db.table.return_value.select.return_value.eq.return_value.limit.return_value.execute.side_effect = execute
    saved = app.dependency_overrides.copy()
    app.dependency_overrides[get_current_user] = lambda: CurrentUser(
        id="owner", email="owner@example.test", access_token="fixture"
    )
    app.dependency_overrides[get_user_db] = lambda: db
    app.state.limiter._storage.reset()
    try:
        report = measure_concurrent_health_probe(
            app, lambda _: ("GET", f"/api/users{path}", None, None),
            rounds=2, stagger_s=0.015,
        )
        assert report.worker_statuses == [200] * 6
        assert report.health_p95_ms < 50
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(saved)
