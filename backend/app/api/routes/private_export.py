"""Accepted Q10 routes. Runtime remains opt-in until the OPS handoff."""

import asyncio
import json
from typing import Any, Literal

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse
from supabase import Client

from app.api.dependencies import get_current_user, get_user_db
from app.models.schemas import CurrentUser, ReviewDomainException
from app.services.exporter.answer_key import parse_target
from app.services.exporter.export_identity import (
    MAX_BODY_BYTES,
    parse_download_body,
    parse_export_body,
    parse_packaging_key,
)
from app.services.exporter.print_layout import DEFAULT_EXPORT_CONFIG, ExportConfig
from app.services.exporter.private_models import DownloadGrant, ExportFailure, ExportResult
from app.services.exporter.private_runtime import (
    ExportOperation,
    configured_export_enabled,
    run_answer_key,
    run_private_export,
)

router = APIRouter()
NO_STORE = {"Cache-Control": "no-store"}


async def _bounded_body(request: Request) -> bytes:
    """Read at most MAX_BODY_BYTES; anything longer is rejected, never buffered."""
    raw = b""
    async for chunk in request.stream():
        raw += chunk
        if len(raw) > MAX_BODY_BYTES:
            raise ExportFailure("ERR_EXPORT_REQUEST_BODY_NOT_ALLOWED", 400)
    return raw


def _identity_fields(result: ExportResult) -> dict[str, Any]:
    identity = result.identity
    if identity is None:
        raise ExportFailure("ERR_EXPORT_METADATA_INVALID")
    if identity.identity_kind == "legacy_default":
        effective_config: dict[str, Any] | None = None
    elif identity.effective_config is not None:
        effective_config = json.loads(identity.effective_config)
    else:
        effective_config = json.loads(DEFAULT_EXPORT_CONFIG.canonical_json())
    return {
        "packaging_key": identity.packaging_key,
        "identity_kind": identity.identity_kind,
        "effective_config": effective_config,
    }


async def _handle(
    operation: ExportOperation,
    request: Request,
    session_id: str,
    user: CurrentUser,
    db: Client,
    packaging_key: str | None = None,
) -> JSONResponse:
    try:
        g5 = configured_export_enabled()
        config: ExportConfig | None = None
        if not g5:
            # Reject client content/owner/revision without buffering an unbounded body.
            async for chunk in request.stream():
                if chunk:
                    raise ExportFailure("ERR_EXPORT_REQUEST_BODY_NOT_ALLOWED", 400)
            if packaging_key is not None:
                raise ExportFailure("ERR_EXPORT_PACKAGE_NOT_FOUND", 404)
        elif operation == "export":
            config = parse_export_body(await _bounded_body(request))
        elif operation == "download":
            packaging_key = parse_download_body(await _bounded_body(request))
        else:
            if await _bounded_body(request):
                raise ExportFailure("ERR_EXPORT_REQUEST_BODY_NOT_ALLOWED", 400)
            if packaging_key is not None:
                packaging_key = parse_packaging_key(packaging_key)
        extra: dict[str, Any] = {}
        if config is not None:
            extra["config"] = config
        if packaging_key is not None:
            extra["packaging_key"] = packaging_key
        result = await asyncio.to_thread(
            run_private_export, operation, session_id, user.id, db, **extra
        )
        content: dict[str, Any]
        status_code = 200
        if isinstance(result, DownloadGrant) and operation == "download":
            content = {
                "url": result.url,
                "expires_at": result.expires_at,
                "expires_in": result.expires_in,
                "filename": result.filename,
            }
        elif isinstance(result, ExportResult) and operation != "download":
            content = {"state": "preparing" if result.state == "pending" else result.state}
            if g5:
                content.update(_identity_fields(result))
            if operation == "export":
                if result.state not in {"pending", "ready"}:
                    raise ExportFailure("ERR_EXPORT_METADATA_INVALID")
                status_code = 202 if result.state == "pending" else 200
            if result.state == "ready":
                if result.artifact is None:
                    raise ExportFailure("ERR_EXPORT_METADATA_INVALID")
                content.update(
                    filename=result.artifact.filename,
                    sha256=result.artifact.sha256,
                    size_bytes=result.artifact.size_bytes,
                )
            elif result.state == "failed":
                content["error_code"] = result.error_code
        else:
            raise ExportFailure("ERR_EXPORT_METADATA_INVALID")
        return JSONResponse(content, status_code, headers=NO_STORE)
    except ReviewDomainException as exc:
        return JSONResponse(
            {"error_code": exc.error_code, "detail": exc.detail}, exc.status_code, headers=NO_STORE
        )
    except ExportFailure as exc:
        return JSONResponse({"error_code": exc.code}, exc.http_status, headers=NO_STORE)
    except Exception:
        return JSONResponse({"error_code": "ERR_EXPORT_UNAVAILABLE"}, 503, headers=NO_STORE)


