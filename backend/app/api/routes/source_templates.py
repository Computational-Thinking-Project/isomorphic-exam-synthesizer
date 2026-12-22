"""Blank source file for the exam structure a teacher chose."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response

from app.api.dependencies import get_current_user
from app.core.config import settings
from app.models.question_type import PART_CAPACITY, QuestionType
from app.models.schemas import ReviewDomainException
from app.services.parser.source_template import TemplateFormat, render_source_template
from app.services.parser.validator import count_error

router = APIRouter(dependencies=[Depends(get_current_user)])
_MEDIA: dict[TemplateFormat, str] = {
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "tex": "application/x-tex; charset=utf-8",
    "md": "text/markdown; charset=utf-8",
}


# A plain function: building the Word file is blocking work.
@router.get("/{fmt}")
def get_source_template(
    fmt: TemplateFormat,
    single_choice: Annotated[int, Query(ge=0, le=PART_CAPACITY["single_choice"])] = 12,
    true_false: Annotated[int, Query(ge=0, le=PART_CAPACITY["true_false"])] = 4,
    short_answer: Annotated[int, Query(ge=0, le=PART_CAPACITY["short_answer"])] = 6,
) -> Response:
    if not settings.QUESTION_TYPES_ENABLED:
        raise ReviewDomainException(404, "ERR_SOURCE_TEMPLATE_UNAVAILABLE", "Tính năng chưa được bật")
    counts: dict[QuestionType, int] = {
        "single_choice": single_choice, "true_false": true_false, "short_answer": short_answer,
    }
    kinds = [kind for kind, count in counts.items() for _ in range(count)]
    if message := (count_error(kinds) if kinds else "Đề cần ít nhất một câu."):
        raise ReviewDomainException(422, "ERR_SOURCE_STRUCTURE_INVALID", message)
    name = f"de-mau-{single_choice}-{true_false}-{short_answer}.{fmt}"
    return Response(
        render_source_template(counts, fmt), media_type=_MEDIA[fmt],
        headers={"Content-Disposition": f'attachment; filename="{name}"', "Cache-Control": "no-store"},
    )
