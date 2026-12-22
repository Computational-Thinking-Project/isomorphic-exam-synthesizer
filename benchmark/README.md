# Mini benchmark: sinh đề đẳng cấu

Bộ benchmark nhỏ để đo pipeline sinh đề (Blueprint, sinh biến thể, validator) trên đề thi THPT thật. Mục tiêu là có số liệu lặp lại được sau mỗi thay đổi lớn của prompt, model hoặc validator. Bộ này không dùng để xếp hạng model.

## Dữ liệu

`data/seeds.json` có 20 câu trắc nghiệm Toán, mỗi câu 4 phương án, **chỉ thuộc phạm vi MVP**: Đại số và Giải tích THPT (xem `docs/planning.md`, mục miền trọng tâm của MVP).

- **Nguồn:** dataset [VNHSGE](https://github.com/Xdao85/VNHSGE), đề thi tốt nghiệp THPT Toán 2022 và 2023, mã đề 101. Trường `source` và `source_url` của mỗi câu chỉ tới câu gốc.
- **Chủ đề:** tích phân và nguyên hàm (7), hàm số và đạo hàm (6), mũ và logarit (4), số phức (2), cấp số (1). Mức độ: 14 câu nhận biết, 6 câu thông hiểu.
- **Chọn câu:** bỏ các câu cần hình, đồ thị hoặc bảng, và các câu ngoài phạm vi MVP (hình học Oxyz, hình học không gian, tổ hợp và xác suất).
- **Kiểm đáp án:** đáp án lấy từ dataset và đã được giải lại để kiểm (`key_checked`).
- **Giới hạn của mẫu:** phần lớn câu ở mức nhận biết, chưa có câu vận dụng.

Lịch sử: lần chạy 04/12 dùng bộ đề cũ, có 7 câu ngoài phạm vi (S05–S08, S10, S18, S19). Ngày 12/12 các câu này được thay bằng 7 câu đại số và giải tích của đề 2023 (S21–S27), đáp án kiểm lại bằng SymPy.

Trích dẫn:

> Dao, X.-Q. et al. *VNHSGE: VietNamese High School Graduation Examination Dataset for Large Language Models.* arXiv:2305.12199, 2023.

## Metric

Chỉ báo metric có định nghĩa cố định và đếm được. Không dùng rubric do LLM chấm, điểm giống nhau về chữ (BLEU, Distinct) hay heuristic.

| Nhóm | Metric | Cách đo |
|---|---|---|
| Sinh đề | Tỷ lệ sinh thành công | Số biến thể sinh được / số biến thể yêu cầu (20 × 3 = 60). Đã tính các lần thử lại của pipeline |
| | Tỷ lệ đạt ngay lần đầu | Trong các biến thể sinh được, tỷ lệ đạt validator ở lần sinh đầu tiên |
| | Hợp lệ cấu trúc | Đạt cả 5 check của validator: `four_options`, `one_correct`, `no_duplicates`, `latex_syntax`, `solution_latex` |
| Đúng đáp án | **Khớp đáp án (exact match)** | Một LLM giải mù từng biến thể, không xem đáp án. Tính tỷ lệ chọn đúng đáp án hệ thống gán, kèm khoảng tin cậy 95% Wilson |
| | Đối chứng | Cùng solver giải 20 câu gốc, phải khớp đáp án chính thức |
| | Checker của app tự xác minh | Tỷ lệ biến thể mà check `answer_verified` của app trả `verified` |
| Khác đề gốc | Chép nguyên câu gốc | Câu hỏi và bộ phương án trùng câu gốc sau khi bỏ `\left`/`\right`, `$`, ngoặc nhọn và khoảng trắng |
| | Có đổi số liệu | Dãy số xuất hiện trong câu hỏi và phương án khác dãy số của câu gốc |
| Tốc độ | Thời gian mỗi câu gốc p50/p95 | Blueprint + sinh 3 biến thể + validator, chạy tuần tự. Báo riêng cho mọi câu và cho câu sinh được ít nhất một biến thể |
| | Số request Gemini | Tổng số request của cả lượt chạy |

## Cách chạy

Chạy từ thư mục `benchmark/`. Bước 1 gọi Gemini thật qua gateway của app. Mỗi câu gốc tốn khoảng 2–4 request, và có thể lên tới 11 request khi phải thử lại. Script không in hay lưu key.

```bash
RUN=results/$(date +%F)
mkdir -p $RUN
# 1. Sinh biến thể (cần backend deps và file .env có GEMINI_API_KEY)
python run_generation.py ../backend ../.env data/seeds.json $RUN/generation.json --versions 3
# 2. Tạo đầu vào cho solver
python prepare_eval.py data/seeds.json $RUN
# 3. Cho một LLM giải mù theo prompts/solver.md → $RUN/solver.json
# 4. Tính metric
python metrics.py data/seeds.json $RUN/generation.json $RUN/solver.json $RUN
```

`run_generation.py` ghi kết quả sau từng câu. Nếu chạy lại, script bỏ qua các câu đã sinh xong.

Test offline cho `metrics.py`, không gọi API: `python -m pytest benchmark/tests -q` từ gốc repo.

## Kết quả

- [2026-12-22](results/2026-12-22-question-types/REPORT.md): câu đúng/sai và trả lời ngắn, bộ câu gốc riêng `data/seeds_typed.json`, chạy với `--parallel 4`.
- [2026-12-12](results/2026-12-12/REPORT.md): bộ đề chỉ gồm câu trong phạm vi MVP, metric rõ ràng. **Dùng số liệu này.**
- [2026-12-04](results/2026-12-04/REPORT.md): bộ đề cũ (có câu ngoài phạm vi) và bộ metric cũ, có rubric do LLM chấm. Giữ lại để tham khảo.

## Giới hạn

- Solver là LLM, không phải người. Mọi biến thể mà solver không khớp đáp án đều được kiểm tay và ghi trong report.
- 20 câu gốc là mẫu nhỏ, nên báo kèm khoảng tin cậy và không so sánh các chênh lệch nhỏ.
- Chưa có difficulty index hay discrimination theo lý thuyết khảo thí cổ điển (CTT), vì cần học sinh làm thật.
