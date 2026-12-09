# SOURCE QUESTION EDITING — IMPLEMENTATION PLAN V3

## 0. Project metadata

Repository:
Computational-Thinking-Project/isomorphic-exam-synthesizer

Task ID: SQE
Base branch: dev
Last reviewed baseline: 735150886ca018984deeb0870947b44b99873eb7
Feature branch: feat/sqe-source-question-editing

PR title:
feat(ingestion): allow editing extracted source questions before confirmation

Proposed migration:
039_update_source_question_rpc.sql

Related work:
- PR #153: Performance P0/P1.
- PR #150: Union Variation Policy.
- Migration 038: allocated to PR #150.

Documents:
- docs/tasks/SOURCE_QUESTION_EDITING_IMPLEMENTATION_PLAN.md
- docs/tasks/SOURCE_QUESTION_EDITING_VALIDATION.md
- docs/change_log.md

This plan supersedes all previous SQE plans and amendments.

Read AGENTS.md, CONTRIBUTING.md, docs/review/WORKFLOW.md
and docs/review/TEMPLATES.md before implementation.

Recheck actual dev HEAD and migration allocation before
creating the feature branch.


## 1. Objective

Cho phép giáo viên sửa nội dung đề đã được trích xuất
và lưu tại Stage 1, trước khi xác nhận đề nguồn và
sinh canonical Blueprint.

Current workflow:

Nạp đề
→ Trích xuất
→ Validate
→ Lưu nguồn
→ Xem đề nguồn
→ Xác nhận
→ Blueprint

Target workflow:

Nạp đề
→ Trích xuất
→ Validate
→ Lưu nguồn
→ Xem đề nguồn
→ Chỉnh sửa tùy chọn
→ Lưu thay đổi
→ Xác nhận
→ Blueprint

Chỉnh sửa không phải một bước bắt buộc.

Người dùng không cần chỉnh sửa phải tiếp tục sử dụng
luồng hiện tại mà không phát sinh bước xác nhận mới.


## 2. Strict scope

### 2.1. Editable fields

Chỉ cho phép chỉnh sửa:

- raw_content.
- options.A.
- options.B.
- options.C.
- options.D.
- correct_key.

Tương ứng với ba trường nghiệp vụ:

- Nội dung câu hỏi.
- Bốn phương án.
- Đáp án đúng.

### 2.2. Protected fields

Không cho phép giáo viên chỉnh sửa:

- id.
- session_id.
- question_no.
- solution_md.
- has_missing_answer.
- has_security_warning.
- created_at.
- updated_at.
- Blueprint fields.
- Artifact metadata.

Backend được cập nhật các cờ kỹ thuật cần thiết
và timestamp/revision theo quy tắc hiện hành.

Không thay đổi số lượng hoặc thứ tự câu hỏi.

### 2.3. Supported source origins

Editor hoạt động trên persisted source_questions,
không phụ thuộc vào parser đã tạo chúng.

Hỗ trợ nguồn từ các luồng hiện hành:

- Nhập trực tiếp văn bản.
- MD.
- TeX.
- DOCX.
- PDF.
- Clone.
- Reuse source.

Không yêu cầu triển khai editor riêng theo định dạng.

### 2.4. Out of scope

Không triển khai:

- Chỉnh sửa, nhập hoặc sinh lời giải.
- Thêm/xóa/sắp xếp câu hỏi.
- Thay đổi số lượng phương án.
- Bulk editing.
- Autosave.
- Version history.
- Equation editor chuyên dụng.
- Chỉnh sửa hình ảnh hoặc đồ thị.
- AI sửa đề hoặc kiểm tra đáp án khi Save.
- Chỉnh sửa Blueprint.
- Mở khóa nguồn đã xác nhận.
- Khôi phục extraction bị parser từ chối.
- Thay đổi khả năng trích xuất của parser.
- Tối ưu P2/P3.
- Redesign frontend.
- Refactor các module không liên quan.

Không nới lỏng validation của ingestion hiện hành.


## 3. Strict UI constraints

### 3.1. Preserve existing design

Giữ nguyên:

- Paper Atelier.
- Layout.
- Typography.
- Color palette.
- Artwork và assets.
- Sidebar, header và navigation.
- Input panel.
- File upload controls.
- Animation.
- Responsive layout.
- Stage 1 → Stage 2 transition.
- Toàn bộ UI từ Stage 2 trở đi.
- Tổng quan.
- Ngân hàng đề.
- Chấm bài.
- Các trang khác.

Không thay thế component hiện hành nếu không cần
thiết để triển khai editor.

Không cập nhật CSS diện rộng hoặc design tokens.

Chỉ cho phép CSS được giới hạn phạm vi editor và
các control trực tiếp liên quan đến editor.

### 3.2. Allowed additions

Chỉ bổ sung:

- Nút Chỉnh sửa tại mỗi câu nguồn.
- Inline editor.
- Nút Lưu thay đổi.
- Nút Hủy.
- Nút Xem trước.
- Field validation messages.
- Loading, conflict và recovery messages.
- Cảnh báo mất nội dung chỉnh sửa chưa lưu.

Tái sử dụng các button, alert, dialog và MathRenderer
hiện có.

Ưu tiên sử dụng nút đọc lại nguồn hiện hành cho
recovery thay vì tạo một khu vực điều khiển mới.

Nếu cần bỏ raw input chưa nạp để mở editor, chỉ bổ sung
hành động reset nhỏ tại vị trí phù hợp của control
hiện hành. Không tạo input workflow mới.

Mọi thay đổi UI ngoài danh sách trên phải được
owner chấp thuận trước.

### 3.3. No-edit experience

Khi không mở editor:

- Bố cục hiện hành phải được giữ nguyên.
- Không phát sinh modal mới.
- Không phát sinh confirmation step mới.
- Không thay đổi thứ tự thao tác nạp và xác nhận.
- Không thay đổi cách hiển thị các trường hiện hành.

Ngoại lệ duy nhất là edit action và các điều chỉnh
tối thiểu cần thiết để hiển thị nó.


## 4. Source-of-truth architecture

Phân biệt:

Raw input:
- Nội dung văn bản hoặc file dùng để nạp đề.

Persisted source:
- Các source_questions đã lưu trong database.

Editor draft:
- Giá trị form tạm thời chưa được lưu.

Confirmed source:
- Snapshot bất biến được tạo khi xác nhận đề nguồn.

Persisted source là authoritative trước confirmation.

Editor draft không được sử dụng trực tiếp để:

- Confirm source.
- Generate Blueprint.
- Generate variants.
- Grading.
- Export.

Manual editing không sửa ngược raw input hoặc file gốc.

Source editing phải UPDATE row hiện có, không sử dụng
DELETE + INSERT để thay thế câu hỏi.

Preserve identity:

- Source ID.
- Session ID.
- Question number.
- Question count.
- Question order.
- Other source rows.
- Existing solution_md.
- Session business metadata.


## 5. Solution preservation contract

### 5.1. Existing schema

source_questions.solution_md đã tồn tại và nullable.

Giữ nguyên:

- Database column.
- Existing ingestion response.
- Session detail response.
- SourceQuestion Blueprint model.
- Canonical confirmed_input.solution.
- Canonical supplied_solution.
- Existing source fingerprints.
- Existing solution generation/export behavior.

Không remove hoặc deprecate solution_md.

### 5.2. Manual editing restrictions

Editor:

- Không có textarea lời giải.
- Không tạo local editable solution state.
- Không yêu cầu giáo viên bổ sung lời giải.
- Không tự cập nhật lời giải.

API:

- Không có solution_md trong update request.
- Reject solution_md nếu client gửi.
- Reject cả solution_md: null.
- Không silently ignore forbidden fields.

RPC:

- Không đọc solution từ editable payload.
- Không đưa solution_md vào UPDATE SET.
- Không normalize solution_md.
- Không convert empty string thành NULL.
- Không overwrite bằng default value.

Giữ nguyên giá trị đã lưu, kể cả:

- NULL.
- Empty string.
- Non-empty Markdown/LaTeX.
- Historical formatting.

### 5.3. Existing solution compatibility

Nếu câu nguồn có solution_md không rỗng:

- Giữ nguyên lời giải khi sửa stem/options/key.
- Không tuyên bố lời giải cũ vẫn đúng.
- Hiển thị cảnh báo ngắn trong editor rằng lời giải
  hiện có không được tự động cập nhật.

Không đưa thêm trường lời giải hoặc bước review
lời giải vào Stage 1.

Nếu câu không có lời giải, không hiển thị cảnh báo này.

Đây là giới hạn nghiệp vụ được chấp nhận của feature:
manual editing không xác minh tính tương thích toán học
giữa nội dung mới và lời giải nguồn lịch sử.

### 5.4. Important boundary

Solution preservation chỉ áp dụng cho manual PATCH.

Full-source replacement thông qua ingestion tiếp tục
sử dụng semantics hiện hành.

Clone/reuse tiếp tục sao chép solution_md theo
existing contracts.

Không vì giới hạn editor mà loại bỏ solution_md khỏi
shared ingestion, clone hoặc canonical models.


