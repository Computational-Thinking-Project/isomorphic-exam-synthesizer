"""Auth SDK work must leave the event loop without sharing request state."""

import asyncio
import threading
from types import SimpleNamespace

import pytest

from app.api import dependencies


@pytest.mark.asyncio
async def test_auth_and_rls_clients_are_offloaded_and_isolated(monkeypatch):
    loop_thread = threading.get_ident()
    started = threading.Event()
    release = threading.Event()
    clients = []

    def make_auth_client():
        assert threading.get_ident() != loop_thread

        def get_user(token):
            assert threading.get_ident() != loop_thread
            started.set()
            assert release.wait(3)
            return SimpleNamespace(user=SimpleNamespace(
                id=token, email=f"{token}@example.test", user_metadata={}
            ))

        client = SimpleNamespace(auth=SimpleNamespace(get_user=get_user))
        clients.append(client)
        return client

    def make_db(token):
        assert threading.get_ident() != loop_thread
        return SimpleNamespace(token=token)

    monkeypatch.setattr(dependencies, "get_supabase_client", make_auth_client)
    monkeypatch.setattr(dependencies, "get_authenticated_client", make_db)
    requests = [SimpleNamespace(state=SimpleNamespace()) for _ in range(2)]
    tasks = [asyncio.create_task(dependencies.get_current_user(req, f"Bearer {token}"))
             for req, token in zip(requests, ["alice", "bob"])]
    try:
        # The loop remains responsive while the synchronous SDK waits.
        async with asyncio.timeout(2):
            while not started.is_set():
                await asyncio.sleep(0.005)
    finally:
        release.set()
    users = await asyncio.gather(*tasks)
    databases = await asyncio.gather(*(dependencies.get_user_db(user) for user in users))
    assert [u.id for u in users] == ["alice", "bob"]
    assert [r.state.authenticated_user_id for r in requests] == ["alice", "bob"]
    assert [db.token for db in databases] == ["alice", "bob"]
    assert clients[0] is not clients[1]
    assert databases[0] is not databases[1]
