"""EXT-03 separate answer key (``GET /answer-key``): read-only, no ledger or Storage.

Keys come only from persisted rows read with the caller's RLS client: a version's
keys from the same approved source Export uses (I-EXT-02), the original exam's
keys from its confirmed ``source_questions``. Nothing is accepted from the client
except the target and a ``version_id`` to select.
"""

import csv
import io
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Literal
from uuid import UUID

from supabase import Client

from .private_models import ExportFailure
from .snapshot_adapter import ExportSource

Target = Literal["original", "version"]
KEYS = frozenset({"A", "B", "C", "D"})
CSV_HEADER = ("ma_de", "cau", "dap_an")


@dataclass(frozen=True)
class AnswerKey:
    session_id: str
    target: Target
    version_id: str | None
    public_version_code: str | None
    questions: tuple[tuple[int, str], ...]

    def as_json(self) -> dict[str, Any]:
        return {
            "session_id": self.session_id,
            "target": self.target,
            "version_id": self.version_id,
            "public_version_code": self.public_version_code,
            "questions": [{"question_no": no, "correct_key": key} for no, key in self.questions],
        }

    def filename(self) -> str:
        return f"dap-an_{self.public_version_code or 'de-goc'}.csv"

    def as_csv(self) -> bytes:
        out = io.StringIO()
        writer = csv.writer(out, lineterminator="\r\n")
        writer.writerow(CSV_HEADER)
        code = self.public_version_code or ""
        writer.writerows((code, no, key) for no, key in self.questions)
        return out.getvalue().encode("utf-8-sig")


def parse_target(target: str, version_id: str | None) -> tuple[Target, str | None]:
    """``version`` needs a UUID ``version_id``; ``original`` takes none."""
    if target == "original" and version_id is None:
        return "original", None
    if target == "version" and version_id is not None:
        try:
            return "version", str(UUID(version_id))
        except ValueError:
            raise ExportFailure("ERR_EXPORT_VERSION_NOT_FOUND", 404) from None
    raise ExportFailure("ERR_EXPORT_ANSWER_KEY_TARGET_INVALID", 422)


def version_answer_key(
    source: ExportSource, version_ids: Mapping[str, str], version_id: str
) -> AnswerKey:
    """Display order and keys of one approved version, selected by ``version_id``."""
    snapshot = source.snapshot
    by_id = {vid.lower(): code for code, vid in version_ids.items()}
    code = by_id.get(version_id)
    matches = [v for v in snapshot.versions if v.code == code]
    if code is None or len(matches) != 1:
        raise ExportFailure("ERR_EXPORT_VERSION_NOT_FOUND", 404)
    (version,) = matches
    return AnswerKey(
        str(snapshot.session_id),
        "version",
        version_id,
        version.code,
        tuple((q.question_no, q.correct_key) for q in version.questions),
    )


def original_answer_key(source: ExportSource, rows: Sequence[Mapping[str, Any]]) -> AnswerKey:
    """Canonical order and keys of the confirmed source exam.

    Fails closed when the source does not match the approved versions one to one or
    a key is missing: an incomplete original key is never served.
    """
    snapshot = source.snapshot
    count = len(snapshot.versions[0].questions)
    numbers = [row.get("question_no") for row in rows]
    if (
        len(rows) != count
        or any(type(no) is not int or no < 1 for no in numbers)
        or len(set(numbers)) != count
    ):
        raise ExportFailure("ERR_EXPORT_SNAPSHOT_INVALID", 409)
    questions = []
    for row in sorted(rows, key=lambda r: r["question_no"]):
        key = row.get("correct_key")
        if row.get("has_missing_answer") or key not in KEYS:
            raise ExportFailure("ERR_EXPORT_ANSWER_KEY_UNAVAILABLE", 409)
        questions.append((row["question_no"], key))
    return AnswerKey(str(snapshot.session_id), "original", None, None, tuple(questions))


def _rows(response: Any) -> list[dict[str, Any]]:
    data = getattr(response, "data", None)
    return data if isinstance(data, list) else []


def legacy_version_ids(db: Client, session_id: str) -> dict[str, str]:
    """MVP rounds have no Bank snapshot: map ``version_code`` to ``exam_versions.id``."""
    rows = _rows(
        db.table("exam_versions").select("id, version_code").eq("session_id", session_id).execute()
    )
    return {str(r["version_code"]): str(r["id"]) for r in rows if r.get("id") and r.get("version_code")}


def source_key_rows(db: Client, session_id: str) -> list[dict[str, Any]]:
    return _rows(
        db.table("source_questions")
        .select("question_no, correct_key, has_missing_answer")
        .eq("session_id", session_id)
        .execute()
    )


def build_answer_key(
    source_loader: Callable[[str, str], ExportSource],
    db: Client,
    session_id: str,
    owner_id: str,
    target: Target,
    version_id: str | None,
) -> AnswerKey:
    """Ownership, lock and snapshot validity come from ``source_loader`` (as Export)."""
    source = source_loader(session_id, owner_id)
    sid = str(source.snapshot.session_id)
    if target == "original":
        return original_answer_key(source, source_key_rows(db, sid))
    assert version_id is not None
    ids = source.bank.version_ids if source.bank else legacy_version_ids(db, sid)
    return version_answer_key(source, ids, version_id)