## 6. UX and editor lifecycle

### 6.1. Read mode

Bổ sung action "Chỉnh sửa" bên cạnh tiêu đề câu hỏi.

Không hiển thị editing action đối với nguồn đã confirmed
hoặc session không còn draft.

Action phải keyboard-accessible và không chỉ xuất hiện
khi hover.

### 6.2. Inline form

Chỉ mở một editor tại một thời điểm.

Form gồm:

- Nội dung câu hỏi: textarea.
- A: textarea.
- B: textarea.
- C: textarea.
- D: textarea.
- Đáp án đúng: radio A/B/C/D.

Question number chỉ hiển thị, không editable.

Prefill bằng persisted source.

Không thay đổi dữ liệu chỉ vì mở form.

Các câu khác tiếp tục read mode hiện hành.

### 6.3. Preview

Action "Xem trước":

- Sử dụng MathRenderer hiện có.
- Chỉ preview câu đang chỉnh sửa.
- Không gọi API mutation.
- Không gọi AI.
- Không ghi database.
- Không render lại toàn bộ đề theo từng keystroke.

Không bật raw HTML hoặc unsafe rendering.

Công thức chưa hoàn chỉnh không được làm crash Stage 1.

### 6.4. Save

Khi Save:

- Validate local form.
- Capture editor base revision.
- Disable duplicate submission.
- Disable incompatible source operations.
- Hiển thị loading tại editor.
- Gửi PATCH.
- Chờ authoritative response.

Khi Save thành công:

- Cập nhật câu hỏi và source revision cùng lúc.
- Đóng editor.
- Giữ scroll position.
- Trả focus về câu vừa sửa.
- Hiển thị thông báo lưu thành công.

Không tự điều hướng hoặc tự xác nhận đề nguồn.

Không bắt buộc thêm GET session detail sau mỗi Save.

### 6.5. Cancel and navigation

Cancel:

- Không ghi database.
- Đóng ngay nếu form không dirty.
- Hỏi xác nhận nếu có chỉnh sửa chưa lưu.

Nếu rời Stage 1 với form dirty:

- Cảnh báo mất thay đổi chưa lưu.
- Tận dụng navigation guard phù hợp router hiện hành.

Không sửa global routing architecture.

Khi mutation đã được gửi, không diễn giải việc
đóng editor hoặc abort HTTP là rollback database.

### 6.6. Raw input and re-ingestion

Không cho mở editor khi raw input có thay đổi chưa nạp.

Cho phép giáo viên bỏ raw input chưa nạp và sử dụng
persisted source thông qua control tối thiểu.

Không serialize source_questions ngược thành raw text.

Manual Save không được:

- Thay đổi raw text.
- Thay đổi selected File.
- Đánh dấu raw input dirty.
- Đánh dấu đã thực hiện ingestion mới.

Re-ingestion vẫn thay thế toàn bộ source như hiện hành.

Nếu frontend biết session vừa có manual edit trong
lượt sử dụng hiện tại, cảnh báo khi giáo viên định
nạp lại và làm mất các chỉnh sửa đó.

Không thêm DB column chỉ để theo dõi manual edit.

Không áp đặt modal re-ingestion mới lên mọi người dùng
không sử dụng editor.

Giới hạn:
Sau reload, hệ thống không lưu lịch sử manual edit
nên không luôn phân biệt được câu nguồn đã từng sửa.


## 7. API contract

### 7.1. PATCH source question

PATCH /api/sessions/{session_id}/source-questions/{question_id}

Request:

{
  "source_revision": "<uuid>",
  "raw_content": "Nội dung câu hỏi",
  "options": {
    "A": "Phương án A",
    "B": "Phương án B",
    "C": "Phương án C",
    "D": "Phương án D"
  },
  "correct_key": "A"
}

Request contract:

- source_revision bắt buộc.
- raw_content bắt buộc.
- options bắt buộc.
- correct_key bắt buộc.
- Strict string fields.
- Exactly four option keys.
- Reject all unknown fields.
- UUID được nhận từ JSON string thông thường.

PATCH là full replacement của editable fields,
không phải arbitrary partial JSON merge.

Không chấp nhận:

- solution_md.
- id.
- session_id trong body.
- question_no.
- user_id.
- status.
- Security flags.
- Missing-answer flags.
- Timestamps.
- Blueprint hoặc artifact fields.

### 7.2. Success response

HTTP 200

{
  "session_id": "<uuid>",
  "source_revision": "<uuid>",
  "question": {
    "id": "<uuid>",
    "session_id": "<uuid>",
    "question_no": 1,
    "raw_content": "...",
    "options": {
      "A": "...",
      "B": "...",
      "C": "...",
      "D": "..."
    },
    "correct_key": "A",
    "solution_md": null,
    "has_missing_answer": false,
    "has_security_warning": false
  }
}

Response question giữ persisted row shape hiện hành.

solution_md được trả dưới dạng read-only persisted data,
không trở thành editable field.

Return question và revision trong cùng transaction.

Không fabricate response từ request body.

No-op có thể trả revision không đổi.

### 7.3. Recovery endpoint

POST /api/sessions/{session_id}/source-writes/reconcile

Request:

{
  "source_revision": "<expected-revision-of-uncertain-write>"
}

Response:

{
  "session_id": "<uuid>",
  "outcome": "fenced",
  "status": "draft",
  "source_revision": "<uuid>",
  "source_questions": [...]
}

Allowed outcomes:

- fenced.
- revision_advanced.
- source_locked.

Không trả outcome "committed" nếu không có bằng chứng
xác nhận operation cụ thể.

### 7.4. Legacy ingestion contract

POST /api/sessions/{session_id}/ingest-text

{
  "raw_text": "...",
  "source_revision": "<uuid>"
}

POST /api/sessions/{session_id}/ingest-file

Multipart:

- file.
- source_revision.

Expected revision bắt buộc cho tất cả định dạng.

PDF giữ nguyên:

- Idempotency-Key.
- PDF receipt.
- Existing reconcile protocol.
- Existing request budget.

Successful ingestion response phải có:

- session_id.
- source_revision.
- total_questions.
- questions chứa persisted IDs.

Không fallback sang unguarded replacement nếu client
không gửi revision.

Không thay đổi API fields liên quan solution ingestion.

### 7.5. Error contract

401:
- Authentication failure.

404:
- Session/question không tồn tại.
- Không thuộc quyền sở hữu.
- Question không thuộc session.

409:
- Revision conflict.
- Source locked.

422:
- Invalid request schema.
- Forbidden fields.
- Invalid source content.

429:
- Existing rate limit.

503:
- Dependency unavailable.

504:
- Request/RPC timeout theo convention hiện hành.

Reuse existing domain-error envelope.

Phân biệt rõ:

- Definitive rejection.
- Verified success.
- Unknown write outcome.

Không kết luận rollback chỉ từ HTTP 5xx,
timeout hoặc transport failure.


## 8. Validation

### 8.1. Normalization

Reuse normalize_unicode_nfc().

Áp dụng chỉ với:

- raw_content.
- options.A/B/C/D.

Normalize:

- Unicode NFC.
- CRLF/CR thành LF.
- Existing BOM removal.

Preserve:

- Markdown.
- LaTeX.
- Vietnamese text.
- Internal whitespace.
- Multiline formatting.

Không normalize solution_md trong manual editing.

Không collapse whitespace toàn bộ persisted fields.

Không HTML-encode source trước khi lưu.

### 8.2. Structural rules

- Non-empty stem.
- Stem tối đa 12.000 ký tự.
- Exactly four options A/B/C/D.
- Non-empty option strings.
- Correct key chính xác A/B/C/D.
- Reject embedded NUL.
- Reject forbidden fields và invalid types.

Giới hạn 12.000 ký tự phải tương thích với
prepare_source_artifacts() hiện hành.

Áp dụng reasonable request-size limit thông qua
existing application infrastructure.

Không tạo global middleware mới nếu không cần.

### 8.3. Blueprint compatibility

Reuse resolve_answer_key() trong:

backend/app/services/blueprint/adapters.py

Đảm bảo:

- Không duplicate normalized options.
- Không answer-key/content ambiguity.
- Correct answer mapping phù hợp canonical input.

Không gọi BlueprintService để validate bằng AI.

Không tạo temporary artifact revisions khi Save.

Không bổ sung solution-specific validation.

### 8.4. Math validation

Tái sử dụng những deterministic source checks
tương thích với structured text.

Không chạy document parser cho PATCH.

Không áp dụng PDF-specific requirements:

- Page count.
- Page evidence.
- OCR evidence.
- Extraction layout.
- Figure detection.

Không xây dựng LaTeX grammar mới.

Không tuyên bố kiểm tra được tính đúng toán học
của câu hỏi hoặc đáp án.

### 8.5. Security flags

Recompute check_prompt_injection() trên editable text:

- Stem.
- A/B/C/D.

Stored security warning:

old_warning OR recomputed_warning

Phép OR cuối cùng phải thực hiện dưới parent lock.

