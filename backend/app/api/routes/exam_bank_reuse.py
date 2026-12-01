"""Bank reuse endpoint (EXT-02 Step 7): ``POST /api/exam-bank/{bank_item_id}/reuse``.

Request and responses follow the reuse examples in ``docs/tasks/fixtures/I-EXT-03.json``.
The RPC owns ownership, approval, capacity and idempotency; this route only maps the call.
"""

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, model_validator
from supabase import Client

from app.api.dependencies import get_current_user, get_user_db
from app.core.rate_limit import crud_rate_limit
from app.models.generation_config import GenerationMode
from app.models.schemas import CurrentUser
from app.services.generation.reuse_repository import (
    ReuseError,
    ReuseRequest,
    ReuseResult,
    reuse_source,
)

router = APIRouter()


class BankReuseBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_type: Literal["original", "version"]
    source_version_id: UUID | None = None
    generation_mode: GenerationMode

    @model_validator(mode="after")
    def _version_id_matches_type(self) -> "BankReuseBody":
        if (self.source_type == "version") != (self.source_version_id is not None):
            raise ValueError("source_version_id is required exactly for source_type 'version'")
        return self


@router.post(
    "/{bank_item_id}/reuse",
    response_model=ReuseResult,
    status_code=201,
    summary="Create a draft session from an approved round of an owned bank item",
)
@crud_rate_limit
def reuse_bank_item(
    bank_item_id: UUID,
    payload: BankReuseBody,
    request: Request,
    response: Response,
    idempotency_key: str = Header(..., alias="Idempotency-Key", min_length=1, max_length=200),
    current_user: CurrentUser = Depends(get_current_user),
    db: Client = Depends(get_user_db),
) -> ReuseResult:
    try:
        result = reuse_source(
            db,
            ReuseRequest(
                bank_item_id=bank_item_id,
                source_type=payload.source_type,
                source_version_id=payload.source_version_id,
                generation_mode=payload.generation_mode,
                idempotency_key=idempotency_key,
            ),
        )
    except ReuseError as exc:
        raise HTTPException(
            status_code=exc.status_code, detail={"code": exc.code, "message": exc.message}
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail={"code": "ERR_REUSE_STORAGE_FAILURE", "message": "Reuse could not be processed."},
        ) from exc
    # A replay of the same key returns the stored session with 200 instead of 201.
    response.status_code = 200 if result.replayed else 201
    return result
