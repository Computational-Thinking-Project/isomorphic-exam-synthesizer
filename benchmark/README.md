# Mini benchmark: sinh đề đẳng cấu

Bộ benchmark nhỏ để đo pipeline sinh đề (Blueprint, sinh biến thể, validator), kèm kết quả chấm tay và khảo sát người dùng. Mục tiêu là có số liệu lặp lại được sau mỗi thay đổi lớn của prompt, model hoặc validator. Bộ này không dùng để xếp hạng model.

## Kết quả chính

| Câu hỏi | Kết quả | Mẫu | Báo cáo |
|---|---|---|---|
| Đáp án có đúng không? | **22/22** đúng theo cả hai người giải tay (Wilson 95%: 85,1–100%) | 1 đề, 22 câu, ba dạng | [31/12](results/2026-12-31-hand-check/REPORT.md) |
| Có tương đương câu gốc không? | 15 câu đạt mọi tiêu chí, 5 câu lệch nhẹ, 2 câu lệch nặng; kappa gộp 0,78 | Như trên | [31/12](results/2026-12-31-hand-check/REPORT.md) |
| Sinh được đề chuẩn không? | **97,0%** (64/66, Wilson 95%: 89,6–99,2%): trắc nghiệm 36/36, đúng/sai 10/12, trả lời ngắn 18/18. 1/3 mã đề đủ 22 câu | 22 câu gốc × 3 biến thể | [31/12](results/2026-12-31-exam-form-solution-check/REPORT.md) |
| Mất bao lâu? | p50 19,1 s, p95 46,0 s mỗi câu gốc, 63 request Gemini | Như trên, Gemini báo 503 19 lần | [31/12](results/2026-12-31-exam-form-solution-check/REPORT.md) |
| Người dùng thấy sao? | Hài lòng chung **4,00/5**; 24/29 người tự báo làm được đề hoàn chỉnh | 29 người | [30/12](results/2026-12-30-survey/REPORT.md) |

## Dữ liệu

| File | Nội dung |
|---|---|
| `data/seeds.json` | 20 câu trắc nghiệm bốn phương án (mã S) |
| `data/seeds_exam.json` | **Đề chuẩn 22 câu** theo cấu trúc thi tốt nghiệp THPT: 12 trắc nghiệm, 4 đúng/sai, 6 trả lời ngắn, lấy từ hai file kia |
| `data/seeds_typed.json` | 10 câu đúng/sai (mã T) và 10 câu trả lời ngắn (mã A) |

**Câu trắc nghiệm** chỉ thuộc phạm vi MVP là Đại số và Giải tích THPT (xem `docs/planning.md`).

