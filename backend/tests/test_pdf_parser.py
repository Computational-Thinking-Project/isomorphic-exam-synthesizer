import io
import json
from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException
from google.genai import types
from pypdf import PdfWriter

from app.services.parser import pdf_parser
from app.services.parser.pdf_parser import (
    MAX_PDF_BYTES,
    PdfExtraction,
    PdfFileError,
    PdfOutputError,
    extract_pdf,
    inspect_pdf,
    read_extraction,
    validate_extraction,
)


@pytest.fixture(autouse=True)
def single_choice_mode(monkeypatch):
    """These cases use the single-choice schema; the three-part tests turn the flag on."""
    monkeypatch.setattr(pdf_parser.settings, "QUESTION_TYPES_ENABLED", False)


def make_pdf(*, pages=1, password=None):
    writer = PdfWriter()
    for _ in range(pages):
        writer.add_blank_page(300, 400)
    if password is not None:
        writer.encrypt(password)
    output = io.BytesIO()
    writer.write(output)
    return output.getvalue()


def extraction(count=1):
    return {
        "page_count_seen": 2,
        "question_count_seen": count,
        "questions": [
            {
                "question_no": i + 1,
                "pages": [1, 2],
                "stem": r"Câu hỏi tiếng Việt. Tính $\frac{1}{2}$.",
                "options": [
                    {"label": label, "text": text}
                    for label, text in zip("ABCD", ["0", "1", "$0{,}5$", "$-2$"], strict=True)
                ],
                "solution_md": None,
            }
            for i in range(count)
        ] if count <= 20 else [],
        "answer_evidence": [
            {"question_no": i + 1, "key": "C", "kind": "answer_table", "page": 2}
            for i in range(count)
        ] if count <= 20 else [],
        "issues": [],
    }


def provider_response(payload, finish_reason="STOP"):
    return types.GenerateContentResponse(candidates=[types.Candidate(
        finish_reason=finish_reason,
        content=types.Content(role="model", parts=[types.Part.from_text(text=payload)]),
    )])


@pytest.mark.parametrize("password", ["", "test"])
def test_reject_encrypted_pdf(password):
    with pytest.raises(PdfFileError, match="PDF_FILE_ENCRYPTED"):
        inspect_pdf(make_pdf(password=password))


def test_inspect_structure_and_size():
    assert inspect_pdf(make_pdf(pages=10)) == 10
    for data, expected in [
        (b"", "PDF_FILE_SIZE"),
        (b"x" * (MAX_PDF_BYTES + 1), "PDF_FILE_SIZE"),
        (b"not pdf", "PDF_FILE_INVALID"),
        (b"%PDF-1.7\nbroken", "PDF_FILE_INVALID"),
        (make_pdf(pages=0), "PDF_PAGE_LIMIT"),
        (make_pdf(pages=11), "PDF_PAGE_LIMIT"),
    ]:
        with pytest.raises(PdfFileError, match=expected):
            inspect_pdf(data)


@pytest.mark.parametrize("count", [1, 20])
async def test_transcribe_whole_pdf_once_using_structured_output(count):
    raw = make_pdf(pages=2)
    gateway = AsyncMock()
    gateway.generate_content.return_value = provider_response(json.dumps(extraction(count)))
    rows = await extract_pdf(gateway, raw, 2)
    gateway.generate_content.assert_awaited_once()
    sent = gateway.generate_content.await_args.kwargs
    assert sent["contents"].parts[1].inline_data.data == raw
    assert sent["contents"].parts[1].inline_data.mime_type == "application/pdf"
    assert sent["config"].response_mime_type == "application/json"
    assert sent["config"].response_json_schema
    assert not sent["config"].tools
    assert len(rows) == count
    assert rows[0].raw_content == r"Câu hỏi tiếng Việt. Tính $\frac{1}{2}$."
    assert rows[0].correct_key == "C"
    assert rows[0].solution_md is None
    await sent["context"].reserve_request()
    with pytest.raises(RuntimeError, match="REQUEST_BUDGET_EXHAUSTED"):
        await sent["context"].reserve_request()


@pytest.mark.parametrize(("kind", "expected"), [
    ("missing_answer", "MISSING_ANSWER"),
    ("conflict", "CONFLICTING_ANSWER_KEY"),
    ("surplus", "SURPLUS_ANSWER_KEY"),
    ("figure", "UNPARSED_IMAGE"),
    ("missing_page", "INVALID_FORMAT"),
    ("formula", "INVALID_FORMAT"),
    ("formula_group", "INVALID_FORMAT"),
    ("unsupported_export_math", "INVALID_FORMAT"),
    ("duplicate_option", "INVALID_FORMAT"),
    ("zero", "INVALID_FORMAT"),
    ("overflow", "INVALID_FORMAT"),
])
async def test_preflight_rejects_incomplete_document(kind, expected):
    result = extraction({"zero": 0, "overflow": 21}.get(kind, 1))
    if kind == "missing_answer":
        result["answer_evidence"] = []
    elif kind in {"conflict", "surplus"}:
        result["answer_evidence"].append({
            "question_no": 1 if kind == "conflict" else 2, "key": "B", "kind": "inline", "page": 1,
        })
    elif kind in {"figure", "missing_page"}:
        result["issues"].append({"kind": kind, "page": 2, "question_no": 1 if kind == "figure" else None})
    elif kind == "formula":
        result["questions"][0]["stem"] = "Lost delimiter: $2+2"
    elif kind == "formula_group":
        result["questions"][0]["stem"] = r"Mất dấu ngoặc $\frac{1}{2$"
    elif kind == "unsupported_export_math":
        result["questions"][0]["stem"] = r"Macro ngoài định dạng xuất $\unknown{2}$"
    elif kind == "duplicate_option":
        result["questions"][0]["options"][-1]["label"] = "A"
    gateway = AsyncMock()
    gateway.generate_content.return_value = provider_response(json.dumps(result))
    with pytest.raises(HTTPException) as error:
        await extract_pdf(gateway, make_pdf(pages=2), 2)
    assert error.value.status_code == 422
    assert expected in [item["error_type"] for item in error.value.detail["errors"]]