@router.post("/{session_id}/export")
async def export_endpoint(
    session_id: str,
    request: Request,
    user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
) -> JSONResponse:
    return await _handle("export", request, session_id, user, db)


@router.get("/{session_id}/export")
async def export_status_endpoint(
    session_id: str,
    request: Request,
    packaging_key: str | None = None,
    user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
) -> JSONResponse:
    return await _handle("status", request, session_id, user, db, packaging_key)


@router.post("/{session_id}/export/download-url")
async def export_download_endpoint(
    session_id: str,
    request: Request,
    user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
) -> JSONResponse:
    return await _handle("download", request, session_id, user, db)


@router.get("/{session_id}/export/files")
async def export_files_endpoint(
    session_id: str,
    format: Literal["pdf", "tex", "md"],
    filename: str | None = None,
    packaging_key: str | None = None,
    user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
) -> Response:
    try:
        extra: dict[str, Any] = {}
        if packaging_key is not None:
            if not configured_export_enabled():
                raise ExportFailure("ERR_EXPORT_PACKAGE_NOT_FOUND", 404)
            extra["packaging_key"] = parse_packaging_key(packaging_key)
        files = await asyncio.to_thread(
            run_private_export, "files", session_id, user.id, db, **extra
        )
        if not isinstance(files, dict):
            raise ExportFailure("ERR_EXPORT_METADATA_INVALID")
        selected = {name: data for name, data in files.items() if name.endswith("." + format)}
        if filename is None:
            return JSONResponse(
                {"files": [{"filename": name, "size_bytes": len(data)} for name, data in sorted(selected.items())]},
                headers=NO_STORE,
            )
        if filename not in selected:
            raise ExportFailure("ERR_EXPORT_FILE_NOT_FOUND", 404)
        media = {"pdf": "application/pdf", "tex": "application/x-tex", "md": "text/markdown"}
        return Response(
            selected[filename], media_type=media[format],
            headers={**NO_STORE, "Content-Disposition": f'attachment; filename="{filename}"'},
        )
    except ReviewDomainException as exc:
        return JSONResponse({"error_code": exc.error_code}, exc.status_code, headers=NO_STORE)
    except ExportFailure as exc:
        return JSONResponse({"error_code": exc.code}, exc.http_status, headers=NO_STORE)
    except Exception:
        return JSONResponse({"error_code": "ERR_EXPORT_UNAVAILABLE"}, 503, headers=NO_STORE)


@router.get("/{session_id}/answer-key")
async def answer_key_endpoint(
    session_id: str,
    target: str = "original",
    version_id: str | None = None,
    format: str = "json",
    user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
) -> Response:
    """EXT-03 separate answer key as JSON or a UTF-8 BOM CSV. Never cached."""
    try:
        if format not in {"json", "csv"}:
            raise ExportFailure("ERR_EXPORT_ANSWER_KEY_TARGET_INVALID", 422)
        parsed, vid = parse_target(target, version_id)
        key = await asyncio.to_thread(run_answer_key, session_id, user.id, db, parsed, vid)
        if format == "json":
            return JSONResponse(key.as_json(), headers=NO_STORE)
        return Response(
            key.as_csv(),
            media_type="text/csv; charset=utf-8",
            headers={**NO_STORE, "Content-Disposition": f'attachment; filename="{key.filename()}"'},
        )
    except ReviewDomainException as exc:
        return JSONResponse({"error_code": exc.error_code}, exc.status_code, headers=NO_STORE)
    except ExportFailure as exc:
        return JSONResponse({"error_code": exc.code}, exc.http_status, headers=NO_STORE)
    except Exception:
        return JSONResponse({"error_code": "ERR_EXPORT_UNAVAILABLE"}, 503, headers=NO_STORE)
