# Mini benchmark — sinh đề đẳng cấu (chạy thử 04/12/2026)

## Thiết lập

| Mục | Giá trị |
|---|---|
| Code | `dev@168710f`, pipeline thật: Blueprint → `generate_exam_drafts` → validator |
| Model sinh | `gemini-3.5-flash-lite` (lấy từ `.env`) |
| Đề gốc | 20 câu trắc nghiệm từ dataset **VNHSGE** (đề thi tốt nghiệp THPT, Toán 2022 mã 101 và 2023 mã 101), bỏ các câu cần hình hoặc bảng |
| Số biến thể | 3 biến thể mỗi câu → 60 biến thể yêu cầu |
| Giải mù | Claude Haiku, không thấy đáp án. Trộn thêm 20 câu gốc làm nhóm đối chứng |
| Chấm rubric | Claude Haiku, theo `docs/quality/isomorphism-evaluation-rubric.md` |

## Kết quả

| Nhóm | Metric | Kết quả |
|---|---|---|
| A. Đúng | Tỷ lệ sinh thành công | **88,3%** (53/60) |
| | Hợp lệ cấu trúc: 4 phương án, 1 đáp án, không trùng | 100% |
| | **Exact-match accuracy** (đáp án solver giải mù khớp key) | **100%** (53/53, KTC95% Wilson 93,2–100%) |
| | Đối chứng: solver trên câu gốc | 100% (20/20) |
| | Checker của sản phẩm tự xác minh được đáp án (`answer_verified`) | **0%**: luôn trả `unsupported` |
| | Phương án in được, LaTeX nằm trong `$…$` | **71,7%**: 15/53 in ra chữ thô |
| B. Đẳng cấu (LLM-judge) | Isomorphism pass rate (không có tiêu chí nào MAJOR hoặc CRITICAL) | **92,5%** |
| | Critical rate | 0% |
| | Theo tiêu chí, tỷ lệ PASS hoặc MINOR | mục tiêu 100%, cách giải 100%, độ khó tính toán 100%, phương án nhiễu 92,5% |
| C. Đa dạng | Self-BLEU-4 giữa 3 biến thể cùng câu | 0,698 |
| | BLEU-4 so với câu gốc | 0,619 |
| | Distinct-1 / Distinct-2 | 0,067 / 0,207 |
| | Biến thể chép nguyên câu gốc | 1,9% (1/53) |
| | Biến thể có số liệu thay đổi | 92,5% |
| D. Hệ thống | Tỷ lệ đạt ngay lần sinh đầu (gần với FPAR) | 90,6% |
| | Thời gian mỗi câu gốc (Blueprint + 3 biến thể): p50 / p95 | **22,7 s / 43,6 s** |
| | Tổng số request Gemini | 70 |

## Phát hiện

1. **Phương án thiếu `$` nên PDF in ra mã LaTeX thô** (S03, S05, S09, S11, S19, 15 biến thể).
   - Ví dụ: phương án `\sqrt{5}` được `convert_markdown_to_typst` giữ nguyên thành chữ `\sqrt{5}`.
   - Validator `latex_syntax` vẫn cho qua, nên lỗi lọt tới bản export.
   - Đây là lỗi thật, nên sửa ở bước chuẩn hóa output hoặc trong validator.
2. **Checker đáp án của sản phẩm không xác minh được câu nào.** `answer_verified` trả `unsupported` cho cả 53 biến thể, nên độ đúng hiện chỉ dựa vào solver bên ngoài và giáo viên duyệt.
3. **Có biến thể chép nguyên câu gốc.**
   - S13-v2 trùng hoàn toàn câu gốc, chỉ khác cách viết LaTeX.
   - Kiểm tra trùng của pipeline (`DUPLICATE_CANDIDATE`) chỉ so giữa các biến thể với nhau, không so với câu gốc.
4. **Có câu sinh thất bại cả 3 biến thể.**
   - S06 (hình chiếu lên mặt phẳng Oxy) và S20 (tập xác định log): validator từ chối sau 4 lần thử, riêng S20 còn có một lỗi API.
   - Cả hai đều có đáp án dạng điểm hoặc khoảng, không phải một con số.
5. **Phương án nhiễu yếu.** S02 và S07-v2 bị chấm MAJOR vì chỉ có một phương án nhiễu thể hiện một lỗi sai điển hình, các phương án còn lại không gắn với lỗi nào.

## Giới hạn

- Mẫu nhỏ: 20 câu gốc, phần lớn ở mức nhận biết, nên 100% exact-match chủ yếu cho thấy đề dễ. Khoảng tin cậy dưới vẫn là 93%.
- Solver và judge là LLM (Haiku), chưa phải người chấm. Chưa tính được Cohen's κ, vì cần 2 người chấm độc lập trên cùng bộ.
- Latency đo trên một máy, chạy tuần tự từng câu. p50/p95 tính trên 18 câu có ít nhất một biến thể sinh được.
- Chưa có difficulty index (CTT), vì cần học sinh làm thật.

## File

- `../../data/seeds.json` (đề gốc), `generation.json` (đầu ra pipeline), `solver.json`, `judge.json`
- `metrics.json`, `items.csv`
- Script và prompt: xem [README](../../README.md)
