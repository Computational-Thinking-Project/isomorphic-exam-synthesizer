"""EXT-03 I-EXT-04: own bubble sheet for web grading (#123) and its geometry template.

The Typst test renders a filled specimen to PNG and reads the pixels at the
template's coordinates, so the printed page and the JSON the web reader uses are
checked against each other, not only against themselves.
"""

import itertools
import json
import math
import shutil
import struct
import subprocess
import zlib

import numpy as np
import pytest

from app.services.exporter.omr_sheet import (
    BUBBLE_RADIUS_MM,
    CHOICES,
    MARKER_MM,
    OMR_TEMPLATE_VERSION,
    PAGE_MM,
    iter_bubbles,
    omr_template,
    render_omr_document,
    render_omr_sheet,
)
from app.services.exporter.print_layout import (
    ExamMetadata,
    ExportConfig,
    ExportConfigError,
    parse_export_config,
)
from app.services.exporter.typst_compiler import TypstCompiler

PPI = 100
FILLS = {
    "student_id": "001009",
    "exam_code": "102",
    "answers": {1: "B", 3: "AD", 4: "C", 10: "A", 11: "D", 20: "C"},
}


@pytest.mark.parametrize("count", [1, 4, 10, 11, 20])
def test_template_lists_every_bubble_once(count):
    template = omr_template(count)
    assert template["template_version"] == OMR_TEMPLATE_VERSION
    assert [a["question_no"] for a in template["answers"]] == list(range(1, count + 1))
    assert all(list(a["bubbles"]) == list(CHOICES) for a in template["answers"])
    assert template["student_id"]["digits"] == len(template["student_id"]["columns"]) == 6
    assert template["exam_code"]["digits"] == len(template["exam_code"]["columns"]) == 3
    keys = [key for key, _ in iter_bubbles(template)]
    assert len(keys) == len(set(keys)) == 60 + 30 + 4 * count
    json.dumps(template)  # plain JSON for the web reader


def test_bubbles_do_not_overlap_and_stay_inside_the_markers():
    template = omr_template(20)
    centers = [center for _, center in iter_bubbles(template)]
    closest = min(math.dist(a, b) for a, b in itertools.combinations(centers, 2))
    assert closest >= 2 * BUBBLE_RADIUS_MM + 1.5
    markers = template["markers"]["centers_mm"]
    left, top = markers["top_left"]
    right, bottom = markers["bottom_right"]
    edge = MARKER_MM / 2 + BUBBLE_RADIUS_MM
    for x, y in centers:
        assert left + edge < x < right - edge and top + edge < y < bottom - edge
    assert template["page_mm"] == list(PAGE_MM)


def _box(center, width, height):
    (x, y) = center
    return x - width / 2, y - height / 2, x + width / 2, y + height / 2


def test_orientation_marker_is_under_the_top_right_marker_and_clear_of_bubbles():
    template = omr_template(20)
    bar = template["orientation_marker"]
    assert bar == {"center_mm": [196.0, 30.0], "width_mm": 8.0, "height_mm": 12.0}
    x0, y0, x1, y1 = _box(bar["center_mm"], bar["width_mm"], bar["height_mm"])
    mx0, my0, mx1, my1 = _box(template["markers"]["centers_mm"]["top_right"], MARKER_MM, MARKER_MM)
    assert (x0, x1) == (mx0, mx1) and y0 - my1 == 6.0  # same column, 6 mm gap
    assert x1 <= PAGE_MM[0] - 5 and y1 <= PAGE_MM[1]
    # Not a square, so it cannot be mistaken for a corner marker.
    assert bar["height_mm"] / bar["width_mm"] >= 1.5
    for _, (x, y) in iter_bubbles(template):
        gap_x = max(x0 - x, x - x1, 0)
        gap_y = max(y0 - y, y - y1, 0)
        assert math.hypot(gap_x, gap_y) >= BUBBLE_RADIUS_MM + 3


@pytest.mark.parametrize("count", [0, 21, True, 2.0])
def test_question_count_is_bounded(count):
    with pytest.raises(ValueError):
        omr_template(count)


def test_title_is_printed_as_literal_text():
    source = render_omr_sheet(title='Đề #1 [x] "y" $z$', question_count=4)
    assert r"Đề \#1 \[x\] \"y\" \$z\$" in source
    assert source.startswith('#page(paper: "a4", margin: 0pt')


