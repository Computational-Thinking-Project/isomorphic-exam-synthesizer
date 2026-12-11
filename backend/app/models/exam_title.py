"""Shared exam title and management name normalization and validation."""

import unicodedata

MAX_EXAM_TITLE_LENGTH = 100
EXAM_TITLE_ERROR = "Tên bộ đề phải có từ 1 đến 100 ký tự."
CLONE_SUFFIX = " (Bản sao)"
CLONE_FALLBACK = "Đề mới (Bản sao)"


def normalize_exam_title(value: str) -> str:
    """Normalize an exam title with Unicode NFC and strip leading/trailing whitespace."""
    return unicodedata.normalize("NFC", value).strip()


def validate_exam_title(value: str) -> str:
    """Validate that a normalized exam title has 1..100 Unicode code points."""
    normalized = normalize_exam_title(value)
    if not normalized or len(normalized) > MAX_EXAM_TITLE_LENGTH:
        raise ValueError(EXAM_TITLE_ERROR)
    return normalized


def default_clone_title(source_title: str | None) -> str:
    """Build a default clone title ('<base> (Bản sao)') within MAX_EXAM_TITLE_LENGTH."""
    normalized = normalize_exam_title(source_title) if isinstance(source_title, str) else ""
    if not normalized:
        return CLONE_FALLBACK
    max_base = MAX_EXAM_TITLE_LENGTH - len(CLONE_SUFFIX)
    base = normalized[:max_base].rstrip()
    return f"{base}{CLONE_SUFFIX}" if base else CLONE_FALLBACK
