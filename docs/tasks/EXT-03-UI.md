# EXT-03 — Bội Anh: Kế hoạch triển khai Giao diện Export & OMR (M2)

- **Tác giả:** Bội Anh (`@htbaax`, FE2 Owner / EXT-03 Giao diện, Mẫu & Đối soát bản in theo phân công EXT v3.1 §1).
- **Phối hợp:** Đạt (`@Thanhdat3010`, Backend EXT-03), Hùng (`@benalexx007`, UI EXT-04), Nhật Quỳnh (`@nhatquynh1107`, DB/Backend EXT-04).
- **Reviewer đề xuất:** Đạt (Export contract & OMR), Hùng (Bank $\rightarrow$ Export handoff), Duy (Review coordinator).
- **Quy trình:** Workflow v0.1 proposed + INPUT-20261109; [M2](../review/TEMPLATES.md#m2).
- **Nhánh:** `feat/ext-03-export-ui` → `dev`. Base đã đối chiếu: `dev@168710f1`.
- **Căn cứ kế hoạch:** Phân công EXT v3.1 ngày 25/11/2026 (§1, §EXT-03, §6 A14, A16–A18, A20), Contract `I-EXT-05` tại [private-export-contract.md](../api/private-export-contract.md), [omr-sheet-template.md](../api/omr-sheet-template.md), và quyết định **M5 `F135-06`** trên [PR #135](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/135#pullrequestreview-6166728444).
- **Trạng thái:** **M2 Draft — Cập nhật giao diện Preview-First & kiểm thử FE trước khi nối G5.**

---

## 1. Phạm vi công việc phía Giao diện (Frontend Scope)

1. **Giao diện 6 bước Preview-First (`SessionExportPage.jsx` & `ExamPdfPreview.jsx`):**
   - **Tóm tắt kỳ thi:** Hiển thị thông tin đã khóa từ snapshot phê duyệt (không nhập lại metadata tại Export; bỏ qua trường thiếu dữ liệu, không in `"null"`). Phân biệt rõ *Khối lớp* (`grade`) và *Lớp thí sinh* (`student_class`).
   - **Mục đích xuất đề:** 2 lựa chọn **In đề kiểm tra** vs **In đề và chấm tự động (OMR)** (chế độ OMR tạm khóa nút xuất theo gate `ERR_EXPORT_OMR_UNAVAILABLE` cho tới khi nghiệm thu xong `I-EXT-04`).
   - **Tùy chỉnh bản in & tài liệu (thu gọn mặc định):**
     - Mẫu đầu đề PDF với 2 nút nhanh **`Chọn tất cả`** / **`Bỏ chọn nhanh`** + 9 trường `visible_fields` (`title`, `school`, `subject`, `exam_type`, `grade`, `semester`, `academic_year`, `exam_date`, `duration_minutes`).
     - Khung thông tin thí sinh (`student_name`, `student_id`, `student_class` theo tỷ lệ `2.1fr : 1.1fr : 0.6fr`) — mặc định tắt trong chế độ OMR.
     - Bảng ghi đáp án thủ công (`written_boxes`): lưới 10 cột, chia tầng động `ceil(N / 10)` theo số câu của đề.
     - Tài liệu giáo viên đi kèm (`documents`: `answer_key`, `solutions`): tạm khóa ở chế độ trọn bộ kèm thông báo chờ G5 chốt `documents` trong `I-EXT-05` revision (`F116-01`).
     - **Gate tương thích trước G5 (`F116-11`, `G5_CONFIGURED_EXPORT_ENABLED = false`):** Khi chưa có G5 trên `dev`, nút tải chính luôn gọi `POST /export` **không gửi body (`undefined`)** để chạy trực tiếp với `private_export.py`; toàn bộ nút chỉnh `config`, xuất `.tex`/`.md` theo config và `/answer-key` tạm khóa kèm thông báo chờ G5 (vẫn tải được từng file `.tex`/`.md` lẻ qua `/export/files` sau khi tạo gói mặc định).
   - **Xem trước bản PDF đại diện:** Mặc định mã `101` (hoặc mã công khai đầu tiên nếu thiếu `101`, không dropdown chọn mã); chỉ đọc `public_version_code` (tuyệt đối không fallback sang mã nội bộ `code`/`version_code`), nếu snapshot thiếu mã công khai hợp lệ hoặc số câu thì hiển thị trạng thái chưa đủ dữ liệu (`preview-unavailable`) (`F116-05`). Bản xem trước hiện là **bố cục HTML minh họa**, chưa phải PDF biên dịch từ Typst và sẽ đối chiếu renderer thật ở G5 (`F116-08`). Ở chế độ OMR cho phép chuyển tab xem giữa đề thi đại diện và phiếu OMR độc lập `omr_sheet.pdf` (`ext03-omr-a4-v2`).
   - **Gói tài liệu sẽ tải & Nút tải chính:** Phân biệt minh bạch cấu trúc gói `w4-export-v2` hiện hành (mỗi `exam_<mã>.*` gộp đề + bảng đáp án + lời giải, kèm cảnh báo in dải trang đề khi phát thí sinh) với cấu trúc tách file dự kiến sau G5 (`F116-04`); phân biệt cấu hình nháp đang chỉnh với `effective_config` của gói đã tạo; tách `lastAttemptedExport` khỏi gói đã xác nhận để retry/đối soát đúng request vừa gửi khi tạo gói mới thất bại hoặc timeout (`F116-10`); danh sách tải từng file lẻ truyền `packaging_key` và tạm ẩn bảng file cho gói `configured` tới khi G5 đồng bộ `/export/files` (`F116-03`).
   - **Tải định dạng khác (thu gọn):** XeLaTeX (`.tex`), Markdown (`.md`) giữ bố cục chuẩn MVP, và tải bảng đáp án riêng (`CSV` / `JSON`) theo đúng contract `target=original` hoặc `target=version&version_id=...` (`F116-02`).
2. **Cơ chế khôi phục sau Reload (F5), Replay `F113-02` & State Machine (`exportController.js`):**
   - Lưu `{session_id, packaging_key, identity_kind, effective_config, selectedConfig}` trong `sessionStorage` theo `accountKey:sessionId`.
   - Áp dụng đúng bảng replay `F113-02`: `legacy_default` / `ext_default` replay bằng `POST /export` **không gửi body**; `configured` gửi kèm `effective_config`.
   - Polling trạng thái `preparing` mỗi 2s, tự hủy khi unmount/đổi phiên/đổi tài khoản, bắt đầy đủ mã lỗi `401/403/404/409/422/423/503/504` và các mã lỗi `ERR_EXPORT_*`.
3. **Tải đáp án riêng biệt (CSV / JSON):**
   - Tích hợp `GET /api/sessions/{id}/answer-key` độc lập với gói ZIP.

---

## 2. Bảng theo dõi Đầu vào & Yêu cầu hỗ trợ (Input Dependencies)

| ID Input | Bên giao → Bên nhận | Nội dung yêu cầu | Trạng thái hiện tại |
|---|---|---|---|
| **I-EXT-05** | Đạt (`@Thanhdat3010`) → Bội Anh (`@htbaax`) | Contract API đóng gói xuất bản, `documents`, và tải đáp án riêng. | **Accepted** tại PR #113; Chờ revision bổ sung `documents` & route G5 từ Đạt. |
| **I-EXT-04** | Đạt (`@Thanhdat3010`) & Duy (`@johannguyen015`) → Bội Anh (`@htbaax`) | Mẫu phiếu OMR độc lập `ext03-omr-a4-v2` (PR #135/#136 đã merge) và bộ đọc web (PR #123 đủ approve). | **Đang chờ nghiệm thu in/tô/scan thật** với `#123`; UI giữ khóa `omr_bubbles`. |
| **I-EXT-05-ROUTING** | Hùng (`@benalexx007`) → Bội Anh (`@htbaax`) | Điều hướng từ Bank/Finalize sang `/session/:sessionId/export`. | **Đã tích hợp route** trên `App.jsx` (#128). |
| **I-EXT-02-SNAP** | Quỳnh (`@nhatquynh1107`) → Bội Anh (`@htbaax`) | Snapshot phiên đã duyệt trả về `public_version_code` (`101`, `102`…). | **Merged** ở PR #114 & #118. |

---

## 3. Thứ tự triển khai Code & Kiểm thử đa tầng

- **Phase 1: Controller & Service Adapter** — Mở rộng [exportService.js](../../frontend/src/services/exportService.js) (hỗ trợ body `undefined` khi replay, nhận `documents` khi G5 mở) và [exportController.js](../../frontend/src/features/export/exportController.js) (`replayExport()` theo `F113-02`, `selectedDocuments`, `startOtherFormatExport`).
- **Phase 2: Giao diện 6 bước Preview-First** — Triển khai [ExamPdfPreview.jsx](../../frontend/src/features/export/ExamPdfPreview.jsx) và [SessionExportPage.jsx](../../frontend/src/features/export/SessionExportPage.jsx) theo đúng mẫu đã chốt.
- **Phase 3: Bộ kiểm thử 3 tầng** — Unit/component tests ([exportService.test.js](../../frontend/src/services/exportService.test.js), [exportController.test.js](../../frontend/src/features/export/exportController.test.js), [SessionExportPage.test.js](../../frontend/src/features/export/SessionExportPage.test.js)), lint/build/diff-check, và smoke test trực quan trên trình duyệt local.
- **Phase 4: Nối G5 & Đối soát bản in OMR thật (`I-EXT-04`)** — In A4 100% `omr_sheet.pdf`, tô 3 mã `101`–`103` và chấm thử qua bộ đọc web `#123` để mở khóa chế độ OMR.

---

## 4. Cập nhật 04/12 — Nối G5 và tách tài liệu trên PR #144

- **Luồng Export mặc định (I-EXT-05):** Khi `VITE_EXT03_CONFIGURED_EXPORT_ENABLED=true`, nút xuất chính gửi tường minh `config` (bao gồm `visible_fields`, `answer_sheet`, `formats`, `documents` lọc bỏ `omr_sheet`) để backend dùng `configured` identity và pipeline tách tài liệu PDF. Chỉ gửi no-body khi `configuredExportEnabled=false` hoặc khi replay `legacy_default`/`ext_default` (`F113-02`).
- **Chuẩn hóa & khôi phục:** `normalizeConfigForCompare()`, `areExportConfigsEqual()`, `isAttemptDifferentFromConfirmed()` và `isDraftDirty` bổ sung `documents` (không phụ thuộc thứ tự, thiếu trường tương đương mặc định). Trạng thái khôi phục lưu theo `userId:sessionId` trong `sessionStorage` (không lưu signed URL hay token).
- **Cập nhật UI & feature gates:**
  - `VITE_EXT03_CONFIGURED_EXPORT_ENABLED` đồng bộ với `EXT03_CONFIGURED_EXPORT_ENABLED` của backend.
  - `VITE_EXT03_OMR_EXPORT_ENABLED` điều khiển gate OMR trên UI; khi bật pilot cho phép xuất `omr_sheet.pdf` kèm đề thi sạch.
  - `VITE_EXT03_ANSWER_KEY_API_ENABLED` mặc định `false`: giữ khóa nút tải đáp án CSV/JSON và dropdown `target` cho tới khi backend triển khai `GET /api/sessions/{session_id}/answer-key`, trong khi `.tex`/`.md` và `answer_key.pdf` trong ZIP hoạt động bình thường.
  - Loại bỏ thông báo cũ ("chờ G5", "PDF gộp đáp án/lời giải", "OMR chưa có trong ZIP") khi flag tương ứng đã bật; danh sách tài liệu dự kiến phản ánh đúng cấu hình đang chọn.