def test_omr_bubbles_is_accepted_for_requests(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "EXT03_OMR_EXPORT_ENABLED", False)
    with pytest.raises(ExportConfigError) as caught:
        parse_export_config({"answer_sheet": "omr_bubbles"})
    assert caught.value.code == "ERR_EXPORT_OMR_UNAVAILABLE"

    monkeypatch.setattr(settings, "EXT03_OMR_EXPORT_ENABLED", True)
    config = parse_export_config({"answer_sheet": "omr_bubbles"})
    assert config.answer_sheet == "omr_bubbles"


def _questions(count):
    return [
        {
            "question_no": n,
            "content": f"Câu hỏi {n}",
            "options": ["1", "2", "3", "4"],
            "correct_key": "A",
            "solution_md": "Lời giải.",
        }
        for n in range(1, count + 1)
    ]


def test_exam_pdf_does_not_contain_the_sheet():
    """F135-06: the sheet is a separate document shared by every exam code."""
    config = ExportConfig(visible_fields=("title",), answer_sheet="omr_bubbles", formats=("pdf",))
    source = TypstCompiler().render_configured_document(
        "101", _questions(4), exam_title="Đề", metadata=ExamMetadata(), config=config
    )
    assert "PHIẾU TRẢ LỜI TRẮC NGHIỆM" not in source
    assert OMR_TEMPLATE_VERSION not in source and "#page(paper" not in source
    assert "phiếu trả lời trắc nghiệm phát kèm đề" in source


def test_standalone_document_is_one_sheet_without_an_exam_code():
    source = render_omr_document(title='Đề "thử"', question_count=20)
    assert source.count("#page(") == 1
    assert source.count("PHIẾU TRẢ LỜI TRẮC NGHIỆM") == 1
    assert OMR_TEMPLATE_VERSION in source
    assert '#set document(title: "Đề \\"thử\\""' in source
    # The candidate fills the code in, so no code is printed: one sheet fits every code.
    assert "MÃ ĐỀ THI" not in source