- **Nguồn:** dataset [VNHSGE](https://github.com/Xdao85/VNHSGE), đề thi tốt nghiệp THPT Toán 2022 và 2023, mã đề 101. Trường `source` và `source_url` của mỗi câu chỉ tới câu gốc.
- **Chủ đề:** tích phân và nguyên hàm (7), hàm số và đạo hàm (6), mũ và logarit (4), số phức (2), cấp số (1). Mức độ: 14 câu nhận biết, 6 câu thông hiểu.
- **Chọn câu:** bỏ câu cần hình, đồ thị hoặc bảng, và câu ngoài phạm vi (Oxyz, hình không gian, tổ hợp và xác suất).
- **Kiểm đáp án:** đáp án lấy từ dataset và đã được giải lại để kiểm (`key_checked`).

**Câu đúng/sai và trả lời ngắn** do nhóm viết, đáp án kiểm bằng SymPy.

Lịch sử: lần chạy 04/12 dùng bộ cũ, có 7 câu ngoài phạm vi (S05–S08, S10, S18, S19). Ngày 12/12 các câu này được thay bằng S21–S27 của đề 2023.

> Dao, X.-Q. et al. *VNHSGE: VietNamese High School Graduation Examination Dataset for Large Language Models.* arXiv:2305.12199, 2023.

## Metric

| Nhóm | Metric | Cách đo |
|---|---|---|
| Đúng đáp án | **Khớp lời giải tay** | Hai người giải độc lập, không thấy đáp án hệ thống. Tính riêng từng người, kèm khoảng tin cậy 95% Wilson. Câu đúng/sai chỉ tính đúng khi đúng cả bốn ý |
| Giống câu gốc | Mức lệch theo bốn tiêu chí | Hai người chấm theo rubric bên dưới. Báo số câu ở từng mức, số ô chấm trùng nhau và Cohen's kappa không trọng số |
| | Chép nguyên câu gốc | Câu hỏi và phương án trùng câu gốc sau khi bỏ định dạng LaTeX và khoảng trắng |
| | Có đổi số liệu | Dãy số trong câu hỏi và phương án khác dãy số của câu gốc |
| Sinh đề | Tỷ lệ sinh thành công | Số biến thể sinh được / số yêu cầu, đã tính các lần pipeline thử lại |
| | Số mã đề đủ câu | Số biến thể mà cả 22 câu của đề chuẩn đều sinh được |
| | App tự tính lại được đáp án | Số biến thể có check `answer_recomputed` hoặc `answer_verified` trả `verified` |
| | Tỷ lệ đạt ngay lần đầu | Trong các biến thể sinh được, tỷ lệ đạt validator ở lần sinh đầu tiên |
| | Hợp lệ cấu trúc | Đạt cả 5 check: `four_options`, `one_correct`, `no_duplicates`, `latex_syntax`, `solution_latex` |
| Tốc độ | Thời gian mỗi câu gốc p50/p95 | Blueprint, sinh biến thể và validator, chạy tuần tự |
| | Số request Gemini | Tổng số request của cả lượt chạy |
| Người dùng | Điểm 1–5 | Trung bình của người chấm được; "không đánh giá được" báo riêng, không tính là 0 |

Các lượt chạy từ 04/12 đến 13/12 đo độ đúng đáp án bằng cách cho một LLM giải lại, không phải người. Báo cáo của từng lượt ghi rõ cách đo. **Không so trực tiếp** các số đó với kết quả giải tay ngày 31/12.

### Rubric so với câu gốc

| Tiêu chí | PASS | MINOR | MAJOR | CRITICAL |
|---|---|---|---|---|
| Mục tiêu học | Cùng một kiến thức | Cùng chủ đề, cách hỏi hơi khác | Lệch mức độ nhận thức | Sang kiến thức khác |
| Cách giải | Giải được theo cách của câu gốc | Thêm một bước nhỏ | Không còn cần cách giải của câu gốc | Cách giải của câu gốc không dùng được |
| Khối lượng tính | Gần như bằng nhau | Số lớn hơn chút, máy tính cầm tay vẫn làm được | Số xấu, tốn thêm nhiều thời gian | Không tính được |
| Phương án nhiễu (chỉ trắc nghiệm) | Cả 3 phương án sai gắn với lỗi hay mắc | 2 trên 3 phương án gắn với lỗi hay mắc | Phương án sai lộ liễu hoặc vô lý | Hai phương án trùng giá trị hoặc cùng đúng |

## Cách chạy

Chạy từ thư mục `benchmark/`, với Python đã cài thư viện của backend.

### 1. Sinh biến thể

Bước này gọi Gemini thật qua gateway của app. Mỗi câu gốc tốn khoảng 2–4 request, có thể tới 11 khi phải thử lại. Script không in hay lưu key.

```bash
RUN=results/$(date +%F)
mkdir -p $RUN
python run_generation.py ../backend ../.env data/seeds_exam.json $RUN/generation.json --versions 3
python exam_metrics.py data/seeds_exam.json $RUN
```

Kết quả được ghi sau từng câu; chạy lại thì script bỏ qua các câu đã sinh xong. `--parallel N` chạy N câu cùng lúc, nhưng khi đó không dùng số đo thời gian.

### 2. Chấm tay và tính kết quả

1. Sinh một biến thể mỗi câu (`--versions 1`), xếp thành đề. Đưa cho hai người cùng đề và phiếu, không kèm đáp án hệ thống.
2. Mỗi người giải xong cả đề rồi mới xem câu gốc và chấm theo rubric.
3. Nhập vào `answers.csv` và `ratings.csv` theo mẫu ở [results/2026-12-31-hand-check](results/2026-12-31-hand-check/). Đánh số người chấm 1 và 2, không ghi tên.
4. Tính kết quả, không gọi API:

```bash
python hand_check.py $RUN
```

Script báo lỗi nếu còn ô trống, mức chấm không hợp lệ, hoặc câu trong phiếu không khớp `generation.json`. Nó ghi `metrics.json` và `items.csv`.

### 3. Khảo sát

```bash
python survey_metrics.py ../docs/evaluation/data/survey.csv results/2026-12-30-survey
```

File trả lời đã bỏ họ tên, thời gian và phần tự luận.

### 4. Test

```bash
python -m pytest benchmark/tests -q
```

Chạy từ gốc repo, không gọi API. Test tính lại kết quả chấm tay, đề chuẩn và khảo sát từ dữ liệu gốc rồi so với `metrics.json` đã công bố.

`prepare_eval.py`, `metrics.py` và `prompts/solver.md` là công cụ của cách đo cũ bằng LLM, giữ lại để tính lại được các báo cáo cũ.

## Các lượt chạy

| Ngày | Nội dung | Ai kiểm đáp án |
|---|---|---|
| [31/12, tính lại lời giải](results/2026-12-31-exam-form-solution-check/REPORT.md) | Đề chuẩn, 22 câu gốc × 3 biến thể, bản mới nhất | Không chấm tay |
| [31/12, đề chuẩn](results/2026-12-31-exam-form/REPORT.md) | Như trên, bản `6b15ccd9` | Không chấm đáp án |
| [31/12, chấm tay](results/2026-12-31-hand-check/REPORT.md) | Đề 22 câu, ba dạng, bản `6b15ccd9` | **Hai người giải tay** |
| [30/12](results/2026-12-30-survey/REPORT.md) | Khảo sát 29 người dùng | Không áp dụng |
| [22/12](results/2026-12-22-question-types/REPORT.md) | Câu đúng/sai và trả lời ngắn, `--parallel 4` | AI |
| [13/12, solve-first](results/2026-12-13-solvefirst/REPORT.md) | Cho model giải trước khi chọn đáp án | AI |
| [13/12](results/2026-12-13/REPORT.md) | Thêm bước kiểm đáp án | AI |
| [12/12](results/2026-12-12/REPORT.md) | Bộ câu chỉ gồm phạm vi MVP | AI |
| [04/12](results/2026-12-04/REPORT.md) | Bộ câu và bộ metric cũ | AI |

## Giới hạn

- Kết quả giải tay dựa trên một đề 22 câu, nên khoảng tin cậy còn rộng. Hai người chấm là sinh viên Sư phạm Toán, chưa phải giáo viên.
- Mỗi phiên bản mới chạy đề chuẩn một lần. Đề chấm tay sinh từ bản trước, không phải bản mới nhất. Mỗi câu gốc được sinh riêng, nên phân bố đáp án không giống khi sinh cả đề trên web.
- Người trả lời khảo sát là bạn của nhóm, nên điểm có thể cao hơn thực tế.
- Phần lớn câu trắc nghiệm ở mức nhận biết, chưa có câu vận dụng.
- Các câu gốc này cũng được dùng khi cải tiến hệ thống, nên kết quả có thể tốt hơn so với câu mới.
- Chưa đo độ khó và độ phân cách theo lý thuyết khảo thí cổ điển, vì cần học sinh làm thật.
