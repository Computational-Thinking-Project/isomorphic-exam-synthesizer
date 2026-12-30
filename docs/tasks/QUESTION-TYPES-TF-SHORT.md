# Câu đúng/sai và câu trả lời ngắn

Đề xuất ngày 22/12/2026. Nhánh `feat/question-types-tf-short`, base `dev` tại `a9b2b04e`. Trạng thái: đã làm cả 7 PR trên nhánh, chưa merge, chưa áp migration lên DB chung.

**Mục tiêu:** giáo viên nạp một đề Toán theo định dạng thi tốt nghiệp THPT hiện hành (12 trắc nghiệm, 4 đúng/sai, 6 trả lời ngắn), rồi sinh biến thể, duyệt, trộn mã, xuất file và chấm được cả ba dạng.

**Ngoài phạm vi:** hình học, Oxyz, xác suất, câu cần hình vẽ (giữ phạm vi MVP đại số và giải tích); câu tự luận; câu nhiều đáp án đúng; bộ đúng/sai không đủ 4 ý.

## 1. Hai dạng câu trong đề thật

Nguồn chính là đề chính thức 2026 mã 0101 [1], đọc trực tiếp từ bản scan, và hình phiếu trả lời mẫu [2]. Đáp án đi kèm bản scan do AI giải, không phải đáp án của Bộ, nên chỉ dùng để tham khảo.

| | Phần I | Phần II: đúng/sai | Phần III: trả lời ngắn |
|---|---|---|---|
| Số câu | 12 | 4, mỗi câu 4 ý a) b) c) d) | 6 |
| Đánh số | 1–12 | lại từ 1 | lại từ 1 |
| Thí sinh làm | chọn 1 trong A–D | mỗi ý chọn Đúng hoặc Sai | tô một số, tối đa 4 ký tự |
| Điểm [3] | 0,25/câu | đúng 1/2/3/4 ý: 0,1/0,25/0,5/1 | 0,5/câu |

### Đúng/sai

Một đề dẫn chung và bốn mệnh đề, mỗi mệnh đề có giá trị riêng. Câu 2 mã 0101 cho `f(x) = x³/3 − 5x² + 9x + 8` rồi hỏi: a) đạo hàm, b) tập nghiệm của `f'(x) = 0`, c) khoảng nghịch biến, d) giá trị cực tiểu.

Các điểm kéo theo yêu cầu thiết kế:

- **Các ý thường nối tiếp nhau:** b) dùng kết quả của a), c) dùng b). Đảo thứ tự ý sẽ làm hỏng mạch câu.
- **Ý sai được gài có chủ đích.** Ý d) nêu 37/3, là giá trị cực đại thay vì cực tiểu (−73). Biến thể phải giữ kiểu nhầm lẫn, không chỉ đổi số cho sai.
- **Không có quy tắc về số ý đúng.** Các câu đã xem có 2 hoặc 3 ý đúng, chưa gặp 0 hoặc 4. Đây là quan sát trên mẫu nhỏ, không phải luật.
- **Ý có thể là so sánh** ("nhỏ hơn 20,6 kWh"), nên không phải mệnh đề nào cũng là một đẳng thức.

### Trả lời ngắn

Đề dẫn kết thúc bằng câu hỏi có đúng một đáp số. Ví dụ câu 6 mã 0101 hỏi lợi nhuận lớn nhất, đáp số 1990. Đáp số không kèm đơn vị; đơn vị nằm trong câu hỏi. Khi cần làm tròn, đề ghi rõ hàng làm tròn và yêu cầu chỉ làm tròn ở kết quả cuối.

Phiếu có 4 cột cho mỗi câu. Dấu `-` chỉ có ở cột 1, dấu `,` chỉ có ở cột 2 và 3, chữ số 0–9 ở cả 4 cột. Phiếu mẫu tô các số `-0,5`, `0,21`, `10`, `12,2`, `1234`, `-123`. Do đó đáp số hợp lệ là:

```text
^-?\d+(,\d+)?$   và tổng độ dài ≤ 4
```

Hệ quả: `-12,5` (5 ký tự), `1/3` và `√2` không thể là đáp số. Câu có kết quả như vậy phải đổi số liệu hoặc thêm yêu cầu làm tròn.

### Chưa có nguồn xác nhận

- Cách chấm khi thí sinh tô `0,50` thay cho `0,5`, hoặc tô cả Đúng lẫn Sai. Mục 3 đề xuất quy tắc riêng.
- Bảng điểm lấy từ trang tuyển sinh, chưa đối chiếu với phụ lục Quyết định 764/QĐ-BGDĐT.
- Thay đổi cho kỳ thi 2027: chưa thấy thông báo nào. Đề thi thử 2027 đã xem vẫn theo cấu trúc 12/4/6.

## 2. Hiện trạng code

Hệ thống chưa có khái niệm loại câu. "Bốn phương án và một đáp án A–D" nằm cứng ở mọi tầng.

Đã nạp thử một đề Markdown ba phần: cả ba câu đều mang số 1, tiêu đề "PHẦN II" dính vào phương án D của câu trước, hai câu dạng mới lấy nhầm đáp án của phần I. Trình kiểm tra báo `INVALID_FORMAT`, nên hiện **không nạp được đề ba phần**.

| Tầng | Chỗ giả định A–D hoặc 4 phương án |
|---|---|
| Model | `app/models/generation.py`, `schemas.py`, `targeted.py` |
| Nạp đề | `services/parser/*`, `source_question_editing.py`, đề mẫu trong `frontend/public/templates/` |
| Blueprint | `services/blueprint/adapters.py`, `artifacts.py`, `science-blueprint.schema.json` |
| Sinh | `services/generation/{prompts,service,ai_mapping,job_repository,targeted_service}.py` |
| Kiểm tra | `check_four_options`, `check_designated_answer`, `check_duplicate_options`, `check_distractor_reasonableness`, `review_relations.py` |
| Trộn, chốt | `services/shuffler/*`, `services/finalize/*`, SQL `finalize_persist_shuffle` |
| Xuất, ngân hàng | `bundle_models.py`, `bank_snapshot.py`, `source_renderer.py`, `typst_compiler.py`, `print_layout.py` |
| Chấm | `omr_sheet.py`, `grading.py`, `features/grading/*` |

**Dùng lại được:** cột `options` (JSONB) và `correct_key` (TEXT) không có CHECK A–D; schema Blueprint đã có format `numeric`; `answer_solver` tính được đáp số cho nhiều họ câu; `answer_consistency` đã so giá trị bước cuối với đáp án.

**Giới hạn 20 câu** nằm ở khoảng 20 file Python, nhiều migration và frontend. Đề chuẩn có 22 câu nên phải nâng.

## 3. Quyết định thiết kế

### D1. Suy ra loại câu, không thêm cột

| Loại | `options` | `correct_key` |
|---|---|---|
| `single_choice` | 4 phương án | `A`–`D` |
| `true_false` | 4 mệnh đề a–d | 4 ký tự `T`/`F`, ví dụ `TTTF` |
| `short_answer` | `[]` | đáp số chuẩn hoá, ví dụ `-1,5` |

Ba dạng này không trùng nhau nên `options` + `correct_key` đủ để biết loại. Bản plan đầu định thêm cột `question_type`; khi làm PR 1 thì bỏ, vì cột đó phải đi qua mọi RPC, snapshot và hash mà không thêm thông tin nào, lại có thể lệch với hai cột kia. Quy tắc nằm ở `app/models/question_type.py` và hàm SQL `_question_answer_valid`, có test so hai bên.

**Ràng buộc bắt buộc:** hash nguồn, Blueprint đã xác nhận và `revision` của bộ đề cũ không được đổi. Có test ghi sẵn hash của câu trắc nghiệm trước khi sửa.