Không xóa security warning lịch sử.

Không yêu cầu scan hoặc validate lại immutable
solution_md chỉ vì đang chỉnh sửa câu hỏi.

Sau valid answer save:

has_missing_answer = false

Client không được cung cấp các flags này.

Preserve Silent Security Audit khi confirmation.


## 9. Database mutation boundary

### 9.1. Existing architecture

Reuse:

002_replace_source_questions_rpc.sql
- Atomic full-source replacement.

006_stage3_review_and_shuffle.sql
- Source artifact invalidation.
- Canonical source input.

011_source_confirmation_revision.sql
- source_content_revision.
- Revision bump.
- Consistent source preview.
- Revision-aware confirmation.

013_source_freeze_guard.sql
- Source freeze.

030_ext04_bank_finalize_schema.sql
- Clone và draft deletion.

031_ext04_write_cutover.sql
- Legacy direct DELETE restriction.

032_pdf_ingest_receipts.sql
- PDF CAS và receipt protocol.

Audit existing reuse migrations trong C01.

Không sửa migration lịch sử.

### 9.2. New migration

Proposed:

backend/migrations/039_update_source_question_rpc.sql

Requirements:

- Transactional migration.
- SECURITY DEFINER functions.
- Fixed search_path.
- Explicit ACL.
- PostgREST schema reload.
- Fresh/populated database compatibility.

Không thêm table hoặc revision column mới.

### 9.3. Update RPC

public.update_source_question(
    p_session_id UUID,
    p_actor_id UUID,
    p_question_id UUID,
    p_expected_source_revision UUID,
    p_question JSONB,
    p_has_security_warning BOOLEAN
) RETURNS JSONB

Service-role-only.

p_question chỉ chứa:

- raw_content.
- options.
- correct_key.

Transaction:

1. Validate arguments.
2. Lock exam_sessions FOR UPDATE.
3. Verify actor ownership.
4. Verify session.status = 'draft'.
5. Verify approved_at IS NULL.
6. Compare source_content_revision.
7. Lock target source question.
8. Verify question belongs to session.
9. Validate exact JSON allowlist.
10. Compute final security/missing-answer flags.
11. Check no-op.
12. UPDATE only permitted columns if changed.
13. Execute existing triggers.
14. Return persisted row và final revision.

Allowed UPDATE columns:

- raw_content.
- options.
- correct_key.
- has_missing_answer.
- has_security_warning.
- updated_at, theo existing convention.

Explicitly excluded:

- solution_md.
- id.
- session_id.
- question_no.
- created_at.

Không sử dụng dynamic SQL để update arbitrary JSON keys.

Không deserialize payload thành toàn bộ row rồi
ghi đè row đó.

Any exception rolls back the transaction.

### 9.4. Revision and no-op

Reuse session-level source_content_revision UUID.

Expected revision phải được kiểm tra trước no-op.

True no-op khi:

- Stem bằng persisted value sau defined normalization.
- Options tương đương về ordered exact string values.
- Correct key không đổi.
- Computed flags không đổi.

Không đưa solution_md vào editable comparison.

Legacy array và object có thể được so sánh thông qua
ordered A/B/C/D representation.

Không rewrite representation chỉ vì mở editor
hoặc Save không có thay đổi.

Không dùng mathematical equivalence để detect no-op.

True no-op:

- No UPDATE.
- No revision bump.
- No timestamp change.
- No artifact invalidation.

Actual normalized content change là meaningful update.

### 9.5. Artifact invalidation

Reuse existing triggers:

- trg_00_source_freeze_guard.
- trg_source_content_revision.
- trg_source_artifact_invalidation.

Content/key/options change:

- Source revision advances.
- Affected artifact binding invalidated.
- Immutable historical revisions preserved.

Warning-only update:

- Revision advances.
- Preserve current artifact trigger semantics.

True no-op:

- No invalidation.

Không thay đổi trigger chỉ để loại solution_md
khỏi editor.

Canonical source fingerprint vẫn bao gồm existing
solution mapping theo contract hiện hành.

Không tạo new confirmation artifact khi Save.

### 9.6. Lock ordering

All relevant source writers:

exam_sessions
→ source_questions
→ dependent artifact rows

Giữ parent-first lock ordering.

Không giữ database transaction trong lúc:

- Parse file.
- Upload Storage.
- Call AI.
- Chờ người dùng thao tác.


## 10. Guarded legacy ingestion

### 10.1. Why required

Current legacy replacement thiếu revision CAS.

Race:

- Ingestion bắt đầu tại R1.
- Parsing đang chạy.
- Manual edit commit R2.
- Ingestion cũ hoàn thành.
- Unguarded replacement ghi đè R2.

Parent locking riêng lẻ không ngăn lost update.

Do đó phải bảo vệ legacy ingestion dù scope editor
đã loại bỏ lời giải.

### 10.2. New guarded overload

public.replace_source_questions(
    p_session_id UUID,
    p_actor_id UUID,
    p_expected_source_revision UUID,
    p_questions JSONB
) RETURNS JSONB

Service-role-only.

Transaction:

1. Verify caller/actor.
2. Lock parent.
3. Verify ownership and draft state.
4. Check expected revision.
5. Validate trusted replacement payload.
6. Invoke internal replacement helper.
7. Return persisted questions và revision atomically.

Return:

{
  "success": true,
  "count": 10,
  "source_revision": "<uuid>",
  "questions": [...]
}

Keep existing two-argument function as internal helper.

Revoke direct execution from:

- PUBLIC.
- anon.
- authenticated.
- service_role.

Verify function ownership and nested execution rights
for trusted SECURITY DEFINER callers.

apply_pdf_ingest() must continue working.

Không loại bỏ solution_md khỏi replacement payload.

### 10.3. Legacy backend integration

Update replace_source_questions_atomically().

Requirements:

- Verified actor.
- Expected source revision.
- Worker RPC.
- Actual persisted rows.
- Actual committed revision.
- No fabricated IDs.
- No separate fallback producing synthetic success.
- No direct source-write fallback.

Revision captured before parsing.

Không tự fetch revision mới sau parsing rồi sử dụng
revision đó để overwrite nguồn.

### 10.4. Storage ordering

Target legacy file path:

Parse
→ Validate
→ Guarded replacement
→ Verified DB commit
→ Best-effort Storage upload
→ Response

Invalid/stale request:

- No source mutation.
- No Storage upload.

Unknown DB outcome:

- Không upload dựa trên giả định commit thành công.

Storage failure after commit:

- Preserve committed source.
- Preserve best-effort archival semantics.

Không thêm distributed transaction.

Không sửa parser extraction rules.


## 11. ACL and compatibility

### 11.1. Direct DML restrictions

Authenticated clients retain:

- SELECT on owned source_questions.
- Existing permitted source preview.

Revoke direct:

- INSERT.
- UPDATE.
- DELETE.

Audit table-level và column-level grants,
PUBLIC/inherited permissions và effective ACL.

Verify clients cannot directly modify
source_content_revision.

Verify service-only RPC inaccessible to browser clients.

Không globally revoke unrelated service permissions.

### 11.2. Clone

EXT04 enabled:

- Preserve ext04_create_draft().
- Preserve existing clone behavior.

EXT04 disabled:

Current legacy clone directly inserts source rows.

Migrate this path to guarded trusted replacement:

- Obtain authoritative revision for new draft.
- Skip replacement if source empty.
- Preserve historical source data, including solution_md.
- Preserve applicable security/missing-answer flags.
- Obtain new source IDs.
- Map old/new identities correctly for legacy Blueprint
  copying.
- Validate mapping uniqueness.

Không áp đặt editor-specific validation lên trusted
historical clone data nếu làm mất compatibility.

Nếu source lịch sử malformed không thể clone an toàn,
return clear error và cleanup newly created draft.

Use authorized draft-deletion RPC for cleanup.

Không restore direct exam_sessions DELETE permissions.

Không redesign clone architecture.

### 11.3. Reuse

Preserve existing trusted reuse RPCs.

Verify:

- Independent source IDs.
- Independent source revision.
- Existing solution data preserved.
- Editing reused source does not mutate original.
- Frozen snapshots remain unchanged.

### 11.4. Other write paths

C01 must inventory all production source writers.

Classify:

- Ingestion.
- PDF receipt writer.
- Clone.
- Reuse.
- Source editing.
- Authorized deletion/cascade.
- Trusted maintenance paths.

Resolve actual bypasses before ACL cutover.

Không mở rộng refactor sang unrelated legacy code.


## 12. Revision fencing and recovery

### 12.1. Required guarantee

HTTP timeout hoặc abort không chứng minh SQL rollback.

GET returning old revision không chứng minh
old mutation đã dừng.

Recovery phải làm expected revision cũ unusable
trước khi cho phép source mutation tiếp theo.

### 12.2. Fence RPC

public.fence_source_write(
    p_session_id UUID,
    p_actor_id UUID,
    p_expected_source_revision UUID
) RETURNS JSONB

Service-role-only.

Transaction:

1. Verify arguments và actor.
2. Lock parent session.
3. Verify ownership.
4. Inspect status/revision.

