"""EXT-03 G1/G2 — R09 provenance for empty or placeholder solutions.

Cases follow the I-EXT-01 policy fixture (#111 ``8fb21e6``) and the I-EXT-03 v2
fixture (#112 ``452937a``, v3 ``b230f7b``): a mapping 1.1/1.2 job freezes one policy per
source question, so a clone slot may lack a solution while the session also has AI
slots. G1 reproduced the gaps as strict xfails; G2 fixes them (docs/tasks/EXT-03.md §3):
the slot kind comes from the frozen job (``mode_mapper.slot_result_kind``), and the Q06
placeholder counts as a missing solution, never as a real one.

The 1.1/1.2 jobs here carry the evidence a real claim freezes: each confirmed source
with its canonical number, frozen input and Blueprint, and a policy equal to the one
the Blueprint derives. Export applies the same rules as Finalize.

Revert cases follow Q-I01-R (#111, Duy, 28/11) and migration 024: a ``w4_frozen``
Revert candidate has ``is_reverted = true``, ``validation_report.reason = "REVERT"``
and no ledger row of its own; its source revision, source fingerprint and confirmed
source hash must match the frozen job snapshot for the same session and source, and
the placeholder is valid only when the frozen source solution is really missing.
"""

from dataclasses import replace

import pytest
from snapshot_fixtures import SESSION_ID, golden_rows, to_rows

from app.models.schemas import ReviewDomainException
from app.services.exporter.snapshot_builder import build_approved_snapshot
from app.services.generation import mode_mapper
from tests.migrations.artifact_fixtures import artifact_payload

SNAPSHOT_ID = "77777777-7777-4777-8777-777777777777"
PLACEHOLDER = "Không có lời giải cho câu hỏi này."
SOURCE_HASH = "b" * 64
SOURCE_SOLUTION = "Lời giải nguồn đã xác nhận."


def _ledger(row, kind):
    return {
        "version_question_id": row["id"],
        "snapshot_id": SNAPSHOT_ID,
        "session_id": SESSION_ID,
        "source_question_id": row["source_question_id"],
        "is_success": True,
        "result_kind": kind,
        "clone_fingerprint": "c" * 64,
    }


def _frozen(source_id, number, *, clone, solution):
    """A confirmed source as a claim freezes it, with a clone or AI Blueprint."""
    artifact, publication = artifact_payload(source_id)
    blueprint = publication["canonical_blueprint"]
    if clone:
        policy = blueprint["requirement"]["variation_policy"]
        policy["allowed_transformations"] = [
            policy["allowed_transformations"][0] | {"dimension": "wording"}
        ]
    artifact["confirmed_input"]["solution"] = solution
    return artifact | {"question_no": number, "canonical_blueprint": blueprint}


def _rows(
    *,
    solution,
    mapping_version,
    clone_slot_kind="ORIGINAL_CLONE",
    ledger_kind=None,
    source_solution=None,
    generation_mode="ai_generation",
):
    """Version 101 slot 1 is the only question without a usable solution.

    ``clone_slot_kind`` is the frozen policy of that slot's source question; the other
    two sources are frozen as ``AI_RESULT`` with a solution. ``source_solution`` is the
    frozen solution of that slot's source. Mapping 1.0 has no per-slot policy and uses
    the session-wide rule, so its job and config carry empty modes.
    """
    data = golden_rows()
    row = data["questions"][0]
    row.update(
        solution_md=solution,
        canonical_solution_md=solution,
        regenerated_from_id=None,
        is_reverted=False,
        has_warning=False,
        validation_report=None,
    )
    numbers = {q["source_question_id"]: q["canonical_question_no"] for q in data["questions"]}
    if mapping_version == "1.0":
        config = {"active_variation_modes": [], "canonical_dimensions": []}
        job = {"public_modes": [], "canonical_dimensions": [], "snapshot_payload": {}}
    else:
        sources = [
            _frozen(
                sid,
                numbers[sid],
                clone=sid == row["source_question_id"] and clone_slot_kind == "ORIGINAL_CLONE",
                solution=source_solution if sid == row["source_question_id"] else SOURCE_SOLUTION,
            )
            for sid in data["source_question_ids"]
        ]
        policies = {
            s["source_question_id"]: (
                {"canonical_dimensions": [], "result_kind": "ORIGINAL_CLONE"}
                if generation_mode == "shuffle_only"
                else mode_mapper.question_policy(s["canonical_blueprint"])
            )
            for s in sources
        }
        payload = {"confirmed_sources": sources, "question_policies": policies}
        modes = [] if generation_mode == "shuffle_only" else ["parameter_variation"]
        dims = [] if generation_mode == "shuffle_only" else ["values"]
        config = {"active_variation_modes": modes, "canonical_dimensions": dims}
        job = {"public_modes": modes, "canonical_dimensions": dims, "snapshot_payload": payload}
        if mapping_version == "1.2":
            payload["generation_mode"] = generation_mode
            job["generation_mode"] = generation_mode
    return replace(
        to_rows(data),
        generation_config=config,
        provenance_results=(_ledger(row, ledger_kind or clone_slot_kind),),
        provenance_snapshots=(
            {
                "id": SNAPSHOT_ID,
                "session_id": SESSION_ID,
                "mapping_version": mapping_version,
                "confirmed_source_hash": SOURCE_HASH,
                **job,
            },
        ),
    )