### D2. Nhận loại câu theo tiêu đề phần

Parser nhận `PHẦN I/II/III` (không phân biệt hoa thường, có thể in đậm hoặc là heading, có hoặc không có dòng hướng dẫn phía sau). Đề không có tiêu đề phần được xử lý y như hiện nay. Câu không khớp loại của phần thì báo lỗi kèm vị trí, **không tự đoán**.

Số thứ tự lưu trong DB vẫn chạy 1..N để không đụng khoá hiện có. Màn hình và file xuất hiển thị theo phần: "Phần II, câu 1".

### D3. Blueprint

Không thêm format mới, `schema_version` và file schema giữ nguyên:

- Trả lời ngắn dùng `numeric`.
- Đúng/sai dùng `multiple_choice` với 4 phương án, số phương án đúng bằng số ý đúng. Câu gốc không có ý nào đúng thì ghi 1, vì schema đòi ít nhất một.
- Prompt của hai loại này có thêm một ghi chú về loại câu. Ghi chú nằm trong fingerprint của riêng hai loại, nên Blueprint trắc nghiệm đã lưu vẫn dùng lại được.

### D4. Sinh câu

Mỗi loại một prompt và một response schema, vẫn một request cho mỗi câu gốc. Giữ nguyên tắc "giải trước, chọn đáp án sau":

- Đúng/sai: với mỗi ý, model giải trước rồi viết **cả bản đúng và bản sai** của mệnh đề. Code chọn bản theo mẫu có 1–3 ý đúng và tự ghép key; model không biết mẫu. Bản thử đầu tiên cho model biết trước ý nào phải đúng, và model bẻ lời giải theo ở 5/30 biến thể.
- Trả lời ngắn: đề dẫn → lời giải → giá trị chính xác → đáp số. Code tự làm tròn và so lại.

Giá trị đúng/sai của từng ý vì vậy khác nhau giữa các mã đề.

### D5. Kiểm tra đáp án

| | Trả lời ngắn | Đúng/sai |
|---|---|---|
| Cú pháp | regex ở mục 1, ≤ 4 ký tự | đủ 4 mệnh đề khác nhau, key 4 ký tự T/F |
| Tự giải | tính đáp số, làm tròn, so bằng | kiểm từng mệnh đề |
| Lời giải | bước cuối khớp đáp số; tính lại mọi đẳng thức số trong các bước | tính lại mọi đẳng thức số trong các bước |
| Không kết luận được | cảnh báo "chưa kiểm được" | cảnh báo **theo từng ý** |

Mệnh đề đúng/sai khó kiểm hơn trắc nghiệm vì không có phương án để đối chiếu. Benchmark 22/12: 56/60 biến thể sinh được, 56/56 đúng đáp án khi giải lại bằng tay, nhưng máy chỉ tự kiểm trọn vẹn được 9/56. Vì vậy cảnh báo theo từng ý là bắt buộc. Chi tiết: `benchmark/results/2026-12-22-question-types/REPORT.md`.

### D6. Trộn đề

Chỉ trộn câu trong cùng phần, giữ thứ tự I → II → III. Phần I vẫn trộn phương án như cũ. Phần II không trộn ý a–d, phần III không có gì để trộn bên trong câu.

### D7. Phiếu và chấm bài

- Thêm mẫu phiếu mới `ext03-omr-a4-v3` bố cục theo phiếu mẫu: phần I, phần II (Đúng/Sai × 4 ý), phần III (4 cột ký tự). Đề thuần trắc nghiệm vẫn dùng `v2`, phiếu đã in vẫn chấm được.
- Đúng/sai: ý bỏ trống hoặc tô cả hai tính là sai ý đó. Trả lời ngắn: so theo **giá trị số**, nên `0,50` bằng `0,5`. Chuỗi không đọc được thành số thì đánh dấu để giáo viên xem lại.
- Kết quả thêm điểm từng phần và điểm tổng. Bảng điểm là cấu hình, mặc định theo mục 1. Đề khác 12/4/6 thì hiển thị điểm thô, không tự quy về thang 10.
- CSV giữ hai cột cũ, thêm cột mới ở cuối.