@pytest.mark.parametrize(("text", "reason", "expected"), [
    ("", "STOP", "PDF_EXTRACTION_INVALID_OUTPUT"),
    ('{"question_count_seen":1,"question_count_seen":2}', "STOP", "PDF_EXTRACTION_INVALID_OUTPUT"),
    ("{}", "STOP", "PDF_EXTRACTION_INVALID_OUTPUT"),
    (json.dumps(extraction()), "MAX_TOKENS", "PDF_EXTRACTION_INVALID_OUTPUT"),
    ("{}", "SAFETY", "PDF_EXTRACTION_BLOCKED"),
])
def test_reject_incomplete_provider_envelope(text, reason, expected):
    with pytest.raises(PdfOutputError, match=expected):
        read_extraction(provider_response(text, reason), PdfExtraction)


@pytest.mark.parametrize(("field", "location"), [
    ("stem", "Phần dẫn"), ("option", "Phương án C"), ("solution_md", "Lời giải"),
])
@pytest.mark.parametrize("formula", [
    r"$\frac{1}$", r"$$\frac{1}{\frac{2}}$$", r"\(\tbinom{1}\)", r"$\frac{1}\sqrt{2}$",
])
def test_pdf_incomplete_two_argument_math_reports_field(field, location, formula):
    payload = extraction()
    question = payload["questions"][0]
    if field == "option":
        question["options"][2]["text"] = formula
    else:
        question[field] = formula

    with pytest.raises(HTTPException) as error:
        validate_extraction(PdfExtraction.model_validate(payload), 2)

    assert error.value.status_code == 422
    [item] = error.value.detail["errors"]
    assert item["question_no"] == 1
    assert item["error_type"] == "INVALID_FORMAT"
    assert item["message"].startswith(f"{location} thiếu đối số")


@pytest.mark.parametrize("formula", [
    r"$\frac{1}{2}$", r"$\frac12$", r"$\dfrac{1}{\frac{2}{3}}$", r"\[\binom {n} {k}\]",
])
def test_pdf_complete_two_argument_math_preserves_transcription(formula):
    payload = extraction()
    payload["questions"][0]["stem"] = f"Tính {formula}"
    [row] = validate_extraction(PdfExtraction.model_validate(payload), 2)
    assert row.raw_content == f"Tính {formula}"
    assert row.correct_key == "C"
    assert row.options["C"] == "$0{,}5$"


def part_extraction(**changes):
    options = [{"label": label, "text": f"${n}$"} for n, label in enumerate("ABCD", 1)]
    base = {"pages": [1], "solution_md": None}
    answer = {"kind": "answer_table", "page": 1}
    return {
        "page_count_seen": 1, "question_count_seen": 3,
        "questions": [
            {**base, "part": "I", "question_no": 1, "stem": "Chọn.", "options": options},
            {**base, "part": "II", "question_no": 1, "stem": "Cho $f$.", "options": options},
            {**base, "part": "III", "question_no": 1, "stem": "Tính $x$.", "options": []},
        ],
        "answer_evidence": [
            {**answer, "part": "I", "question_no": 1, "key": "B"},
            {**answer, "part": "II", "question_no": 1, "key": "TFFT"},
            {**answer, "part": "III", "question_no": 1, "key": "$-1{,}5$"},
        ],
        "issues": [], **changes,
    }


def read_parts(payload):
    response = provider_response(json.dumps(payload))
    return pdf_parser.validate_extraction(
        pdf_parser.read_extraction(response, pdf_parser.PdfPartExtraction), 1)


def test_three_part_pdf_numbers_and_normalizes():
    questions = read_parts(part_extraction())
    assert [(q.question_no, q.question_type, q.correct_key) for q in questions] == [
        (1, "single_choice", "B"), (2, "true_false", "TFFT"), (3, "short_answer", "-1,5")]
    assert questions[2].options == {}


@pytest.mark.parametrize(("index", "key", "location"), [
    (1, "TF?T", "Phần II, câu 1"), (2, "1/3", "Phần III, câu 1"), (0, "TTTT", "Phần I, câu 1"),
])
def test_three_part_pdf_reports_the_printed_location(index, key, location):
    payload = part_extraction()
    payload["answer_evidence"][index]["key"] = key
    with pytest.raises(HTTPException) as caught:
        read_parts(payload)
    errors = caught.value.detail["errors"]
    assert ("MISSING_ANSWER", location) in [(e["error_type"], e["location"]) for e in errors]


@pytest.mark.parametrize("enabled", [True, False])
async def test_part_prompt_is_only_sent_when_enabled(monkeypatch, enabled):
    monkeypatch.setattr(pdf_parser.settings, "QUESTION_TYPES_ENABLED", enabled)
    sent = {}

    class Gateway:
        async def generate_content(self, *, config, **_):
            sent["config"] = config
            return provider_response(json.dumps(part_extraction() if enabled else {**extraction(1), "page_count_seen": 2}))

    await pdf_parser.extract_pdf(Gateway(), b"%PDF", 1 if enabled else 2)
    assert ("Phần II" in sent["config"].system_instruction) is enabled
    if not enabled:
        assert sent["config"].system_instruction == pdf_parser.SYSTEM_INSTRUCTION
        assert sent["config"].response_json_schema == pdf_parser.PdfExtraction.model_json_schema()
