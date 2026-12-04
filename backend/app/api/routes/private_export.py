"""Accepted Q10 routes. Runtime remains opt-in until the OPS handoff."""

import asyncio
import json
from typing import Any, Literal

from fastapi import APIRouter, Depends, Request, Response
from fastapi.responses import JSONResponse
from supabase import Client

from app.api.dependencies import get_current_user, get_user_db
from app.models.schemas import CurrentUser, ReviewDomainException
from app.services.exporter.print_layout import (
    ExportConfig,
    ExportConfigError,
    parse_export_config,
)
from app.services.exporter.private_models import DownloadGrant, ExportFailure, ExportResult
from app.services.exporter.private_runtime import ExportOperation, run_private_export

router = APIRouter()
NO_STORE = {"Cache-Control": "no-store"}


async def _handle(
    operation: ExportOperation,
    request: Request,
    session_id: str,
    user: CurrentUser,
    db: Client,
    *,
    packaging_key: str | None = None,
) -> JSONResponse:
    config: ExportConfig | None = None
    raw_body = await request.body()
    if raw_body.strip():
        try:
            payload = json.loads(raw_body)
        except Exception:
            return JSONResponse({"error_code": "ERR_EXPORT_CONFIG_INVALID"}, 422, headers=NO_STORE)
        if not isinstance(payload, dict):
            return JSONResponse({"error_code": "ERR_EXPORT_CONFIG_INVALID"}, 422, headers=NO_STORE)
        if {"owner_id", "revision"} & payload.keys():
            return JSONResponse(
                {"error_code": "ERR_EXPORT_REQUEST_BODY_NOT_ALLOWED"}, 400, headers=NO_STORE
            )
        if operation == "export":
            if "config" in payload and payload.keys() != {"config"}:
                return JSONResponse({"error_code": "ERR_EXPORT_CONFIG_INVALID"}, 422, headers=NO_STORE)
            raw_cfg = payload.get("config") if "config" in payload else payload
            try:
                config = parse_export_config(raw_cfg)
            except ExportConfigError as exc:
                return JSONResponse({"error_code": exc.code}, 422, headers=NO_STORE)
        elif operation == "download":
            if payload.keys() - {"packaging_key"}:
                return JSONResponse(
                    {"error_code": "ERR_EXPORT_REQUEST_BODY_NOT_ALLOWED"}, 400, headers=NO_STORE
                )
            raw_key = payload.get("packaging_key")
            if raw_key is not None:
                if not isinstance(raw_key, str):
                    return JSONResponse(
                        {"error_code": "ERR_EXPORT_CONFIG_INVALID"}, 422, headers=NO_STORE
                    )
                packaging_key = raw_key
        else:
            return JSONResponse(
                {"error_code": "ERR_EXPORT_REQUEST_BODY_NOT_ALLOWED"}, 400, headers=NO_STORE
            )
    try:
        result = await asyncio.to_thread(
            run_private_export,
            operation,
            session_id,
            user.id,
            db,
            config=config,
            packaging_key=packaging_key,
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
            if result.packaging_key:
                content["packaging_key"] = result.packaging_key
            if operation == "export":
                if result.state not in {"pending", "ready"}:
                    raise ExportFailure("ERR_EXPORT_METADATA_INVALID")
                status_code = 202 if result.state == "pending" else 200
                if config is not None:
                    content["identity_kind"] = "configured"
                    content["effective_config"] = config.model_dump(mode="json")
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
    return await _handle("status", request, session_id, user, db, packaging_key=packaging_key)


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
        files = await asyncio.to_thread(
            run_private_export, "files", session_id, user.id, db, packaging_key=packaging_key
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