### D8. Cấu trúc đề

- Chuẩn là đề Toán chính thức **12/4/6** (22 câu, 10 điểm). Giáo viên đổi được số câu từng phần, trong sức chứa của phiếu: 24 câu phần I, 8 câu phần II, 6 câu phần III, tổng 38.
- Đề chỉ có trắc nghiệm giữ giới hạn 20 câu và phiếu cũ.
- Màn nạp đề có ô chọn số câu và tải đề mẫu trống đúng cấu trúc (Word, LaTeX, Markdown). Đáp án để trống có chủ đích: nạp lại mà chưa điền thì hệ thống chỉ ra từng câu còn thiếu.
- Điểm mỗi câu không đổi theo cấu trúc, nên tổng điểm của đề khác 12/4/6 có thể khác 10. Màn nạp đề hiện tổng này.

## 4. Các PR

Mỗi PR tự chạy được và không đổi hành vi của đề trắc nghiệm. Biến `QUESTION_TYPES_ENABLED` (mặc định tắt) chặn hai loại mới ngay ở bước nạp, nên có thể merge và deploy từng phần an toàn. PR 7 mới bật biến này.

| PR | Nội dung | Xong khi |
|---|---|---|
| 1. Nền | Module phân loại và chuẩn hoá key dùng chung, migration 043 (kiểm key theo loại trong các RPC liên quan) | Test cũ xanh; hash và revision câu cũ không đổi; migration chạy sạch trên Postgres local |
| 2. Nạp đề | Parser Markdown, LaTeX, Word, PDF; đề mẫu mới; màn sửa câu nguồn | Nạp đề mẫu 3 phần ở cả 4 định dạng ra đúng loại, số câu, đáp án; đề mẫu cũ cho kết quả như trước |
| 3. Sinh và kiểm tra | Blueprint, prompt, schema, validator, sinh lại một câu | Đạt ngưỡng benchmark ở mục 5 |
| 4. Duyệt và trộn | Màn kiểm duyệt, preview, trộn theo phần, chốt, ngân hàng đề | Trọn luồng trên web tới bước chốt; mở lại được bộ đề cũ |
| 5. Xuất file | PDF, TeX, Markdown, bảng đáp án ba phần | PDF nhìn đúng, không vỡ mệnh đề qua trang |
| 6. Phiếu và chấm | Mẫu phiếu v3, nhận dạng, tính điểm, CSV | Chấm đúng phiếu tự tô gồm số âm, số thập phân, ý bỏ trống, ý tô đôi; phiếu v2 vẫn đúng |
| 7. Cấu trúc đề và bật tính năng | Nâng giới hạn 20 → 38 ở Python, SQL, frontend; chọn số câu từng phần; bật biến | Một đề 12/4/6 đi trọn luồng trên web |

Phụ thuộc: 1 → 2 → 3 → 4 → 5 → 6 → 7. Sau PR 4, PR 5 và phần nhận dạng của PR 6 có thể làm song song.

**Điểm dừng hợp lý nếu thiếu thời gian:** hết PR 5 cộng PR 7. Khi đó đã có đề ba phần để in, chỉ chưa chấm phần II và III bằng phiếu; giao diện phải nói rõ điều này.

### Migration

- 043 cho các RPC, 044 cho giới hạn số câu.
- 043 vá 11 hàm và thay một hàm SQL theo **định nghĩa đang chạy** (`pg_get_functiondef`), không chép lại cả hàm, vì nhiều hàm đã bị đổi tên và bọc lại. Mỗi đoạn phải khớp đúng một lần, nếu không migration dừng và không đổi gì. Chạy lại an toàn. Danh sách hàm ở cuối file SQL.
- Chỉ chạy thử trên Postgres local. Áp lên DB chung khi Đạt cho GO, và áp **trước** khi deploy backend tương ứng.