def _read_png(data: bytes) -> np.ndarray:
    """Grey image from an 8-bit non-interlaced PNG, using only zlib."""
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    pos, idat, header = 8, b"", None
    while pos < len(data):
        (length,) = struct.unpack(">I", data[pos : pos + 4])
        kind, body = data[pos + 4 : pos + 8], data[pos + 8 : pos + 8 + length]
        if kind == b"IHDR":
            header = struct.unpack(">IIBBBBB", body)
        elif kind == b"IDAT":
            idat += body
        pos += 12 + length
    width, height, depth, color, _, _, interlace = header
    assert depth == 8 and interlace == 0
    channels = {0: 1, 2: 3, 4: 2, 6: 4}[color]
    stride = width * channels
    raw = zlib.decompress(idat)
    rows = np.zeros((height, stride), dtype=np.int32)
    prev = np.zeros(stride, dtype=np.int32)
    for y in range(height):
        kind = raw[y * (stride + 1)]
        line = np.frombuffer(raw, np.uint8, stride, y * (stride + 1) + 1).astype(np.int32)
        if kind == 1:
            out = line.copy()
            for x in range(channels, stride):
                out[x] = (out[x] + out[x - channels]) & 255
        elif kind == 2:
            out = (line + prev) & 255
        elif kind in (3, 4):
            out = line.copy()
            for x in range(stride):
                a = out[x - channels] if x >= channels else 0
                b = prev[x]
                if kind == 3:
                    out[x] = (out[x] + (a + b) // 2) & 255
                else:
                    c = prev[x - channels] if x >= channels else 0
                    p = a + b - c
                    pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                    pred = a if pa <= pb and pa <= pc else b if pb <= pc else c
                    out[x] = (out[x] + pred) & 255
        else:
            out = line
        rows[y], prev = out, out
    pixels = rows.reshape(height, width, channels)
    grey = pixels[..., : 3 if channels >= 3 else 1].mean(axis=2)
    if channels in (2, 4):  # composite on white
        alpha = pixels[..., -1] / 255.0
        grey = grey * alpha + 255 * (1 - alpha)
    return grey


def _ink(image: np.ndarray, center_mm, radius_mm: float) -> float:
    """Mean darkness (0 white … 1 black) in a disc around a point given in mm."""
    scale = PPI / 25.4
    cx, cy = center_mm[0] * scale, center_mm[1] * scale
    r = radius_mm * scale
    ys, xs = np.ogrid[: image.shape[0], : image.shape[1]]
    disc = (xs - cx) ** 2 + (ys - cy) ** 2 <= r * r
    return float(1 - image[disc].mean() / 255)


def _rect_ink(image: np.ndarray, x0: float, y0: float, x1: float, y1: float) -> float:
    """Mean darkness in a rectangle given in mm."""
    scale = PPI / 25.4
    box = image[round(y0 * scale) : round(y1 * scale), round(x0 * scale) : round(x1 * scale)]
    assert box.size > 0
    return float(1 - box.mean() / 255)


def _ink_centroid_mm(image: np.ndarray, center_mm, radius_mm: float) -> tuple[float, float]:
    """Ink-weighted centre (darker pixels weigh more) in a disc around a point, in mm.

    Weighting matters: a 0.4 pt outline is mostly anti-aliased grey at 100 ppi, so
    a hard threshold would keep only a few, lopsided pixels.
    """
    scale = PPI / 25.4
    cx, cy, r = center_mm[0] * scale, center_mm[1] * scale, radius_mm * scale
    ys, xs = np.mgrid[: image.shape[0], : image.shape[1]] + 0.5  # pixel centres
    disc = (xs - cx) ** 2 + (ys - cy) ** 2 <= r * r
    weight = (255 - image) * disc
    assert weight.sum() > 0, "no ink near the expected bubble"
    return (
        float((xs * weight).sum() / weight.sum() / scale),
        float((ys * weight).sum() / weight.sum() / scale),
    )


@pytest.mark.skipif(shutil.which("typst") is None, reason="Typst executable unavailable")
def test_rendered_page_matches_the_template(tmp_path):
    source = render_omr_document(title="Đề thử", question_count=20, fills=FILLS)
    (tmp_path / "sheet.typ").write_text(source, encoding="utf-8")
    subprocess.run(
        ["typst", "compile", "--ppi", str(PPI), "sheet.typ", "sheet-{n}.png"],
        cwd=tmp_path,
        check=True,
        capture_output=True,
    )
    pages = sorted(tmp_path.glob("sheet-*.png"))
    assert [p.name for p in pages] == ["sheet-1.png"]  # exactly one page
    image = _read_png(pages[0].read_bytes())
    template = omr_template(20)
    assert image.shape == (round(297 / 25.4 * PPI), round(210 / 25.4 * PPI))

    for center in template["markers"]["centers_mm"].values():
        assert _ink(image, center, MARKER_MM / 2 - 1) > 0.95

    # Orientation bar: solid inside, white around it, and nothing like it at the three
    # places it would appear if the page were mirrored or turned 180°.
    bar = template["orientation_marker"]
    (bx, by), bw, bh = bar["center_mm"], bar["width_mm"], bar["height_mm"]
    x0, y0, x1, y1 = _box((bx, by), bw, bh)
    assert _rect_ink(image, x0 + 0.7, y0 + 0.7, x1 - 0.7, y1 - 0.7) > 0.95
    for strip in (
        (x0 - 1.5, y0, x0 - 0.5, y1),
        (x1 + 0.5, y0, x1 + 1.5, y1),
        (x0, y0 - 1.5, x1, y0 - 0.5),
        (x0, y1 + 0.5, x1, y1 + 1.5),
    ):
        assert _rect_ink(image, *strip) < 0.05, strip
    width, height = PAGE_MM
    for cx, cy in ((width - bx, by), (bx, height - by), (width - bx, height - by)):
        assert _rect_ink(image, *_box((cx, cy), bw, bh)) < 0.05, (cx, cy)

    expected = {f"student_id:{i}:{d}" for i, d in enumerate(FILLS["student_id"])}
    expected |= {f"exam_code:{i}:{d}" for i, d in enumerate(FILLS["exam_code"])}
    expected |= {f"answer:{q}:{c}" for q, marks in FILLS["answers"].items() for c in marks}
    # A filled disc this close to the outline is solid only if the centre is within
    # about 0.5 mm of the template position.
    inner = BUBBLE_RADIUS_MM - 0.5
    for key, center in iter_bubbles(template):
        ink = _ink(image, center, inner)
        if key in expected:
            assert ink > 0.9, (key, ink)
        else:
            assert ink < 0.25, (key, ink)  # empty bubble: only its grey letter
        # Filled disc or empty outline, the ink is centred where the template says.
        found = _ink_centroid_mm(image, center, BUBBLE_RADIUS_MM + 0.9)
        assert math.dist(found, center) < 0.3, (key, found, center)


def test_omr_document_uses_standard_exam_code_field_without_alias_table():
    source = render_omr_document(title="Đề", question_count=20)
    assert "MÃ ĐỀ" in source
    assert "MÃ TÔ" not in source
    assert "Mã đề → Mã tô" not in source


def test_omr_sheet_soft_wraps_and_clips_long_unbroken_title():
    long_title = "u" * 100
    before = omr_template(10)
    source = render_omr_sheet(title=long_title, question_count=10)
    assert f"{'u' * 24}\u200b{'u' * 24}" in source
    assert "height: 7.5mm, clip: true" in source
    assert omr_template(10) == before
