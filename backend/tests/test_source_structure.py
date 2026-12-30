"""Exam structure: question limits per part and the blank source files."""

import httpx
import pytest

from app.api.dependencies import get_current_user
from app.core.config import settings
from app.main import app
from app.models.question_type import PARTS
from app.models.schemas import CurrentUser
from app.services.parser import parse_docx, parse_latex, parse_markdown
from app.services.parser.source_template import render_source_template
from app.services.parser.validator import count_error


def kinds(*counts):
    return [kind for kind, count in zip(PARTS, counts, strict=True) for _ in range(count)]


@pytest.fixture(autouse=True)
def enabled(monkeypatch):
    monkeypatch.setattr(settings, "QUESTION_TYPES_ENABLED", True)


@pytest.mark.parametrize("counts", [(20, 0, 0), (12, 4, 6), (24, 8, 6), (0, 1, 0), (0, 0, 6)])
def test_structures_that_fit(counts):
    assert count_error(kinds(*counts)) is None


@pytest.mark.parametrize(("counts", "place"), [
    ((21, 0, 0), "tối đa 20"), ((25, 4, 6), "Phần I "), ((12, 9, 6), "Phần II "), ((12, 4, 7), "Phần III "),
])
def test_structures_that_do_not_fit(counts, place):
    assert place in count_error(kinds(*counts))


@pytest.mark.parametrize("fmt", ["md", "tex", "docx"])
@pytest.mark.parametrize("counts", [(12, 4, 6), (3, 0, 2), (0, 2, 0)])
def test_blank_file_has_the_chosen_structure_and_reports_every_gap(fmt, counts):
    data = render_source_template(dict(zip(PARTS, counts, strict=True)), fmt)
    parse = {"md": parse_markdown, "tex": parse_latex, "docx": parse_docx}[fmt]
    questions, errors = parse(data if fmt == "docx" else data.decode())
    assert [question.question_type for question in questions] == kinds(*counts)
    assert all("HƯỚNG DẪN" not in question.raw_content for question in questions)
    assert {e.question_no for e in errors if e.error_type == "MISSING_ANSWER"} == set(
        range(1, sum(counts) + 1))


@pytest.mark.asyncio
async def test_template_route(monkeypatch):
    monkeypatch.setitem(app.dependency_overrides, get_current_user, lambda: CurrentUser(
        id="00000000-0000-0000-0000-000000000001", email="gv@example.com", access_token="t"))
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://test") as client:
        official = await client.get("/api/source-templates/md")
        empty = await client.get("/api/source-templates/md?single_choice=0&true_false=0&short_answer=0")
        only_choice = await client.get("/api/source-templates/md?single_choice=24&true_false=0&short_answer=0")
        monkeypatch.setattr(settings, "QUESTION_TYPES_ENABLED", False)
        disabled = await client.get("/api/source-templates/md")
    assert official.status_code == 200 and "de-mau-12-4-6.md" in official.headers["content-disposition"]
    assert [r.status_code for r in (empty, only_choice, disabled)] == [422, 422, 404]
