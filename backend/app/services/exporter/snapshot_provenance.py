"""R09/Q06 missing-solution exception, verified from internal persisted rows.

A question may print without a solution only when frozen generation evidence shows
the slot copied a source that has none (EXT-03 plan §3, R09). The rules match
Finalize (``app/services/finalize/repository.py``), so the same evidence gives the
same result in Preview and Export:

- clone: exactly one successful ``ORIGINAL_CLONE`` ledger row of this session's job.
  Mapping 1.0 keeps the session-wide rule. Mapping 1.1/1.2 needs the frozen slot to
  be a clone (``mode_mapper.slot_result_kind``; ``shuffle_only`` is always a clone),
  the frozen policy to equal the one derived from the frozen Blueprint, and the
  frozen source to bind to this question and really lack a solution;
- confirmed-source fallback after exhausted AI retries: on 1.1/1.2 the slot must be
  ``AI_RESULT`` and the report must match the frozen source;
- ``w4_frozen`` Revert (Q-I01-R): ``is_reverted``, report ``REVERT`` with source
  revision/fingerprint/hash bound to the frozen job of the same session and source,
  whose frozen solution is really missing. Revert has no ledger row of its own.

The Q06 placeholder counts as a missing solution, never as a real one, so it cannot
exempt an AI or regenerated slot. Unknown or inconsistent evidence fails closed.
No question content is read with a privileged client or accepted from HTTP input.
"""

import re
from typing import Any, Mapping

from app.services.exporter.snapshot_rows import RawSnapshotRows
from app.services.generation import mode_mapper

# Written by migration 024 and the clone writer when a source has no solution.
# Persisted text, never rewritten.
SOLUTION_PLACEHOLDER = "Không có lời giải cho câu hỏi này."
# What Export prints instead of a missing solution.
MISSING_SOLUTION_LABEL = "Chưa có lời giải"

_HEX64 = re.compile(r"[a-f0-9]{64}")
_FROZEN_REPORT_KEYS = ("source_revision_id", "source_fingerprint", "confirmed_source_hash")


def is_empty(value: Any) -> bool:
    return value is None or (isinstance(value, str) and not value.strip())


def is_missing_solution(value: Any) -> bool:
    """Empty, whitespace or the Q06 placeholder."""
    return is_empty(value) or (isinstance(value, str) and value.strip() == SOLUTION_PLACEHOLDER)


def _session_job(rows: RawSnapshotRows) -> Mapping[str, Any] | None:
    """The one frozen job snapshot of this session (migration 015: one per session)."""
    session_id = str(rows.session.get("id", ""))
    jobs = [s for s in rows.provenance_snapshots if str(s.get("session_id", "")) == session_id]
    return jobs[0] if len(jobs) == 1 else None


def _frozen_source(job: Mapping[str, Any], question: Mapping[str, Any]) -> Mapping[str, Any] | None:
    """The frozen source bound to this question by ID and canonical number."""
    payload = job.get("snapshot_payload")
    sources = payload.get("confirmed_sources") if isinstance(payload, Mapping) else None
    if not isinstance(sources, list):
        return None
    source_id = str(question.get("source_question_id"))
    bound = [s for s in sources if isinstance(s, Mapping) and s.get("source_question_id") == source_id]
    if len(bound) != 1 or bound[0].get("question_no") != question.get("canonical_question_no"):
        return None
    return bound[0]


def _frozen_solution_missing(source: Mapping[str, Any]) -> bool:
    data = source.get("confirmed_input")
    return (
        isinstance(data, Mapping)
        and {"question_text", "options", "correct_answer"} <= data.keys()
        # A frozen placeholder is not "really missing": only null, empty or blank.
        and is_empty(data.get("solution"))
    )


def _matches_frozen_report(
    report: Any, job: Mapping[str, Any], source: Mapping[str, Any]
) -> bool:
    if not isinstance(report, Mapping):
        return False
    expected = {
        "source_revision_id": source.get("source_revision_id"),
        "source_fingerprint": source.get("source_fingerprint"),
        "confirmed_source_hash": job.get("confirmed_source_hash"),
    }
    return all(
        isinstance(value, str) and bool(value.strip()) and report.get(key) == value
        for key, value in expected.items()
    )