Case A: source is locked

- Return source_locked.
- No revision mutation.

Case B: revision differs from expected

- Return revision_advanced.
- No additional bump.

Case C: revision equals expected

- Generate new source_content_revision.
- Update parent only.
- Return fenced.

Return authoritative snapshot in the same transaction.

Fence must not modify:

- Source question content.
- solution_md.
- Question count/order.
- Artifacts.
- PDF receipts.
- Session business status.

No AI call.

### 12.3. Correctness

Write commits first:
- Revision advanced.
- Fence observes authoritative result.

Fence commits first:
- Late write rejected by stale CAS.

Original write never arrives:
- Fence settles old expected revision.

Confirmation wins:
- Source is immutable.

Repeated reconciliation:
- Use original expected revision.
- Do not repeatedly bump a settled revision.

### 12.4. Recovery metadata

Create account/session-scoped sourceWriteIntent.js.

Persist minimal sessionStorage metadata before dispatch.

Example:

{
  "version": 1,
  "kind": "source-edit",
  "sessionId": "<uuid>",
  "questionId": "<uuid>",
  "expectedSourceRevision": "<uuid>"
}

Legacy ingestion uses kind=legacy-ingest.

Do not persist:

- Raw source text.
- Editor field values.
- File bytes.
- Solutions.
- Tokens.
- Payload digest.

No new receipt table.

Clear intent only after:

- Verified success.
- Definitive rejection.
- Verified recovery.
- Authoritative source_locked outcome.

If metadata persistence fails, do not dispatch mutation.

### 12.5. Startup recovery

Restore source-write intent on controller initialization.

If pending:

- Block incompatible writes.
- Allow recovery using saved revision.

If intent malformed:

- Do not assume no previous write.
- Read current authoritative revision.
- Resolve existing PDF/confirmation intents through
  their respective protocols first.
- Explicitly fence current authoritative revision
  when applicable.
- Clear malformed intent only after verified recovery.

If storage is inaccessible:

- Block new writes requiring persisted intent.
- Provide actionable error and allow retry.

Không thêm persistent storage cho editor draft.

### 12.6. Source-edit recovery

For lost response/unknown outcome:

- Retain editor draft in memory if still available.
- Reuse existing recovery/read-again control.
- Call reconcile endpoint instead of plain GET.
- Adopt authoritative saved source and revision.
- Clear settled intent.
- Allow explicit re-edit/discard.

Do not claim original Save succeeded merely because
revision has changed.

If target question was replaced:

- Do not map draft to another row using question_no.
- Require discard or explicit reopen.

After F5, unsaved editor draft is not restored.

### 12.7. Legacy ingestion recovery

After fence:

Do not assume original ingestion committed.

Allow using authoritative saved source or explicitly
ingesting current input again.

If using saved source:

- Reset pending input workspace.
- Set hasIngested according to saved source count.
- Reset lastIngested baseline.
- Reset isInputDirty.
- Clear pendingSubmittedInput.
- Clear pendingReplacedIngestion.

If re-ingesting:

- Preserve current input if available.
- Use current revision for new explicit submission.
- Do not mark old input as successfully ingested.

If saved source empty:

- Confirmation remains disabled.

Use minimal existing UI controls.
Do not introduce a separate recovery screen.

### 12.8. Confirmation and PDF isolation

Keep existing:

- confirmationIntent.js.
- pdfIngestIntent.js.
- PDF receipt reconciliation.
- Confirmation idempotency.

Fence is not replacement evidence.

Never clear replace-required confirmation recovery
solely because a revision changed.

That marker requires verified actual source replacement.

No automatic replay of uncertain mutations.


## 13. Backend implementation

### 13.1. Affected files

backend/app/api/routes/sessions.py
backend/app/models/schemas.py
backend/app/services/parser/ingestion_service.py

Proposed new service:

backend/app/services/parser/source_question_editing.py

Reuse:

backend/app/services/parser/utils.py
backend/app/services/parser/validator.py
backend/app/services/blueprint/adapters.py

Inspect source_artifacts.py for integration constraints.

Không modify canonical artifact preparation unless
a directly related defect is demonstrated.

### 13.2. Models

Add:

- SourceQuestionOptions.
- SourceQuestionUpdateRequest.
- SourceQuestionUpdateResponse.
- SourceWriteReconcileRequest.
- SourceWriteReconcileResponse.

Strict request allowlist.

SourceQuestionUpdateRequest does not contain solution_md.

Reuse existing persisted response model where compatible.

Do not confuse persisted source model with
Blueprint SourceQuestion.

Update legacy ingestion request/response revision fields.

### 13.3. Service responsibilities

- Normalize editable fields.
- Validate structure.
- Validate answer association.
- Compute warning.
- Build exact RPC payload.
- Execute update/fence.
- Validate RPC response.
- Map domain errors.

No Python-side transaction simulation.

### 13.4. Routes and authentication

Use:

- get_current_user.
- get_service_db.
- Existing CRUD rate limit.
- Existing domain error conventions.

Actor ID derives from authenticated identity,
never request body.

Database independently verifies ownership.

### 13.5. Async safety

Preserve P0 offload patterns.

Synchronous Supabase I/O inside async routes must
use existing threadpool/offload mechanisms.

Alternatively use consistent synchronous routes.

Do not block event loop during RPC execution.

Do not treat thread cancellation as SQL rollback.

### 13.6. Logging

Record operation/result category and sanitized IDs.

Do not log:

- Raw source content.
- Solutions.
- Credentials.
- Full SQL payload.
- Sensitive exception detail.


## 14. Frontend integration

### 14.1. Affected files

frontend/src/features/stage1-ingestion/
- Stage1Route.jsx
- Stage1SourcePanel.jsx
- SourceQuestionPreview.jsx
- sourceIngestion.js
- stage1Errors.js

New:
- SourceQuestionEditor.jsx
- sourceWriteIntent.js

frontend/src/services/
- ingestion.js
- sourceQuestions.js (new)
- api.js, only if needed for scoped auth behavior.

Reuse MathRenderer.jsx.

CSS changes restricted to editor-specific styling.

### 14.2. API wrappers

sourceQuestions.js:

updateSourceQuestion(sessionId, questionId, payload, options)

reconcileSourceWrite(sessionId, sourceRevision, options)

Requirements:

- Existing authenticated Axios client.
- AbortSignal.
- Strict response shape.
- Session/question identity verification.
- UUID revision verification.
- Malformed success treated as uncertain.
- Existing handoff invalidation.

ingestion.js:

- Send revision for every ingestion format.
- Verify committed revision and persisted IDs.
- Preserve PDF receipt contract.

### 14.3. Authentication recovery

Use authReplay:false for new guarded mutations
and migrated legacy ingestion.

Existing api.js skips refresh/replay when this is set.

For 401:

- Use existing authentication recovery.
- Do not automatically replay PATCH/ingestion.
- Preserve editor values for same account where possible.
- Invalidate stale responses after account switch.
- Reconcile unknown outcome before retry.

No separate auth service.

### 14.4. Single controller

Extend createSourceIngestionController().

Controller owns:

- Persisted source.
- Source revision.
- Active question ID.
- Editor base revision.
- Write eligibility.
- Mutation lifecycle.
- Pending intent.
- Recovery state.

Editor owns:

- raw_content draft.
- options draft.
- correct_key draft.
- Local field errors.
- Local dirty state.
- Preview visibility.

Do not create a second authoritative source controller.

Do not create editable solution state.

### 14.5. Edit eligibility

Require:

- Current account/session.
- Draft state.
- Valid source revision.
- Existing target question.
- No active incompatible mutation.
- No unresolved source write.
- No pending PDF.
- No unresolved confirmation.
- No replace-required condition.
- No requiresReload.
- No dirty raw input.

Enforce in controller, not only disabled UI buttons.

### 14.6. Editor revision

Capture base revision when opening editor.

Save must use that revision.

Do not silently substitute current revision into a form
opened against older source data.

On stale conflict:

- Preserve form.
- Reload authoritative source.
- Require explicit review/reopen.
- Do not auto-rebase or retry.

On source locked:

- Adopt existing read-only behavior.

### 14.7. Shared guards

Review relevant controller methods:

- canWrite().
- canSubmit().
- canConfirm().
- reload().
- cancelRequest().
- restoreConfirmation().
- dispose().
- setMode().
- selectFiles().
- clearFile().
- setText().

Keep network-busy and editor-open states distinct.

While editor open:

- No ingestion.
- No confirmation.
- No second editor.
- No incompatible raw-input mutation.

While write outcome unknown:

- Ordinary writes blocked.
- Recovery remains available.

### 14.8. Ingestion response revision binding

Extend current expected-PDF-revision concept to all
source replacement responses.

If response confirms R2 but subsequent GET returns R3:

- Adopt authoritative R3.
- Treat prior response as superseded.
- Do not associate old input with R3.
- Do not update lastIngested as if R3 came from that input.
- Do not clear replace-required using R3.

If GET fails after verified replacement:

- Retain committed revision and applicable input state.
- Retry read/recovery.
- Do not submit ingestion again automatically.

### 14.9. Snapshot publication

On verified PATCH success:

- Replace target saved row and revision together.
- Preserve unrelated rows/metadata.
- Preserve solution_md from authoritative response.
- Ensure draft readiness projection is not stale.
- Invalidate relevant config preload/handoff.

Manual editing does not call applySavedDraftRevision()
as evidence of actual ingestion.

No unnecessary duplicate GET after Save.

Preserve current account/session/request guards.

### 14.10. Legacy options

Shared adapter supports:

Object:
{"A":"...","B":"...","C":"...","D":"..."}

Array:
["...","...","...","..."]

Use in read mode and editor without changing visual
design of existing preview.

Do not rewrite legacy representation on open/cancel.

Meaningful save may persist canonical object format.

No migration of historical option data required.


## 15. Canonical and downstream invariants

After editing:

- Confirm source uses actual persisted raw_content.
- Confirm source uses actual persisted A/B/C/D.
- Confirm source uses actual persisted correct_key.
- Existing solution_md is preserved.
- confirmed_input.solution keeps existing mapping.
- Source fingerprint computed by existing producer.
- Blueprint extraction receives the newly confirmed data.

Do not change:

- _artifact_source_input().
- Canonical confirmed_input schema.
- Existing fingerprint algorithm.
- Blueprint extraction prompts.
- Solution generation pipeline.
- Generation configuration.
- Variation policy.
- Review/shuffle.
- Export.
- Grading.

Source freeze after confirmation remains authoritative.

No editing from Stage 2 onward.


## 16. Implementation packages

### C01 — Contract and Draft PR

Dependency: none.

Mode: documentation only.

Tasks:

- Recheck dev HEAD.
- Recheck PR #150.
- Confirm migration number.
- Audit actual source-write callers.
- Audit effective ACL implied by migration chain.
- Identify clone/reuse/deletion dependencies.
- Store this plan.
- Initialize validation document with NOT_RUN entries.
- Update change_log.
- Create feature branch and Draft PR targeting dev.

Commit:

docs(ingestion): define restricted source editing contract

Output:

- Base SHA.
- Branch.
- HEAD SHA.
- Draft PR URL.
- Contract.
- Actual blockers.

Stop for owner approval before production code.

### C02 — Database and concurrency

Dependency: C01 approved.

Tasks:

- Implement update RPC with exact field allowlist.
- Explicitly protect solution_md.
- Implement guarded replacement.
- Implement fence RPC.
- Apply source DML restrictions.
- Verify nested PDF helper access.
- Preserve triggers.
- Add real PostgreSQL tests.

Acceptance:

- Atomic source update.
- solution_md unchanged.
- CAS conflicts correctly.
- No-op correct.
- Unauthorized direct writes rejected.
- PDF, clone/reuse boundaries preserved.

Commit:

feat(db): add guarded source question update RPCs

### C03 — Backend API and ingestion

Dependency: C02.

Tasks:

- Add strict PATCH/reconcile schemas.
- Reject solution_md from request.
- Implement editable-field normalization.
- Implement deterministic validation.
- Add routes and service.
- Migrate legacy ingestion to CAS.
- Return authoritative replacement response.
- Correct Storage upload ordering.
- Migrate incompatible legacy clone writes.
- Preserve async offload.

Acceptance:

- No AI.
- No forbidden-field mutation.
- No fabricated success response.
- Stale ingestion cannot overwrite manual edits.
- Both clone paths remain compatible.

Commit:

feat(api): support restricted and revision-aware source editing

### C04 — Inline editor

Dependency: C01 approved.

May run in parallel with C02/C03.

Tasks:

- Add per-question edit action.
- Add inline six-control form:
  stem, four options, correct-key selector.
- No solution field.
- Add preview/save/cancel.
- Add local validation feedback.
- Reuse existing components and styles.
- Preserve read mode and legacy options compatibility.
- Implement focus and keyboard behavior.

Acceptance:

- No unrelated UI changes.
- No solution editor.
- Preview/cancel do not mutate source.
- Confirmed source has no edit action.

Commit:

feat(ui): add restricted inline source question editor

### C05 — Controller and recovery

Dependency: C03 + C04.

Tasks:

- Add API wrappers.
- Integrate editor lifecycle.
- Enforce base revision.
- Persist/restore write intent.
- Handle unknown outcome.
- Implement fence reconciliation.
- Handle raw-input recovery.
- Bind legacy ingestion responses to committed revision.
- Preserve PDF/confirmation protocols.
- Preserve existing handoff/preload behavior.
- Add scoped dirty/recovery controls.

Acceptance:

- No blind retries.
- No stale-response publication.
- Late writes cannot overwrite newer source.
- Recovery settles uncertain writes.
- No confirmation bypass.
- No unrelated UI workflow changes.

Commit:

feat(ingestion): integrate source editing and write recovery

### C06 — Integration and regression

Dependency: C05.

Tasks:

- Run real PostgreSQL tests.
- Run backend/frontend regression.
- Verify supported source origins.
- Verify save/reload/confirm.
- Verify canonical input and Blueprint input.
- Verify solution preservation.
- Verify no-edit workflow.
- Verify strict UI scope.
- Verify relevant P0/P1 behavior.
- Verify compatibility with PR #150.

Commit:

test(ingestion): verify restricted source editing workflow

### C07 — Documentation and independent review

Dependency: C06.

Tasks:

- Document final API.
- Document ACL and deployment.
- Record validation evidence.
- Update change_log.
- Run required CI.
- Review integrated latest HEAD independently.
- Resolve material defects.
- Update Draft PR description.

Relevant API docs:

- docs/api/ingestion-endpoints.md
- docs/api/source-confirm-handoff.md
- Other source/confirmation contracts only if affected.

Commit:

docs(ingestion): document source editing and validation


## 17. Coordination

Dependency graph:

C01
 ├── C02 → C03 ──┐
 └── C04 ────────┤
                 ↓
                C05
                 ↓
                C06
                 ↓
                C07

One feature branch.
One Draft PR.

Parallel work:

- Database/backend: C02/C03.
- Isolated UI components: C04.

Integration worker owns C05.

Avoid parallel modifications to sourceIngestion.js.

Each handoff includes:

- Commit SHA.
- Contract.
- Changed files.
- Executed tests.
- Known blockers.

Do not assign team members without authorization.


## 18. Required test matrix

### DB01 — Ownership and state

- Owner can edit draft.
- Foreign owner rejected.
- Missing question/session rejected.
- Wrong question/session pairing rejected.
- Confirmed source rejected.
- Approved/exported source rejected.

### DB02 — Editable-field integrity

- Stem edit.
- Option edit.
- Correct-key edit.
- Combined edit.
- Preserve ID/session/question number.
- Preserve count/order.
- Other questions unchanged.
- Reject unauthorized fields.

### DB03 — Solution preservation

Run meaningful edit with existing solution_md:

- NULL.
- Empty string.
- Non-empty Markdown.
- Non-empty LaTeX.

Verify solution value exactly unchanged.

Also verify:

- True no-op preserves solution.
- Warning-only update preserves solution.
- Fence preserves solution.
- Failed mutation preserves solution.
- RPC rejects solution_md in editable JSON.

Do not normalize or rewrite historical solution data.

### DB04 — Revision and artifact

- Meaningful edit bumps revision.
- Stale edit conflicts.
- Stale no-op conflicts.
- True no-op preserves revision/timestamp.
- Legacy array no-op preserves representation.
- Warning-only behavior matches triggers.
- Content edit invalidates affected artifact binding.
- Historical artifacts remain immutable.

### DB05 — Concurrency

Use real PostgreSQL transactions.

- Edit vs edit.
- Edit vs legacy ingestion.
- Edit vs PDF commit.
- Edit vs confirmation.
- Fence vs late edit.
- Fence vs late ingestion.

Verify both relevant lock acquisition orders.

### DB06 — Recovery

- Original write committed first.
- Fence committed first.
- Original write never arrives.
- Revision already advanced.
- Repeated recovery.
- Frozen source.
- Unauthorized recovery.
- Fence does not change source content.

### DB07 — ACL

- Owner SELECT remains permitted.
- Direct INSERT rejected.
- Direct UPDATE rejected.
- Direct DELETE rejected.
- Direct revision mutation rejected.
- Authenticated calls to worker-only RPC rejected.
- Old unguarded replacement unavailable.
- Internal PDF invocation works.

### DB08 — Clone and reuse

- EXT04 clone.
- Legacy clone.
- Empty source clone.
- Historical solution preserved.
- Independent source IDs/revision.
- Original source unaffected.
- Authorized draft cleanup/cascade works.


### API01 — Schema and validation

Reject:

- Missing required fields.
- Invalid UUID.
- Empty stem/options.
- Stem over 12.000 characters.
- Invalid correct key.
- Duplicate normalized options.
- Answer-key ambiguity.
- Non-string values.
- Unknown fields.

Specifically reject:

- solution_md: null
- solution_md: ""
- solution_md: "..."
- has_security_warning
- has_missing_answer
- question_no

Accept valid Vietnamese Unicode and multiline LaTeX.

### API02 — Security and failure

- Warning recomputed on edited content.
- Historical warning retained.
- Valid answer clears missing-answer flag.
- Definitive rejection handled.
- Timeout/transport uncertainty handled.
- Malformed success handled.
- No payload/credential leakage.

### API03 — Legacy ingestion

- Expected revision required.
- Stale revision rejected.
- Atomic persisted response.
- No fabricated IDs.
- No unguarded fallback.
- Existing solution ingestion contract unchanged.

### API04 — Storage

- Invalid/stale ingestion does not upload.
- Verified DB commit precedes upload.
- Upload failure preserves committed source.
- Unknown DB outcome does not assume success.

### API05 — AI/offload

- Save invokes no AI.
- Fence invokes no AI.
- Save schedules no Blueprint.
- Existing P0 offload regressions pass.


### FE01 — Editor

- Prefill stem/options/key.
- No solution control.
- Save request contains no solution_md.
- Preview.
- Cancel.
- Dirty discard.
- Loading and field errors.
- Keyboard/focus.
- Legacy options array support.

### FE02 — Lifecycle

- Double Save rejected.
- Confirm/ingest while editing rejected.
- Stale base revision rejected.
- Account/session switch.
- Late response after unmount.
- No automatic mutation replay.
- Authentication recovery.

### FE03 — Pending write

- Intent persisted before dispatch.
- Lost response after commit.
- Request never commits.
- F5 restores pending state.
- Corrupted metadata.
- Inaccessible storage.
- Failed recovery permits retry.
- No false success message.

### FE04 — Dirty-state and legacy recovery

- Manual edit leaves raw input unchanged.
- Existing solution data preserved in response/state.
- Raw-input discard works.
- Legacy first/replacement ingestion recovery.
- Superseded response cannot update lastIngested.
- Fence not treated as ingestion.
- replace-required not bypassed.
- Existing PDF/confirmation intents preserved.

### FE05 — UI regression

Compare existing screen with editor closed/open.

Check:

- Existing layout.
- Existing colors/assets.
- Existing input panel.
- Desktop and narrow viewport.
- Existing read-only preview.
- Existing transition animation.
- No unrelated CSS/component modifications.

No redesign baseline acceptance.


### E2E01 — Main teacher workflow

Ingest
→ Edit stem/options/key
→ Save
→ Reload
→ Confirm
→ Verify confirmed_input
→ Verify Blueprint input

Verify edited persisted content used throughout.

### E2E02 — No-edit workflow

Ingest
→ Confirm
→ Blueprint
→ Existing generation flow

No new required action.

### E2E03 — Source origins

Test representative source from:

- Text.
- MD.
- TeX.
- DOCX.
- PDF.
- Clone.
- Reuse.

Use shared fixtures and parameterization.

### E2E04 — Source with historical solution

Seed source with existing solution_md.

Edit stem/options/key.

Verify:

- No editable solution field.
- Existing solution value preserved.
- Canonical source solution mapping unchanged.
- Newly edited content included in confirmation.

Do not claim historical solution is mathematically
consistent with edited content.

Avoid duplicate tests across every layer.


## 19. Verification commands and evidence

Backend:

ruff check backend/app scripts/blueprint

mypy backend/app --ignore-missing-imports

python -m pytest backend/tests/api/test_ingest.py -q

python -m pytest backend/tests/api/test_sessions.py -q

python -m pytest backend/tests/api/test_p0_ingestion_offload.py -q

python -m pytest backend/tests/api/test_p0_sessions_offload.py -q

Run new scoped source-edit tests.

Final regression:

python -m pytest backend/tests scripts/blueprint/tests -q

Frontend:

cd frontend
npm ci
npm run lint
npm test -- --test-concurrency=1
npm run build

PostgreSQL:

Use repository disposable test harness.

RUN_POSTGRES_MIGRATION_TESTS=1

Relevant suites:

- New source question editing migration tests.
- test_source_confirmation_revision.py.
- test_source_artifacts.py.
- test_pdf_ingest_receipts_pg.py.
- test_generation_clone.py.
- test_reuse_source_pg.py.
- test_reuse_bank_pg.py.
- Relevant EXT04 deletion/ACL suites.

Verify exact test paths from checkout.

Docker:

Use existing scripts/dev.ps1 workflow.

Run applicable setup/doctor/up/smoke/test.

CI:

- Backend checks.
- Frontend lint/tests/build.
- Windows asset integrity.
- Docker CI.

Record:

- Commit SHA.
- Command.
- Environment.
- Result.
- Evidence.
- Limitations.

Statuses:

PASS / FAIL / SKIP / NOT_RUN / BLOCKED

SKIP is not PASS.

Mocks do not prove SQL atomicity.

Do not use hosted production DB for destructive tests.


## 20. PR #150 and performance boundaries

PR #150 migration allocation:

038_union_variation_policy.sql

Do not change:

- Union variation policy.
- Frozen generation compatibility.
- Variation identifiers.
- Generation mode mapping.
- Unrelated AI prompts.

Verify combined compatibility in an isolated checkout.

Do not merge PR #150 merely to test it.

Preserve:

- P0 backend I/O offload.
- P0 session handoff.
- Existing preload ownership guards.
- P1 Stage 1 → Stage 2 animation.
- Existing rendering performance.

Do not implement:

- New cache architecture.
- Broad memoization.
- New benchmark framework.
- P2/P3 optimization.

Measure only demonstrated regressions.


## 21. Deployment and rollback

### 21.1. Coordinated cutover

ACL migration and legacy ingestion revision contract
require compatible backend/frontend deployments.

Before hosted deployment:

- Verify actual applied migrations.
- Verify effective ACL.
- Verify function ownership.
- Verify compatible builds.
- Obtain owner approval.

Sequence:

1. Block new source mutations temporarily.
2. Drain old in-flight writers.
3. Apply approved migration.
4. Verify privileges and internal PDF execution.
5. Reload PostgREST schema cache.
6. Deploy compatible backend.
7. Deploy compatible frontend.
8. Run smoke workflow.
9. Restore normal source mutations.

Smoke:

Create draft
→ Ingest
→ Edit stem/options/key
→ Save
→ Reload
→ Confirm
→ Verify Blueprint input

Outdated clients missing source_revision receive
clear rejection.

Do not allow unguarded fallback.

### 21.2. Rollback

If editor UI defective:

- Deploy compatible frontend without editor action.
- Keep guarded ingestion/backend.

If compatible backend unavailable:

- Disable affected source writes.
- Deploy corrected backend.

Do not restore broad direct-write privileges.

Do not execute destructive down migration.

Do not change solution schema or remove stored solutions
as part of rollback.


## 22. Definition of Done

Functional:

- [ ] Edit persisted draft question.
- [ ] Edit stem/options/correct key only.
- [ ] No solution field.
- [ ] Preview and cancel work.
- [ ] Saved changes survive reload.
- [ ] No-edit workflow unchanged.

Data integrity:

- [ ] ID/count/order preserved.
- [ ] Other questions unchanged.
- [ ] solution_md preserved exactly.
- [ ] Forbidden fields rejected by API and RPC.
- [ ] Confirmation uses edited persisted content.
- [ ] Canonical solution mapping unchanged.
- [ ] Confirmed source immutable.
- [ ] Artifact invalidation correct.

Concurrency/security:

- [ ] Source editing uses CAS.
- [ ] Legacy replacement uses CAS.
- [ ] Late writes cannot overwrite newer source.
- [ ] Recovery works after uncertain mutation/F5.
- [ ] Fence cannot bypass confirmation recovery.
- [ ] Direct source DML restricted.
- [ ] Ownership enforced.
- [ ] PDF receipts preserved.
- [ ] Clone/reuse preserved.

Scope:

- [ ] No parser extraction expansion.
- [ ] No AI call during Save/recovery.
- [ ] No solution pipeline changes.
- [ ] No unrelated UI changes.
- [ ] No Stage 2+ UI changes.
- [ ] P0/P1 behavior preserved.

Verification:

- [ ] Real PostgreSQL tests passed.
- [ ] Required backend/frontend tests passed.
- [ ] Integration evidence recorded.
- [ ] CI checked against latest HEAD.
- [ ] Deployment procedure documented.
- [ ] Independent review completed.
- [ ] No unresolved material findings.


## 23. Review priorities

Block completion only for material defects affecting:

- Main teacher workflow.
- Persisted source correctness.
- Accidental solution modification.
- Confirmed source integrity.
- Lost-update prevention.
- Ownership and authorization.
- Existing ingestion/confirmation.
- Recoverability.
- Deployment compatibility.
- Violation of strict UI scope.

Do not expand scope for:

- Minor cosmetic improvements.
- Unrelated historical debt.
- Rare harmless edge cases.
- Hypothetical performance problems.
- New product features.

Do not add C08 unless a demonstrated material blocker
cannot be addressed inside existing packages.


## 24. Execution gate

Current status:

PLAN PROPOSED.
Production implementation not started.

Next:

1. Recheck actual dev HEAD.
2. Complete caller/ACL inventory.
3. Verify migration allocation.
4. Create feature branch.
5. Save this plan.
6. Initialize validation document.
7. Commit C01 documentation.
8. Open Draft PR.
9. Report branch/HEAD/PR URL.
10. Stop for owner approval.

After approval:

Execute C02–C07.

No automatic merge.
No hosted migration without authorization.
No unrelated UI changes.

## C01 evidence — 09/12/2026

This section records the repository survey; sections 0–24 above retain the
owner-supplied V3. C01 delivery does not approve C02–C07.

### Baseline, authority and reasoning allocation

- Source request: owner-supplied `SOURCE QUESTION EDITING — IMPLEMENTATION PLAN V3`;
  attachment SHA-256 `0da115edcfd82933a9be19dc7634d3b242c770fb9d956b2767e452dad832964a`.
- Author/planning mode. Branch `feat/sqe-source-question-editing`, targeting `dev`.
- Fetched and verified remote base: `735150886ca018984deeb0870947b44b99873eb7`.
  Starting checkout `perf/resolve-p0-bottlenecks@6ec80640` was clean, with the same
  tracked content as this base; it was not reused as the feature branch.
- [Workflow](../review/WORKFLOW.md) v0.1 proposed / INPUT-20261109 and
  [M2/M3 templates](../review/TEMPLATES.md) last changed at
  `7b7387f4c5034e7cf92f4591e80f8a9eb4452122`.
- Ad hoc owner request; no weekly assignment, team owner/reviewer or ETA has been
  assigned by this document. Review owner and implementation approval remain TBD.
- V3 supersedes the earlier editable-solution and indefinite-unknown recovery
  proposals. The editor preserves solutions and recovery uses the fence RPC.

| Package / activity | Reasoning allocation | Reason |
|---|---|---|
| C01 contract/caller/ACL survey | High | Trace actual writes, nested privileges and the new recovery contract |
| C01 Git/docs/link checks | Low–Medium | Bounded, reversible operations with explicit inputs |
| C02 database/lock/fence design and tests | Extra high | Prove both lock orders, ACL cutover, no-op and solution preservation |
| C03 backend/legacy clone/Storage integration | High | Cross-module contracts and uncertain outcomes |
| C04 isolated editor and scoped styling | Medium | Established UI and explicit field boundaries |
| C05 controller/recovery/lifecycle integration | Extra high | Late writes, F5, stale responses and confirmation/PDF isolation |
| C06 integration/concurrency acceptance | High | Verify complete behavior and regression boundaries |
| C07 documentation / independent review | Medium / High | Report measured evidence / independently assess material risks |

These are task reasoning budgets, not claims that a model/runtime setting was
changed or that future packages ran. C01 is performed directly; no worker or
external provider has been invoked.

### Production writer and caller inventory

Paths and symbols below were inspected at the base above. Test fixtures and
historical bootstrap SQL are distinguished from production callers.

| Writer / caller | Existing behavior | Required V3 action / compatibility evidence |
|---|---|---|
| [sessions.py](../../backend/app/api/routes/sessions.py) `ingest_text`, non-PDF `ingest_file` → [ingestion_service.py](../../backend/app/services/parser/ingestion_service.py) `replace_source_questions_atomically` | User-scoped two-argument RPC; legacy response lacks revision; separate fetch may fall back to synthetic rows | C03: actor + captured expected revision + worker overload; return transaction rows/revision without synthetic success |
| [002 replacement](../../backend/migrations/002_replace_source_questions_rpc.sql) | Parent lock, draft check, DELETE/INSERT; grants execute to authenticated/service_role | C02: retain helper, revoke external execute, call only from trusted definer functions |
| [032 PDF writer](../../backend/migrations/032_pdf_ingest_receipts.sql) `apply_pdf_ingest` / `_process_pdf` | Parent-first CAS + receipts; nested two-argument replacement; PDF precheck is separate from commit | Preserve protocol and budget; verify definer ownership/nested execute after revocation; keep precheck-vs-write uncertainty distinct |
| [030 EXT04 clone](../../backend/migrations/030_ext04_bank_finalize_schema.sql) `ext04_create_draft` | SECURITY DEFINER, original session FOR SHARE, fresh source IDs; copies solution/flags and legacy Blueprint rows | Keep function and existing behavior; verify it still writes after client source DML revocation |
| `sessions.py::clone_session`, EXT04 disabled | Direct user-client INSERT into source rows, then Blueprint copy; failure cleanup attempts direct parent DELETE | C03: worker guarded replacement on the new draft; skip empty source, map unique question numbers to returned IDs, preserve trusted historical data; cleanup via authorized draft-delete RPC |
| [029d current reuse](../../backend/migrations/029d_ext02_reuse_legacy_guard.sql) `reuse_session_source` | Replaces definitions in 028c/029c; SECURITY DEFINER inserts a new session/source set and receipt | Preserve original/version reuse, solution semantics and Bank links; verify independent IDs/revisions and old session immutability |
| [031 deletion cutover](../../backend/migrations/031_ext04_write_cutover.sql) / `delete_draft_session` defined in 030 | Regrants authenticated draft-delete RPC; revokes direct parent DELETE, including service_role; parent cascade removes source rows | Preserve authorized RPC and cascade; do not restore direct DELETE for clone cleanup |
| [011 revision/preview](../../backend/migrations/011_source_confirmation_revision.sql) | Row trigger bumps parent revision; consistent preview holds parent FOR SHARE | Keep trigger and preview; fence is a distinct authorized parent-only revision change |
| [006 artifact invalidation](../../backend/migrations/006_stage3_review_and_shuffle.sql) / [013 freeze](../../backend/migrations/013_source_freeze_guard.sql) | Content mutation invalidates binding; frozen sources reject mutation; warning-only path differs from content invalidation | Preserve trigger behavior and history; no replacement of artifact/fingerprint algorithms |
| Proposed update / guarded replacement / fence RPCs | Not implemented at C01 | Implement only after approval; no arbitrary row deserialization or solution assignment |

No other production source INSERT/UPDATE/DELETE caller was found in the inspected
`backend/app` and migration SQL. Finalize/export references to `source_questions`
are readers. Bootstrap scripts are alternate setup inputs, not production service
writers; no scheduled maintenance source writer was found in `scripts`.

`scripts/task204/check_local_auth.py` is a diagnostic caller of the old public
replacement RPC. C03 must adapt its owner/foreign-user seeding cases to guarded
backend ingestion and retain an explicit negative test of the retired RPC; it
must not regain public execute to keep this old probe passing. Existing tests
using the old signature must likewise distinguish privileged fixture setup from
the authenticated production contract.

### ACL inventory and cutover obligations

- [Bootstrap schema](../../backend/scripts/schema.sql) has an owner `FOR ALL`
  source RLS policy; [dashboard setup](../../backend/scripts/setup_dashboard_sessions.sql)
  explicitly grants authenticated source SELECT/INSERT. Historical table/default
  grants can vary by setup. Ownership RLS alone does not implement the V3 allowlist.
- [009 boundary](../../backend/migrations/009_finalize_security_boundary.sql)
  removes auxiliary source privileges and guards direct lifecycle changes. It does
  not revoke all source INSERT/UPDATE/DELETE. Its parent guard rejects client
  updates outside the metadata allowlist, including direct revision mutation.
- 011/013/014 protect revision-aware confirmation and frozen rows; they do not
  close draft DML or the 002 replacement entry point. Migration 031 closes parent
  DELETE, not all source DML. No migration through 037 closes these draft paths.
- C02 must revoke source table-level and independently granted column-level DML
  from PUBLIC/anon/authenticated, then inspect effective inherited privileges and
  role membership. Keep owner SELECT and trusted definer callers. Use catalog
  assertions including `has_table_privilege`, `has_column_privilege`, function
  owners, `proacl` and role membership on the disposable upgraded database.
- Service role is not a client source-write fallback. Revoking its execute on the
  internal helper requires proving that PDF/guarded SECURITY DEFINER callers own
  or retain internal execution rights. A hosted owner mismatch is a deployment
  blocker; do not assume hosted function ownership matches local migration role.
- This is a static migration-chain audit, not a hosted ACL/catalog attestation.
  Real effective-ACL assertions belong to DB07; hosted catalog checks remain a
  deployment gate. No hosted database or Storage state was read or modified.

### Integration findings addressed by existing packages

- **SQE-C01-01 / C03:** legacy file upload currently precedes source replacement;
  move best-effort archival after verified commit. Preserve PDF-specific ordering.
- **SQE-C01-02 / C03:** legacy clone's direct source INSERT and direct parent DELETE
  cleanup cannot survive the V3 ACL boundary; migrate both as specified above.
- **SQE-C01-03 / C05:** `applySavedDraftRevision` currently treats a changed revision
  as replacement evidence. Fence must never reach that path as proof of ingestion
  or clear `replace-required`. Bind replacement evidence to its committed revision.
