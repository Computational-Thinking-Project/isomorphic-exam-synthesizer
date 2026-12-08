"""Source RPC and legacy storage operations run outside the event loop."""

import threading
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest

from app.services.blueprint.producer import SourceArtifactRepository
from app.services.parser.file_security import upload_exam_file_to_storage


@pytest.mark.asyncio
async def test_source_rpc_offloads_builder_and_execute():
    loop_thread = threading.get_ident()
    db = MagicMock()

    def rpc(name, parameters):
        assert threading.get_ident() != loop_thread
        assert name == "fixture_rpc"
        assert parameters == {"value": [1]}
        return SimpleNamespace(execute=lambda: SimpleNamespace(data={"ok": True}))

    db.rpc.side_effect = rpc
    assert await SourceArtifactRepository(db)._call("fixture_rpc", {"value": [1]}) == {"ok": True}


@pytest.mark.asyncio
async def test_legacy_storage_offload_keeps_bucket_fallback_order():
    loop_thread = threading.get_ident()
    db = MagicMock()
    buckets = []

    def bucket(name):
        assert threading.get_ident() != loop_thread
        buckets.append(name)

        def upload(**kwargs):
            assert kwargs["file"] == b"valid source"
            if len(buckets) == 1:
                raise RuntimeError("bucket not found 404")

        return SimpleNamespace(upload=upload)

    db.storage.from_.side_effect = bucket
    path = await upload_exam_file_to_storage(db, "session", "source.md", b"valid source")
    assert path.startswith("session/")
    assert buckets == ["exam-sources", "exam-raw-files"]