def _with_first(rows, **changes):
    return replace(rows, questions=({**rows.questions[0], **changes}, *rows.questions[1:]))


def _bound_source(rows):
    sid = rows.questions[0]["source_question_id"]
    sources = rows.provenance_snapshots[0]["snapshot_payload"]["confirmed_sources"]
    return next(s for s in sources if s["source_question_id"] == sid)


def _first(snapshot):
    return snapshot.versions[0].questions[0]


def _rejected(rows):
    with pytest.raises(ReviewDomainException) as caught:
        build_approved_snapshot(rows)
    assert (caught.value.status_code, caught.value.error_code) == (
        409,
        "ERR_EXPORT_SNAPSHOT_INVALID",
    )


# --- behaviour that must be kept --------------------------------------------------


def test_legacy_1_0_clone_with_null_solution_is_still_accepted():
    assert (
        _first(build_approved_snapshot(_rows(solution=None, mapping_version="1.0"))).solution_md
        == ""
    )


def test_legacy_1_0_ai_ledger_without_solution_is_still_rejected():
    _rejected(_rows(solution=None, mapping_version="1.0", ledger_kind="AI_RESULT"))


def test_legacy_1_0_clone_needs_the_clone_only_config():
    rows = _rows(solution=None, mapping_version="1.0")
    _rejected(
        replace(
            rows,
            generation_config={
                "active_variation_modes": ["parameter_variation"],
                "canonical_dimensions": ["values"],
            },
        )
    )


@pytest.mark.parametrize("mapping_version", ["1.1", "1.2"])
def test_ai_slot_without_solution_is_rejected_in_mixed_jobs(mapping_version):
    _rejected(_rows(solution=None, mapping_version=mapping_version, clone_slot_kind="AI_RESULT"))


def test_regenerated_candidate_without_solution_is_rejected():
    rows = _rows(solution=None, mapping_version="1.1")
    _rejected(_with_first(rows, regenerated_from_id="99999999-9999-4999-8999-999999999999"))


def _missing(snapshot) -> bool:
    """Accepted as a verified missing solution; a placeholder stays verbatim."""
    value = _first(snapshot).solution_md
    return value in {"", PLACEHOLDER}


# --- per-slot frozen policy (G2) --------------------------------------------------


@pytest.mark.parametrize("mapping_version", ["1.1", "1.2"])
@pytest.mark.parametrize("solution", [None, "", PLACEHOLDER])
def test_mixed_policy_clone_without_solution_is_accepted(mapping_version, solution):
    rows = _rows(solution=solution, mapping_version=mapping_version)
    assert _missing(build_approved_snapshot(rows))


def test_shuffle_only_job_accepts_a_clone_even_on_an_ai_capable_source():
    rows = _rows(
        solution=PLACEHOLDER,
        mapping_version="1.2",
        clone_slot_kind="AI_RESULT",
        ledger_kind="ORIGINAL_CLONE",
        generation_mode="shuffle_only",
    )
    assert _missing(build_approved_snapshot(rows))