- **SQE-C01-04 / C05:** only PDF currently binds a replacement response to the
  committed source revision. Extend this to legacy ingestion and test R2 response
  followed by R3 GET without adopting old submitted input as R3's baseline.
- **SQE-C01-05 / C03:** ordinary JSON UUID strings must remain accepted while text
  values stay strict; avoid applying a strict Python UUID-instance requirement to
  FastAPI's already-decoded JSON dictionary.
- **SQE-C01-06 / C02–C03:** legacy array and object options compare in ordered A–D
  form for no-op. Persisted response retains the existing row representation;
  frontend accepts both. The 12,000-character stem bound is confirmed in
  [prepare_source_artifacts](../../backend/app/services/blueprint/artifacts.py).

These are implementation obligations found by static reading, not fixed defects
or independently verified runtime results.

### PR compatibility and handoff

- [PR #153](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/153)
  is merged into this baseline. Preserve its offload, handoff and P1 behavior.
- [PR #150](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/150)
  is open, not Draft in current GitHub metadata, at
  `c247273c0b12d10f004c15a62dee3373b3603b0a`. Its body still says Draft.
  Its changed-file list allocates `038_union_variation_policy.sql` and does not
  change the SQE routes/controller. Shared document overlap: `docs/change_log.md`.
- Remote dev has migrations through 037; no remote SQE feature branch or open
  SQE implementation PR was found before creating this branch. 039 is the proposed
  slot, not an applied or globally reserved migration. Recheck before C02.
- Other open PRs at survey: #145 report, #142/#47 dependencies, #74 Golden plan,
  #73 security tests. #74/#73 may contribute acceptance evidence; they are not
  proven runtime dependencies of SQE. Dependency updates must not be merged just
  to perform this task.
- Combined execution with #150 has **NOT_RUN** status. C06 will use an isolated
  temporary integration checkout, without merging or modifying #150.
- Single input register: **I-SQE-PLAN-01** — owner → SQE implementation; approve
  V3 plus this concrete survey before C02/C04. Requested; acceptance not yet
  recorded; need-by is before production code; ETA/reviewer TBD. No additional
  product decision was invented by C01.
- Deliverables: this plan, [validation matrix](SOURCE_QUESTION_EDITING_VALIDATION.md)
  and [proposed change log entry](../change_log.md#dec-sqe-001--restricted-source-question-editing--proposed--09122026).
  Draft PR metadata supplies the exact document head; do not embed this file's own
  commit SHA in itself. Current gate: stop for owner approval after Draft PR creation.

## C02–C07 implementation status and deviations — 09/12/2026

Sections 0–24 and `## C01 evidence — 09/12/2026` above remain unchanged. This
addendum records the delivered C02–C07 implementation, actual V3 deviations,
independent review outcomes, and measured verification status.

### Delivered milestones (PR #154, `feat/sqe-source-question-editing`)

- **C01 (`cada2c03`)**: Contract survey, validation matrix, and changelog entry.
- **C02 (`bb22b0e8` + C06 `039` fix)**: `backend/migrations/039_update_source_question_rpc.sql`
  adds service-role-only `update_source_question`, 4-arg `replace_source_questions`,
  and `fence_source_write` with parent-first locking, `p_actor_id` ownership check,
  revision CAS, `solution_md` exclusion from `UPDATE SET`, true no-op skipping
  `UPDATE`/revision bump, warning-only preservation of legacy array option
  representation (C06 fix), table + column `REVOKE` on `source_questions`, and
  catalog/nested `032` definer assertions.
- **C03 (`2030cb7c`)**: `backend/app/services/parser/source_question_editing.py`,
  `backend/app/models/schemas.py`, `backend/app/services/parser/ingestion_service.py`,
  `backend/app/api/routes/sessions.py`, `scripts/task204/check_local_auth.py`, and API
  tests implement `PATCH /api/sessions/{session_id}/source-questions/{question_id}`,
  `POST /api/sessions/{session_id}/source-writes/reconcile`, mandatory
  `source_revision` on legacy `ingest-text`/`ingest-file`, post-commit best-effort
  non-PDF archival, guarded legacy `clone_session` with `delete_bank_draft` cleanup,
  and deterministic NFC/length/math/`resolve_answer_key`/`check_prompt_injection` checks.
- **C04 (`2a0d7e14`) & C05 (`e18862af`)**: `frontend/src/features/stage1-ingestion/*`
  and `frontend/src/services/{sourceQuestions,ingestion}.js` implement the single
  inline editor (`raw_content`, `options.A..D`, `correct_key` only), `MathRenderer`
  preview, non-blocking warning banner when `solution_md` is non-empty, dirty-cancel
  /navigation guards, persist-before-dispatch `sessionStorage` intent scoped by
  user/session, fence recovery on uncertain writes/F5, and isolation from PDF and
  `replace-required` confirmation markers.
- **C06 (integration/regression verification)**: Added
  `backend/tests/migrations/test_source_question_editing_flow_pg.py` and
  `test_warning_only_update_keeps_legacy_option_representation` in
  `test_source_question_editing_pg.py`, plus full/scoped verification and isolated
  PR #150 (`c247273c`) compatibility testing.
- **C07 (documentation & handoff)**: Updated `docs/api/ingestion-endpoints.md`,
  `docs/api/source-confirm-handoff.md`, `SOURCE_QUESTION_EDITING_VALIDATION.md`,
  this addendum, and `docs/change_log.md` (`DEC-SQE-001`).

### Actual V3 deviations

1. **Error envelope (`§7.5`):** Code reuses the existing `ReviewDomainException`
   handler (`backend/app/main.py:190-193`), returning
   `{"error_code":"...","detail":"..."}` rather than `{"detail":{"code":"...","message":"..."}}`.
   Schema `422` errors from FastAPI/Pydantic return `{"detail":[...]}`, PDF
   `HTTPException` returns `{"detail":{"code":...}}`, and pre-RPC
   `_require_draft_ingestion` `409` returns string `detail`. Documentation in
   `docs/api/ingestion-endpoints.md` §2.6 was corrected in C07 to match this runtime
   contract.
2. **Sync clone replacement helper (`§9.3` / `§11`):** Sync `clone_session`
   (`backend/app/api/routes/sessions.py:678`) calls synchronous
   `replace_source_questions_sync` (`backend/app/services/parser/ingestion_service.py:173`),
   while async `ingest_text` / non-PDF `ingest_file` offload the same helper via
   `asyncio.to_thread` in `replace_source_questions_atomically`.
3. **Persisted row validator option shape (`§8.2` / `§11`):** Backend
   `validate_persisted_rows` (`backend/app/services/parser/source_question_editing.py:96`)
   checks `isinstance(options, (dict, list))`, whereas frontend `isSourceQuestionRow`
   (`frontend/src/services/sourceQuestions.js:12-23`) enforces 4-element string array
   or exact `A..D` string object (with `updateSourceQuestion` additionally requiring
   non-empty trimmed options and `correct_key` in `A..D`).
4. **Path parameter typing on legacy ingest (`§7.4`):** `patch_source_question` and
   `reconcile_source_writes` type `session_id: UUID`, whereas `ingest_file` and
   `ingest_text` retain `session_id: str` (PDF path validates `UUID(session_id)`
   explicitly; non-PDF/text paths rely on `_require_draft_ingestion` and SQL RPC
   parameter binding).

### Independent review and verification summary

- **Independent 4-shard review (DB, Backend, Frontend, Adversarial Challenger):**
  **PASS** with 0 high-impact product defects; 1 doc envelope fix resolved in C07
  (`docs/api/ingestion-endpoints.md` §2.6).
- **PASS:** Backend `ruff`, `mypy` (142 files), scoped non-PDF API/SQE/offload/confirm
  (`281` + `42` passed), frontend `eslint`, `vite build`, full frontend tests (`1185/1185`),
  scoped Stage 1/SQE tests (`219/219`), `git diff --check`, isolated PR #150 code/migration
  compatibility (`038` vs `039` conflict-free, `finalize/repository.py` auto-merged, `158`
  scoped tests passed; `docs/change_log.md` expected append conflict).
- **FAIL (Windows environment limits):** 5 `test_ingest_pdf_boundary` cases hit 3s
  Windows cold-spawn `PDF_INSPECTION_TIMEOUT` (`503`); full `pytest` (`2921 passed,
  7 failed, 1001 skipped`) adds 2 `WinError 6` `subprocess.run` failures without
  `stdin=DEVNULL`.
- **BLOCKED:** Real disposable PostgreSQL (`DB01`–`DB08`, `test_source_question_editing_pg.py`,
  `test_source_question_editing_flow_pg.py`, `test_union_variation_policy.py`) blocked
  by Windows Docker Engine pipe `permission denied`.
- **NOT_RUN:** Live browser `FE05` (`scripts/fixtures/sqe-browser.html` untracked manual
  fixture), live Gemini AI extraction/generation, `scripts/dev.ps1` smoke, hosted rollout.
  Exact counts and `.artifacts/sqe/` audit are recorded in [validation](SOURCE_QUESTION_EDITING_VALIDATION.md).
