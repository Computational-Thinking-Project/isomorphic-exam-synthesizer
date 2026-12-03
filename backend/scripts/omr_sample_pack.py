"""I-EXT-04 trial pack for web grading (#123): exams, one shared sheet, template, keys.

Builds an approved snapshot with three exam codes (101-103) of 20 shuffled
questions and renders each exam through the real export pipeline with
``answer_sheet="omr_bubbles"``: the exam PDFs only say the answers go on the sheet.
The sheet itself is one standalone ``omr_sheet.pdf`` shared by every code, since the
candidate fills the exam code in. Also writes the sheet template
(``omr_template.json``) for the web reader, the answer key CSV (``ma_de,cau,dap_an``)
and a key table for manual checking.

    python scripts/omr_sample_pack.py OUT_DIR

Needs the Typst compiler (run it in the backend image). Not used by the app.
``omr_bubbles`` stays closed for requests; this script builds the config directly.
"""

import csv
import json
import random
import sys
from io import BytesIO, StringIO
from pathlib import Path
from uuid import UUID, uuid5
from zipfile import ZipFile

from app.services.exporter.bundle_models import (
    ApprovedExportSnapshot,
    DisplayQuestion,
    DisplayVersion,
)
from app.services.exporter.export_pipeline import build_compiled_bundle
from app.services.exporter.omr_sheet import omr_template, render_omr_document
from app.services.exporter.print_layout import ExamMetadata, ExportConfig
from app.services.exporter.typst_compiler import TypstCompiler

NAMESPACE = UUID("6f1c2b1e-3c55-4b8a-9a35-0d1f7e2a9b10")
SEED = 20261203
CODES = ("101", "102", "103")
# With OMR the candidate writes name and ID on the sheet, so the exam repeats neither.
CONFIG = ExportConfig(
    visible_fields=("title", "subject", "duration_minutes"),
    answer_sheet="omr_bubbles",
    formats=("pdf",),
)
METADATA = ExamMetadata(subject="Toán", duration_minutes=30)

# (question, correct option, three distractors, short solution)
BANK = [
    (r"Giá trị của $2^5$ là", r"$32$", (r"$10$", r"$25$", r"$64$"), r"$2^5 = 32$."),
    (
        r"Nghiệm của phương trình $3x - 6 = 0$ là",
        r"$x = 2$",
        (r"$x = -2$", r"$x = 3$", r"$x = 6$"),
        r"$3x = 6$ nên $x = 2$.",
    ),
    (
        r"Đạo hàm của hàm số $y = x^3$ là",
        r"$y' = 3x^2$",
        (r"$y' = x^2$", r"$y' = 3x$", r"$y' = x^3$"),
        r"$(x^n)' = n x^{n-1}$.",
    ),
    (
        r"Giá trị của $\sin 30^\circ$ là",
        r"$\frac{1}{2}$",
        (r"$\frac{\sqrt{3}}{2}$", r"$\frac{\sqrt{2}}{2}$", r"$1$"),
        "Giá trị lượng giác đặc biệt.",
    ),
    (
        r"Tập nghiệm của bất phương trình $x - 1 > 0$ là",
        r"$(1; +\infty)$",
        (r"$(-\infty; 1)$", r"$[1; +\infty)$", r"$(-1; +\infty)$"),
        r"$x > 1$.",
    ),
    (
        r"Diện tích hình tròn bán kính $r = 3$ là",
        r"$9\pi$",
        (r"$6\pi$", r"$3\pi$", r"$18\pi$"),
        r"$S = \pi r^2 = 9\pi$.",
    ),
    (
        "Số các tổ hợp chập 2 của 5 phần tử là",
        r"$10$",
        (r"$20$", r"$5$", r"$25$"),
        r"$C_5^2 = 10$.",
    ),
    (r"Giá trị của $\log_2 8$ là", r"$3$", (r"$2$", r"$4$", r"$8$"), r"$2^3 = 8$."),
    (
        r"Tổng các nghiệm của phương trình $x^2 - 5x + 6 = 0$ là",
        r"$5$",
        (r"$6$", r"$-5$", r"$1$"),
        r"Theo Vi-ét, $x_1 + x_2 = 5$.",
    ),
    (
        r"Hệ số góc của đường thẳng $y = 2x + 1$ là",
        r"$2$",
        (r"$1$", r"$-2$", r"$\frac{1}{2}$"),
        r"Đường thẳng $y = ax + b$ có hệ số góc $a = 2$.",
    ),
    (r"Thể tích khối lập phương cạnh $2$ là", r"$8$", (r"$4$", r"$6$", r"$12$"), r"$V = a^3 = 8$."),
    (
        "Số đo mỗi góc trong của tam giác đều là",
        r"$60^\circ$",
        (r"$45^\circ$", r"$90^\circ$", r"$30^\circ$"),
        r"Ba góc bằng nhau, tổng $180^\circ$.",
    ),
    (
        r"Giá trị của $|-7|$ là",
        r"$7$",
        (r"$-7$", r"$0$", r"$\frac{1}{7}$"),
        "Giá trị tuyệt đối không âm.",
    ),
    (
        r"Một nguyên hàm của $f(x) = 2x$ là",
        r"$x^2 + 1$",
        (r"$2x^2$", r"$x + 1$", r"$2$"),
        r"$(x^2 + 1)' = 2x$.",
    ),
    (
        r"Số hạng thứ 5 của cấp số cộng có $u_1 = 2$, $d = 3$ là",
        r"$14$",
        (r"$17$", r"$11$", r"$15$"),
        r"$u_5 = u_1 + 4d = 14$.",
    ),
    (
        r"Khoảng cách từ gốc tọa độ đến điểm $M(3; 4)$ là",
        r"$5$",
        (r"$7$", r"$1$", r"$25$"),
        r"$\sqrt{3^2 + 4^2} = 5$.",
    ),
    (
        r"Giá trị của $\cos 0$ là",
        r"$1$",
        (r"$0$", r"$-1$", r"$\frac{1}{2}$"),
        "Giá trị lượng giác đặc biệt.",
    ),
    ("Số cách xếp 3 người vào 3 ghế là", r"$6$", (r"$3$", r"$9$", r"$27$"), r"$3! = 6$."),
    (
        r"Giới hạn $\lim_{x \to 2} (x + 3)$ bằng",
        r"$5$",
        (r"$2$", r"$3$", r"$6$"),
        r"Hàm liên tục, thay $x = 2$.",
    ),
    (
        "Xác suất tung một đồng xu cân đối được mặt sấp là",
        r"$\frac{1}{2}$",
        (r"$\frac{1}{3}$", r"$\frac{1}{4}$", r"$1$"),
        "Hai kết quả đồng khả năng.",
    ),
]


