# Mini benchmark: sinh đề đẳng cấu

Bộ benchmark nhỏ để đo chất lượng pipeline sinh đề, gồm các bước Blueprint, sinh biến thể và validator, trên đề thi THPT thật. Mục tiêu là có số liệu lặp lại được sau mỗi thay đổi lớn của prompt, model hoặc validator. Bộ này không dùng để xếp hạng model.

## Dữ liệu

`data/seeds.json` có 20 câu trắc nghiệm Toán, mỗi câu có 4 phương án.

- **Nguồn:** dataset [VNHSGE](https://github.com/Xdao85/VNHSGE), đề thi tốt nghiệp THPT Toán 2022 và 2023, mã đề 101. Trường `source` và `source_url` của mỗi câu chỉ tới câu gốc.
- **Chọn câu:** bỏ các câu cần hình, đồ thị hoặc bảng, và các câu bị cắt nội dung.
- **Định dạng:** công thức toán được bọc trong `$…$` theo định dạng của app.
- **Kiểm đáp án:** đáp án lấy từ dataset và đã được giải lại để kiểm (`key_checked`).
- **Giới hạn của mẫu:** phần lớn câu ở mức nhận biết, và phân bố chủ đề không đều (xác suất có 2 câu, lượng giác không có).

Trích dẫn:

> Dao, X.-Q. et al. *VNHSGE: VietNamese High School Graduation Examination Dataset for Large Language Models.* arXiv:2305.12199, 2023.

## Metric

| Nhóm | Metric | Cách đo |
|---|---|---|
| A. Đúng | Generation success rate | Số biến thể sinh được / số biến thể yêu cầu |
| | Structural validity | Các check `four_options`, `one_correct`, `no_duplicates`, `latex_syntax`, `solution_latex` của validator |
| | Render-ready options | Heuristic: phương án có `\` thì phải có `$`. Chưa xuất PDF để xác minh |
| | **Exact-match accuracy** | Solver giải mù, không xem key. Tính tỷ lệ chọn đúng key, kèm khoảng tin cậy 95% theo Wilson |
| | Control | Solver giải 20 câu gốc, phải khớp đáp án chính thức |
| B. Đẳng cấu | Isomorphism pass rate, critical rate | Judge chấm theo [rubric 4 tiêu chí](../docs/quality/isomorphism-evaluation-rubric.md). Pass khi không có tiêu chí nào ở mức MAJOR hoặc CRITICAL |
| C. Đa dạng | Self-BLEU-4, BLEU-4 so với câu gốc, Distinct-1/2 | Tính trên câu hỏi và phương án, BLEU có làm mượt add-one |
| | Copy-of-seed, numbers changed | So sau khi bỏ `\left`/`\right`, `$`, ngoặc nhọn và khoảng trắng |
| D. Hệ thống | First-attempt rate | Tỷ lệ biến thể đạt ở lần sinh đầu, gần với FPAR trong `docs/metrics/w4-kpi-definitions.md` |
| | Latency p50/p95 | Thời gian xử lý mỗi câu gốc (Blueprint + sinh + validator), chạy tuần tự. Báo riêng cho mọi câu và cho câu sinh được ít nhất một biến thể |

## Cách chạy

Chạy từ thư mục `benchmark/`. Bước 1 gọi Gemini thật qua gateway của app. Mỗi câu gốc tốn khoảng 2–4 request, và có thể lên tới 11 request khi phải thử lại. Script không in hay lưu key.

```bash
RUN=results/$(date +%F)
mkdir -p $RUN
# 1. Sinh biến thể (cần backend deps và file .env có GEMINI_API_KEY)
python run_generation.py ../backend ../.env data/seeds.json $RUN/generation.json --versions 3
# 2. Tạo đầu vào cho solver và judge
python prepare_eval.py data/seeds.json $RUN
# 3. Chạy solver và judge bằng LLM theo prompts/solver.md và prompts/judge.md
#    → $RUN/solver.json, $RUN/judge.json
# 4. Tính metric
python metrics.py data/seeds.json $RUN/generation.json $RUN/solver.json $RUN/judge.json $RUN
```

`run_generation.py` ghi kết quả sau từng câu. Nếu chạy lại, script bỏ qua các câu đã sinh xong.

Test offline cho `metrics.py`, không gọi API: `python -m pytest benchmark/tests -q` từ gốc repo.

## Kết quả

- [2026-12-04](results/2026-12-04/REPORT.md): `dev@168710f`, `gemini-3.5-flash-lite`, solver và judge là Claude Haiku.

## Giới hạn

- Solver và judge là LLM, nên kết quả B chỉ là ước lượng. Để có Cohen's κ cần 2 người chấm độc lập trên cùng `to_judge.json`.
- Chưa có difficulty index hay discrimination theo lý thuyết khảo thí cổ điển (CTT), vì cần học sinh làm thật.
- 20 câu gốc là mẫu nhỏ, nên báo kèm khoảng tin cậy và không so sánh các chênh lệch nhỏ.
