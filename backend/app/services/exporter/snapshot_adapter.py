"""Entry point for task 08: persisted, locked session -> ``ApprovedExportSnapshot``."""

from dataclasses import dataclass

from supabase import Client

from app.models.schemas import ReviewDomainException
from app.services.exporter.bank_snapshot import (
    BankExportSnapshot,
    RoundKind,
    build_bank_snapshot,
    classify_round,
)
from app.services.exporter.bundle_models import ApprovedExportSnapshot
from app.services.exporter.snapshot_builder import RevisionSource, build_approved_snapshot
from app.services.exporter.snapshot_provenance import is_missing_solution, verified_empty_solution
from app.services.exporter.snapshot_reader import ExportSnapshotReader
from app.services.exporter.snapshot_revision import snapshot_revision


async def load_approved_export_snapshot(
    db: Client,
    session_id: str,
    user_id: str,
    *,
    revision_of: RevisionSource = snapshot_revision,
    provenance_db: Client | None = None,
) -> ApprovedExportSnapshot:
    """Read the snapshot with the verified user's RLS client (``get_user_db``).

    Raises ``ReviewDomainException`` (400/403/404/409). Never accepts keys, questions
    or permutations from a client: everything comes from persisted rows.
    Optional ``provenance_db`` is restricted to server-side generation evidence
    for empty fallback/clone solutions; it never reads user content or ownership.
    Network/SDK errors propagate for the route to handle as availability errors;
    they must not be mapped to 409 or returned as raw SDK/transport messages.

    The reader uses the synchronous supabase client (like the repositories under
    ``finalize/``), so this coroutine blocks the event loop while reading; a caller may
    wrap it with ``run_in_threadpool`` if that matters.

    Not re-derived here (enforced at shuffle/approval, migration 009): option/key
    permutation against canonical data, solution label sync, source/canonical numbering.
    """
    rows = ExportSnapshotReader(db, provenance_db=provenance_db).load_rows(session_id, user_id)
    return build_approved_snapshot(rows, revision_of=revision_of)


@dataclass(frozen=True)
class ExportSource:
    """EXT-03 G3: what one approved round exports, and from which source."""

    kind: RoundKind
    snapshot: ApprovedExportSnapshot
    bank: BankExportSnapshot | None = None


def _missing_bank_slots(payload: object) -> dict[str, tuple[str, str, int, int]]:
    """Read candidate bindings from the stored payload. The builder validates its schema."""
    slots: dict[str, tuple[str, str, int, int]] = {}
    if not isinstance(payload, dict) or not isinstance(payload.get("versions"), list):
        return slots
    for version in payload["versions"]:
        if not isinstance(version, dict) or not isinstance(version.get("questions"), list):
            continue
        for position, question in enumerate(version["questions"], 1):
            if not isinstance(question, dict) or not is_missing_solution(question.get("solution_md")):
                continue
            qid = question.get("version_question_id")
            version_id = version.get("version_id")
            source_id = question.get("source_question_id")
            canonical = question.get("canonical_question_no")
            if (
                isinstance(qid, str)
                and isinstance(version_id, str)
                and isinstance(source_id, str)
                and type(canonical) is int
            ):
                slots[qid] = (version_id, source_id, canonical, position)
    return slots


def load_export_source(
    db: Client,
    session_id: str,
    user_id: str,
    *,
    provenance_db: Client | None = None,
) -> ExportSource:
    """Dispatch on the Bank link (I-EXT-02): MVP projection or EXT Approve snapshot.

    Legacy rounds reuse the MVP reader unchanged, so their revision and artifacts
    stay identical. EXT rounds read only ``approved_exam_snapshots``. A round with
    no Bank link fails closed with 409; enable only after the backfill is reconciled.
    Missing EXT solutions require the same persisted R09 evidence as MVP.
    """
    reader = ExportSnapshotReader(db, provenance_db=provenance_db)
    bank_rows = reader.load_bank_round(session_id, user_id)
    kind = classify_round(str(bank_rows.session["id"]), user_id, bank_rows.links)
    if kind is RoundKind.EXT:
        session_id = str(bank_rows.session["id"])
        (link,) = [row for row in bank_rows.links if str(row.get("session_id")) == session_id]
        bank_item_id = str(link["bank_item_id"])
        own = [row for row in bank_rows.snapshots if str(row.get("session_id")) == session_id]
        slots = {}
        if len(own) == 1 and str(own[0].get("bank_item_id")) == bank_item_id:
            slots = _missing_bank_slots(own[0].get("snapshot_payload"))
        verified_ids: frozenset[str] = frozenset()
        if slots and provenance_db is not None:
            rows = reader.load_rows(session_id, user_id, provenance_question_ids=frozenset(slots))
            if rows.session != bank_rows.session:
                raise ReviewDomainException(
                    409, "ERR_EXPORT_SNAPSHOT_INVALID", "Phiên đề thay đổi trong lúc đọc snapshot"
                )
            verified_ids = frozenset(
                str(q["id"]) for q in rows.questions
                if slots.get(str(q.get("id"))) == (
                    str(q.get("version_id")), str(q.get("source_question_id")),
                    q.get("canonical_question_no"), q.get("question_no"),
                )
                and q.get("status") == "approved"
                and verified_empty_solution(rows, q)
            )
        bank = build_bank_snapshot(
            bank_rows.session, bank_rows.snapshots, bank_item_id=bank_item_id,
            verified_empty_ids=verified_ids,
        )
        return ExportSource(kind=kind, snapshot=bank.snapshot, bank=bank)
    snapshot = build_approved_snapshot(reader.load_rows(session_id, user_id))
    return ExportSource(kind=kind, snapshot=snapshot)
