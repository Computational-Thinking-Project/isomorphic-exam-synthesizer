"""Owner-scoped exam bank endpoints."""

from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response
from supabase import Client

from app.api.dependencies import get_current_user, get_user_db
from app.models.exam_bank import BankFilters, BankItemPatch
from app.services.exam_bank import exam_bank_rpc, require_exam_bank_rehearsal

router = APIRouter(dependencies=[Depends(get_current_user), Depends(require_exam_bank_rehearsal)])


@router.get("")
def list_exam_bank(
    filters: Annotated[BankFilters, Query()],
    response: Response,
    db: Client = Depends(get_user_db),
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "private, no-store"
    return exam_bank_rpc(db, "ext04_bank_list", {"p_filters": filters.database_filters()})


@router.get("/{bank_item_id}")
def get_exam_bank_item(
    bank_item_id: UUID, response: Response, db: Client = Depends(get_user_db)
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "private, no-store"
    detail = exam_bank_rpc(db, "ext04_bank_detail", {"p_bank_item_id": str(bank_item_id)})
    rounds = exam_bank_rpc(db, "workspace_exam_list", {
        "p_view": "rounds", "p_bank": True, "p_sort": "created", "p_query": None,
        "p_statuses": None, "p_page": 1, "p_size": 100, "p_bank_id": str(bank_item_id),
    })
    return {**detail, "rounds": rounds["items"]}


@router.patch("/{bank_item_id}")
def patch_exam_bank_item(
    bank_item_id: UUID,
    payload: BankItemPatch,
    response: Response,
    db: Client = Depends(get_user_db),
) -> dict[str, Any]:
    response.headers["Cache-Control"] = "private, no-store"
    return exam_bank_rpc(
        db,
        "ext04_bank_patch",
        {
            "p_bank_item_id": str(bank_item_id),
            "p_patch": payload.model_dump(mode="json", exclude_unset=True),
        },
    )