@pytest.mark.parametrize("mapping_version", ["1.1", "1.2"])
def test_clone_ledger_on_a_frozen_ai_slot_is_rejected(mapping_version):
    rows = _rows(
        solution=None,
        mapping_version=mapping_version,
        clone_slot_kind="AI_RESULT",
        ledger_kind="ORIGINAL_CLONE",
    )
    # The live config and job modes stay empty to show the slot policy decides.
    rows = replace(
        rows,
        generation_config={"active_variation_modes": [], "canonical_dimensions": []},
        provenance_snapshots=(
            {**rows.provenance_snapshots[0], "public_modes": [], "canonical_dimensions": []},
        ),
    )
    _rejected(rows)


def test_clone_when_the_frozen_source_has_a_solution_is_rejected():
    _rejected(_rows(solution=None, mapping_version="1.1", source_solution=SOURCE_SOLUTION))


def test_frozen_policy_that_disagrees_with_its_blueprint_is_rejected():
    rows = _rows(solution=None, mapping_version="1.1")
    job = rows.provenance_snapshots[0]
    sid = rows.questions[0]["source_question_id"]
    policies = {
        **job["snapshot_payload"]["question_policies"],
        sid: {"canonical_dimensions": ["values"], "result_kind": "ORIGINAL_CLONE"},
    }
    payload = {**job["snapshot_payload"], "question_policies": policies}
    _rejected(replace(rows, provenance_snapshots=({**job, "snapshot_payload": payload},)))


def test_clone_bound_to_another_canonical_number_is_rejected():
    rows = _rows(solution=None, mapping_version="1.1")
    _rejected(_with_first(rows, canonical_question_no=rows.questions[0]["canonical_question_no"] + 1))


def test_ledger_of_another_job_snapshot_is_rejected():
    rows = _rows(solution=None, mapping_version="1.1")
    other = {**rows.provenance_results[0], "snapshot_id": "00000000-0000-4000-8000-000000000001"}
    _rejected(replace(rows, provenance_results=(other,)))


@pytest.mark.parametrize("version", ["9.9", None])
def test_unknown_mapping_version_fails_closed(version):
    rows = _rows(solution=None, mapping_version="1.0")
    rows = replace(
        rows, provenance_snapshots=({**rows.provenance_snapshots[0], "mapping_version": version},)
    )
    _rejected(rows)


def test_placeholder_on_verified_clone_is_treated_as_missing_solution():
    rows = _rows(solution=PLACEHOLDER, mapping_version="1.0")
    assert _missing(build_approved_snapshot(rows))


@pytest.mark.parametrize("mapping_version", ["1.0", "1.1"])
def test_placeholder_on_ai_slot_is_rejected(mapping_version):
    _rejected(
        _rows(
            solution=PLACEHOLDER,
            mapping_version=mapping_version,
            clone_slot_kind="AI_RESULT" if mapping_version != "1.0" else "ORIGINAL_CLONE",
            ledger_kind="AI_RESULT",
        )
    )


# --- confirmed-source fallback ----------------------------------------------------


def _fallback_rows(*, clone_slot_kind="AI_RESULT", report_overrides=None):
    rows = _rows(
        solution=PLACEHOLDER,
        mapping_version="1.1",
        clone_slot_kind=clone_slot_kind,
        ledger_kind="CONFIRMED_SOURCE_FALLBACK",
    )
    source = _bound_source(rows)
    report = {
        "fallback_source": True,
        "reason": "GENERATION_RETRIES_EXHAUSTED",
        "validation_status": "not_validated",
        "attempts": 3,
        "source_revision_id": source["source_revision_id"],
        "source_fingerprint": source["source_fingerprint"],
        "confirmed_source_hash": SOURCE_HASH,
        **(report_overrides or {}),
    }
    return _with_first(rows, has_warning=True, validation_report=report)


def test_fallback_on_an_ai_slot_is_accepted():
    assert _missing(build_approved_snapshot(_fallback_rows()))


def test_fallback_on_a_frozen_clone_slot_is_rejected():
    _rejected(_fallback_rows(clone_slot_kind="ORIGINAL_CLONE"))


def test_fallback_with_a_report_from_another_source_is_rejected():
    _rejected(_fallback_rows(report_overrides={"source_fingerprint": "d" * 64}))


# --- Revert evidence (Q-I01-R) ----------------------------------------------------


