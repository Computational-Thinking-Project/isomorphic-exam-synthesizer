# Mini benchmark — sinh đề đẳng cấu (chạy lại 12/12/2026)

## Thiết lập

| Mục | Giá trị |
|---|---|
| Code | `dev@56611306` (bản đang deploy), pipeline thật: Blueprint → `generate_exam_drafts` → validator |
| Model sinh | `gemini-3.5-flash-lite` (lấy từ `.env`) |
| Đề gốc | 20 câu trắc nghiệm Toán **thuộc phạm vi MVP** (Đại số và Giải tích) từ dataset VNHSGE, đề tốt nghiệp THPT 2022 và 2023 mã 101. 14 câu nhận biết, 6 câu thông hiểu |
| Số biến thể | 3 biến thể mỗi câu → 60 biến thể yêu cầu |
| Kiểm đáp án | 2 LLM giải mù độc lập (Claude Haiku, Claude Sonnet), không thấy đáp án, trộn thêm 20 câu gốc làm đối chứng. Mọi câu không khớp đáp án đều được kiểm tay |

So với lần 04/12: bỏ 7 câu ngoài phạm vi (hình học, tổ hợp) và thay bằng 7 câu đại số/giải tích; bỏ rubric do LLM chấm, BLEU/Distinct và heuristic LaTeX, chỉ giữ metric đếm được.

## Kết quả

| Nhóm | Metric | Kết quả |
|---|---|---|
| Sinh đề | Tỷ lệ sinh thành công | **98,3%** (59/60) |
| | Tỷ lệ đạt ngay lần đầu | 83,1% (49/59) |
| | Hợp lệ cấu trúc (4 phương án, 1 đáp án, không trùng, LaTeX hợp lệ) | 100% (59/59) |
| Đúng đáp án | **Khớp đáp án** | **88,1%** (52/59, KTC95% Wilson 77,5–94,1%) |
| | Đối chứng: solver trên 20 câu gốc | 100% (20/20) |
| | Hai solver đồng ý với nhau | 79/79 câu |
| | Checker của app tự xác minh được đáp án (`answer_verified`) | 0%: luôn trả `unsupported` |
| Khác đề gốc | Chép nguyên câu gốc | 0% (0/59) |
| | Có đổi số liệu | 96,6% (57/59) |
| Tốc độ | Thời gian mỗi câu gốc p50 / p95 (cả 20 câu đều sinh được ít nhất 1 biến thể) | **20,2 s / 60,0 s** |
| | Số request Gemini app tính vào ngân sách | 55 (trung bình 2,75 mỗi câu gốc); ngoài ra có 51 lượt Gemini trả 503 được gateway thử lại |

Theo chủ đề:

| Chủ đề | Số câu gốc | Sinh thành công | Khớp đáp án |
|---|---|---|---|
| Tích phân, nguyên hàm | 7 | 100% | 95,2% |
| Hàm số, đạo hàm | 6 | 100% | 83,3% |
| Mũ, logarit | 4 | 100% | 75,0% |
| Số phức | 2 | 83,3% | 100% |
| Cấp số | 1 | 100% | 100% |

## 7 biến thể sai đáp án (đã kiểm tay)

Cả 7 đều là lỗi của biến thể sinh ra, không phải solver giải sai. Cả hai solver đều cho cùng kết quả ở 7 câu này.

| Biến thể | Đề | Đáp án đúng | Key hệ thống gán |
|---|---|---|---|
| S01-v2 | $\int_0^4[2f(x)-1]dx$ với $\int_0^4 f=5$ | 6, không có trong phương án | A (9) |
| S11-v2 | $5^{4x-2}=5^{x+1}$ | $x=1$ (A) | B ($\frac13$) |
| S11-v3 | $3^{3x-2}=3^{x+4}$ | $x=3$ (C) | B (2) |
| S13-v2 | Max $2x^3-3x^2-12x+1$ trên $[-1;3]$ | 8, không có trong phương án | B (6) |
| S26-v1 | $\log_{a^2}(ab^3)$ với $\log_a b=3$ | 5, không có trong phương án | D ($\frac72$) |
| S27-v1 | Tổng hoành độ giao điểm $y=x+2$ và $y=\frac{2x+3}{x-1}$ | 1 (A) | C (3) |
| S27-v2 | Tổng hoành độ giao điểm $y=x+1$ và $y=\frac{3x-1}{x-2}$ | 4 (C) | D (6) |

## Phát hiện

1. **Lời giải tính đúng nhưng key bị gán sai.** Ở S11-v2, S27-v2, lời giải do model viết ra kết luận đúng ($x=1$, tổng bằng 4) nhưng dòng cuối lại chọn phương án khác. Ở S01-v2, S13-v2, S26-v1, đáp án đúng không có trong 4 phương án. Validator vẫn cho qua vì chỉ kiểm cấu trúc.
2. **Checker đáp án của app không bắt được lỗi này.** `answer_verified` trả `unsupported` cho cả 60 lượt kiểm, nên 7 key sai đi thẳng vào màn Kiểm duyệt. Nên mở task riêng: đối chiếu kết luận cuối của lời giải với key, và cho SymPy kiểm các dạng đơn giản (phương trình mũ cùng cơ số, Vi-ét, tích phân tuyến tính).
3. **So với lần 04/12 trên 13 câu gốc chung:** sinh thành công tăng từ 35/39 lên 38/39, nhưng số biến thể sai key tăng từ 0/35 lên 4/38. Mẫu nhỏ và model sinh có tính ngẫu nhiên nên chưa kết luận là thụt lùi; chưa xác định nguyên nhân.
4. **Câu sinh thiếu:** S14-v3 (tổng và tích nghiệm phức) thất bại sau 4 lần thử vì lỗi `DUPLICATE_CANDIDATE`, tức biến thể sinh ra trùng biến thể đã có.

## Giới hạn

- Mẫu nhỏ: 20 câu gốc, 59 biến thể, đa số ở mức nhận biết. Báo kèm khoảng tin cậy.
- Solver là LLM; vì vậy dùng 2 solver độc lập và kiểm tay mọi câu không khớp. Các câu khớp key thì cả 2 solver cùng chọn đúng key, không kiểm tay.
- Latency đo trên một máy, chạy tuần tự từng câu, gồm cả thời gian chờ Gemini. Trong lượt chạy Gemini trả lỗi 503 (quá tải) 51 lần; gateway tự chuyển key hoặc chờ cooldown, nên p95 bị kéo lên. Xem `run.log`.
- Chưa có difficulty index (CTT), vì cần học sinh làm thật.

## File

- `../../data/seeds.json` (đề gốc), `generation.json` (đầu ra pipeline), `run.log`
- `to_solve.json` (đầu vào giải mù), `solver.json` (Haiku), `solver2.json` (Sonnet)
- `metrics.json`, `items.csv` (tính từ `solver.json`)
