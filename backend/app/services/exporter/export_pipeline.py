"""Compile and package one locked display snapshot, without database or cloud access."""

from app.models.question_type import compact_key

from .bundle_builder import build_bundle
from .bundle_models import ApprovedExportSnapshot, BundleArtifact, revalidate_snapshot
from .omr_parts_sheet import part_counts, render_omr_parts_document
from .omr_sheet import render_omr_document
from .print_layout import ExamMetadata, ExportConfig
from .question_layout import layout_questions
from .typst_compiler import TypstCompiler, generate_pdf_filename


def build_compiled_bundle(
    snapshot: ApprovedExportSnapshot,
    *,
    compiler: TypstCompiler | None = None,
    config: ExportConfig | None = None,
    metadata: ExamMetadata | None = None,
) -> BundleArtifact:
    """Build one combined PDF and source pair per validated display version.

    This synchronous function runs subprocesses; async API callers should use
    asyncio.to_thread. The caller owns authorization and the locked DB snapshot.
    Compiler/bundler errors propagate; no partial archive is returned or uploaded.

    ``config=None`` is the MVP packager. With a config (EXT-03), only the chosen
    formats and documents are built and PDF always uses the configured header, even
    when the config equals the default, so only the chosen fields print; ``metadata``
    is the set locked at Approve (null fields omitted).
    """
    snapshot = revalidate_snapshot(snapshot)
    compiler = compiler if compiler is not None else TypstCompiler()
    pdfs: dict[str, bytes] = {}
    build_pdf = config is None or "pdf" in config.formats

    if build_pdf:
        if config is None:
            for version in snapshot.versions:
                # Only validated display fields enter the compiler, never canonical fallbacks.
                questions = [question.model_dump(mode="json") for question in version.questions]
                exam_name = generate_pdf_filename("exam", version.code)
                source = compiler.render_combined_document(
                    version.code, questions, exam_title=snapshot.title
                )
                pdfs[exam_name] = compiler.compile_document(source, exam_name)
        else:
            if "exam" in config.documents:
                for version in snapshot.versions:
                    questions = [question.model_dump(mode="json") for question in version.questions]
                    exam_name = generate_pdf_filename("exam", version.code)
                    source = compiler.render_configured_document(
                        version.code,
                        questions,
                        exam_title=snapshot.title,
                        metadata=metadata if metadata is not None else ExamMetadata(),
                        config=config,
                        include_solutions=False,
                    )
                    pdfs[exam_name] = compiler.compile_document(source, exam_name)
            if "answer_key" in config.documents:
                versions_matrix = [
                    {
                        "version_code": version.code,
                        "answer_keys": {
                            q.question_no: compact_key(q.correct_key) for q in version.questions
                        },
                    }
                    for version in snapshot.versions
                ]
                matrix_source = compiler.render_answers_matrix_document(
                    versions_matrix,
                    exam_title=snapshot.title,
                    subject=(metadata.subject if metadata and metadata.subject else "Toán học"),
                    question_labels=[
                        slot.label for slot in layout_questions(snapshot.versions[0].questions)
                    ],
                )
                pdfs["answer_key.pdf"] = compiler.compile_document(matrix_source, "answer_key.pdf")
            if "solutions" in config.documents:
                versions_solutions = [
                    {
                        "version_code": version.code,
                        "questions": [q.model_dump(mode="json") for q in version.questions],
                    }
                    for version in snapshot.versions
                ]
                solutions_source = compiler.render_solutions_bundle_document(
                    versions_solutions,
                    exam_title=snapshot.title,
                )
                pdfs["solutions.pdf"] = compiler.compile_document(solutions_source, "solutions.pdf")
            if config.answer_sheet == "omr_bubbles" and snapshot.versions:
                kinds = [question.kind for question in snapshot.versions[0].questions]
                if any(kind != "single_choice" for kind in kinds):
                    omr_source = render_omr_parts_document(
                        title=snapshot.title, counts=part_counts(kinds)
                    )
                else:
                    omr_source = render_omr_document(
                        title=snapshot.title, question_count=len(kinds)
                    )
                pdfs["omr_sheet.pdf"] = compiler.compile_document(omr_source, "omr_sheet.pdf")
    return build_bundle(snapshot, pdfs, config=config)
