# Tài Liệu Đặc Tả Kỹ Thuật API Ingestion (TASK-202 / BE-02 / SEC-04)

> **Người phụ trách:** BE1 (`johannguyen015` / Nguyễn Bá Duy)  
> **Người phối hợp chính:** FE1 (`philip-kkk` / TASK-201, TASK-203b, TASK-204)  
> **Phiên bản:** 1.2 — SQE V3 (PR #154; chưa hosted rollout)
> **Base URL:** `/api/sessions/{session_id}`

---

## 1. Tổng Quan

Module Ingestion nhận, bóc tách đề thi nguồn và hỗ trợ đối soát lượt nạp PDF.
- **Bảo mật tệp (SEC-04):** Chống Path Traversal, chống Zip Bomb ($\le 50\text{MB}$ uncompressed), kiểm tra Magic Bytes `PK\x03\x04` và cấu trúc DOCX XML.
- **Tiền kiểm tra 100% In-Memory (ADR-002):** Nếu phát hiện lỗi cấu trúc / dữ liệu (thiếu đáp án, lỗi công thức OMML, số câu ngoài mức cho phép (tối đa 20 với đề chỉ có trắc nghiệm; 24/8/6 theo phần với đề ba phần)), hệ thống trả về ngay mã **HTTP 422 Unprocessable Entity** và giữ nguyên vẹn 100% CSDL và Storage ("Zero Cloud Mutation").
- **Ghi đè Nguyên tử (Atomic Replace):** Sử dụng PostgreSQL Stored Procedure `replace_source_questions` để xóa dữ liệu cũ và chèn dữ liệu mới trong một transaction ACID duy nhất.
- **Blueprint sau xác nhận (AI-02).** Chỉ `confirm-source` lên lịch chuẩn bị canonical Blueprint. PDF dùng một lượt gọi Gemini riêng để chép đề trước khi lưu nguồn.

---

## 2. Danh Sách Endpoints

### 2.1. Ingest Qua Tải Tệp (`POST /api/sessions/{session_id}/ingest-file`)

* Nhận `.docx`, `.tex`, `.md` hoặc `.pdf`, kiểm tra an toàn và bóc tách câu hỏi.
* **Content-Type:** `multipart/form-data`
* **Headers:**
  ```http
  Authorization: Bearer <supabase_jwt_token>
  ```
* **Parameters:**
  * `session_id` (Path, UUID): Mã phiên làm việc (phải thuộc quyền sở hữu của user và ở trạng thái `draft`).
* **Request Body (Form Data):**
  * `file` là một tệp đề thi, tối đa 10 MiB với cấu hình mặc định. Giới hạn PDF là 10.485.760 bytes.
  * `source_revision` (UUID) từ GET chi tiết phiên **bắt buộc với mọi định dạng**; thiếu hoặc malformed trả 422.
  * Riêng `.pdf`, gửi thêm header `Idempotency-Key` (UUID) do client sinh; receipt/reconcile protocol giữ nguyên.

#### Phản Hồi Thành Công (HTTP 200 OK):
```json
{
  "session_id": "11111111-1111-1111-1111-111111111111",
  "message": "Exam file ingested and validated successfully",
  "source_revision": "33333333-3333-4333-8333-333333333333",
  "total_questions": 10,
  "questions": [
    {
      "id": "sq-uuid-1",
      "session_id": "11111111-1111-1111-1111-111111111111",
      "question_no": 1,
      "raw_content": "Giải phương trình bậc hai $x^2 - 4 = 0$.",
      "options": {
        "A": "$x = \\pm 2$",
        "B": "$x = 2$",
        "C": "$x = -2$",
        "D": "$x = 0$"
      },
      "correct_key": "A",
      "solution_md": null,
      "has_missing_answer": false,
      "has_security_warning": false
    }
  ]
}
```

---

#### PDF số và PDF scan/chụp

Backend kiểm cấu trúc, mã hóa và giới hạn 1–10 trang, rồi gửi nguyên file inline với MIME `application/pdf` tới Gemini Flash-Lite. Nguồn gồm 1–20 câu (đề ba phần: tối đa 24/8/6 câu theo phần), mỗi câu đúng bốn phương án và một đáp án có bằng chứng trong tài liệu. Một câu hình học, đồ thị, thiếu dữ kiện, công thức, đáp án hoặc cần đến hình trả `422` cho cả lượt. Giáo viên có thể chọn PDF rõ hơn, sửa nguồn hoặc dùng định dạng khác.

Mọi ingestion thành công trả `source_revision` sau commit và ID thật cho từng câu. Chỉ ghi khi revision dự kiến vẫn khớp và phiên còn `draft`. Với PDF, lưu câu, đổi revision và ghi biên nhận trong cùng transaction. Sau commit, thử lưu PDF gốc vào Supabase Storage. Tiền kiểm hay lỗi Gemini không ghi nguồn hoặc PDF gốc trong Supabase. Nếu lỗi xảy ra sau khi gọi Gemini, dữ liệu PDF đã được chuyển cho Google. [Kiến trúc](../architecture.md#23-ai-service-layer-gemini-api-integration)

#### Đối soát PDF khi mất phản hồi

Gọi `POST /api/sessions/{id}/pdf-ingests/{operation_id}/reconcile` với body `{"source_revision":"<revision-lúc-gửi>"}`. `operation_id` là UUID trong `Idempotency-Key`. Endpoint yêu cầu xác thực và quyền sở hữu. Lặp lại cùng key/revision trả cùng quyết định.

- `{"outcome":"committed","source_revision":"<revision-đã-ghi>","total_questions":1}` nếu commit đã xảy ra. GET chi tiết phiên cho biết revision đang hiển thị.
- `{"outcome":"closed_without_write"}` nếu lượt chưa ghi. Thao tác đóng quyền ghi của key dưới cùng khóa phiên, kể cả khi POST upload cũ tới muộn. Lượt mới dùng key mới và revision từ GET.
- `409` với `detail.code` thuộc `PDF_SOURCE_CHANGED`, `PDF_INGEST_KEY_CONFLICT`, `PDF_INGEST_CLOSED` trên POST nạp. Reconcile trả `PDF_INGEST_KEY_CONFLICT` nếu revision của key không khớp.
- Lỗi xác định trước ghi có dạng `{"detail":{"code":"PDF_EXTRACTION_TIMEOUT","operation_id":"<uuid>","phase":"extraction","source_write":"not_started"}}`. `400` dùng `PDF_FILE_SIZE`, `PDF_FILE_INVALID`, `PDF_FILE_ENCRYPTED`, `PDF_PAGE_LIMIT` cho tiền kiểm file. `429 PDF_PROVIDER_LIMIT` là hạn mức Gemini. `502 PDF_EXTRACTION_INVALID_OUTPUT` hoặc `PDF_EXTRACTION_BLOCKED` là phản hồi không dùng được. `503 PDF_BUSY`, `PDF_INSPECTION_TIMEOUT` hoặc `PDF_SERVICE_UNAVAILABLE` áp dụng khi hệ thống bận, kiểm file hết thời gian hoặc dịch vụ không sẵn sàng. `504 PDF_EXTRACTION_TIMEOUT` là timeout Gemini. Lỗi kết nối hoặc timeout trong RPC tiền kiểm (chưa gửi câu hỏi) trả `503 PDF_SERVICE_UNAVAILABLE` với `phase="upload"`.
- `source_write="not_started"` chỉ mô tả request hiện tại. Một request gửi trùng có thể dừng ở tiền kiểm khi request trước cùng mã vẫn đang chạy. Nếu giáo viên F5 và đối soát khi Gemini còn xử lý, đối soát có thể đóng biên nhận trước khi ghi. Request cũ sẽ nhận `409 PDF_INGEST_CLOSED` khi cố ghi. Nguồn hiện có được giữ, dù lượt Gemini đã bắt đầu vẫn có thể tốn quota. Nếu database đã commit trước, đối soát trả `committed`. Client dùng UUID mới cho lượt nạp chủ động và dùng reconcile cho mã cũ có kết quả chưa rõ. Timeout sau khi gửi RPC ghi, mất HTTP response hoặc response sai cấu trúc cần đối soát.
- Giới hạn ban đầu là ba PDF mỗi tiến trình, một lượt gọi Gemini mỗi lần nạp, kiểm cấu trúc tối đa 3 giây, Gemini tối đa 30 giây gồm thời gian chờ gateway, mỗi RPC database tối đa 5 giây. Deadline chung 45 giây từ khi vào handler PDF bao gồm kiểm quyền và lưu file. Trình duyệt chờ tối đa 50 giây riêng cho POST PDF. Nếu hết deadline chung, client đối soát bằng operation ID. Nginx đặt `11m` cho multipart ở route này. Kiểm thêm giới hạn ingress thực tế khi triển khai.

### 2.2. Ingest Qua Nhập Trực Tiếp (`POST /api/sessions/{session_id}/ingest-text`)

* **Mô tả:** Nhận văn bản thô dán từ clipboard (Markdown hoặc LaTeX).
* **Content-Type:** `application/json`
* **Headers:**
  ```http
  Authorization: Bearer <supabase_jwt_token>
  ```
* **Parameters:**
  * `session_id` (Path, UUID): Mã phiên làm việc.
* **Request Body:**
  ```json
  {
    "source_revision": "33333333-3333-4333-8333-333333333333",
    "raw_text": "### Câu 1: Cho hàm số $y = x^2$...\nA. ... B. ... C. ... D. ...\n\nBẢNG ĐÁP ÁN:\n1.A"
  }
  ```
  *Ràng buộc:* $1 \le \text{length}(raw\_text) \le 100,000$ ký tự.
  `source_revision` bắt buộc, lấy trước khi gửi. Legacy text/non-PDF file dùng
  guarded replacement RPC với verified actor và revision đã capture; không đọc
  revision mới sau parsing để thay cho revision cũ. Response lấy rows/revision
  trong cùng transaction; không post-fetch hoặc fabricate ID khi đọc lỗi.

  Non-PDF file: parse/validate → guarded commit → best-effort Storage upload.
  Invalid/stale request không upload; lỗi archival sau commit không rollback nguồn.

---

### 2.3. Ranh giới kiến trúc & Tách biệt luồng Blueprint (ADR 0001)

> [!NOTE]
> **Tuân thủ Kiến trúc ADR 0001 (Source Confirmation First):**
> Các endpoint Ingestion (`ingest-file`, `ingest-text`) chỉ chịu trách nhiệm bóc tách dữ liệu và lưu trữ câu hỏi nguồn nguyên tử vào bảng `source_questions`.
> 
> Việc gọi Gemini AI trích xuất Blueprint không tự động kích hoạt tại Ingestion nhằm bảo vệ quota và bảo đảm tính chính xác của dữ liệu. Pipeline Blueprint thật sự sẽ được kích hoạt tại nhiệm vụ **TASK-205** (`POST /api/sessions/{session_id}/confirm-source`) sau khi giáo viên duyệt và xác nhận câu hỏi nguồn.

---

### 2.4. Chỉnh sửa một câu đã lưu (SQE V3)

`PATCH /api/sessions/{session_id}/source-questions/{question_id}` dùng user JWT.
Chỉ owner, session draft chưa approved, đúng question/session và revision hiện hành.
PATCH thay **toàn bộ editable fields**, không phải arbitrary partial merge:

```json
{
  "source_revision": "33333333-3333-4333-8333-333333333333",
  "raw_content": "Giải $x^2-9=0$.",
  "options": {"A": "$x=2$", "B": "$x=-2$", "C": "$x=\\pm3$", "D": "$x=0$"},
  "correct_key": "C"
}
```

- UUID là JSON string; text strict, exact A/B/C/D, không rỗng sau kiểm whitespace,
  stem tối đa 12.000 ký tự sau NFC/line-ending/BOM normalization. Giữ internal
  whitespace/backslash; reject NUL, duplicate normalized options, answer ambiguity
  và cú pháp toán không hợp lệ theo deterministic checks hiện có. Không parser/AI.
- Unknown/protected fields trả 422, **kể cả `solution_md: null`**. Không normalize,
  xóa, sửa hoặc validate lại solution khi manual PATCH. Cảnh báo ngắn trong editor
  nếu có solution cũ; không khẳng định lời giải còn đúng với nội dung đã sửa.
- Backend scan prompt injection trên editable text; SQL OR với warning cũ dưới
  lock. Valid answer đặt `has_missing_answer=false`; client không ghi flags.
- 200: `{session_id, source_revision, question}`; question là persisted row, có
  solution read-only và options object/legacy array như đã lưu. Identity, numbering,
  count/order và các câu khác không đổi. No-op không UPDATE, đổi timestamp/revision
  hay rewrite array. Warning-only giữ artifact trigger semantics hiện hành.
- Save không tạo confirmation/artifact revision, không schedule Blueprint, không
  chuyển Stage 2. Confirm-source hiện hành là write boundary của canonical source.

### 2.5. Fence đối soát source write không rõ kết quả

`POST /api/sessions/{session_id}/source-writes/reconcile`

```json
{"source_revision":"33333333-3333-4333-8333-333333333333"}
```

Response 200: `{session_id, outcome, status, source_revision, source_questions}`,
snapshot cùng transaction với parent lock:

| outcome | Hành vi |
|---|---|
| `fenced` | Draft còn cùng expected revision: đổi parent revision, khiến late writer mang revision cũ không thể commit |
| `revision_advanced` | Revision đã khác: trả snapshot, không bump thêm |
| `source_locked` | Nguồn frozen/approved: không thay revision hoặc nội dung |

Fence không sửa source rows, solution, timestamps nghiệp vụ, artifacts, receipts
hoặc session status. Lặp recovery dùng **expected revision gốc**, không đổi sang
revision vừa fence. Không gọi kết quả này là `committed` của một operation cụ thể.

Trước PATCH/legacy ingestion, frontend lưu account/session-scoped metadata trong
sessionStorage (kind, IDs, expected revision); không text/file/solution/digest/token.
Không dispatch khi storage lỗi. Timeout/abort/5xx/malformed success giữ pending,
chặn write/confirm và dùng nút đọc lại để fence, không plain-GET unlock/blind retry.
F5 khôi phục intent, không khôi phục form. Corrupt intent phải fence snapshot sau
khi giải quyết PDF/confirmation intents riêng; storage lỗi cho phép thử lại.

Recovery giữ draft trong memory nếu còn, yêu cầu hủy/mở lại trước Save mới; không
map draft sang row khác theo question number. Legacy recovery cho phép dùng nguồn
đã lưu (reset raw workspace) hoặc nạp lại input rõ ràng; không coi fence là ingestion.
`replace-required` confirmation marker chỉ được clear bằng replacement đã verify.
PDF vẫn dùng receipt/reconcile riêng; không thay protocol đó bằng fence.

### 2.6. SQE errors và deployment boundary

**Actual V3 §7.5 deviation (envelope hiện hành):** `ReviewDomainException` (được
serialize bởi `backend/app/main.py:190-193` cho `PATCH /source-questions/{question_id}`,
`POST /source-writes/reconcile`, và `replace_source_questions_sync` có revision
guard trên `ingest-text`, `ingest-file` non-PDF, `clone` legacy) trả về
`{"error_code":"...","detail":"..."}` (KHÔNG phải `{"detail":{"code":"...","message":"..."}}`).
Phân biệt rõ với:
- FastAPI/Pydantic schema `422` (thiếu/sai kiểu field, UUID malformed, hoặc gửi
  unknown/protected field như `solution_md`): trả `{"detail":[...]}` (mảng lỗi
  validation của Pydantic); trong khi semantic/math/SQL `22023` `422` trả
  `{"error_code":"ERR_SOURCE_INVALID","detail":"Invalid source content"}`.
- PDF `HTTPException` (`_pdf_error` / `_pdf_conflict`): trả `{"detail":{"code":...}}`.
- Pre-RPC `_require_draft_ingestion` `409` trên legacy `ingest-text`/`ingest-file`:
  trả `{"detail":"Cannot ingest questions: session is in '...' state (must be 'draft')"}`.

Mã lỗi `ReviewDomainException` của SQE / guarded writes:
401 auth (`HTTPException`); 404 `ERR_SOURCE_NOT_FOUND`; 409
`ERR_SOURCE_REVISION_CONFLICT` hoặc `ARTIFACT_SOURCE_LOCKED`; 422
`ERR_SOURCE_INVALID` (hoặc Pydantic `{"detail":[...]}` khi lỗi schema); 429
CRUD limiter; 503 `ERR_SOURCE_WRITE_UNAVAILABLE`/`ERR_SOURCE_WRITE_UNKNOWN`; 504
`ERR_SOURCE_WRITE_UNKNOWN`. Không suy rollback từ gateway/transport/timeout.

Migration 039 giữ hai-argument replacement làm definer-only helper, thu hồi
execute PUBLIC/anon/authenticated/service_role; ba RPC mới chỉ service_role.
Actor từ backend JWT context, ownership được SQL kiểm lại. Thu hồi source client
DML cả table/column/inherited grants; giữ SELECT, EXT04 clone/reuse và draft-delete.
Legacy clone dùng trusted guarded replacement và authorized cleanup; không áp
editor-only validation lên historical solution/flags.

Cutover cần dừng/drain source writes, áp migration đã duyệt, kiểm effective ACL và
nested PDF helper owners, reload PostgREST, deploy backend/frontend tương thích rồi
smoke trước mở writes. Client cũ thiếu revision bị reject; không unguarded fallback.
Rollback giữ guarded backend hoặc khóa affected writes, không phục hồi broad grants.
Xem [plan](../tasks/SOURCE_QUESTION_EDITING_IMPLEMENTATION_PLAN.md) và
[validation](../tasks/SOURCE_QUESTION_EDITING_VALIDATION.md). PR không tự áp hosted migration.

## 3. Mã Lỗi & Hợp Đồng Với Frontend (TASK-203b)

### 3.1. HTTP 422 Unprocessable Entity (Nội dung không đầy đủ / lỗi cấu trúc)
Khi phát hiện bất kỳ lỗi nào trong quá trình bóc tách in-memory, backend trả về danh sách lỗi chi tiết để Frontend (FE1) hiển thị hộp thoại cảnh báo:

```json
{
  "detail": {
    "message": "Exam content incomplete or unprocessable",
    "errors": [
      {
        "question_no": 3,
        "error_type": "MISSING_ANSWER",
        "message": "Question 3 does not have a valid correct answer key."
      },
      {
        "question_no": 7,
        "error_type": "UNPARSED_OMML",
        "message": "Question 7 contains unparsed OMML / Equation formulas."
      }
    ]
  }
}
```

* **Các mã `error_type`:**
  * `MISSING_ANSWER`: Câu hỏi không tìm thấy đáp án đúng trong bảng đáp án rời hoặc inline.
  * `UNPARSED_OMML`: File DOCX chứa công thức Equation / MathType không đọc được text dạng LaTeX (kể cả công thức đứng riêng 1 đoạn).
  * `INVALID_FORMAT`: Không đủ 4 phương án A/B/C/D hoặc số lượng câu vượt mức cho phép (tối đa 20 với đề chỉ có trắc nghiệm; 24/8/6 theo phần với đề ba phần).
* **Hành vi an toàn:** Database và Storage hoàn toàn không bị thay đổi khi gặp mã lỗi này.

### 3.2. HTTP 409 Conflict (Ràng buộc trạng thái phiên)
Chỉ cho phép nạp đề khi phiên ở trạng thái `draft`. Nếu phiên đã được xác nhận (`blueprinted`, `generating`, `approved`, v.v.):
```json
{
  "detail": "Cannot ingest questions: session is in 'blueprinted' state (must be 'draft')"
}
```

### 3.3. HTTP 400 Bad Request (Lỗi an toàn tệp tin SEC-04)
* File vượt quá 10MB: `"File size exceeds maximum allowed limit of 10MB."`
* Đuôi file không được hỗ trợ, ví dụ `.png`, trả `Unsupported file format`.
* File zip rỗng hoặc cấu trúc DOCX hỏng: `"Invalid DOCX package structure: missing required XML entries."`
* Phát hiện Zip Bomb: `"File decompression size exceeds 50MB limit (potential Zip Bomb)."`

### 3.4. HTTP 401 / 403 / 404
* `401 Unauthorized`: Thiếu hoặc token JWT không hợp lệ.
* `403 Forbidden`: Session không thuộc quyền sở hữu của user đăng nhập (`assert_ownership`) hoặc caller nặc danh gọi RPC.
* `404 Not Found`: Không tìm thấy session.

### 3.5. HTTP 504 Gateway Timeout (Lỗi mạng / Không xác định trạng thái commit)
Khi xảy ra lỗi mạng hoặc timeout trong quá trình gọi Stored Procedure RPC (PostgreSQL có thể đã commit thành công nhưng HTTP response bị timeout hoặc ngắt kết nối trước/trong khi nhận phản hồi):

* **Trường hợp Timeout mạng (`httpx.TimeoutException`, `httpx.ReadTimeout`):**
```json
{
  "detail": "Database atomic replacement status is uncertain due to network timeout. The transaction may have completed. Please verify session state before retrying."
}
```

* **Trường hợp Mất kết nối / Ngắt phản hồi (`httpx.NetworkError`, `httpx.ReadError`, `RemoteProtocolError`):**
```json
{
  "detail": "Database atomic replacement status is uncertain due to network communication error. The transaction may have completed. Please verify session state before retrying."
}
```

* **Hành vi an toàn:** Backend nhận diện lỗi mạng theo kiểu exception (`isinstance`), không khẳng định rollback khi chưa xác định kết quả mà hướng dẫn kiểm tra lại phiên (`Please verify session state before retrying`) để tránh xung đột dữ liệu.

### 3.6. HTTP 500 Internal Server Error (Lỗi CSDL đã rollback)
* **Khi có bằng chứng xác nhận rollback từ CSDL (`postgrest.exceptions.APIError`):**
  PostgreSQL gặp lỗi thực thi bên trong transaction và đã tự động hoàn tác:
```json
{
  "detail": "Database atomic replacement failed and was rolled back."
}
```
* **Khi gặp lỗi nội bộ không xác định hoặc không có bằng chứng từ CSDL:**
  Không khẳng định hoàn tác khi chưa có xác nhận từ CSDL:
```json
{
  "detail": "Database atomic replacement failed. Please verify session state before retrying."
}
```

## Đề mẫu theo cấu trúc

`GET /api/source-templates/{docx|tex|md}?single_choice=12&true_false=4&short_answer=6` trả về đề mẫu trống với số câu đã chọn. Cần đăng nhập. Mặc định 12/4/6. Số câu vượt phiếu hoặc đề không có câu nào trả `422`; khi `QUESTION_TYPES_ENABLED` tắt trả `404 ERR_SOURCE_TEMPLATE_UNAVAILABLE`.