def _revert_rows(*, source_solution=None, report_overrides=None, frozen_source_id=None):
    """Version 101 slot 1 is a Revert candidate from a mapping 1.1 frozen job."""
    rows = _rows(solution=None, mapping_version="1.1", source_solution=source_solution)
    source = _bound_source(rows)
    report = {
        "reason": "REVERT",
        "validation_status": "not_validated",
        "source_revision_id": source["source_revision_id"],
        "source_fingerprint": source["source_fingerprint"],
        "confirmed_source_hash": SOURCE_HASH,
        **(report_overrides or {}),
    }
    if frozen_source_id is not None:
        source["source_question_id"] = frozen_source_id
    rows = _with_first(
        rows,
        solution_md=PLACEHOLDER,
        canonical_solution_md=PLACEHOLDER,
        is_reverted=True,
        has_warning=True,
        validation_report=report,
    )
    return replace(rows, provenance_results=())


@pytest.mark.parametrize("source_solution", [None, "", "   "])
def test_revert_placeholder_with_missing_frozen_solution_is_accepted(source_solution):
    rows = _revert_rows(source_solution=source_solution)
    assert _missing(build_approved_snapshot(rows))


def test_revert_placeholder_when_frozen_source_has_a_solution_is_rejected():
    _rejected(_revert_rows(source_solution=SOURCE_SOLUTION))


@pytest.mark.parametrize(
    "overrides",
    [
        {"reason": "ACCEPT"},
        {"source_revision_id": "99999999-9999-4999-8999-999999999999"},
        {"source_fingerprint": "d" * 64},
        {"confirmed_source_hash": "e" * 64},
    ],
    ids=["reason", "revision", "fingerprint", "source-hash"],
)
def test_revert_placeholder_with_mismatched_evidence_is_rejected(overrides):
    _rejected(_revert_rows(report_overrides=overrides))


def test_revert_placeholder_bound_to_another_source_is_rejected():
    _rejected(_revert_rows(frozen_source_id="00000000-0000-4000-8000-000000000000"))



# --- display label ----------------------------------------------------------------


def test_missing_solution_prints_the_label_in_every_format():
    from app.services.exporter.source_renderer import render_markdown, render_tex
    from app.services.exporter.typst_compiler import TypstCompiler

    snapshot = build_approved_snapshot(_rows(solution=PLACEHOLDER, mapping_version="1.1"))
    version = snapshot.versions[0]
    assert "_Chưa có lời giải_" in render_markdown(snapshot, version)
    assert r"\textit{Chưa có lời giải}" in render_tex(snapshot, version)
    typst = TypstCompiler().render_solution_document(
        version.code, [q.model_dump() for q in version.questions], exam_title=snapshot.title
    )
    assert '#text(style: "italic")[Chưa có lời giải]' in typst
    # The placeholder is a label, not content: it never reaches any rendered file.
    assert PLACEHOLDER not in render_markdown(snapshot, version) + typst


# --- identity: persisted content is not rewritten (F113-01/03) ----------------------


def test_placeholder_stays_verbatim_so_revision_matches_w4():
    from app.services.exporter.snapshot_revision import snapshot_revision

    snapshot = build_approved_snapshot(_rows(solution=PLACEHOLDER, mapping_version="1.0"))
    assert _first(snapshot).solution_md == PLACEHOLDER
    # W4 hashed the stored string as-is (it was a non-empty solution there), so the
    # revision, and with it the legacy package key, must be the one over the placeholder.
    meta = {"id": str(snapshot.session_id), "title": snapshot.title}
    dumped = [v.model_dump(mode="json") for v in snapshot.versions]
    assert snapshot.revision == snapshot_revision(meta, dumped)
    dumped[0]["questions"][0]["solution_md"] = ""
    assert snapshot.revision != snapshot_revision(meta, dumped)


def test_forged_placeholder_without_verified_capability_is_rejected():
    from pydantic import ValidationError

    from app.services.exporter.bundle_models import revalidate_snapshot

    snapshot = build_approved_snapshot(_rows(solution="Lời giải thật.", mapping_version="1.0"))
    first = snapshot.versions[0]
    forged = first.questions[0].model_copy(update={"solution_md": PLACEHOLDER})
    invalid = snapshot.model_copy(
        update={
            "versions": (
                first.model_copy(update={"questions": (forged, *first.questions[1:])}),
                *snapshot.versions[1:],
            )
        }
    )
    with pytest.raises(ValidationError):
        revalidate_snapshot(invalid)