def _version(code: str, rng: random.Random) -> DisplayVersion:
    order = list(range(len(BANK)))
    rng.shuffle(order)
    questions = []
    for number, source in enumerate(order, start=1):
        text, correct, distractors, solution = BANK[source]
        options = [correct, *distractors]
        rng.shuffle(options)
        questions.append(
            DisplayQuestion(
                id=uuid5(NAMESPACE, f"{code}/{source}"),
                question_no=number,
                content=text,
                options=tuple(options),
                correct_key="ABCD"[options.index(correct)],
                solution_md=solution,
                status="approved",
            )
        )
    return DisplayVersion(code=code, questions=tuple(questions))


def build_snapshot() -> ApprovedExportSnapshot:
    rng = random.Random(SEED)
    return ApprovedExportSnapshot(
        session_id=uuid5(NAMESPACE, "session"),
        revision="sha256:" + "0" * 64,
        title="ĐỀ THỬ CHẤM PHIẾU TRÊN WEB",
        status="approved",
        versions=tuple(_version(code, rng) for code in CODES),
    )


def main(out_dir: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    snapshot = build_snapshot()
    artifact = build_compiled_bundle(snapshot, config=CONFIG, metadata=METADATA)
    with ZipFile(BytesIO(artifact.data)) as archive:
        for name in archive.namelist():
            if name.endswith(".pdf"):
                (out_dir / Path(name).name).write_bytes(archive.read(name))
    count = len(BANK)
    sheet = render_omr_document(title=snapshot.title, question_count=count)
    (out_dir / "omr_sheet.pdf").write_bytes(TypstCompiler().compile_document(sheet, "omr_sheet.pdf"))
    (out_dir / "omr_template.json").write_text(
        json.dumps(omr_template(count), ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    keys = {(v.code, q.question_no): q.correct_key for v in snapshot.versions for q in v.questions}
    buffer = StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(["ma_de", "cau", "dap_an"])
    writer.writerows([code, n, keys[(code, n)]] for code in CODES for n in range(1, count + 1))
    (out_dir / "dap-an.csv").write_text(buffer.getvalue(), encoding="utf-8")
    table = [
        "| Câu | " + " | ".join(f"Mã {c}" for c in CODES) + " |",
        "|---|" + "---|" * len(CODES),
    ]
    for n in range(1, count + 1):
        table.append(f"| {n} | " + " | ".join(keys[(c, n)] for c in CODES) + " |")
    (out_dir / "dap-an.md").write_text("\n".join(table) + "\n", encoding="utf-8")
    print("\n".join(sorted(p.name for p in out_dir.iterdir())))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