## 5. Kiểm thử

- **Unit:** chuẩn hoá đáp số (`-0,5`, `0,21`, `12,2`, `1234` hợp lệ; `-12,5`, `1/3`, `,5` bị từ chối), làm tròn, tính điểm, trộn theo phần, parity hash Python và SQL.
- **Hồi quy:** toàn bộ test hiện có, cùng snapshot xuất file của một đề trắc nghiệm cũ.
- **Benchmark riêng cho hai loại:** 10 câu đúng/sai và 10 câu trả lời ngắn tự soạn thuộc đại số và giải tích, mỗi câu 3 biến thể, chỉ dùng Gemini. Mọi đáp án được người kiểm lại. Báo cáo tách riêng từng loại, không gộp với số 100% của trắc nghiệm.
- **Ngưỡng đề xuất để bật:** sinh thành công ≥ 90%; đáp án đúng ≥ 95% số câu trả lời ngắn và ≥ 95% số **ý** đúng/sai. Với 30 biến thể mỗi loại, khoảng tin cậy còn rộng, phải ghi kèm.
- **Trên web:** nạp → cấu hình → sinh → duyệt → trộn → xuất → chấm, trước khi mở mỗi PR có đổi luồng người dùng.

## 6. Rủi ro

| Rủi ro | Cách giảm |
|---|---|
| Sai giá trị đúng/sai của một ý | Kiểm từng ý, hiện trạng thái từng ý khi duyệt, benchmark do người kiểm |
| Đổi hash làm mất xác nhận Blueprint cũ | Test hash trong PR 1, chặn merge nếu lệch |
| Sót một chỗ giả định A–D trong RPC | Test tích hợp trên Postgres local cho từng RPC |
| Đụng màn hình vừa làm lại ở PR 195–198 | Tạo mỗi nhánh con từ `dev` mới nhất, báo người phụ trách giao diện trước PR 2, 4, 6 |
| Đọc nhầm phiếu phần III (ô nhỏ, nhiều ô hơn) | Bộ ảnh chụp thật, câu không chắc chắn chuyển giáo viên xem |

## 7. Đã chốt với Đạt (22/12/2026)

1. **Phạm vi:** làm cả 7 PR.
2. **Đúng/sai giữa các mã:** giá trị từng ý thay đổi như D4 (theo đề xuất).
3. **Chấm `0,50` bằng `0,5`:** có (theo đề xuất), vì đây là công cụ cho giáo viên, không phải hệ thống chấm của Bộ.
4. **Cấu trúc:** theo đề Toán chính thức 12/4/6, số câu từng phần tuỳ chỉnh được.

## Nguồn

1. [Đề chính thức môn Toán 2026, mã 0101](https://toanmath.com/2026/06/de-chinh-thuc-ky-thi-tot-nghiep-thpt-nam-2026-mon-toan.html); đối chiếu thêm [mã 0104](https://www.mathvn.com/2026/09/e-thi-tot-nghiep-thpt-2026-mon-toan-ma.html)
2. [Hình phiếu mẫu](https://tuyensinhso.vn/images/files/tuyensinhso.vn/huong%20dan%20tra%20loi%20trac%20nghiem%20tot%20nghiep%20thpt%202025.jpg) trong [hướng dẫn dùng phiếu trả lời 2025](https://tuyensinhso.vn/ban-tin/bo-gddt-huong-dan-su-dung-phieu-tra-loi-trac-nghiem-thi-tot-nghiep-thpt-2025-c410096.html)
3. Bảng điểm: cùng trang hướng dẫn ở mục 2
4. Đề thi thử 2027: [PBC mã 0101](https://www.mathvn.com/2026/12/pbc-thi-thu-toan-2027-ma-0101.html), [Lê Thánh Tông](https://toanmath.com/2026/11/de-thi-thu-tot-nghiep-thpt-2027-mon-toan-truong-le-thanh-tong-tp-hcm.html)