def _frozen_slot_kind(job: Mapping[str, Any], source: Mapping[str, Any]) -> str | None:
    """Frozen kind of a 1.1/1.2 slot, cross-checked with its frozen Blueprint."""
    payload = job.get("snapshot_payload")
    policies = payload.get("question_policies") if isinstance(payload, Mapping) else None
    blueprint = source.get("canonical_blueprint")
    source_id = source.get("source_question_id")
    if not isinstance(policies, Mapping) or not isinstance(blueprint, dict):
        return None
    try:
        kind = mode_mapper.slot_result_kind(job, str(source_id))
        expected = mode_mapper.question_policy(blueprint, str(job.get("mapping_version")))
        if mode_mapper.job_generation_mode(job) == "shuffle_only":
            expected = {"canonical_dimensions": [], "result_kind": "ORIGINAL_CLONE"}
    except (ValueError, KeyError, TypeError):
        # GenerationModeConflict is a ValueError.
        return None
    if policies.get(str(source_id)) != expected or kind != expected["result_kind"]:
        return None
    return kind


def _verified_revert(rows: RawSnapshotRows, question: Mapping[str, Any]) -> bool:
    job = _session_job(rows)
    report = question.get("validation_report")
    if (
        job is None
        or job.get("mapping_version") not in ("1.0", "1.1", "1.2", "1.3")
        or not isinstance(report, Mapping)
        or report.get("reason") != "REVERT"
    ):
        return False
    source = _frozen_source(job, question)
    return (
        source is not None
        and _matches_frozen_report(report, job, source)
        and _frozen_solution_missing(source)
        and (job.get("mapping_version") == "1.0" or _frozen_slot_kind(job, source) is not None)
    )


def _fallback_report(question: Mapping[str, Any]) -> bool:
    report = question.get("validation_report")
    return (
        question.get("has_warning") is True
        and isinstance(report, Mapping)
        and report.get("fallback_source") is True
        and report.get("reason") == "GENERATION_RETRIES_EXHAUSTED"
        and report.get("validation_status") == "not_validated"
        and type(report.get("attempts")) is int
        and report["attempts"] >= 1
        and all(isinstance(report.get(k), str) and bool(report[k].strip()) for k in _FROZEN_REPORT_KEYS)
    )


def _clone_report(question: Mapping[str, Any]) -> bool:
    report = question.get("validation_report")
    return question.get("has_warning") is False and (report is None or report == {})


def verified_empty_solution(rows: RawSnapshotRows, question: Mapping[str, Any]) -> bool:
    if not is_missing_solution(question.get("solution_md")) or not is_missing_solution(
        question.get("canonical_solution_md")
    ):
        return False
    if question.get("regenerated_from_id") is not None:
        return False
    # w4_frozen Revert has no ledger row of its own; a legacy_root Revert restores the
    # root candidate, which keeps its ledger row and is checked like any other slot.
    if question.get("is_reverted") is True and _verified_revert(rows, question):
        return True

    qid = str(question.get("id", ""))
    entries = [r for r in rows.provenance_results if str(r.get("version_question_id")) == qid]
    job = _session_job(rows)
    if len(entries) != 1 or job is None:
        return False
    entry = entries[0]
    kind = entry.get("result_kind")
    if (
        entry.get("is_success") is not True
        or str(entry.get("session_id", "")) != str(rows.session.get("id", ""))
        or str(entry.get("source_question_id", "")) != str(question.get("source_question_id"))
        or str(entry.get("snapshot_id", "")) != str(job.get("id"))
    ):
        return False
    if kind == "CONFIRMED_SOURCE_FALLBACK":
        if not _fallback_report(question):
            return False
    elif kind == "ORIGINAL_CLONE":
        fingerprint = entry.get("clone_fingerprint")
        if (
            not _clone_report(question)
            or not isinstance(fingerprint, str)
            or _HEX64.fullmatch(fingerprint) is None
        ):
            return False
    else:
        return False

    version = job.get("mapping_version")
    if version == "1.0":
        return kind == "CONFIRMED_SOURCE_FALLBACK" or (
            rows.generation_config.get("active_variation_modes") == []
            and rows.generation_config.get("canonical_dimensions") == []
            and job.get("public_modes") == []
            and job.get("canonical_dimensions") == []
        )
    if version not in ("1.1", "1.2", "1.3"):
        return False
    source = _frozen_source(job, question)
    if source is None or not _frozen_solution_missing(source):
        return False
    slot_kind = _frozen_slot_kind(job, source)
    if kind == "ORIGINAL_CLONE":
        return slot_kind == "ORIGINAL_CLONE"
    return slot_kind == "AI_RESULT" and _matches_frozen_report(
        question.get("validation_report"), job, source
    )
