"""Bounded, strict parsing with the existing LaTeX/Markdown cleanup heuristic."""

from typing import TypeVar

from pydantic import BaseModel, ValidationError

from app.services.ai.schema_repair import decode_model_json
from app.services.blueprint.common import ToolError

T = TypeVar("T", bound=BaseModel)


def parse_model_output(text: str, model: type[T]) -> T:
    data = decode_model_json(text)
    try:
        return model.model_validate(data)
    except ValidationError as exc:
        details = [
            {"rule": error["type"], "pointer": "/".join(str(p) for p in error["loc"])}
            for error in exc.errors(include_input=False, include_context=False)[:24]
        ]
        raise ToolError("AI_SCHEMA_INVALID", "Output không thỏa contract.", details) from None
