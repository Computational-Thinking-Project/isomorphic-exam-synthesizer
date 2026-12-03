# Automated Exam Grading — Kế hoạch M2

- Nguồn yêu cầu là đặc tả Automated Exam Grading do người yêu cầu cung cấp. Phân công EXT v3.1 mô tả phần phụ thuộc EXT-03 và tiêu chí A18. [Phân công EXT v3.1](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/8fb21e6/Ke-hoach-phan-cong-EXT-v3.1-final.md)
- Workflow v0.1 proposed. Nhánh codex/omr-grading-plan vào dev. Owner, reviewer và ETA triển khai chưa chốt.

## Phiên bản và kết quả nghiệm thu đến 03/12/2026

M2 của author, workflow v0.1 proposed tại `7b7387f4c5034e7cf92f4591e80f8a9eb4452122`. Phần giai đoạn 1 bên dưới giữ kế hoạch và bằng chứng theo thời điểm. **Bản cập nhật này thay các trạng thái “chờ Supabase” và “chờ mẫu TNMaker” trong lịch sử.** Mục tiêu tiếp theo là chấm PDF phiếu v2 trong trình duyệt và dùng lại toàn bộ luồng duyệt, chấm và CSV của #123.

| Nguồn đã kiểm | Phiên bản và trạng thái | Hệ quả |
| --- | --- | --- |
| [#123](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/123) | Draft, head `f931db71d6a45f464530354e2fb643fea8d77e7d`, base PR ghi `34604c5b9d4ffb2f6065b92f23ce57d9da979234`. Review required, 0 review, 0 conversation/inline comment. | 5 checks thành công trên head cũ gồm backend, frontend, Docker và hai mục CodeQL. GitHub báo conflicting. |
| [dev / #136](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/136) | dev `666d106fcb60e0cbc4799fc65365818179419c78` gồm quyết định web OMR của #136, head `264e48297c0f50f71b9b1ca17c8a93037f4aefe4`. #134 đóng. | Dùng hướng web OMR trong §9 của EXT-03. Các ghi chú TNMaker là lịch sử. A18 và bàn giao I-EXT-04 vẫn áp dụng. |
| [#113](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/113) | Đã merge `2c33fd37ea5fde7ee100f78f696f7def493e3f97`, head `726400e99430cc9c1840545edf58f72627a82605`. | Contract Export I-EXT-05 được chấp nhận. G5 còn phải nối runtime và quy định cách phân phối artifact. |
| [#117](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/117) / [#116](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/116) | #117 mở, ready, head `bec0611c7262fd3589be8750f5cc55bb0e005de5`. #116 mở, Draft, head `86fb8db144d62cca5fa3f759bd8ffa9455e420cf`. | G4 có configured print layout và test khóa omr_bubbles. #116 là kế hoạch UI. Export thường phải tiếp tục chạy khi OMR bị khóa. |
| [#135](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/135) | Mở, ready, head `64d3e3a283f737621c36342de7ba5ad0de9a1c7a`, stacked trên #117 tại SHA trên. | M6 approve renderer. Tác giả báo 902 pass/1 skip. Test render pixel đối chiếu hình học, chưa đo độ chính xác bộ đọc. Bản thực thi xuất **omr_sheet.pdf độc lập**, cập nhật mô tả chèn phiếu vào đề trong tài liệu cũ. |
| [#114](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/114) / [#126](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/126) | #114 đã merge `8b427bdb8cb9cf6ffa53b80bca3e346d8a829a89`, head `dfe9d08e9d8aab27d7617100bf3ec2be72a8d807`. #126 đã merge, head `e54a55fc58725dd64d1aea2f4cdcc5c53d42697b`. | Migration 030/031, backfill và Approve EXT có trên dev. Test tích hợp mới phải dùng ext04_approve_session qua đường Approve được cấp quyền. |
| [#118](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/118) / [#132](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/132) | #118 mở, ready, head `8602d1da599ab794ea28fefc075a83bcf2e0f2cf`, stacked trên #117. #132 G2 đã merge, head `a449e07d38caf9445010df1dfe184e3bf2f9bdb6`. | Reader G3 có test nguồn Bank và revision. Tác giả báo 945/1 skip và 1025/11 skip cho các suite ở head mới. Rehearsal PG15 mà reviewer đã kiểm ở 31f1aa4 chưa đi qua grading route. Chưa thấy PR G5 runtime trong danh sách đến #137. |

**Baseline đã chạy trước M2 này.** Trên Windows, Edge → Vite → FastAPI → Supabase Docker thật tại `f931db7`, hai tài khoản, cả hai mã đảo câu/phương án. Đối chiếu tay 101 = BCA, 102 = AAD. Phiếu đạt 2/1, sửa rồi khóa xuất, chấm lại đạt 3/1. File tải thực tế giữ `001001,3` và `001002,1`. GET/POST chéo hai chiều trả 404. Cùng dấu tô ở mã 101 của hai lượt cho 1 và 0 đúng bản in. Đã kiểm revision, lượt chưa duyệt, thiếu đáp án, trường giả mạo, giới hạn batch/SBD, trạng thái tô và log local. Suite exporter 322 đạt/16 bỏ qua, PG15 10 đạt và 12 subtest đạt, frontend 643 đạt, Ruff/mypy/lint/build/diff đạt. Đây là nghiệm thu legacy trên head nêu trên. Lượt lập M2 dùng so sánh Git, code, tests và trao đổi PR, chưa chạy sản phẩm ở bản ghép mới.

### Đồng bộ nhánh khi được giao triển khai

Merge-base là SHA base #123 bên trên, 3 commit riêng của #123 và 64 của dev. So sánh ba phía cho hai xung đột văn bản. Trong `backend/app/main.py` giữ cả import/đăng ký grading router của #123 và Bank/reuse router của dev. Trong `docs/change_log.md` giữ DEC-OMR-001 lẫn quyết định web OMR và các mục mới. `frontend/src/App.jsx` cùng thay đổi nhưng tự ghép được về văn bản. Kiểm PublicEntryShell/landing mới, ProtectedRoute và route grading cạnh Export. Code chấm, CSV, UI và hợp đồng JSON là phần riêng của #123. Dev bổ sung Bank/Approve, R09, landing và PDF ingest nguồn đề phía server. PDF ingest không đáp ứng ràng buộc scan tại thiết bị.

Đề xuất tiếp tục #123, merge dev đã kiểm **vào nhánh tính năng** khi bắt đầu triển khai, ghi hai SHA và SHA kết quả. Một PR mới stacked sẽ phải mang cùng hợp đồng và chạy lại cùng baseline, hiện không có lợi ích cụ thể. Trước sync kiểm lại head, diff và working tree. Sau sync kiểm route/owner, legacy có backfill, nguồn điểm, entry UI và full build trước khi thêm dependency. Chỉ dùng lượt thử đã xác định legacy khi loader còn đọc projection MVP. Lượt EXT mới approved trên dev cần phân loại đáng tin cậy trước khi cho chấm. Xem E bên dưới.

## Kế hoạch ban đầu và lịch sử giai đoạn 1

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

## Thiết kế để triển khai trên #123

### Ranh giới dữ liệu và danh tính phiếu

```text
Thư viện → lượt đã duyệt → GET grading (quyền người dùng, revision, mã công khai, số câu)
                                   ↓
PDF trên máy → PDF.js → từng trang → worker OMR + geometry v2 → bản nháp theo trang
                                                                     ↓
                          ảnh đối chiếu tại chỗ ← giáo viên duyệt/sửa → POST grading
                                                                     ↓
                                       backend đọc snapshot đã khóa → điểm → CSV
```

**Ràng buộc lượt.** Giữ cố định tài khoản, session ID và revision khi mở đợt. Màn hình in rõ tên lượt, mã hợp lệ và số câu. Phiếu trắng dùng chung cho nhiều mã. Hai lượt cùng mã 101 và cùng số câu có thể cho ảnh hoàn toàn giống nhau. RLS bảo vệ dữ liệu của lượt được chọn, nhưng không chứng minh tờ giấy đến từ lượt đó. Đề xuất giáo viên tách tập scan theo lượt và xác nhận nguồn tập phiếu cùng phiên bản mẫu trước khi gửi. Trang có lai lịch chưa rõ phải đối chiếu lại với tập gốc hoặc scan lại. Nếu yêu cầu nghiệp vụ là chứng minh tự động nguồn gốc từng tờ thì phải chờ EXT-03 thống nhất thay đổi bản in.

**Lấy geometry.** Cho thử nghiệm, xuất JSON từ đúng commit producer bằng `omr_template(n)` cho từng n hỗ trợ, lưu fixture sinh tự động kèm SHA nguồn. Kiểm parity bằng tái sinh và so JSON chuẩn hóa. Với bản dùng thật, ưu tiên cùng artifact JSON do Export cung cấp cho mẫu của lượt khi contract phân phối đã chốt. Nếu G5 chưa phân phối JSON, có thể đóng gói cùng frontend các asset công khai được sinh từ producer, khóa theo version/count. Liên kết phiên bản với artifact/lượt có bằng chứng hoặc cho giảng viên xác nhận rõ trong pilot. GET grading hiện có chỉ xác nhận revision và các cặp mã/số câu. Không suy rằng GET đã trả phiên bản phiếu. Chỉ xem xét thêm metadata phiên bản tùy chọn vào GET hiện hữu nếu bản tích hợp cần và owner đồng ý. Không mở endpoint hình học riêng ở bước đầu.

Kiểm schema trước khi render gồm đúng version được hỗ trợ, mm/gốc trên trái, kích thước giấy, các tâm/radius hữu hạn trong trang, đủ marker và cột chữ số, đủ A–D, câu 1..n không lặp. Đối chiếu n theo mã thực đọc với metadata của lượt. Khi các mã có n khác nhau, chỉ đọc trường mã dùng chung trước rồi chọn geometry tương ứng, hoặc yêu cầu tách đợt theo n nếu chưa xác minh lưới chung. So mẫu in (cả hàng cuối dự kiến và vùng hàng ngoài n) để phát hiện số hàng thừa/thiếu khi ảnh đủ tốt. Bốn góc và marker bất đối xứng chỉ giúp căn trang và chọn hướng. Mẫu có cùng bố cục, vùng bị cắt hoặc số hàng không phân biệt rõ cần xác nhận bằng bản gốc. Không tự chọn version gần nhất.

### Render, tài nguyên và hủy

Frontend #123 dùng React/JS, Vite 5 và Node test. Không thấy thư viện hoặc worker nhận diện PDF có thể tái dùng ở head này. Giữ `services/api.js` cho JSON. Khi triển khai mới chọn và pin bản PDF.js cùng worker tương ứng, một bản OpenCV.js/WASM chạy được trên Edge đích, kiểm license, asset URL, MIME WASM, CSP hiện có và build production. Tải động khi mở PDF, phục vụ asset cùng origin. Khởi tạo WASM một lần cho worker, đợi runtime ready, báo lỗi tải/khởi tạo và cho thử lại. [PDF.js](https://mozilla.github.io/pdf.js/examples/) · [Worker trong Vite](https://vite.dev/guide/features.html#web-workers) · [OpenCV.js](https://docs.opencv.org/4.x/d5/df1/tutorial_js_some_data_structures.html)

- Giữ một `File` trong RAM, đọc local bằng PDF.js, chỉ raster một trang tại một thời điểm. Dùng viewport tính cả PDF rotation, đo theo kích thước A4 chuẩn hóa, không nhân theo devicePixelRatio. Gửi bitmap có thể chuyển quyền sở hữu hoặc buffer RGBA qua transfer list cho worker nhận diện. PDF.js dùng worker phân tích riêng. Mở ảnh preview bằng render lại trang đang duyệt từ document/File, chỉ giữ một bản kích thước màn hình.
- Đề xuất benchmark 150/200/300 ppi. Ở 200 ppi, A4 khoảng 1654 × 2339, bán kính ô 2,4 mm khoảng 19 px, một buffer RGBA khoảng 15 MiB. 300 ppi tăng số pixel 2,25 lần. Chọn mức thấp nhất đạt độ chính xác trên bản scan giữ riêng. Phóng to không khôi phục nét bị mất trong ảnh nguồn.
- Ngưỡng thử ban đầu cho Edge desktop: 100 trang theo giới hạn API, 8,8 triệu pixel đầu ra/trang (A4 300 ppi), một trang đang xử lý, 32 MiB PDF cho pilot để giới hạn bản sao byte trước giải mã. Đây là giả thiết đo, không phải cam kết production. So scan nén JPEG và PDF ảnh lớn, đo thời gian mở file, p50/p95 mỗi trang, đỉnh RAM/tab và thao tác hủy trên máy mục tiêu. Chốt lại ngưỡng byte/pixel và timeout theo số đo. Tách đợt rõ ràng khi quá giới hạn, kiểm byte JSON cuối cùng ≤256 KiB trước POST, không cắt trang âm thầm.
- Kiểm byte trước đọc, kiểm parse PDF, số trang, viewport hữu hạn và diện tích trước tạo canvas. PDF hỏng/rỗng, mã hóa cần mật khẩu hoặc tính năng không hỗ trợ trả lỗi cụ thể. Bật giới hạn ảnh giải mã của PDF.js khi bản pin hỗ trợ, chặn tài liệu có ảnh cần thiết bị bỏ qua. Ngắt worker/document khi quá thời gian hoặc thiếu bộ nhớ. Tránh chạy JS/annotation và lấy tài nguyên ngoài file.
- Giao thức local đề xuất: `recognize {runId,page,geometry,bitmap}` → `pageResult {runId,page,draft,issues}` hoặc `pageFailed {runId,page,reason}`. Tiến độ có bước mở, render, đọc, số trang hoàn tất/tổng. `cancel` dừng xếp trang, hủy RenderTask, terminate worker đang chạy phép CV đồng bộ, destroy loading task/document. Trong finally giải phóng Mat, MatVector và đối tượng con sở hữu bộ nhớ, close bitmap, thu canvas và revoke object URL. Bỏ mọi callback có runId cũ. Lỗi một trang giữ hàng tương ứng, cho xem ảnh và làm lại.

### Nhận diện và độ tin cậy

1. Chuyển grayscale, hiệu chỉnh nền cục bộ và thử ngưỡng thích nghi cho marker. Tìm contour đậm, lọc tứ giác lồi, độ vuông, độ đặc và diện tích tương đối so với giấy. Chấm các bộ bốn góc theo khoảng cách, tỷ lệ A4 và kích thước in. Giữ đủ vùng ngoài marker chứa chi tiết cần kiểm.
2. Thử cả bốn hoán vị quay 0/90/180/270. Với mỗi hướng, tính homography từ tọa độ mm đến ảnh, kiểm vùng marker bất đối xứng đúng vị trí/kích thước và duy nhất. Kiểm cả cạnh marker hoặc tâm ô in độc lập vì bốn tâm dùng để fit luôn có thể cho sai số gần 0. Hai nghiệm ngang nhau, trang phản chiếu, góc thiếu hoặc vùng cần đọc ngoài ảnh đều làm trang thất bại. Chỉ warp một lần về lưới mm đã chọn.
3. Với từng tâm, đo độ tối và tỷ lệ pixel tối trong đĩa nhỏ hơn vòng in. Loại đường viền và giảm ảnh hưởng chữ in nhạt. Chuẩn hóa bằng vùng giấy lân cận, mức đen marker và mẫu ô trắng đã render. Giữ hai ngưỡng trắng/tô cùng miền bất định và khoảng cách giữa hai lựa chọn. Kiểm nhiễu, nét chì mảnh, nền tối và dấu tẩy. Không dùng lựa chọn đậm nhất làm mặc định.
4. Một dấu rõ, các ô khác rõ trắng → `SINGLE_MARK`; toàn bộ ô đọc được và rõ trắng → `BLANK`; nhiều dấu rõ → `MULTIPLE_MARKS`; mờ, tẩy hoặc hai mức sát nhau → `AMBIGUOUS`; ROI hỏng/không quan sát đủ → `INVALID`. Hai trạng thái trắng/tô nhiều có quy tắc điểm 0 đã nghiệm thu. Với SBD và mã đề, đọc cột từ trái sang phải, giữ chuỗi kể cả 0 đầu. Chỉ một chữ số rõ mỗi cột mới sinh ID. Còn lại trả null và vị trí cột cần xem trong UI. Độ dài sáu chữ số áp dụng cho mẫu pilot v2, không siết schema SBD JSON legacy.
5. Căn trang thất bại không tạo danh sách câu trắng. Giữ trạng thái lỗi riêng ở client. Bắt buộc scan lại hoặc duyệt nhập lại từng trường từ ảnh rõ, xác nhận đúng mẫu/lượt trước khi chuyển thành bản nháp hợp lệ. Ảnh không đủ đọc thì cả đợt tiếp tục khóa xuất. Hiệu chuẩn trên ảnh tổng hợp có nhãn rồi khóa tham số và thử trên thiết bị/người tô chưa dùng để hiệu chuẩn. Ưu tiên chuyển sang duyệt tay khi chưa chắc.

### Màn duyệt, nguồn điểm và quyền

- Mở rộng `frontend/src/features/grading/GradingPage.jsx` và test cùng thư mục. Giữ `GradingView`, `grade`, `invalidateResult`, `updatePage`, `gradingCsv` và cơ chế remount theo tài khoản/lượt. Một trang PDF tương ứng một hàng ổn định, có lý do cần xem và ảnh đối chiếu. Khi sửa trong lúc chấm, hủy POST, xóa kết quả và khóa CSV ngay. Chỉ mở lại sau phản hồi của revision/run hiện tại, đủ mọi trang và `can_export` từ server.
- Đổi file hoặc bắt đầu đợt mới làm mất hiệu lực run cũ ngay từ lúc chọn, dọn preview/batch/điểm. Đổi lượt hay tài khoản hủy cả render và HTTP. Giữ bản sửa khi lỗi mạng. Revision đổi thì lấy lại GET và xác nhận lại ràng buộc lượt/mẫu trước khi chấm. Trong lúc đang nhận diện, khóa sửa hoặc chỉ cho sửa sau khi dừng để kết quả worker không ghi đè bản sửa. Không cho xuất tập con nếu còn một trang thất bại.
- Chỉ gửi `{revision,template_version,pages}` khi chấm. Backend giữ chủ quyền điểm và khóa đáp án, từ chối trường thừa. Không gửi ảnh, confidence, tên file, dữ liệu debug hoặc crop. Giữ riêng lỗi trang chưa thể chuyển thành `GradingBatch`. Không thêm bảng, lưu lịch sử, công việc nền hay file scan. Không log SBD/payload ở browser, API, error reporting. Kiểm network gồm cả request bị hủy, form, beacon, console và telemetry lỗi.
- Trong `frontend/src/App.jsx`, `sessionPaths.js` và điểm vào Export, cho PDF xuất hiện theo capability triển khai đã chốt cho lượt đủ điều kiện. Đường nhập JSON fixture tiếp tục giới hạn DEV. Kiểm trực tiếp deep link trong build production và session không đủ quyền. Sau sync dùng cấu trúc route/Export thực tế của dev.

## Gói công việc, đầu vào và bằng chứng

Mọi tiêu chí cho nhận diện dưới đây là đề xuất M2. Có thể bắt đầu A, chuẩn bị B và xây fixture cho E độc lập ngay khi được phép triển khai. Không cần chờ kết quả in thật để viết reader.

| Đầu vào | Phân loại cho #123 | Điều kiện sử dụng |
| --- | --- | --- |
| Baseline JSON, component duyệt, CSV, snapshot legacy | Có sẵn ngay | Dùng đúng head, lặp lại A trên bản đồng bộ. |
| PDF trắng + JSON v2 + script tạo sample pack | Có trên nhánh chưa merge | Pin #135, dùng cùng producer. Cho phép mọi phép thử B/C và chuẩn bị D. |
| Số chữ số SBD, cách giáo viên xác nhận tập scan thuộc lượt, người nhận trách nhiệm reader và cách gắn version với lượt | Cần xác nhận hợp đồng | Dùng 6 cột theo bản in v2 để thử. Cần EXT-03/đầu mối I-EXT-04 xác nhận phạm vi trước phát hành. Nếu bắt buộc chứng minh tự động danh tính, contract giấy hiện tại chặn riêng khả năng đó. |
| Backend Bank/Finalize 030/031, Approve và R09 | Có sẵn trên dev | Chuẩn bị DB local từ migration + backfill đúng head. Phân biệt cấp quyền của caller với verifier provenance. |
| G3 shared reader, G5 route/package và manifest liên kết artifact | Chỉ chặn tích hợp tương ứng | G3 ở #118. Chốt API loader chung với Export. Cần G5 hoặc cách bàn giao JSON đã xác nhận để chứng minh luồng Export sản phẩm. |
| Phiếu tô thật, ground truth, máy scan/điện thoại và Edge đích | Chỉ chặn nghiệm thu cuối | Dùng PDF riêng của #135 để in thử khi request Export vẫn khóa. Giao số liệu theo version/count/mã/thiết bị cho I-EXT-04. |
| Xung đột #123 | Chặn bản tích hợp có thể merge | A xử lý trên nhánh tính năng. Thiết kế, tạo corpus và thử template không cần chờ các PR khác. |

### A — Đồng bộ và bảo vệ luồng legacy

Dùng ba file đã nêu ở phần đồng bộ. Chạy `python -m pytest backend/tests/exporter -q`, suite `backend/tests/migrations/test_export_snapshot_pg.py` với PostgreSQL local, các test Bank/Approve liên quan 030/031, Ruff/mypy, `npm test`, lint, build, `git diff --check`. Kiểm đăng ký từng route một lần, frontend protected routes sau login, DEV/build. Chạy lại luồng hai người dùng, hai lượt cùng mã, GET/POST, sửa khi POST pending, CSV thực tế và các ca lỗi giai đoạn 1 trên dữ liệu legacy đã backfill. **Bằng chứng** gồm SHA ghép, lệnh và skip, bảng chấm tay, HTTP và file CSV đã đọc. Nếu regression sau 031, khoanh lại reader/RPC hoặc wiring gây lỗi trước khi tiếp tục.

### B — Một trang v2 từ PDF đến bản nháp có oracle độc lập

**Bắt đầu ngay trên artifact pin.** Producer ở `backend/app/services/exporter/omr_sheet.py`, generator `backend/scripts/omr_sample_pack.py`, test `backend/tests/exporter/test_omr_sheet.py`. Chạy generator cho số câu 1, 10, 11, 20, thêm kiểm contract JSON toàn miền 1–20. Pack có đề tổng hợp, phiếu trắng độc lập, JSON và đáp án giáo viên. Không đem đáp án của pack vào frontend/runtime. Theo contract v2, A4 210 × 297 mm, bốn ô vuông 8 mm, thanh bất đối xứng 8 × 12 mm, ô tô bán kính 2,4 mm, ba cột mã và sáu cột SBD. Footer in version và số câu để đối chiếu bằng mắt. [Contract đã kiểm](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/64d3e3a283f737621c36342de7ba5ad0de9a1c7a/docs/api/omr-sheet-template.md) · [Renderer và tests](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/135/files)

File dự kiến mới cùng thư mục `frontend/src/features/grading/`: `omrTemplate.js` (kiểm và chọn asset), `recognizePage.js` (tọa độ, marker, đo ô), `omr.worker.js` (WASM, message/cleanup), `pdfBatch.js` (PDF, render tuần tự, hủy). Chỉ thêm dependency/lock và asset runtime thật dùng ở giai đoạn triển khai. Test thuần cạnh từng module và fixture kích thước nhỏ. Chọn bản thư viện sau khi thử trên Edge dev và build, ghi version/hash.

**Oracle.** Viết manifest trước khi chạy reader, ghi source/page, SBD, code, từng dấu tô chủ ý và điểm tay. Dùng công cụ dựng ảnh độc lập để tô/biến dạng bản in theo manifest, không lấy expected từ giá trị pixel do reader phân loại. Thử 101/102 cùng mã ở lượt khác, mã biên 101/999, SBD có 0 đầu, 4 góc quay, skew/perspective, nhiễu, nền tối, scan crop, ô tô đôi, mờ/tẩy, trống, cột số thiếu/thừa, thiếu/sai marker, sai số hàng/version nếu phân biệt được. **Đạt B** khi tất cả ca rõ khớp từng ô và từng ID, mọi ca thiết kế không đọc được bị giữ để duyệt, tài liệu trộn trang vẫn giữ đủ hàng. Ghi manifest, version, SHA, output theo trang và các ca cố ý không thể phân biệt.

### C — Luồng trình duyệt, hủy và CSV

Nối B vào các file UI trong phần thiết kế. Mở PDF sau khi GET lượt hợp lệ, một thao tác chấm dùng POST hiện tại. Tái dùng `GradingPage.test.js` cho các nhánh state, thêm kiểm worker/render thật qua Edge và HTTP local. Chạy build rồi kiểm asset offline sau khi đã nạp app, lỗi WASM/worker, PDF lỗi/mật khẩu, 0 trang, quá giới hạn, tiến độ, hủy giữa render/CV, đổi file, đổi tài khoản/lượt và sửa lúc POST chờ. Chạy nhiều đợt liên tiếp, kiểm worker và bitmap được thu hồi, heap sau cleanup không tăng theo tổng số trang. Dùng batch lẫn trang tốt/hỏng, quan sát từng hàng, preview, sửa toàn bộ lỗi, chấm lại và đọc CSV. **Bằng chứng C** gồm các mốc thời gian, số trang, memory, so sánh CSV với manifest và network trace đã lọc thông tin định danh. Chỉ request asset cùng origin và API được phép, không gửi file/ảnh ra mạng.

### D — Đối soát vật lý cho I-EXT-04

In riêng phiếu từ commit #135 pin, A4 100%, tắt fit-to-page, đo lại cạnh marker và kích thước giấy. Ghi version, n, mã, máy in, thiết bị scan, thiết lập và điều kiện sáng. Dùng SBD tổng hợp; hai người ghi/đối chiếu ground truth theo phiếu trước khi chạy. Đề xuất pilot 24 phiếu vật lý khác nhau, phủ n=1/10/11/20 và ít nhất hai mã, trường hợp biên 101/999, tô sạch, chì nhạt, tẩy, nhiều dấu, bỏ trống. Mỗi phiếu thu qua điện thoại và scanner thành ít nhất 48 trang; xoay đủ bốn hướng, thêm lệch phối cảnh, crop và tập nhiều trang. Tách theo phiếu/người tô khi chia calibration và holdout để hai scan của một tờ không nằm ở hai tập. Với vật chứng thực sự nhập nhằng, ground truth là “phải duyệt”.

Báo số đúng/tổng và số bị từ chối cho SBD nguyên chuỗi, mã nguyên chuỗi và từng câu theo loại thiết bị/kịch bản. Đếm số kết quả **tự chấp nhận nhưng sai** trên tổng số trường được tự chấp nhận; báo cả số lỗi liên kết lượt. Tỷ lệ duyệt = trang cần người can thiệp / tổng trang. Đo p50/p95 giây/trang, bộ nhớ đỉnh tiến trình/tab trên máy ghi cấu hình, khả năng hủy. Ghi số mẫu cho từng phép đo. Nếu trình duyệt không cho đo RAM, ghi rõ công cụ đã thử và giới hạn phép đo. Đề xuất holdout yêu cầu 0 lỗi tự chấp nhận sai quan sát được, 100% trang mất định vị phải chặn và 100% CSV sau duyệt khớp chấm tay. Để tránh hệ thống chuyển hết sang duyệt, đề xuất ≥90% trang sạch được tự đọc trọn đúng trên mỗi loại thiết bị. Tỷ lệ duyệt toàn tập khó và thời gian/RAM dùng để chốt ngưỡng cùng owner sau benchmark. Kết quả 0 lỗi trên mẫu nhỏ chỉ có giá trị trong tập thử. Đầu ra là bảng số đếm, thông số ngưỡng đã khóa, ca lỗi, danh sách tổ hợp đủ căn cứ và quyết định của đầu mối I-EXT-04.

### E — Điểm nối snapshot EXT và kiểm tích hợp

Điểm hiện tại là `backend/app/api/routes/grading.py::load_grading_snapshot` → `backend/app/services/exporter/private_service.py::user_snapshot_loader`. Dùng chung kết quả `ApprovedExportSnapshot` từ `snapshot_adapter.load_export_source(db,session_id,user_id,provenance_db=...).snapshot` của G3 khi tích hợp. Ưu tiên chuyển ở loader dùng chung của Export khi G5 nối, kiểm mọi caller để không làm đổi gói legacy. G3 đọc owner và trạng thái khóa trước liên kết. Link legacy đi projection cũ và giữ revision. Link EXT chỉ đọc approved_exam_snapshots qua RLS, so Bank ID/session/owner/slot, public_version_code, question_no in và correct_key sau đảo. Thiếu link/snapshot hoặc dữ liệu mâu thuẫn phải trả 409. Giữ nguyên opaque revision, không dùng nhãn số câu canonical làm vị trí in. Verifier R09 phải giao bằng chứng tin cậy cho solution trống/placeholder, reader hiện mặc định tập bằng chứng rỗng. Sai quyền giữ 403/404, dịch vụ tạm lỗi giữ khả năng thử lại. Lượt EXT lỗi không được quay lại projection để cấp điểm.

Trước khi ghép: dùng `backend/tests/exporter/test_grading.py`, các fixture trong `test_bank_snapshot.py` của #118 và receipt mẫu #114 để kiểm giao diện/DTO và lỗi. Khi ghép: dùng migrations 030/031 và backfill trên Supabase local, tạo lượt của hai Auth account bằng Approve thật. Kiểm legacy và EXT, mã trùng 101 khác khóa, đủ slot sau cả hai kiểu đảo, revision cũ, chưa duyệt, mất link/snapshot, Bank ID sai, GET/POST chéo, payload có đáp án/điểm client và thiếu provenance. So từng vị trí với đáp án **Export thực tế của cùng lượt và revision**. Chạy phần chấm mù trước khi mở answer key đối chiếu. **Đạt E** khi có SHA producer/consumer, receipt Approve, HTTP/RLS, file Export và CSV chứng minh đúng từng ca. Giữ production entry cho EXT đóng nếu chưa có bằng chứng.

### F — Nghiệm thu cuối và quyết định mở

Lặp Export → in → tô → scan nhiều trang → Edge → sửa → chấm → tải CSV, trên head tích hợp ghi rõ, phiên bản geometry, revision lượt, hash PDF/geometry thử, manifest tay và file CSV đọc lại. Ghi định lượng của D, kiểm privacy/network của C và bằng chứng của E. M3 sau này dẫn gói bằng chứng này và nêu các ca chưa đạt. #123 có thể bàn giao reader/correction đã kiểm trên pack riêng khi Export public còn khóa. EXT-03 dùng kết quả I-EXT-04 để quyết định mở `omr_bubbles` cho các tổ hợp đã chứng minh. Kiểm lại đường public sau quyết định đó. Chưa có quyết định nào ở M2 cho phép mở production.

**Đường găng.** A và chuẩn bị B bắt đầu ngay → B một trang đã biết ground truth → C luồng browser → D vật lý → F. E chạy song song khi reader và đường Approve/Export chung đủ dùng, hội tụ ở F. Mốc triển khai đầu tiên là ghi SHA dev mới, đồng bộ #123 và tái nghiệm thu A. Mốc chức năng đầu tiên là đọc đúng một phiếu v2 xoay 90° và chặn bản cố ý mất marker.

**Các quyết định cần xác nhận.** EXT-03 và đầu mối I-EXT-04 chốt sáu chữ số, một tờ/trang, cách xác nhận đúng tập/lượt và cách phân phối geometry theo bản in. Owner nghiệm thu chốt máy mục tiêu, tiêu chí pilot và miền mã/số câu sau D; owner Export chốt điểm chuyển shared loader/G5. ETA và quyết định mở tính năng còn để ngỏ. Phạm vi gồm PDF scan theo một mẫu v2, duyệt local và chấm theo lượt. OCR chữ viết, AI/ML, nhận mẫu tổng quát, QR/ID mới, lưu ảnh/lịch sử học sinh, bảng DB hoặc job nền, thay đổi nghiệp vụ Export thường và triển khai hosted nằm ngoài M2.


## Triển khai pilot sau M2

Đã ghép `dev@666d106` vào #123 ở commit local `7f90b09`. Frontend dùng geometry sinh từ #135 `64d3e3a`, PDF.js 4.10.38 và OpenCV.js 4.11.0 trong worker. Màn chấm giữ luồng xác nhận lượt, xem ảnh local, chỉnh từng câu và chỉ bật CSV sau kết quả mới. Pilot dùng các giả thiết 200 ppi, 32 MiB và một trang đang render. Production build có cờ `VITE_PDF_GRADING_PILOT` mặc định tắt.

Đã chạy Edge với PDF vector tổng hợp. Ca worker đọc đúng bốn góc xoay và khóa hai trang lỗi gồm mất marker và thừa hàng. Ca UI đi qua route FastAPI thật với Auth/DB fixture, đọc mã 102, chấm 1 câu, sửa rồi chấm 2 câu và đọc CSV `001027,2`. Network chỉ gửi JSON chấm. Các ca này chưa dùng bản scan giấy, dữ liệu Approve EXT hoặc Supabase thật trên head mới.

Backend chặn lượt có Bank link EXT hoặc thiếu link trước khi đọc nội dung. Đây là điều kiện chuyển tiếp cho giai đoạn G3/G5 chưa có trên dev. Còn cần phối hợp I-EXT-04 để chọn corpus in thật, đo độ chính xác/thời gian/RAM và chốt điều kiện mở OMR. [Hợp đồng pilot](../api/exam-grading.md#pilot-pdf-theo-mẫu-ext-03-v2)

## Checkpoint nghiệm thu cục bộ 03/12/2026

Author kiểm worktree `codex/omr-grading-plan` ở HEAD `7f90b09eedac05901538490d515f32e0e65bb9f8` cùng các thay đổi pilot chưa commit. Hai parent là `f931db71d6a45f464530354e2fb643fea8d77e7d` và `666d106fcb60e0cbc4799fc65365818179419c78`. Workflow v0.1 proposed ở `7b7387f4c5034e7cf92f4591e80f8a9eb4452122`. Bằng chứng bên dưới là tự kiểm author.

| Mốc | Kết quả và việc còn lại |
| --- | --- |
| A · Legacy đã backfill | Đã kiểm Stack local có nhãn dự án `pr123-grading-accept-f931db7`, Supabase Auth/PostgREST trên loopback, FastAPI cổng 18740, Vite cổng 18741. Dùng lại hai tài khoản tổng hợp, xác minh Bank link legacy đúng owner và không chạy lại migration trên dữ liệu live. GET/POST chéo trả 404 cả hai chiều. Mã 101 giống nhau cho điểm 1/0 theo từng lượt. GET/POST lượt reviewed và lượt mất khóa đáp án trả 409. Revision cũ và payload chứa đáp án/điểm bị từ chối. Mã lạ và SBD sai/trùng khóa CSV. |
| B · Bộ đọc | Đã so geometry với producer pin cho 1–20 câu. Trên PDF do Typst 0.11.1 dựng từ producer, nhánh nhận marker từng nhầm khung chữ số rỗng với ô định vị đặc. Kiểm thêm mật độ mực trong khung ứng viên, giữ điều kiện có đúng một marker mỗi góc và một hướng hợp lệ. Kiểm các hàng còn lại để phát hiện hàng dư, kể cả khi hàng dư liền sau bị thiếu. Edge đọc đúng 12 mẫu vector theo manifest ở 1/10/11/20 câu, gồm mẫu trắng và hai mã biên. Bộ trộn trang kiểm bốn góc xoay, mất marker và thừa hàng. Phép thử raster tổng hợp phủ lệch xiên, mất thanh định hướng, thiếu hàng và cột số thiếu/tô đôi. Cần dữ liệu scan để định lượng nhiễu, phối cảnh, nền tối, crop và dấu tẩy. |
| C · Trình duyệt | Edge 158 qua Supabase thật đọc PDF xoay 90°, mã 102, xác nhận lượt, preview cục bộ và sửa câu 2. Điểm đổi 0 → 1. CSV tải trong thư mục mới chứa đúng hai cột, giữ SBD `001027` và điểm 1. JSON hồi quy 2/1 → 3/1 cũng tải file thật. Sửa làm mất hiệu lực kết quả cũ. Đổi PDF sang JSON, hủy, đổi route và đổi người dùng qua Supabase Auth xóa batch/preview cũ. Test state kiểm response POST về muộn. Build pilot đọc PDF bằng worker cục bộ khi chặn Internet. Kiểm PDF hỏng, mã hóa, 0/101 trang, rỗng/quá 32 MiB và raster quá giới hạn. Còn cần benchmark RAM đỉnh toàn tiến trình tại máy nghiệm thu và đo batch gần 100 trang. |
| D · Bản giấy | Đã tạo bốn mẫu trắng in được từ đúng renderer pin cho 1/10/11/20 câu và tám mẫu vector tô bằng chương trình. Chờ in, tô tay và scan bằng thiết bị thực. |
| E · Snapshot EXT | GitHub xác nhận #113, #114, #117, #126, #132, #135 và #136 đã merge. #118 được Approve, còn mở tại `8602d1da599ab794ea28fefc075a83bcf2e0f2cf`. Adapter định tuyến qua Bank link nhưng route Export chưa dùng adapter, nhánh EXT chưa chuyển bằng chứng R09 vào builder. Chưa có bằng chứng G5 nối runtime lên dev. Giữ `ERR_GRADING_SNAPSHOT_UNSUPPORTED` cho EXT hoặc thiếu link. Cần G3/G5 và thử Approve → Export → grading cùng revision với hai owner. |
| F · Mở pilot | Chờ D, E và xác nhận từ đầu mối I-EXT-04. Đã kiểm trực tiếp với Edge và tài khoản thật trên bản build mặc định. Export ẩn điểm vào chấm, URL chấm chuyển theo fallback của ứng dụng. Bản build có cờ pilot đi hết luồng PDF với Supabase cục bộ, chỉ mở PDF. |

**Oracle độc lập.** Lấy nội dung chọn đúng ở vị trí canonical rồi tìm lại nội dung đó trong bốn phương án ở vị trí in. Không dùng bảng `answer_keys` làm đầu vào cho phép đối chiếu. Lượt A có khóa in 101 = BCA, 102 = AAD. Lượt B có 101 = AAA, 102 = DAA. Ca chấm chéo mã 101 chỉ tô B câu 1. PDF tổng hợp tô B, bỏ trống, tô A và D, sau đó sửa câu 2 thành A.

**Lệnh kiểm.** `python -m pytest backend/tests/exporter -q` đạt 386, skip 16. Với `RUN_POSTGRES_MIGRATION_TESTS=1`, chạy `python -m pytest backend/tests/migrations/test_export_snapshot_pg.py backend/tests/migrations/test_ext04_finalize_pg.py backend/tests/migrations/test_ext04_exam_bank_pg.py -q`, đạt 26 test và 15 subtest, skip 0. Bộ migration tạo PostgreSQL riêng. `python -m ruff check backend/app scripts/blueprint` và `python -m mypy backend/app --ignore-missing-imports` đạt. Trong `frontend/`, `npm test -- --test-reporter=tap` đạt 819, skip 0, `npm run lint` đạt và `npm run build` đạt ở mặc định và cấu hình pilot cục bộ. Build báo chunk lớn và externalize các nhánh Node của thư viện OpenCV. `git diff --check` đạt.

**Bằng chứng trình duyệt.** Script local ở `%TEMP%/pr123-pdf-omr-test`. `live-ui-account.mjs` kiểm PDF/JSON, RLS, CSV tải thật và đổi tài khoản. `live-ui-build-proxy.mjs` chạy lại PDF qua bản build có cờ pilot và proxy `/api` cùng origin. Entry JSON bị ẩn trong bản này. `browser-producer-final.mjs` kiểm corpus và giới hạn PDF trên asset đã build. `browser-lifecycle-final.mjs` dùng batch trộn và chèn lỗi worker. `producer-64d3e3a/manifest.json` giữ nhãn và SHA-256 của các mẫu Typst. Trace CDP ở luồng PDF có đúng hai POST JSON grading và không có upload PDF/ảnh. Trang chung của ứng dụng có yêu cầu stylesheet bên ngoài tới jsDelivr và Google Fonts, đã chặn trong lần thử. `grade-log-probe.mjs` thu log INFO của một FastAPI cục bộ khác dùng cùng Supabase. Ba POST 200/422/404 xuất hiện trong access log, không có token, SBD tổng hợp hoặc chuỗi nhận biết payload.

Ba lần chạy liên tiếp đợt sáu trang mất 1,24 s, 2,20 s và 8,12 s. Edge báo heap JS luồng chính sau mỗi đợt khoảng 19,8 MB, 21,5 MB và 19,2 MB. Phép đo này chưa gồm đỉnh RAM native, bitmap và worker. Fault injection kiểm worker OpenCV báo lỗi, lỗi khi gửi dữ liệu, timeout và hủy trong lúc nhận diện. Worker PDF.js bị chặn phản hồi trong lúc tải và tắt vẫn được thu hồi. Dùng render intent `print` để PDF.js không đợi animation frame của tab ẩn.

### Bước nghiệm thu bản giấy cho I-EXT-04

1. Lấy bốn file `sheet-01-blank.pdf`, `sheet-10-blank.pdf`, `sheet-11-blank.pdf` và `sheet-20-blank.pdf` trong corpus local. Có thể dựng lại bằng `render_omr_document(title=..., question_count=n)` của renderer tại `64d3e3a` và Typst. Dùng bản trắng để tô tay. Khi in A4 100%, tắt Fit to page và kiểm bốn ô định vị 8 mm.
2. In 24 tờ khác nhau theo D, gồm các mã 101 và 999, SBD tổng hợp sáu chữ số và các trường hợp tô sạch, nhạt, tẩy, nhiều dấu, bỏ trống. Hai người ghi manifest trước khi chạy. Scan mỗi tờ bằng scanner và điện thoại. Giữ một tờ mỗi trang PDF, ghi thiết bị, xoay/crop/ánh sáng, hash và nhóm calibration/holdout theo tờ.
3. Mở đúng lượt đã duyệt khớp số câu và mã đề, đối chiếu từng trường và tải CSV sau duyệt. So với chấm tay. Báo tỷ lệ tự đọc đúng, số tự chấp nhận sai, tỷ lệ cần duyệt, p50/p95 thời gian và RAM đỉnh theo thiết bị. Giao bằng chứng cho đầu mối I-EXT-04 trước khi mở `omr_bubbles`.

## Bàn giao bộ phiếu in từ dev đã đồng bộ

Author đồng bộ `origin/dev@7d3c6749c2ab8e8851af5edcbc019a8c2e5c9e44` vào #123 tại `c61588315208392f2750f21d84d040a157b90243`. Renderer đã merge có revision `a41597bd082a3cb1e30510642b7bbcf7f4f27d9e`. Dùng Typst 0.11.1 để tạo 24 mẫu riêng có mã phiếu trên tiêu đề. Geometry khớp asset 1–20 câu. PDF in và manifest nằm ở `.artifacts/pr123-omr/physical/` trong worktree, có SHA-256 trong `manifest.json`.

1. In một bản `print-all-24.pdf` hoặc sáu trang từ mỗi file `blank-01-questions.pdf`, `blank-10-questions.pdf`, `blank-11-questions.pdf`, `blank-20-questions.pdf`. Chọn A4, 100%, tắt Fit to page và in một mặt. Đo ô định vị 8 mm trên vài tờ trước khi tô toàn bộ.
2. Tô theo `marking-cards.csv`, giữ mã phiếu `Qnn-Snn` và SBD tổng hợp. Mỗi cột dùng chữ số được ghi, dấu `-` là để trống. `AD` ở câu hỏi và `01` ở cột số là tô cả hai ô. Ghi nét mờ, dấu tẩy và dấu ngoài dự kiến trong `actual-captures.csv` trước khi chạy reader. Hai người đối chiếu dấu nhìn thấy. Cột `expected_marks` dùng A–D, `-` cho trống, `MULTI` cho nhiều dấu và `?` cho ca cần duyệt. Để trống ID/mã kỳ vọng khi cột số không xác định.
3. Scan phẳng bằng scanner, đề xuất 200–300 dpi, và chụp lại mỗi tờ bằng điện thoại. Giữ đầy đủ góc, ánh sáng đều và nét rõ ở mẫu đối chứng. Xoay theo thẻ. Với mỗi phiếu `S06`, thêm một bản chụp lệch nhẹ/có bóng và một bản crop mất hoàn toàn một marker. Giữ bản đầy đủ để đối chiếu. Tối thiểu có 48 trang cho hai thiết bị, thêm tám trang lỗi chụp nếu chạy đủ bộ.
4. Nhóm PDF theo số câu và bộ capture, ví dụ scanner và điện thoại thành hai PDF riêng cho mỗi số câu. Để riêng ca bóng/crop. Mỗi trang một tờ, mỗi tờ xuất hiện tối đa một lần trong đợt chấm vì API kiểm trùng SBD. Điền chính xác tên file, thứ tự trang, mã phiếu, thiết bị, chế độ scan/chụp và nhận xét. Giữ nhóm calibration/holdout trong `manifest.json` theo phiếu. Mọi bản chụp lại của một tờ ở cùng nhóm. Giữ PDF, manifest đã duyệt và CSV cục bộ.
5. Chạy bộ đọc trên từng PDF với số câu tương ứng. So từng ID/mã/ô, số lần tự nhận sai, số trang cần duyệt và các ca mất marker. Chỉ sau khi đối chiếu, sửa bằng UI và chấm trên lượt có khóa đáp án chính thức khớp, rồi kiểm CSV. Các khóa minh họa trong manifest dùng cho bài tổng hợp, không thể dùng làm khóa cho một lượt đã duyệt bất kỳ.

Lệnh đọc và đối chiếu local, chạy tại root worktree sau khi build frontend. `python` dùng interpreter đã có của môi trường. Để kiểm CSV, thêm đường dẫn CSV vào cuối lệnh Python sau khi điền `adjudicated_id` và `correct_count` bằng khóa của lượt đã duyệt.

```powershell
$packet = Join-Path $PWD '.artifacts/pr123-omr'
$edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
node "$packet/read-capture.mjs" $packet frontend/dist $edge 'C:/path/scanner-n10.pdf' 10 "$packet/scanner-n10.reader.json"
python "$packet/compare-capture.py" "$packet/scanner-n10.reader.json" "$packet/physical/actual-captures.csv" 'scanner-n10.pdf'
```

Tại lần kiểm GitHub này #114, #117, #132, #135, #136 đã merge. #118 vẫn mở, đã Approve, head `3296cc1edd3702c610c7204fba0d722ca11ee06e`. Adapter ở #118 chưa xuất hiện trong dev, và nhánh EXT của adapter hiện vẫn gọi builder mà chưa truyền bằng chứng R09. G5 chưa có đường runtime dùng adapter cho gói và khóa đáp án chính thức trên dev. Do đó chưa đối chiếu được khóa Export và grading cho cùng snapshot EXT. Tiếp tục trả `ERR_GRADING_SNAPSHOT_UNSUPPORTED`.

### Benchmark Edge trên batch JPEG lớn

Chạy bản build cục bộ bằng Edge `158.0.4370.45` trên Windows, Intel i5-12500H, 16 luồng. Các PDF tổng hợp có 20 câu, JPEG riêng mỗi trang, 200 dpi, bốn góc xoay và mã 101/999. Dung lượng tương ứng 3,75/9,37/18,74 MiB. So chính xác SBD, mã và trạng thái từng câu với manifest tạo trước khi chạy. Đo thời gian từ gọi reader đến render, nhận diện và thu hồi worker. P50/p95 tính từ các mốc tiến độ từng trang. Bộ nhớ là tổng tiến trình Edge do CDP trả về, lấy mẫu Windows mỗi 750 ms cộng thời gian truy vấn. Working set có thể đếm lại vùng chia sẻ. Private bytes đo bộ nhớ riêng đã cấp phát và các đỉnh giữa hai mẫu có thể cao hơn.

| Trang | Tổng baseline → crop | P50/P95 crop | Đỉnh working set/private crop | Private sau cleanup crop |
| --- | --- | --- | --- | --- |
| 20 | 9,78 → 9,38 s | 458 / 777 ms | 1.836 / 1.346 MiB | 891 MiB |
| 50 | 28,04 → 37,81 s | 738 / 838 ms | 1.442 / 942 MiB | 383 MiB |
| 100 | 54,51 → 75,77 s | 750 / 843 ms | 1.192 / 893 MiB | 382 MiB |
| 100 sau lần hủy | 60,89 → 74,41 s | 736 / 827 ms | 1.076 / 758 MiB | 378 MiB |

Mỗi build nhận đúng 270/270 trang hoàn tất. Hủy sau khi gửi trang 12 vào worker giữ 11 mốc hoàn tất, thu hồi cả hai worker trong khoảng 0,9 ms baseline và 1,7 ms crop tính tới khi promise kết thúc. Ở mọi lượt, hai worker được tạo và hai worker được terminate. Private bytes sau hai lần 100 trang của bản crop lần lượt 382 và 378 MiB. Số liệu thô ở `.artifacts/pr123-omr/{baseline,optimized}.json`.

Trong phép thử xen kẽ dùng cùng OpenCV và cùng bốn ảnh raster, trung vị giảm từ 199,1 xuống 66,6 ms sau 24 lượt mỗi build. Kết quả từng ô trùng nhau ở cả bốn hướng. Hai batch 100 của build crop chậm hơn baseline trong lần đo riêng. Khi chạy ABBA 20 trang trong một phiên Edge, baseline mất 11,80 và 22,39 s, bản crop mất 15,89 và 15,47 s. Cả bốn lần khớp 20/20 trang. Số liệu ở `.artifacts/pr123-omr/paired.json`. Giữ thay đổi giảm số pixel warp, chưa kết luận nhanh hơn toàn luồng. Xác minh tiếp trên scan/điện thoại và máy đích trước khi chốt ngưỡng phát hành.

**Hồi quy sau đồng bộ.** `python -m pytest backend/tests/exporter backend/tests/api/test_sessions.py -q` đạt 593, skip 19. Suite PostgreSQL `test_export_snapshot_pg.py`, `test_ext04_finalize_pg.py`, `test_ext04_exam_bank_pg.py` đạt 27 test và 15 subtest, skip 0. `npm test -- --test-reporter=tap` đạt 819, skip 0. Ruff, mypy, frontend lint/build và `git diff --check` đạt. Chạy lại log probe với FastAPI từ branch đã đồng bộ và dedicated Supabase thật. Ba POST 200/422/404 không ghi token, SBD hoặc payload marker. Đã đối chiếu SHA-256, số trang và khổ A4 của bộ in. Quy trình đọc và so manifest chạy đúng trên cả 24 mẫu vector trắng, gồm 252 câu trống và 24 trang cần duyệt vì chưa tô ID/mã. Đây là thử quy trình trên PDF số. Dịch vụ test tạm và stack Supabase test đã dừng.
