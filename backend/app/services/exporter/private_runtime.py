"""Privileged clients live/close inside the worker, including after cancellation.

No application automatic retry or background task. Timeouts bound individual IO,
not the total export runtime or the RPC900s lease.
"""

from typing import Literal

import httpx
from supabase import Client, ClientOptions, create_client

from app.core.config import settings

from .answer_key import AnswerKey, Target, build_answer_key
from .print_layout import ExportConfig
from .private_models import DownloadGrant, ExportFailure, ExportResult
from .private_repository import SupabaseExportLedger
from .private_service import PrivateExportService, user_snapshot_loader
from .private_storage import SupabasePrivateExportStore
from .snapshot_adapter import ExportSource, load_export_source

ExportOperation = Literal["export", "status", "download", "files"]


def configured_export_enabled() -> bool:
    return settings.EXT03_CONFIGURED_EXPORT_ENABLED


def run_private_export(
    operation: ExportOperation,
    session_id: str,
    owner_id: str,
    user_db: Client,
    *,
    config: ExportConfig | None = None,
    packaging_key: str | None = None,
) -> ExportResult | DownloadGrant | dict[str, bytes]:
    """Called via to_thread; a disconnected caller does not roll back the worker.

    ``config`` (export only) and ``packaging_key`` (the other operations) are the
    I-EXT-05 inputs; the service rejects them unless G5 is enabled.
    """
    rpc_timeout = settings.PRIVATE_EXPORT_RPC_TIMEOUT_SECONDS
    storage_timeout = settings.PRIVATE_EXPORT_STORAGE_TIMEOUT_SECONDS
    key = settings.SUPABASE_SERVICE_ROLE_KEY.get_secret_value()
    if (
        not settings.PRIVATE_EXPORT_ENABLED
        or rpc_timeout is None
        or storage_timeout is None
        or settings.PRIVATE_EXPORT_BUCKET != "exam-export-bundles"
        or not settings.SUPABASE_URL
        or not key
    ):
        # Another bucket would require changing RPC020's policy, not just env.
        raise ExportFailure("ERR_EXPORT_UNAVAILABLE")
    with (
        httpx.Client(timeout=rpc_timeout) as rpc_http,
        httpx.Client(timeout=storage_timeout) as storage_http,
    ):
        writer = create_client(
            settings.SUPABASE_URL,
            key,
            options=ClientOptions(
                httpx_client=rpc_http, auto_refresh_token=False, persist_session=False
            ),
        )
        storage = create_client(
            settings.SUPABASE_URL,
            key,
            options=ClientOptions(
                httpx_client=storage_http, auto_refresh_token=False, persist_session=False
            ),
        )
        source_loader = None
        if configured_export_enabled():

            def source_loader(sid: str, uid: str) -> ExportSource:
                return load_export_source(user_db, sid, uid, provenance_db=writer)

        service = PrivateExportService(
            user_snapshot_loader(
                user_db, provenance_db=writer, bank_enabled=settings.EXT04_REHEARSAL_ENABLED
            ),
            SupabaseExportLedger(writer),
            SupabasePrivateExportStore(storage, settings.PRIVATE_EXPORT_BUCKET),
            source_loader=source_loader,
        )
        if config is not None:
            return service.export(session_id, owner_id, config)
        if packaging_key is not None:
            return getattr(service, operation)(session_id, owner_id, packaging_key)
        return getattr(service, operation)(session_id, owner_id)


def run_answer_key(
    session_id: str,
    owner_id: str,
    user_db: Client,
    target: Target,
    version_id: str | None,
) -> AnswerKey:
    """Read-only answer key (G5 only). The privileged client is provenance-only, as in Export."""
    rpc_timeout = settings.PRIVATE_EXPORT_RPC_TIMEOUT_SECONDS
    key = settings.SUPABASE_SERVICE_ROLE_KEY.get_secret_value()
    if not configured_export_enabled() or rpc_timeout is None or not settings.SUPABASE_URL or not key:
        raise ExportFailure("ERR_EXPORT_UNAVAILABLE")
    with httpx.Client(timeout=rpc_timeout) as rpc_http:
        provenance = create_client(
            settings.SUPABASE_URL,
            key,
            options=ClientOptions(
                httpx_client=rpc_http, auto_refresh_token=False, persist_session=False
            ),
        )

        def source_loader(sid: str, uid: str) -> ExportSource:
            return load_export_source(user_db, sid, uid, provenance_db=provenance)

        return build_answer_key(source_loader, user_db, session_id, owner_id, target, version_id)
