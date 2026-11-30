# Automated Exam Grading — Kế hoạch M2

- Nguồn yêu cầu là đặc tả Automated Exam Grading do người yêu cầu cung cấp. Phân công EXT v3.1 mô tả phần phụ thuộc EXT-03 và tiêu chí A18. [Phân công EXT v3.1](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/8fb21e6/Ke-hoach-phan-cong-EXT-v3.1-final.md)
- Workflow v0.1 proposed. Nhánh codex/omr-grading-plan vào dev. Owner, reviewer và ETA triển khai chưa chốt.

## Phạm vi và thứ tự triển khai

1. Thêm module Exam Grading độc lập để chọn đúng lượt Final Approval. Backend kiểm quyền và dùng đáp án cuối theo thứ tự in sau đảo câu và đảo phương án. Nhận JSON gồm phiên bản mẫu, SBD dạng chuỗi, mã đề và trạng thái/phương án từng câu. Phát hiện SBD trùng trong đợt, mã đề lạ và độ dài bài không khớp. Có thể kiểm bước này bằng fixture nhiều mã trước khi nhận mẫu. [Bộ đọc snapshot tại PR #118](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/3791f7f/backend/app/services/exporter/bank_snapshot.py)
2. Khi EXT-03 giao PDF thật, dùng chính mẫu đó cho Export và cấu hình nhận diện theo phiên bản. Chốt khổ giấy, tỷ lệ in, điểm định vị, vùng SBD, mã đề, thứ tự ô và các tổ hợp mã/số câu đã đối soát. V1 nhận một phiếu mỗi trang scan.
3. Dùng PDF.js render từng trang và OpenCV.js/WASM tự phục vụ, tải khi cần và chạy nhận diện trong Web Worker. Hiệu chỉnh hướng và phối cảnh, đọc ô tô, cảnh báo trang/vùng thiếu căn cứ. Hiển thị tiến độ và cho phép hủy. Giải phóng bộ nhớ sau mỗi trang và chọn giới hạn đầu vào sau benchmark. PDF và ảnh ở trên thiết bị, backend chỉ nhận JSON.
4. Cho giảng viên mở lại ảnh trang và sửa nhận diện rồi chấm lại. Ô trống ghi là không tô, được 0. Tô nhiều ô rõ ràng ghi sai, được 0. Ô mờ hoặc vết tẩy gây nhập nhằng cần duyệt. Chặn xuất khi còn phiếu lỗi. CSV gồm đúng hai cột student_id,correct_count, sắp theo SBD và giữ số 0 đầu. Đợt chấm chỉ giữ trong phiên làm việc.

## Giai đoạn 1 — Chấm một đợt từ dữ liệu nhận diện mẫu

Hợp đồng đã triển khai và dữ liệu mẫu dùng lại trong kiểm thử nằm tại [Exam Grading API](../api/exam-grading.md).

Kết quả cần bàn giao là một luồng kiểm được từ chọn lượt đã duyệt đến xuất CSV. Đầu vào thay cho bộ nhận diện là danh sách phiếu JSON có số trang và trạng thái từng câu. Chỉ cấp dữ liệu mẫu qua test hoặc môi trường phát triển. Phần này có thể bắt đầu trước khi có mẫu in.

### 1. Chốt dữ liệu mẫu và kết quả đối chiếu

- Tạo một lượt đã duyệt gồm hai mã của cùng đề. Trong fixture, mã 101 có thứ tự câu nguồn 1–2–3–4 và đáp án in A–C–D–B. Mã 102 có thứ tự 3–1–4–2 và đáp án in B–D–A–C sau đảo phương án. Lưu kết quả chấm tay độc lập với hàm chấm.
- Mỗi phiếu có số trang ổn định, SBD dạng chuỗi, mã đề dạng chuỗi và danh sách câu theo số thứ tự in. Phiên bản mẫu trong fixture chỉ nhận diện bộ dữ liệu thử. Độ dài SBD, tọa độ và miền mã đọc được trên phiếu thật chờ I-EXT-04.
- Năm trạng thái câu là `SINGLE_MARK` (một lựa chọn A–D), `BLANK`, `MULTIPLE_MARKS`, `AMBIGUOUS` và `INVALID`. Bảo toàn trạng thái khi chuyển từ backend sang màn duyệt để giảng viên phân biệt câu sai và câu cần xem lại.

### 2. Viết và kiểm hàm chấm độc lập

- Đầu vào là snapshot đã duyệt và toàn bộ phiếu trong một đợt. Dùng `DisplayVersion.code` để chọn mã trong lượt, `DisplayQuestion.question_no` và `correct_key` để chấm theo vị trí trên bản in. Mỗi lựa chọn đơn trùng đáp án được một câu đúng. Trống và tô nhiều đều cộng 0.
- Đánh dấu tất cả trang có cùng SBD. Thiếu SBD, sai mã, thiếu/thừa/lặp số câu hoặc trạng thái chưa phân giải đều tạo lỗi theo trang hoặc theo câu. Chỉ trả `correct_count` cho phiếu đủ điều kiện. Các phiếu hợp lệ cùng đợt vẫn có kết quả để xem.
- Ví dụ nghiệm thu với phiếu SBD `001001`, mã 102, lần lượt tô B, bỏ trống, tô cả A và D, tô C. Kết quả phải là 2/4. Cùng dấu tô trên mã 101 cho 0/4. Thay ô thứ hai bằng `AMBIGUOUS` thì trang cần duyệt. Sau khi xác nhận ô đó là D, mã 102 đạt 3/4.

### 3. Nối backend với nguồn đáp án của Export

- Đề xuất `GET /api/sessions/{id}/grading` trả revision của lượt, danh sách mã và số câu để mở đợt. `POST /api/sessions/{id}/grading` nhận revision, phiên bản mẫu và danh sách phiếu. Phản hồi gồm kết quả theo số trang, lỗi cần sửa và trạng thái đủ điều kiện xuất của đợt. Backend tự tra đáp án và tính lại khi gửi lại đợt.
- Dùng cơ chế xác thực và client chịu RLS như Export. Trên base của PR, điểm nối là `load_approved_export_snapshot` và `ApprovedExportSnapshot`. Cho phép lượt thuộc người dùng ở trạng thái `approved` hoặc `exported`. Khi nối đường đọc EXT, dùng cùng nguồn snapshot bất biến và ánh xạ mã như Export. Chỉ xác nhận tích hợp EXT sau khi đối chiếu một lượt thực với đáp án xuất của từng mã.
- Kiểm qua HTTP với hai tài khoản, lượt chưa duyệt, snapshot thiếu, revision sai và hai lượt trùng mã công khai. Việc đổi lượt phải đổi cả nguồn đáp án. Từ chối điểm hoặc đáp án chính thức do client gửi. Gửi lại cùng đợt phải cho cùng kết quả và không ghi lịch sử hay sửa session.

### 4. Nối màn duyệt và xuất CSV

- Từ màn Exam Grading, chọn lượt có quyền rồi hiển thị một hàng cho mỗi trang với SBD, mã đề, số câu đúng và lỗi. Khi mở hàng, hiển thị các câu cần kiểm. Giai đoạn đầu test thành phần này bằng fixture có cùng cấu trúc mà worker sẽ trả về.
- Cho sửa SBD, mã đề và lựa chọn từng câu. Ngay khi sửa, đánh dấu kết quả cũ hết hiệu lực và khóa xuất. Gửi lại toàn đợt để backend kiểm cả những trang từng trùng SBD. Nếu API lỗi, giữ dữ liệu đang sửa để thử lại. Bỏ qua phản hồi cũ nếu giảng viên đã đổi lượt hoặc sửa tiếp.
- Xuất khi toàn bộ trang đã có kết quả cho lần sửa cuối. Sắp SBD dạng chuỗi, xuất đúng `student_id,correct_count` và kiểm trực tiếp nội dung CSV có `001001`. Khi bắt đầu đợt mới trên cùng lượt, danh sách phiếu bắt đầu rỗng.

### 5. Mốc bàn giao và bằng chứng

| Mốc | Điều kiện bắt đầu | Bằng chứng hoàn thành |
| --- | --- | --- |
| Fixture và hàm chấm | Bắt đầu ngay từ quy tắc đã chốt | Unit test hai mã khớp kết quả chấm tay, bao phủ năm trạng thái và lỗi theo trang. |
| API và màn duyệt | Có cấu trúc phiếu/kết quả ở bước 1–2. UI có thể dùng mock trong lúc nối API. | Test route có xác thực và kiểm revision. Test UI sửa phiếu trùng, chấm lại, giữ bản sửa khi lỗi và khóa xuất kết quả cũ. |
| Luồng tích hợp giai đoạn 1 | API và UI cùng đọc một contract | Chạy UI → API với dữ liệu nhận diện mẫu trên một lượt test đã duyệt, đối chiếu CSV với chấm tay. Ghi head, môi trường, lệnh, kết quả và phần dùng mock trong M2/M3. |
| Chuyển sang nhận diện theo mẫu | EXT-03 giao PDF có phiên bản và thông số đối soát | Thay nơi cấp fixture bằng kết quả đọc từng trang. Giữ các ca chấm giai đoạn 1 làm kiểm thử hồi quy. |

Giai đoạn 1 có thể nghiệm thu logic chấm và luồng hiệu chỉnh bằng fixture. Bằng chứng còn phải thu riêng gồm kết quả đọc snapshot EXT thật, độ chính xác nhận diện trên giấy, tốc độ và mức RAM trên thiết bị. Lịch bàn giao phụ thuộc đợt phân công.

## Đầu vào và bàn giao

| Đầu vào | Trạng thái | Điều kiện đủ dùng |
| --- | --- | --- |
| I-EXT-04 từ EXT-03 | Chờ PDF mẫu và đối soát bản in. ETA TBD. #113 ghi TNMaker, A4 in 100%. #116 giữ omr_bubbles khóa. #117 có written_boxes. | Giao PDF đúng phiên bản, thông số vùng tô, phạm vi quyền sử dụng và kết quả in/tô/chấm nhiều mã. Chờ đầu vào này trước khi cố định tọa độ hoặc mở nhận diện. |
| Snapshot lượt đã duyệt | #118 là tham chiếu triển khai. Kiểm tích hợp còn chờ. | Xác minh dùng cùng đáp án theo lượt và mã công khai với Export trên dữ liệu thật. |

- [Thảo luận mẫu tại #113](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/113#issuecomment-7238428506) · [Plan UI #116](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/86fb8db/docs/tasks/EXT-03-UI.md) · [Bố cục #117](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/117)
- TNMaker có nhiều bố cục, gồm cả hai phiếu mỗi tờ A4. Dùng danh mục để tham khảo, lấy hình học từ artifact EXT-03. [Danh mục phiếu](https://tnmaker.net/phieu-trac-nghiem/) · [Mẫu hai phiếu trên A4](https://tnmaker.net/huong-dan/phieuchamtracnghiemngangtnmaker/)

## Tự kiểm và nghiệm thu

- So kết quả với chấm tay trên ít nhất hai mã sau cả hai kiểu đảo. Thử lượt chưa duyệt, sai chủ sở hữu, thiếu snapshot, mã lạ, SBD trùng và số câu không khớp.
- In mẫu thật, tô chì và scan bằng điện thoại lẫn máy scan. Thử SBD có số 0 đầu, phiếu xoay/nghiêng/cắt, tô mờ, tẩy, bỏ trống và tô nhiều. Đo độ chính xác, tỷ lệ sai không cảnh báo, tỷ lệ duyệt tay, thời gian mỗi trang và RAM đỉnh.
- Kiểm PDF nhiều trang, thao tác hủy, sửa rồi chấm lại, CSV và đợt thứ hai trên cùng bộ đề. Xác nhận PDF và ảnh không xuất hiện trong lưu lượng mạng.

## Bàn giao giai đoạn 1

- Đã triển khai hàm chấm, API theo lượt và màn nhập JSON dùng trong môi trường phát triển. Mẫu JSON và cách chạy nằm trong [hợp đồng API](../api/exam-grading.md).
- Trên Windows, `python -m pytest backend/tests/exporter -q` đạt 322 ca, bỏ qua 16 ca. HTTP test đi qua route và bộ đọc snapshot với DB giả lập. Kiểm trực tiếp điểm theo thứ tự in và quyền của chủ lượt.
- `npm test` đạt 643 ca. Test màn duyệt chạy component React với HTTP giả lập, bao phủ SBD trùng, sửa phiếu, thử lại khi lỗi mạng, bỏ phản hồi cũ và điều kiện xuất. Ruff, mypy, frontend lint, frontend build và kiểm diff đã đạt.
- Còn chờ kiểm trọn luồng trình duyệt với Supabase thật và snapshot EXT. Nhận diện PDF phụ thuộc bàn giao I-EXT-04.
