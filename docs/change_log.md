## DEC-GEN-COMPLETE-001 - Fewer missing questions in a standard exam - 2026-12-31

- **Context:** The first benchmark on the 12/4/6 form lost 7 of 66 variants, so no exam version was complete. One question
  also reached the teacher with the model's own notes in its text.
- **Decision:** (1) Background requests survive a longer Gemini outage: four 503 tries per key instead of two. (2) When a
  step is computed wrongly, the retry tells the model the value of both sides and how to split an integral of |f|.
  (3) Short bare formulas in solution steps get their `$` added by code instead of a new request. (4) Questions with
  drafting notes are rejected. (5) After a second run: a Blueprint step that lists a declared relation as a dependency has
  it removed instead of failing three times. (6) The same stem and answer with new distractors or LaTeX spacing counts as
  a repeated question, and the retry says what to change. (7) Values after "≈" in the solution are recomputed: a wrong
  logarithm had produced a wrong key. (8) Out-of-range numbers are named in the retry. (9) The model gets a scratch field
  `draft`, written first and never stored, so it no longer corrects itself inside the question (prompts 2.0.5, 2.1.4 and
  typed 1.1.0; results from the earlier prompts still resume). (10) A version that repeats the numbers of another one is
  asked once for other data; if that fails, the valid question is kept. (11) Parameter bounds read only complete numbers in
  the stem, not `t = 3^x` and not statements that are false on purpose. (12) The benchmark passes the variation policy of
  each question, as the web does; earlier runs did not. (13) The calculations in every solution are recomputed, for
  multiple choice too and wherever they are written; `\pi` is now read as a number, so areas and volumes are covered.
  (14) A solution that corrects itself midway is written again. On 501 earlier questions, rules 13 and 14 flagged 12
  solutions, all of them really wrong or unfinished. (15) The generation prompts are rebuilt from shared blocks without
  repeated or unused rules, and Blueprint guidance must not be copied into the question. (16) The Blueprint prompt (1.0.2)
  considers changing the values first whenever the source has numbers; some questions had allowed new wording only.
  (17) Options such as `x = \pi/2 + k2\pi` are compared as solution sets, so trigonometric equations pass the check. (18) An option that is one LaTeX formula without `$` gets its delimiters automatically.
- **Impact:** Gateway, generation retry and validator only. No database schema or migration change; exams in
  progress can resume.

---

## DEC-QTYPES-001 - Question type derived from options and key - 2026-12-22

- **Context:** The 2025+ national Maths exam has true/false groups and short answers. Every layer assumed four options and an A-D key.
- **Decision:** Keep the schema. Four options with `A`-`D` is multiple choice, four statements with a `T`/`F` string is a true/false group, and no options with a number of at most four characters is a short answer. Migration 043 patches the functions that enforced four options. No `question_type` column is added.
- **Impact:** Fingerprints and revisions of existing questions stay the same. An exam holds up to 24/8/6 questions per part (38 in total, migration 044); an exam with only multiple choice keeps the limit of 20. `QUESTION_TYPES_ENABLED` and `VITE_QUESTION_TYPES_ENABLED` are on by default, so **apply 043 and 044 before deploying**. Both have only run on disposable local databases. See [plan](tasks/QUESTION-TYPES-TF-SHORT.md).

---

## PR #173 — Validator & IsolatedWorkerPool Lifecycle (Gói A) · 11/12/2026

- **Ngữ cảnh:** Tối ưu bộ kiểm Toán THPT (`logic_checker.py`, `rule_checker.py`, `aggregator.py`), tái sử dụng warm worker process có cách ly (`IsolatedWorkerPool` trong `process_runner.py` & `pipeline.py`), validate song song và lưu theo thứ tự trong `service.py`, cùng các bản sửa review `F173-01`..`F173-07`.
- **Worker Pool Lifecycle (F173-07):** Theo dõi đầy đủ mọi worker qua các trạng thái `_starting`, `_idle`, `_in_use`, `_reaping`, `_unreaped` dưới `threading.Condition`; thực hiện `slot.stop()` ngoài lock và chỉ trả về `close() == True` / `CandidateValidator.aclose() == True` khi mọi process đã được thu hồi hoàn toàn.
- **Known Limitations (không chặn merge PR #173, ghi nhận backlog):**
  - **F173-08 — Semantic equivalence của hợp khoảng (`backend/app/services/validator/logic_checker.py`):** Bộ so sánh hiện hỗ trợ so sánh hợp khoảng theo từng thành phần và hoán đổi thứ tự, nhưng chưa chuẩn hóa các khoảng giao nhau hoặc hợp nhất thành cùng tập hợp (ví dụ `(0;2)` vs `(0;1) ∪ (0.5;2)`), đồng thời hợp chứa khoảng nửa mở như `(-\infty; 0] \cup (1; +\infty)` có thể giữ `inconclusive` do `_split_top_level` đếm độ sâu `(` và `[` riêng biệt. Hướng xử lý tương lai: chuẩn hóa bằng `sympy.Interval` / `sympy.Union` trước khi so sánh, xử lý tách `\cup` cho khoảng nửa mở, giữ `inconclusive` khi không đủ cơ sở, và bổ sung regression tests.
  - **F173-09 — Giới hạn ngân sách tính toán AST (`backend/app/services/validator/rule_checker.py`):** `_check_ast_exponent_bounds()` hiện chỉ kiểm tra trực tiếp số mũ dạng `ast.Constant`, chưa giới hạn tổng số AST nodes, độ sâu AST, số mũ phức hợp hoặc lũy thừa lồng nhau trước khi gọi SymPy (hiện được giảm thiểu bởi process isolation, hard timeout và thu hồi worker). Hướng xử lý tương lai: bổ sung computation budget cho AST và stress tests trong PR riêng.

---

## Blueprint-driven generation policy — 11/12/2026

- User decision: replace the Union policy with `D = B \ {option_order}` so AI only transforms dimensions allowed by the confirmed Blueprint, and `option_order`-only questions use `ORIGINAL_CLONE` with teacher `shuffle_options`.
- Local implementation on `codex/generation-union-policy`: mapping 1.3 (`BLUEPRINT_MAPPING_VERSION`), forward migration 038 (`_generation_profile_policy` with `COALESCE` and `ORIGINAL_CLONE` for empty AI dimensions), versioned prompt 2.1.0 (`BLUEPRINT_SYSTEM`); config, generation, targeted regeneration, finalize and export agree on the frozen policy.
- Historical 1.0–1.2 jobs and shuffle-only retain their previous semantics. No hosted migration or live AI test is implied. See [contract](api/generation-config-endpoint.md#union-policy--mapping-13-local-implementation-pending-deployment) and [plan](tasks/GENERATION_UNION_POLICY.md).

## DEC-T12-001 — Validation worker budget and isolated imports — local continuation, pending review — 2026-12-10


## DEC-AI-503-RECOVERY - Transient Gemini cooldown - implemented locally, pending review - 2026-12-10

- **Context:** PR #160 retired credentials for the Pacific day after transient HTTP 503, preventing recovery even after Gemini became available again.
- **Decision:** Replace daily retirement with monotonic cooldown using existing `GEMINI_KEY_COOLDOWN_SECONDS` (default 30s), separately from 429/quota state. Fail fast while all eligible keys cool down; retry after expiry without restart. Bound actual 503 dispatches per gateway call by credential count. Preserve budgets, permits, deadlines, observers and concurrency. Safe warnings distinguish provider failure, pool cooldown and failover exhaustion.
- **Impact:** Shared gateway and regression tests; [contract](api/source-artifacts-contract.md#http-503-failover-policy--10122026) and [handoff](tasks/GEMINI-503-FAILOVER.md). Supersedes the daily retirement policy below. No configuration, model, database, frontend or deployment change. Live acceptance, peer approval and CI remain pending.

- **Context:** TASK-12 exposed cold worker startup overhead and ambiguous timeout classification in generation; the old #73 was closed without merging its remaining fixes.
- **Decision:** Isolate the PDF inspection and validation worker import targets. Avoid unnecessary CAS for an already resolved answer label and use bounded, conservative arithmetic/quadratic parsing shortcuts. A validator worker timeout while the job deadline remains live yields `VALIDATION_TIMEOUT`; an expired job deadline remains `JOB_DEADLINE`. Unsupported math does not become verified, and no synthetic fallback clone is persisted.
- **Impact:** Failed slots require explicit retry and retain existing quota accounting. No migration, source-edit, 503 policy or frontend behavior is changed here. See [generation contract](api/generation-job-endpoints.md#validation-worker-timeout-versus-job-deadline) and [TASK-12 evidence and remaining gates](tasks/W4-MVP-12.md#continuation-on-current-dev--10122026). Offline results are separate from hosted acceptance.

## DEC-AI-503-001 — Gemini 503 key failover — implemented locally, pending review/merge — 2026-12-10

- **Context:** A real Blueprint retry encountered upstream 503 and failed; the requested policy is to exhaust eligible keys within existing limits.
- **Decision:** Quarantine the failed key for the current Pacific day and retry the same payload on eligible keys. Each dispatch consumes its own budget/permit; existing deadlines and quotas remain hard limits. Blueprint receives a bounded key-count allowance. Flags are process-local and expire lazily on a later Pacific day.
- **Impact:** Shared AI gateway, Blueprint background request budget and Stage 1 failure message; no schema, migration or source-edit/Canvas change. Other consumers retain their existing budgets. See [contract](api/source-artifacts-contract.md#http-503-failover-policy--10122026) and [plan/checks](tasks/GEMINI-503-FAILOVER.md). This is extracted from TASK-12 work and does not complete TASK-12 acceptance.

## DEC-NAME-001 - Automatic management-name allocation - implemented locally, pending review/merge - 2026-12-09

- **Context:** Repeated teacher-created names are difficult to distinguish in drafts and the exam bank.
- **Decision:** Migration 040 allocates management names per owner with NFC/case-insensitive collision checks and the first free numeric suffix. The five existing EXT04/reuse RPCs share an owner-first advisory lock; printed titles, existing data, RPC signatures, ownership and client privileges stay intact. No uniqueness constraint or schema backfill.
- **Impact:** Draft and bank names returned on existing reads may include a backend-assigned suffix. Dashboard rename reconciles the allocated value, including when the final value equals its previous name. See [implementation and checks](tasks/AUTO_NUMBER_EXAM_NAMES.md). Not deployed; team approval/CI remain pending.

## DEC-SQE-001 — Restricted source question editing — implemented on PR #154 (pending review/merge & hosted cutover) · 09/12/2026

- **Người đề xuất / trạng thái:** Theo yêu cầu owner và plan SQE V3; đã triển khai C01–C07 trên nhánh `feat/sqe-source-question-editing` (PR #154 targeting `dev`), đang chờ review/CI Linux Docker PostgreSQL/merge và hosted cutover. Chưa áp dụng hosted migration hoặc deploy.
- **Contract cuối cùng:** Cho phép giáo viên chỉnh sửa câu nguồn ở Stage 1 chỉ trên `raw_content`, `options.A..D` và `correct_key` qua `PATCH /api/sessions/{session_id}/source-questions/{question_id}`. Reject `solution_md` (kể cả `null`) và mọi protected/unknown field (`422`), giữ nguyên `solution_md`, ID, thứ tự/số lượng câu và canonical mapping/fingerprints. Dùng service-role-only `update_source_question`, `replace_source_questions` (4-arg) và `fence_source_write` (`POST /api/sessions/{session_id}/source-writes/reconcile`), parent-first `FOR UPDATE` locking, revision CAS, true no-op không UPDATE/bump revision, warning-only giữ nguyên legacy array representation, non-PDF archival sau commit, guarded legacy `clone_session` với `delete_bank_draft`, và Stage 1 `sessionStorage` fence recovery tách biệt với PDF/confirmation markers. Thu hồi table + column DML trên `public.source_questions` từ `PUBLIC`/`anon`/`authenticated` trong khi giữ `SELECT`, EXT04 clone/reuse, `delete_draft_session` và nested `032` PDF execution.
- **Actual V3 deviations:** (1) `ReviewDomainException` (`backend/app/main.py:190-193`) trả `{"error_code":"...","detail":"..."}` thay cho `{"detail":{"code":"...","message":"..."}}` ở V3 §7.5 (đã sửa tài liệu `docs/api/ingestion-endpoints.md` §2.6; phân biệt với Pydantic schema `422` `{"detail":[...]}`, PDF `{"detail":{"code":...}}` và pre-RPC `_require_draft_ingestion` `409`); (2) sync `clone_session` gọi `replace_source_questions_sync` trực tiếp trong khi async ingest offload qua `asyncio.to_thread`; (3) backend `validate_persisted_rows` chấp nhận `dict|list` cho `options` trong khi FE `isSourceQuestionRow` kiểm chặt 4 phương án `A..D`; (4) `ingest_file`/`ingest_text` giữ `session_id: str` trong khi route SQE dùng `UUID`.
- **Review findings & resolutions:** Kiểm độc lập 4 shards (DB/Migration, Backend API, Frontend UI, Adversarial Challenger) đạt **PASS** với 0 lỗi sản phẩm mức cao; 1 lỗi doc envelope tại `docs/api/ingestion-endpoints.md:189` đã sửa ở C07.
- **Kiểm thử & blockers (honest status):**
  - **PASS:** `ruff`, `mypy` (142 files), scoped non-PDF SQE/API/offload/confirm (`281` + `42` passed), frontend `eslint`, `vite build`, full frontend (`1185/1185`) và Stage 1/SQE (`219/219`), `git diff --check`, và tương thích cô lập với PR #150 (`c247273c`: `038` vs `039` không xung đột, `finalize/repository.py` auto-merge sạch, `158` scoped tests pass, `docs/change_log.md` conflict append dự kiến).
  - **FAIL (giới hạn Windows host):** 5 test `test_ingest_pdf_boundary` vượt timeout 3s cold-spawn trên Windows (`503 PDF_INSPECTION_TIMEOUT`); full `pytest` (`2921 passed, 7 failed, 1001 skipped`) gồm 5 timeout PDF này + 2 `WinError 6` `subprocess.run` thiếu `stdin=DEVNULL`.
  - **BLOCKED:** Real disposable PostgreSQL (`DB01`–`DB08`, `test_source_question_editing_pg.py` gồm fix `039` warning-only legacy array, `test_source_question_editing_flow_pg.py`, `test_union_variation_policy.py`) bị chặn do Docker Engine pipe `permission denied` trên máy Windows này (log cũ `.artifacts/sqe/existing-pg-tests.txt` trước `039` cũng có lỗi Windows/pytest runner không liên quan `039`). Cần chạy trên Linux CI / Docker PG trước khi merge.
  - **NOT_RUN:** Live browser `FE05` (`scripts/fixtures/sqe-browser.html` giữ local untracked), live Gemini AI calls, `scripts/dev.ps1` smoke, hosted rollout.
- **Breaking change & deployment order:** Legacy `POST /api/sessions/{id}/ingest-text` và `POST /api/sessions/{id}/ingest-file` (mọi định dạng) **bắt buộc** gửi `source_revision` (UUID); thiếu/malformed trả `422`, stale trả `409 ERR_SOURCE_REVISION_CONFLICT`, không có unguarded fallback. Thứ tự cutover: chặn/drain source writes → áp `backend/migrations/039_update_source_question_rpc.sql` (sau `038` nếu PR #150 merge trước) → kiểm effective `source_questions` ACL và quyền definer của `032` nested PDF helper → reload PostgREST (`NOTIFY pgrst, 'reload schema'`) → deploy backend & frontend tương thích đồng bộ → smoke workflow trước khi mở lại writes.
- **Tài liệu / gate:** [API Ingestion](api/ingestion-endpoints.md), [Source Confirm Handoff](api/source-confirm-handoff.md), [Implementation plan V3 & C01–C07 status](tasks/SOURCE_QUESTION_EDITING_IMPLEMENTATION_PLAN.md), [validation matrix](tasks/SOURCE_QUESTION_EDITING_VALIDATION.md).

---

## DEC-PR144-CUTOVER-01 — Chuyển hoàn toàn sang kiến trúc Exam Mirror và xử lý Review PR #144 · 05/12/2026

- **Ngữ cảnh:** PR #144 (`feat/enable-all-features-g5-omr`) tích hợp toàn bộ EXT-03 G5/OMR, EXT-04 Bank/Finalize, Grading và Information Architecture mới của Exam Mirror. Review phát hiện lệch cấu hình mặc định giữa backend/frontend/Compose, giới hạn dữ liệu MVP cũ thiếu Bank link, mất chi tiết trên màn xác nhận phê duyệt, copy phạm vi sản phẩm và CTA chuyển cảnh cũ, stepper 4 bước chưa thống nhất, và giới hạn điều kiện mở kiểm duyệt sớm (Lazy Early Review).
- **Quyết định:**
  1. **Cutover hoàn toàn:** Không duy trì Dashboard cũ, không tạo feature flag riêng cho Dashboard cũ hoặc fallback về kiến trúc MVP cũ (`F144-01`). `GET /api/sessions/workspace-list` và read model mới là nguồn dữ liệu chuẩn; màn Tổng quan, Đề đang thực hiện, Ngân hàng đề và Chấm bài phải hiển thị lỗi API + nút thử lại, không diễn giải lỗi thành danh sách rỗng.
  2. **Điều kiện DB & Storage bắt buộc trước deploy:** Phải áp dụng đầy đủ migrations (`030`–`036`, bao gồm `033_lazy_generation_window.sql`, `034_review_during_lazy_generation.sql`, `035_ext03_export_identity.sql`, `036_workspace_read_models.sql`) và sẵn sàng bucket Private Storage `exam-export-bundles` trước khi chạy/triển khai.
  3. **WAIVED backfill dữ liệu MVP cũ (`F144-03`):** Hệ thống chưa có người dùng thực tế; dữ liệu MVP cũ chỉ phục vụ thử nghiệm nên **không backfill** và **không tự động xóa**. Các lượt cũ thiếu Bank link (`exam_bank_rounds`) fail closed theo contract mới (`409 ERR_EXPORT_SNAPSHOT_INVALID`), không tạo fallback export riêng.
  4. **Đồng bộ cấu hình triển khai mặc định (`F144-02`, `F144-06`):** Đặt mặc định `True` cho các tính năng mới trong `backend/app/core/config.py` (`Settings`), `.env.example`, `docker-compose.yml`, `docker-compose.dev.yml` và `frontend/Dockerfile` (`LAZY_GENERATION_ENABLED`, `PRIVATE_EXPORT_ENABLED`, `EXT04_REHEARSAL_ENABLED`, `EXT03_CONFIGURED_EXPORT_ENABLED`, `EXT03_OMR_EXPORT_ENABLED`, `VITE_EXT04_FINALIZE_ENABLED`, `VITE_EXT04_BANK_ENABLED`, `VITE_PRIVATE_EXPORT_ENABLED`, `VITE_EXT03_CONFIGURED_EXPORT_ENABLED`, `VITE_EXT03_OMR_EXPORT_ENABLED`, `VITE_PDF_GRADING_PILOT`). Giữ `VITE_EXT03_ANSWER_KEY_API_ENABLED=false` vì route CSV/JSON chưa được triển khai.
  5. **Giữ Lazy Generation & Lazy Early Review (`F144-10`):** Bất kỳ biến thể nào sinh thành công và được backend snapshot xác nhận đã lưu trong phiên `generating` đều được phép mở kiểm duyệt sớm và duyệt song song; giữ nguyên finalization guard (`reviewed` + `progress.ready === true`).
  6. **Phạm vi sản phẩm & Information Architecture (`F144-07`, `F144-08`, `F144-09`, `Q1`, `Q2`):** Định hướng hỗ trợ giáo viên tạo mã đề Toán bằng AI với kiểm duyệt do giáo viên kiểm soát; phiên bản MVP hiện tại tập trung Đại số không yêu cầu hình ảnh. Giữ quy trình 4 bước dùng chung `ExamFlowStepper` (`01 Nhập đề gốc`, `02 Cấu hình và sinh đề`, `03 Kiểm duyệt`, `04 Rà soát và phê duyệt`) và thuật ngữ "Tổng quan" thay cho "Thư viện đề".
- **Phạm vi ảnh hưởng:** `.env.example`, `backend/app/core/config.py`, `docker-compose*.yml`, `frontend/Dockerfile`, `frontend/src/components/ExamFlowStepper.jsx`, `frontend/src/features/{entry,auth,bank,stage1-ingestion,stage2-config,stage3-review,stage3-preview}/*`, `docs/{change_log,setup-docker}.md`, `docs/decisions/exam-mirror-ia-cutover.md`, `docs/tasks/UI_WALKTHROUGH_V2_INTEGRATION.md`.

---

## Information Architecture của Exam Mirror · 05/12/2026

- Tách Tổng quan, Đề đang thực hiện, Ngân hàng đề và Chi tiết bộ đề. Hai tab gần đây nhận tối đa 10 mục sau khi gộp các lượt đã lưu theo bộ đề. Danh sách Chấm bài tìm và phân trang theo lượt trên máy chủ.
- `GET /api/sessions/workspace-list` nhận `view=recent|drafts|grading|round`. Chi tiết Bank trả thêm `rounds` với số thứ tự, ngày tạo, mã đề và số câu. Migration 036 tạo truy vấn chỉ đọc theo quyền chủ sở hữu, cấp số lượt bền vững và lưu thời điểm sửa tên hoặc tag của Bank Item. Áp dụng migration trước khi phát hành API và giao diện.
- Chốt thứ tự mặc định của Chấm bài theo trạng thái đã xuất, ngày tạo giảm dần và ID. Tổng quan hiển thị trạng thái đã xuất của một bộ đề khi có ít nhất một lượt đã xuất. Lượt mới tiếp tục được phê duyệt và lưu qua receipt hiện có.

---

## EXT-03 G5 · Định danh gói Export theo I-EXT-05 · 04/12/2026

- Backend nhận body `config` cho `POST /export` và `packaging_key` cho `GET /export`, `download-url`, `/export/files`. Phản hồi trả thêm `packaging_key`, `identity_kind`, `effective_config`. [Contract](api/private-export-contract.md)
- Ba loại định danh: `legacy_default` giữ khóa W4 với packager version đã lưu của lượt (F113-01), `ext_default` cho lượt EXT không body, `configured` cho mọi request có body.
- Migration 035 (số đề xuất ở #127, chờ Duy xác nhận) thêm `identity_kind`, `effective_config`, bảng ánh xạ legacy và định nghĩa lại `private_export_ledger_command`. Chỉ áp dụng sau GO.
- Cờ `EXT03_CONFIGURED_EXPORT_ENABLED` mặc định tắt. Khi tắt, route và service chạy y như trước. `GET /answer-key` chưa có trong đợt này.

---

## AI — Xoay vòng key Gemini theo quota từng key — 04/12/2026

- Gateway dùng key lần lượt thay cho chọn ngẫu nhiên. Mỗi key giới hạn `GEMINI_KEY_RPM` request/phút (mặc định 15) và `GEMINI_KEY_RPD` request/ngày (mặc định 500, reset nửa đêm giờ Pacific), theo free tier của Gemini 3.5 Flash Lite. Lý do: AI Studio ghi nhận đỉnh 18/15 RPM và 501/500 RPD trên một key; 429 trên lượt thử thứ 4 khiến câu tự rơi về câu gốc (`CONFIRMED_SOURCE_FALLBACK`).
- Hết key trống thì chờ trước khi trừ budget; chờ không kịp hạn job thì trả ngay `API_RATE_LIMIT`. Lỗi 429 dùng `retryDelay` của Gemini nếu có; 429 quota ngày bỏ qua key tới hết ngày. Mã lỗi ra ngoài không đổi, frontend không cần sửa. Giả định mỗi key thuộc một Google Cloud project riêng, vì Gemini tính quota theo project.
- Chọn key chỉ giữ chỗ; mốc thời gian tính quota phút ghi lúc gửi, sau khi trừ budget và kiểm lại key. Nếu key vừa bị 429 hoặc bị tắt trong lúc chờ budget thì chuyển key mà không trừ budget lần nữa. Nhiều 429 cùng lúc không làm thời gian nghỉ ngắn lại; request đang chờ được đánh thức khi có chỗ trống. Bộ đếm nằm trong process, request dùng cùng key ngoài gateway (CLI, client cũ) không được tính.

---

## EXT-04 Dashboard draft consumer — 03/12/2026

F03 follow-up: rename request/reconciliation state belongs to the account-scoped
Dashboard and session ID, so hiding/remounting a card cannot permit a second write.
A successful same-session GET begun after settlement is required to reconcile;
in-flight or stale reads do not unlock editing. Source sync now includes #133 at
`dev@7d3c674`; hosted Q05 acceptance and activation remain pending.

Hùng consumes Q-BANK-01 from #133 `804b171` behind the existing default-off Bank
gate: owner-scoped draft pagination, server-projected management names and sparse
rename by session ID. F133-01 uses one bounded page correction; uncertain rename
requires an explicit reread without automatic PATCH replay. Printed title and
append destination retain their existing meanings. The Paper Atelier integration
preserves the gate-off MVP flow. No migration, deployment or gate activation.
See [consumer plan and evidence limits](tasks/EXT04_BANK_PLAN.md).

---

## Lazy generation với lookahead 3 · 02/12/2026

- Endpoint focus có ngân sách riêng 30 request/phút trên mỗi API instance, dùng chung cho các phiên của cùng người dùng. [Contract Generation](api/generation-job-endpoints.md#lazy-generation-and-focus) · [Contract Review snapshot](api/review-snapshot.md#6-lazy-generation)
- Draft PR #127 bổ sung focus theo thứ tự câu gốc và lease dùng chung giữa các API instance. Lần xác nhận cấu hình ưu tiên câu 1, sau đó lập lịch thêm tối đa ba câu gốc.
- API focus dùng snapshot và revision để xử lý điều hướng nhiều tab. Review mở từ variant hợp lệ đầu tiên đã lưu và tính readiness trên toàn bộ đề.
- Migration 033 và 034 dành cho ứng viên rollout. Cờ `LAZY_GENERATION_ENABLED` mặc định tắt. [Kế hoạch và contract](tasks/lazy-generation-lookahead.md#bản-triển-khai-trên-draft)

---

## EXT-04 Preview caller handover — 29/11/2026

Hùng implemented the Preview/Finalize consumer and F-018 receipt recovery on base
`dev@b19eb0c`. The proposed HTTP caller submits `{preview_revision}`; the provider
write cutover is still pending at #114 `d70e6ff`. The frontend gate
`VITE_EXT04_FINALIZE_ENABLED` defaults off and must not be enabled before that
cutover is verified. This change does not deploy migrations or enable an EXT writer.
See [scope, checks and limitations](ui/EXT04_PREVIEW_PLAN.md) and the
[Q05 handover request](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/114#issuecomment-7258020750).

---
## DEC-OMR-001 · API chấm phiếu theo snapshot đã duyệt

Ngày 30/11/2026. Đề xuất đã triển khai trên Draft PR #123, chờ review.

- **Ngữ cảnh.** Kiểm luồng chấm, duyệt và xuất CSV trước khi EXT-03 giao PDF mẫu.
- **Quyết định.** Thêm GET/POST grading theo session, dùng nguồn đáp án của Export. Gửi JSON phiếu, trả kết quả theo trang và lỗi cần duyệt. Màn nhập JSON dùng trong môi trường phát triển.
- **Phạm vi.** Backend grading, màn duyệt frontend và cấu trúc dữ liệu thay thế bằng đầu ra nhận diện ở giai đoạn sau. [Hợp đồng và cách thử](api/exam-grading.md)

---

## DEC-OMR-002 · Đọc PDF trên trình duyệt cho pilot #123

Ngày 03/12/2026. Triển khai pilot cục bộ theo M2 của author, chờ review và nghiệm thu vật lý.

- PDF.js 4.10.38 dựng ảnh từng trang. OpenCV.js 4.11.0 đọc geometry `ext03-omr-a4-v2` trong worker trình duyệt. Xem ảnh và hiệu chỉnh tại chỗ. API chấm chỉ nhận JSON theo hợp đồng hiện hành.
- Pilot được bật trong Vite dev. Bản build chỉ mở màn PDF khi có `VITE_PDF_GRADING_PILOT=true`. Backend chỉ chấm lượt legacy có Bank link hợp lệ trong lúc chờ G3/G5.
- Áp dụng cho màn chấm và điểm vào từ Export. Theo dõi bằng chứng và điều kiện I-EXT-04 trong M2. [Hợp đồng pilot](api/exam-grading.md#pilot-pdf-theo-mẫu-ext-03-v2) · [M2](tasks/automated-exam-grading.md)
- Trên dev đã đồng bộ, bộ đọc chỉ warp vùng thanh định hướng khi thử bốn góc quay, sau đó warp toàn trang một lần nếu tìm được đúng một hướng. Đã tạo bộ 24 phiếu in từ renderer đã merge. Phát hành tiếp tục chờ nghiệm thu giấy và snapshot G3/G5. [Checkpoint M2](tasks/automated-exam-grading.md#bàn-giao-bộ-phiếu-in-từ-dev-đã-đồng-bộ)

---

## EXT-04 Preview caller handover — 29/11/2026

Hùng implemented the Preview/Finalize consumer and F-018 receipt recovery on base
`dev@b19eb0c`. The proposed HTTP caller submits `{preview_revision}`; the provider
write cutover is still pending at #114 `d70e6ff`. The frontend gate
`VITE_EXT04_FINALIZE_ENABLED` defaults off and must not be enabled before that
cutover is verified. This change does not deploy migrations or enable an EXT writer.
See [scope, checks and limitations](ui/EXT04_PREVIEW_PLAN.md) and the
[Q05 handover request](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/114#issuecomment-7258020750).

## Q-BANK-01 — Danh sách nháp và đổi tên Dashboard — 02/12/2026

- Dashboard đọc danh sách nháp theo owner qua `GET /api/sessions?bucket=drafts`, lọc trước đếm và phân trang theo `created_at DESC, id DESC`. Tên quản lý lấy theo lượt, mặc định là title.
- Đổi tên dùng PATCH metadata hiện có và giữ tiêu đề in, metadata và tên bộ nguồn. Bucket nháp dùng cờ EXT-04 hiện có. [Contract API](api/dashboard-drafts-contract.md) · [Quyết định trên #124](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/124#issuecomment-7319223416)
- F133-01 bổ sung response trang rỗng với tổng chính xác cho bucket nháp khi lượt cuối của trang vừa bị xóa hoặc duyệt. [Contract phân trang](api/dashboard-drafts-contract.md#khi-trang-nháp-vượt-phạm-vi)

---

## EXT-03 — OMR chấm trên web thay TNMaker — 03/12/2026

- Nhóm đổi sang chấm phiếu trực tiếp trên web theo #123. EXT-03 thiết kế phiếu A4 `ext03-omr-a4-v2` (#135; 4 điểm định vị, 1 thanh định hướng, SBD 6 số, mã đề 3 số, tối đa 20 câu) và giao thông số JSON cho bộ đọc; `omr_bubbles` vẫn đóng tới khi có lượt in/tô/scan thật. [M2 EXT-03](tasks/EXT-03.md#9-cập-nhật-0312)

---

## EXT-03 — Contract Export: legacy identity, replay và R09 — 02/12/2026

- Gói của lượt MVP giữ key theo packager version đã ghi lúc migration, không tính lại theo runtime. Thiếu ánh xạ thì fail closed; phục hồi giữ đúng key đó.
- Request có `config` luôn là identity `configured`. Replay gói mặc định gửi không body; gói có cấu hình gửi lại `effective_config` đã lưu.
- Nhiều dòng ledger cho cùng một revision: ánh xạ legacy chọn đúng một dòng theo thứ tự cố định; không chọn được thì fail closed. Phục hồi gói cũ dùng key đã lưu; `POST` lại là request mới và chỉ ra cùng key khi input identity không đổi.
- Tách hành vi W4 hiện tại (placeholder in nguyên văn) với chính sách G2 (#132): placeholder là thiếu lời giải, cần provenance R09, in nhãn `Chưa có lời giải`; nội dung lưu và revision không đổi. Chưa triển khai. [Contract](api/private-export-contract.md#legacy-identity-across-packager-versions-f113-01) · [M2 EXT-03](tasks/EXT-03.md#8-cập-nhật-0212)

---
## DEC-EXT04-002 — Giới hạn thời lượng ghi qua Settings — 02/12/2026

- **Quyết định F02.** Đầu vào Settings PATCH nhận số nguyên từ `1` đến `9007199254740991` hoặc `null`. Trường vắng giữ giá trị cũ.
- **Tương thích.** GET và response PATCH giữ được thời lượng legacy vượt trần. Phạm vi thay đổi giới hạn ở validation của API Settings. [Contract API](api/exam-settings-contract.md) · [Quyết định trên #119](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/119#discussion_r4758130311)
## PR128 CI frontend và SVG runtime LF - 02/12/2026

- Căn cứ: feedback Duy F128-03 và Bội Anh F128-01 trên PR #128. Job frontend trước đây chỉ build, dù tên có Lint; kết quả xanh không xác minh frontend tests.
- Bổ sung lint và full frontend suite trên Linux; thêm job Windows Node 22 kiểm byte/hash runtime assets với `core.autocrlf=true`. Rule LF chỉ áp cho SVG runtime dưới `frontend/src/assets/exam-mirror/`; không nới integrity assertions hoặc đổi manifest.
- Đây là thay đổi cấu hình CI trên nhánh PR, chưa có kết quả Actions cho bản bổ sung trước khi push. Không thay điều kiện approval/merge hoặc quy trình review chung.

## UI v2 S02 Library và motion S01→S02 - 30/11/2026

- Source commit local `fba0260`/`a992604`, fixture `a3d6da9` trên `feat/integrate-ui-walkthrough-v2-stage1`, kiểm từ base `e1f2534`: đưa protected `/dashboard` vào shared Paper Atelier shell, bố cục5/7, folio/menu/account và palette modal. Giữ create/clone/open/detail destination/account guards thật; Statistics/Settings/Help nằm trong drawer.
- Client dùng query `status` exact đã có trên server. Search có nhãn rõ chỉ tìm trong trang; count/paging theo server, reset All/page1/search sau create/clone/recovery. Không thêm backend hoặc đổi contract mutation/Auth policy.
- S01→S02 dùng33RGBApose/1100ms, placement/reveal theo epoch và ticket presentation một lần qua OAuth; chỉ verified profile mới redirect. Lazy runtime assets35file9.112.856byte, decode3đồng thời và cleanup/fallback; direct/F5/POP/keyboard/reduced static. Không thêm dependency,93pose hoặc thay source/PREVIEW prototype.
- [Evidence](tasks/evidence/ui-v2-s02-20261130/README.md):687tests/lint/build1996modules và35asset output hash đạt; native product list/filter/form-cancel và fixture playback/desktop có phạm vi rõ. Live Google/new mutations, Docker, native zoom200/reduced/hidden/full focus/performance và user/Designer acceptance còn pending. Đã commit local theo user, chưa push/merge hoặc GitHub approval.

## UI v2 entry và S01 hiện đáy artwork - 30/11/2026

- `383b941` đưa Paper Atelier S00 vào exact `/`, nối S01 thật ở `/login` qua public shell giữ chung paper/logo. Giữ bootstrap, Google OAuth callback, profile/retry/sign-out và protected routes; verified user vào Dashboard, guest CTA tới Login, Help dùng route hiện có.
- `b78773d` đồng bộ fit artwork S01 với prototype: chừa32px dưới copy và24px trên đáy host, giảm scale trên desktop thấp để hiện đáy khối giấy và bóng; PREVIEW sinh lại từ source. Không thêm dependency hoặc đổi Auth/backend/asset bytes.
- [Packet checks và giới hạn](tasks/evidence/ui-v2-s01-bottom-20261130/README.md):660product tests/lint/build,64prototype tests/build/verify142assets đạt; native product3desktop đã kiểm. Native prototype/zoom/live Auth và finding crop nguồn S01-EDGE-01 còn mở; chưa Designer/user acceptance hoặc GitHub approval.
- [Plan tích hợp](tasks/UI_WALKTHROUGH_V2_INTEGRATION.md) giữ snapshot nhánh, phạm vi và roadmap. Prototype scripts/reviews/plans tiếp tục ignored/local theo quyết định trước; clean-clone tooling chưa được giải quyết trong đợt này. Chỉ commit local, chưa push/merge.
## DEC-REPORT-001 · Sync the Overleaf report with `docs/report/` (proposed, 02/12/2026)

- **Proposed by:** Tâm (AI-WFox). **Status:** proposed for review; the workflows run only after `OVERLEAF_GIT_TOKEN` is added as a repository secret.
- **Context.** The course report is written in the Overleaf project "Computational Thinking Project". Overleaf's GitHub Sync would push the whole code base to Overleaf and push directly to `dev`, which the `protect-branch` ruleset (PR + 1 approval) blocks. The team still wants the report versioned next to the code.
- **Decision.** The report lives in `docs/report/`, with the last imported Overleaf commit in `docs/report-overleaf-base.txt`. Two GitHub Actions workflows use Overleaf's Git integration with a token stored only in the `OVERLEAF_GIT_TOKEN` secret:
  - `overleaf-pull.yml` (hourly and on demand) copies Overleaf into `docs/report/` and opens or updates the PR `chore/overleaf-report-import` into `dev`. Because PRs opened with `GITHUB_TOKEN` do not trigger `pull_request` workflows, it starts `ci.yml` (now also `workflow_dispatch`) and `docker-ci.yml` on that branch. Nothing is merged automatically.
  - `overleaf-push.yml` runs when a change to `docs/report/**` lands on `dev`. It applies the repo version on top of the recorded Overleaf base and merges it into Overleaf `master`, so Overleaf edits made in the meantime are kept. On a conflict it fails without pushing; run the import, resolve in its PR, then merge. When content already matches, it pushes nothing, so the two workflows do not loop.
- **Rules kept.** Every report change still reaches `dev` through a reviewed PR with CI. Only `docs/report/` is sent to Overleaf. The import PR replaces `docs/report/` with the Overleaf version, so edit the report either in Overleaf or through a repo PR, and merge one sync PR at a time.
- **Impact.** `.github/workflows/overleaf-pull.yml`, `.github/workflows/overleaf-push.yml`, `.github/workflows/ci.yml` (adds `workflow_dispatch`), `scripts/overleaf/clone.sh`, `docs/report/`. Optional repo variable `OVERLEAF_PROJECT_ID` overrides the default project id.

---

## DEC-PDF-INGESTION-001 · Nhập PDF qua Gemini Flash-Lite

Ngày 29/11/2026. PR #121. API và migration ở trạng thái đề xuất cho review, chưa rollout.

- **Bối cảnh.** Giáo viên cần nạp PDF số hoặc scan/chụp và biết kết quả nếu mất phản hồi.
- **Quyết định.** Kiểm cấu trúc bằng `pypdf`, gửi PDF nguyên bản inline cho Google và tiền kiểm bản chép trước khi lưu. Dùng revision và biên nhận giao dịch trong migration `032_pdf_ingest_receipts.sql` để xử lý kết quả về muộn.
- **Cấu hình ngày 01/12/2026.** PDF tối đa 10 trang, 10 MiB và 20 câu. Hình học và đồ thị ngoài phạm vi. Kiểm PDF 3 giây, Gemini 30 giây, mỗi RPC 5 giây, toàn handler PDF 45 giây và frontend 50 giây.
- **Dữ liệu.** Ghi nhận việc gửi nguyên PDF và việc xem xét thông báo hoặc xác nhận riêng với giáo viên. [Kiến trúc](architecture.md#23-ai-service-layer-gemini-api-integration) · [Contract API](api/ingestion-endpoints.md)

---

## EXT-04 — Tách schema/backfill và chuyển đường ghi theo Q05 — 30/11/2026

- `030` đưa schema Settings/Bank/Finalize/DELETE và backfill ban đầu vào chuỗi migration, sau `029c` của EXT-02. `031` chuyển quyền ghi dưới một transaction sau khi drain caller cũ. Backfill bổ sung các lượt MVP đã duyệt trong khoảng giữa hai bước.
- Q05 trên DB đích tiếp tục theo manifest và kiểm PostgREST trước khi mở UI. [M2 EXT-04](tasks/EXT-04.md#q05-manifest-rehearsal) · [Contract Finalize](api/finalize-rpc-contract.md#q05-and-q07-write-cutover)

---

## EXT-04 — Approve, receipt và DELETE trên đường chạy rehearsal — 30/11/2026

- POST Approve chuyển revision từ Preview vào trusted writer khi bật cờ EXT-04. Cùng revision đọc lại receipt nếu yêu cầu khác vừa commit. Receipt legacy trả `approved` và giữ mã gốc sau khi phiên chuyển `exported`.
- DELETE chuyển sang RPC giữ khóa phiên. Clone EXT rollback nếu thao tác giữa chừng thất bại. SQL cutover dành cho DB cô lập để kiểm thu quyền ghi cũ, quyền RPC mới và backfill. Số migration và rollout DB chung chờ đối chiếu Q05. [M2 EXT-04](tasks/EXT-04.md#q05-manifest-rehearsal) · [Contract Finalize](api/finalize-rpc-contract.md#ext-04-approve-and-f-018)

---

## EXT-04 — Bank, Preview R09 và DELETE/Reuse — 28/11/2026

- **Thay đổi:** thêm fixture Bank, backfill MVP và helper sức chứa theo I-EXT-02. Preview xác minh cả placeholder thiếu lời giải bằng provenance, lấy policy frozen theo từng slot và nhận evidence Revert theo Q-I01-R.
- **Trạng thái:** SQL ở phạm vi rehearsal. Chốt migration và chuyển caller sau Q05. Mapping 1.2 dùng helper từ EXT-02 trên integration head. [M2 EXT-04](tasks/EXT-04.md)

---

## EXT-04 — Rehearsal DELETE/Q07 và mẫu receipt F-018 — 28/11/2026

- **Trạng thái:** đã kiểm SQL DELETE trên PostgreSQL cô lập với 028/029/029b ghim theo head provider.
- **Quyết định:** DELETE kiểm owner, trạng thái và các tác vụ dưới khóa phiên. Recovery Review hết lease chạy trong cùng transaction với DELETE. Việc chuyển caller, áp migration và kiểm quyền môi trường đích chờ Q05.
- Mẫu receipt EXT/legacy và lỗi F-018 dùng cho mock UI. [M2 EXT-04](tasks/EXT-04.md#deleteq07-và-mẫu-receipt-f-018-ngày-28112026)

---

## DEC-EXT04-001 — Metadata và Settings theo owner — 28/11/2026

- **Người đề xuất:** Quỳnh. **Trạng thái:** đã kiểm API và PostgreSQL cô lập; Q05 còn mở cho rollout.
- **Ngữ cảnh:** mặc định metadata cần tách khỏi thông tin vận hành `subject`/`grade` của lượt đề. Hai bản PATCH partial đồng thời cần giữ được các field riêng của từng bản.
- **Quyết định:** `GET/PATCH /api/users/me/settings` dùng chung model tám trường nullable. PostgreSQL lưu theo owner, có RLS và RPC merge các field gửi trong một lần ghi. Schema Settings ở fixture rehearsal tới khi xác nhận chuỗi migration Q05.
- **Phạm vi:** router Users, `ExamMetadata`, schema/test rehearsal và contract Settings để Hùng tích hợp ở EXT-04. Xem [M2 EXT-04](tasks/EXT-04.md).

---

## DEC-EXT02-001 — Explicit generation_mode frozen per job (proposed, 26/11/2026; Step 3 added 28/11/2026)

- **Proposer / owner:** Tam (`@AI-WFox`), EXT-02, PR #112. Status: **proposed**, not yet reviewed or accepted.
- **Context:** EXT v3.1 needs a "Chỉ xáo trộn" path with zero AI calls and zero quota, even when a Blueprint allows AI. Inferring it from an empty `active_variation_modes` or an all-clone policy is ambiguous and is forbidden by the plan.
- **Decision:** migration `028_generation_mode.sql` (number tentative, may change with Q05 on #111) adds `generation_configs.generation_mode` (`ai_generation` default / `shuffle_only`) and a nullable frozen `generation_job_snapshots.generation_mode`; new claims write `mapping_version='1.2'` plus `snapshot_payload.generation_mode`. `public._generation_job_mode(job)` is the only reader: 1.0/1.1 resolve to `ai_generation`, 1.2 with null/unknown/inconsistent values raises `ERR_CONFIG_CONFLICT`. In `shuffle_only` every `question_policies` entry is `ORIGINAL_CLONE`; `reserve_generation_quota` raises `ERR_MODE_SHUFFLE_ONLY` and `persist_generation_result` already rejects AI results for clone slots. Retry compares the frozen mode with the config. `save_generation_config` gains `p_generation_mode text DEFAULT 'ai_generation'` (the 5-argument signature is dropped; grants unchanged; `NOTIFY pgrst`). Claim also enforces 1-20 source questions, including the legacy pre-confirmation path that did not count them. API: `POST /sessions/{id}/config` accepts optional `generation_mode`; the saved config and claim receipt return it.
- **Step 3 addendum (28/11):** `028b_ext02_shuffle_only_confirm.sql` (tentative) adds `public.confirm_shuffle_only_copies(uuid)` (authenticated owner or service_role). It verifies a generated shuffle-only job against the ledger and the frozen source, marks the copies approved and moves the session to `reviewed`. The worker calls it automatically; `POST /api/sessions/{id}/shuffle-only/confirm` is the owner recovery path. `review_accept_question` rejects new Accept operations on shuffle-only jobs with `ERR_MODE_SHUFFLE_ONLY` and keeps receipt replay. A question policy must bind to exactly one frozen source in both modes.
- **Step 7 core addendum (28/11):** `028c_ext02_reuse_source.sql` (tentative) adds `public.reuse_session_source(uuid,text,uuid,text,text)` (authenticated owner) and private `ext02_reuse_receipts`. Reuse of an approved round creates a draft session from the frozen confirmed source or a finalized version's stored post-shuffle projection, idempotent per user and key; bank lookup and `_bank_capacity_check` are EXT-04 hook points. Owner-triggered shuffle-only confirmation writes verified `review_logs` ACCEPT rows; the worker path writes none.
- **Bank wiring addendum (29/11, proposed):** EXT-02 no longer waits for the EXT-04 migration. `028` adds `public._ext02_bank_capacity(uuid,int)`, which calls EXT-04's `public._bank_capacity_check` only when `to_regprocedure` finds it and the caller has an owner JWT; `save_generation_config` and the claim (first, retry and legacy path) call it, and `ERR_BANK_CAPACITY_EXCEEDED` maps to HTTP 409. `reuse_session_source` gains `p_bank_item_id uuid DEFAULT NULL`: with the Bank tables present it resolves the source round from the item, links the new draft in `exam_bank_drafts` with the item's metadata and requires one free code; without them a bank request raises `ERR_BANK_UNAVAILABLE` (503). New route `POST /api/exam-bank/{bank_item_id}/reuse` (`api/routes/exam_bank_reuse.py`). Verified only against the EXT-04 rehearsal fixture of PR #114 at `d70e6ff`, not a real EXT-04 migration.
- **Reuse decisions addendum (30/11, from #114):** `028c` reuse of `original` from an approved MVP round without a job snapshot copies its `source_questions` only when every row is intact (else `ERR_SOURCE_NOT_READY`); reuse no longer checks Bank capacity, so a full item still gets a draft and the teacher can choose `create_new`; `next_step` is `stage2_config` when the new draft's source snapshot is ready, else `confirm_source`.
- **Forward migration addendum (30/11):** the target DB applied `028 -> 028b -> 028c -> 029 -> 029b` from #112 at `5c3cf44` (Q05 on #114), so those files are now frozen at that content. Later EXT-02 changes go into `029c_ext02_confirm_reuse_followup.sql` (number tentative, after `029b`): the Reuse decisions above and review fixes F01 (`confirm_shuffle_only_copies` fails closed on a missing, null, non-array or out-of-range frozen source) and F02 (an already confirmed replay is read-only and keeps `exam_sessions.updated_at`). It only replaces those two functions with the same signatures and grants.
- **Second forward migration addendum (30/11, review F05):** the target DB also applied `029c`, so it is frozen too. `029d_ext02_reuse_legacy_guard.sql` (number tentative, after `029c`) replaces only `reuse_session_source`: `original` of a round without a job snapshot is accepted only for a backfilled MVP round (`exam_bank_rounds.is_legacy`) of the caller; any other round, including an EXT round, and any database without the Bank tables get `ERR_SOURCE_NOT_READY` before a draft or receipt is written. Frontend F06: the shuffle-only confirm retry ignores a late response once the owner has moved to another session or left the page.
- **Impact:** `backend/migrations/028_generation_mode.sql`, `backend/app/models/generation_config.py`, `backend/app/services/generation/{config_repository,job_repository,mode_mapper}.py`, Stage 2 UI/service; consumers EXT-01 (Review guard reads `_generation_job_mode`), EXT-04/EXT-03 via I-EXT-03. Historical snapshots are not rewritten. Details: [EXT-02 plan](tasks/EXT-02.md).

---

## PR #110 — Bounded batch retry and export request lifetime — 25/11/2026

- F110-04 bổ sung recovery JSON/schema/tập version bằng prompt đầy đủ cùng feedback, giữ giới hạn ba schema failures và tổng bốn attempts. Không lưu một phần batch lỗi. Sửa mô tả fail-fast trước đó trong producer handoff; không thay contract/persistence hoặc orchestration.
- Đạt sửa F110-01, batch retry lỗi transport/provider retryable trong deadline và budget chung; tổng batch + repair tối đa bốn attempts mỗi ô. Hết bốn lỗi retryable giữ metadata cho worker fallback; quota/auth/deadline không đủ điều kiện exhaustion.
- Sửa F110-02, hủy listing/download khi rời export hoặc đổi phiên, guard response muộn trước khi tải file/cập nhật UI. Bổ sung regression pipeline, worker fallback và React StrictMode.
- Producer handoff ghi rõ response/error semantics và F110-03, thứ tự question-first áp dụng các callback AI; Clone precommit/SSE hiện có được giữ; Duy đã chốt phạm vi này, Hùng cập nhật canonical contract.
- Tích hợp `dev@b19eb0c` sau #111: `_generate` nhận cả `initial_candidate`/`initial_attempt` của batch và `teacher_feedback` của targeted regeneration. [Plan](tasks/DAT-question-batch-formats.md). Trạng thái author sửa, chưa là reviewer acceptance hoặc live acceptance.

## EXT-01 · Q04 guard theo frozen generation policy

Migration `029b` áp dụng sau ledger/recovery `029` và schema mode `028` của EXT-02 trên head ghép. Reject/Revert mới dùng frozen mode dưới session lock. Reject dùng slot policy, lưu dimensions trong reservation receipt và chuyển đến targeted prompt. Snapshot chiếu capabilities cho Review UI. Replay giữ ràng buộc đã ghi trước khi xét guard mới. [Contract API](api/review-snapshot.md#3-cấu-trúc-response-200-ok)

## EXT-01 · Q07 recovery dưới khóa session

Migration `029` cung cấp recovery private cho transaction DELETE của EXT-04 và dùng lại settlement của worker. Quyền EXECUTE của các RPC worker và response public được giữ. EXT-04 chờ nối và kiểm consumer. [Contract](api/review-rpc-contract.md#q07-private-recovery-for-ext-04-delete)

## EXT-01 · Q05 migration numbering

`029_ext01_review_reasons.sql` tiếp sau `028_generation_mode.sql` của EXT-02. Lượt đổi số giữ nguyên SQL. Applied ledger dùng chung chưa xác minh và rollout chờ G3. [Phương án rollout](tasks/EXT-01/02-durable-reasons.md#section-3-2-1)

## DEC-EXT01-001 · Receipt bất biến và phục hồi Review theo phiên

Ngày 27/11/2026. EXT-01, Duy phụ trách. Bản triển khai G0/G1 trong Draft PR #111. Rollout DB dùng chung ở trạng thái proposed.

- **Bối cảnh.** Sau khi mất response, candidate hiện tại có thể đã được duyệt hoặc thay thế. Reload tab cũng có thể mất key của operation đang giữ lease.
- **Quyết định.** Migration 028 local chiếu candidate đã commit và ràng buộc reasons vào receipt. Reject dùng cùng projection cho ba đường trả kết quả. POST recovery xác minh owner và guard, dùng DB clock, trả snapshot. Targeted regeneration nhận feedback cố định từ receipt. Stage 3 đọc lại snapshot sau thao tác và mở Preview theo readiness của server.
- **Ảnh hưởng.** Worker và owner tiếp tục dùng hai quyền RPC riêng. Consumer có fixture Review revision 1 và mẫu tương thích. Deployment và các contract Q04–Q08 còn chờ owner. [Contract](api/review-rpc-contract.md) · [Bàn giao](tasks/EXT-01/09-inputs-handoff.md#handoff-20261127)

---

## PR #109 — Windows full regression passed — 25/11/2026

- Sau xác nhận của Philip về khả năng phát sinh telemetry, full frontend Windows **621/621 pass**,0fail/skip/cancel/108.27s, HEAD72adb9f/source8a6f600. [Checkpoint6.25](tasks/ISSUE-95.md) thay trạng thái full bị chặn/chưa xác nhận trước đó bằng kết quả mới.
- Source không đổi: targeted65/mutation/lint/build trước đó vẫn áp dụng. Lượt này chỉ docs; native/reviewer QA/CI/Approve trên head sau push còn mở, chưa push/resolve/merge.

---

## PR #109 — R1 applied on Windows and docs reconciled — 25/11/2026

- Áp lại delta R1 Linux c7044d6 lên Windows parent c2b680a vì bundle/object chưa có tại máy này. Bỏ validator/gate FE tự tính, giữ BE warnings/guards và cập nhật regression; không thay backend/API.
- [Checkpoint6.24](tasks/ISSUE-95.md) ghi SHA Windows/checks khi hoàn tất; docs Linux được hợp nhất nội dung với các plan/input Windows hiện có, không overwrite lịch sử hoặc nhận hai object gốc đã được nhập. Native/reviewer QA/CI sau push còn mở.
- Source Windows **8a6f600**, tương ứng delta c7044d6; targeted65/mutation/lint/build đạt. Full Windows bị auto-review chặn vì telemetry Visual Studio/payload chưa rõ, không nhận full621Linux thành proof Windows hoặc rerun bằng workaround.

---

## PR #109 — Windows docs and cross-checkout commit status — 25/11/2026

- [Checkpoint6.23](tasks/ISSUE-95.md): Windows/PR hiện9f5a04d; R1 c7044d6 và docs a1b0ddb tạo ở Linux chưa được nhập, chưa push. Commit tài liệu Windows giữ input Q01/plan và phân biệt trạng thái source ở hai checkout.
- Targeted65/full621/lint/build là evidence lượt Linux, không phải kiểm mới trên Windows. Lượt này chỉ docs/link/diff; không đổi source, resolve finding hoặc merge. Cần đối chiếu docs Windows khi nhập bundle, không ghi đè các cập nhật đã chuẩn bị.

---

## PR #109 — remaining commit and verification plan — 25/11/2026

- [Plan6.22](tasks/ISSUE-95.md) chốt hai commit còn lại: R1 bỏ FE business-validation gates/sửa regression theo input Q01 đã đủ; R3b ghi evidence/M5/handoff trên source cuối. R2 đã commit, không làm lại hoặc đợi API mới.
- Ma trận checks giữ missing/read_only/lock/identity/reconciliation/approval, phân biệt warning/evidence với permission; native delta F01–F04 và navigator40câu, CI/reviewer xác minh/Approve trước merge. Chỉ plan/static/docs checks ở lượt này, chưa source/tests/commit/GitHub write.

---

## PR #109 — Q01 accepted for R1 implementation — 25/11/2026

- [Duy7137928390](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/109#issuecomment-7137928390) xác nhận hard failure được xử lý trước persistence, warning/report là evidence và guard hiện hành điều khiển review; không thêm permission/API/validator trong PR UI.
- [Plan6.21](tasks/ISSUE-95.md): Q01 Accepted/đủ triển khai R1, chưa Integrated. R1 chưa code, F109-R1-03 chưa được xác minh đã sửa; vẫn cần checks/re-review/CI/approval sau fix. Lượt này chỉ docs/static inspection, chưa rerun tests hoặc GitHub write.

---

## PR #109 — R2 UI review fixes; validation input pending — 24/11/2026

- Triển khai F01–F04 trong hai file Stage3: khoảng cách sau divider, cụm dot/counter tiến độ không tách, link inspection có underline/màu, focus heading dùng outline theo theme và giữ keyboard visibility. Không đổi validator/guard/API/permission hoặc renderer toàn ứng dụng.
- [Checkpoint6.20](tasks/ISSUE-95.md) ghi checks/audit và giới hạn native QA. R1/F109-R1-03 vẫn open vì chưa có câu trả lời contract Q01; R3 chỉ tổng hợp evidence R2, không nhận toàn vòng review đã hoàn tất. Chưa push/reply/resolve/merge.
- Source `ebab331`: full frontend **620/620**, lint/build đạt; chưa native visual/focus sau sửa. Không thêm test mirror CSS hoặc nhận reviewer đã xác minh từ source fix.

---

## PR #109 — proposed commits for review findings — 24/11/2026

- [Plan6.19](tasks/ISSUE-95.md) ghi F109-R1-03 bắt buộc/trong scope, Q01 contract cần làm rõ, Q02 giải trình navigator và bốn UI suggestion không chặn merge. Chia R1 validation boundary, R2 UI/focus polish, R3 verification/docs; chưa triển khai hoặc tạo commit.
- Giữ yêu cầu user về cặp lỗi, không tự suy `has_warning`/`is_valid` thành quyền Accept, không sửa BE hoặc thêm API. R2 đủ input để làm trước; R1 cần chốt Q01 trước khi hoàn tất hard-gate delta. C4b/C4c vẫn ngoài PR.
- Philip đã xác nhận manual QA ở854709d; Duy Request changes/Tâm Commented, chưa approval. Evidence Tâm là Chromium/API-auth mock; cần kiểm lại head sau sửa. Lượt plan chỉ kiểm docs, không chạy lại product tests hoặc gửi GitHub.

---

## PR #109 — UI feedback: compact header and expanding comparison — 24/11/2026

- Theo ảnh/feedback user: logo header rộng180px/144px mobile, không bị flex-grow; bỏ metadata, legend/nhãn điều hướng phụ và bộ lọc trạng thái. Giữ navigator câu, tabs mã và trạng thái từng cặp; bỏ qua filter còn lưu từ bản cũ.
- Vùng đối chiếu có chiều cao tối thiểu lớn hơn, nở theo câu dài và cuộn trang thay khung viewport/cuộn dọc riêng từng panel. Giữ hai cột desktop, xếp dọc trên màn hẹp và modal hiện có. Đây là điều chỉnh user yêu cầu so với fixed-viewport của walkthrough.
- [Plan6.18](tasks/ISSUE-95.md) và [gói C5](ui-walkthrough/stage3-fix/README.md) ghi checks/audit và checklist cập nhật. Chưa native visual sau sửa hoặc live FE–BE–DB; không nhận Ready/merge từ checks tự động.
- Full frontend **620/620**, lint/build đạt; focused8/8 và mutation bắt lỗi lựa chọn câu trước khi restore/checks cuối. Không đổi API, quyền hoặc dependency.

---

## PR #109 — C5 keyboard fix and verification handoff — 24/11/2026

- Sửa vòng Tab của inspection chỉ xem để đọc được link trong lời giải Markdown; vẫn wrap/restore focus và không mở mutation. Thêm regression và hỗ trợ selector nhóm trong DOM test harness, không đổi API hoặc quyền backend.
- Code `5e890f9`: full frontend **619/619**, lint/build đạt; mutation bắt đúng lỗi trước khi restore/checks cuối. [Gói C5](ui-walkthrough/stage3-fix/README.md) ghi cảnh báo, nguồn walkthrough, audit và checklist native QA còn mở.
- Chưa có kết nối browser/screenshot/live FE–BE–DB; chưa nhận visual passed, C5 hoàn tất hoặc PR Ready/merged. Scope FE và follow-up BE theo [plan6.6/6.16–6.17](tasks/ISSUE-95.md); title/body GitHub còn plan-only, chưa chỉnh trong lượt này.

---

## PR #109 — FE acceptance scope clarified — 24/11/2026

- User chốt PR này sửa FE S06 theo walkthrough và giữ tương thích API hiện hành. C4b targeted missing-slot recovery và C4c partial-write chuyển sang follow-up ngoài PR; không yêu cầu hai API mới hoặc PR110 merge để nghiệm thu/merge phần FE.
- Giữ guard/read-only và fallback retry cấp phiên đúng phạm vi. Còn C5 native visual/browser, checks/CI và review theo workflow; không nhận đầy đủ mọi nghiệp vụ walkthrough hoặc live integration từ tests DOM. [Plan/acceptance và follow-up](tasks/ISSUE-95.md), mục6.6/6.16.

---

## Issue #95 — C4a feedback and review guards — 24/11/2026

- Thông báo toast tối đa hai, dedupe/dismiss/tự ẩn 5s, không làm nhảy bố cục; thông tin lỗi vẫn giữ tại cặp/modal. Các lỗi rõ ràng ở report/phương án/key chặn accept và Rà bộ đề; warning không tự thành hard failure.
- Accept đã có phản hồi nhưng snapshot chưa đối soát được thì giữ popup và khóa ghi/chuyển bước đến khi đọc lại trạng thái. Giữ read-only/lock và retry cấp phiên hiện hành; không thêm API recovery hoặc mở partial-write.
- [Checkpoint C4a](tasks/ISSUE-95.md) ghi checks, self-review/mutation audit và giới hạn. Chưa native visual hoặc live FE–BE–DB; C4b/C4c tiếp tục chờ contract BE.

---

## Issue #95 — C3 inspection dialog — 24/11/2026

- S06 mở một modal kiểm tra đáp án, xác nhận tạo lại/khôi phục trong cùng cửa sổ; revert là hành động phụ bên trái. Sau thay nội dung phải kiểm và duyệt chủ động. Busy khóa đóng, hỗ trợ focus/Tab/Escape; native visual chưa kiểm.
- Sau accept và đối soát đúng candidate, đóng popup và chọn cặp tiếp theo theo câu trước/mã sau, không tự sang S07. Candidate bị thay trong refetch không thừa hưởng approval.
- Dùng API/guard hiện hành; retry ô thiếu và partial-write vẫn chờ contract. [Plan/checks](tasks/ISSUE-95.md): 59 tests Review/service, lint/build đạt; chưa live integration.

---

## Issue #95 — C2 persistent source/variant workspace — 24/11/2026

- S06 hiển thị một nguồn bên trái và một biến thể bên phải; tabs mã trong panel biến thể. Đổi mã giữ câu nguồn, chọn câu không tự mở lời giải. Navigator và hai vùng đọc cuộn cục bộ, layout xếp dọc dưới 1024px; key đáp án tách màu khỏi approval.
- Thao tác “Đến câu chưa duyệt tiếp theo” đi theo câu trước/mã sau, giữ ô thiếu trong thứ tự. Auto-select sau accept và popup mới vẫn thuộc C3; commit này giữ vùng lời giải và handler mutation hiện hành.
- Không đổi API/auth/schema/read-only; sinh bổ sung vẫn cấp phiên. Contract per-slot recovery/partial-write/revert chưa được owner xác nhận trong lượt này. [Scope, checks và giới hạn C2](tasks/ISSUE-95.md).
- Full frontend 612/612, lint/build đạt; chưa visual browser hoặc live FE–BE–DB. Không nhận UI parity/Ready toàn nhánh từ checkpoint này.

---

## Issue #95 — Stage 3 comparison layout and review order — 23/11/2026

- Trạng thái: **plan / đề xuất contract để review trên Draft PR**, chưa triển khai UI hoặc thay API. Nhánh `fix/stage3-ui`; [plan và input](tasks/ISSUE-95.md#6-plan-sửa-s06-trên-fixstage3-ui--23112026).
- User chốt: nguồn chỉ đọc ở cột trái, biến thể có tabs mã ở cột phải; duyệt hết các mã của một câu rồi mới sang câu tiếp theo (Câu 1/Mã 1 → Câu 1/Mã 2 → Câu 2/Mã 1). Giữ chuẩn bố cục/màu walkthrough và các guard candidate identity/read-only/khóa phiên.
- Contract còn mở: phục hồi đúng missing slot khi chưa có candidate ID, quyền duyệt cặp khỏe trong partial/read-only và ngoại lệ giữ revert như hành động phụ. Chưa chốt endpoint/payload hoặc nới quyền ghi; retry hiện tại vẫn cấp phiên. Chi tiết đề xuất tại mục 6.9 của plan.
- Commit tài liệu phục vụ Draft/thống nhất đầu vào; không là kết quả visual QA, tích hợp FE–BE–DB hoặc approval của owner API.

---

## DEC-97-001 — Issue #97: Teacher usage statistics — 20/11/2026

- Decision owner: Issue #97 assignee. Status: proposed for review.
- Add a caller-scoped usage statistics API over stored session statuses. Use one invoker RPC snapshot so the four overview counts and the distribution reconcile.
- Statistics links from the Dashboard and adds a protected Vietnamese overview. The contract explains why Gemini and retry counters are omitted. [API contract](api/statistics-endpoint.md)

---

## DEC-EXPORT-92-V2 — Combined per-version documents — 20/11/2026

- Hùng yêu cầu thống nhất mỗi mã đề một PDF/TeX/MD: đề → ma trận đáp án riêng mã → lời giải; PDF/TeX ngắt trang trước ma trận. Giữ ZIP và đường dẫn `exam_<code>`; bỏ PDF lời giải/ma trận riêng khỏi bundle. Đây là thay đổi bố cục theo yêu cầu mới, không phải chỉ sửa glyph.
- Bump `PACKAGER_VERSION=w4-export-v2` để không replay ZIP v1 khi xin v2; giữ nguyên ledger/object lịch sử, không migration/backfill. API tải/Storage ACL không đổi. File đề kết hợp có đáp án: chỉ chia sẻ phần trang đề cho thí sinh.
- FE bỏ grant cache khi nhận ready snapshot mới để không hiển thị receipt v2 nhưng tải URL v1 còn hạn. Footer PDF kết hợp chỉ ghi số trang hiện tại, tránh hiểu sai tổng trang khi tách phần đề. Philip review phần controller dùng chung.
- Tác động: compiler/pipeline, bundler, source renderers/template, contract và tests. Cần Tâm/Đạt/Duy peer review theo [plan](tasks/ISSUE-92-PACKAGING.md); chưa là rollout hoặc live acceptance.

---

## Issue #92 — Vietnamese PDF heading glyphs (partial scope) — 20/11/2026

- Hùng bổ sung `fonts-liberation2` và `TYPST_FONT_PATHS` trong backend Docker để Typst0.11.1 dùng Liberation Serif đã khai báo, thay fallback bold-italic làm mất thân chữ `ờ`. Cần rebuild image; không sửa PDF cũ. Font metrics có thể đổi ngắt dòng.
- Thêm fixture NFC/NFD, regression kiểm font nhúng và kiểm ảnh PDF thật. Không đổi compiler/converter, API, migration hoặc cách đóng gói ZIP. Kết quả/giới hạn ở [plan92](tasks/ISSUE-92.md); lựa chọn packaging còn ngoài phạm vi.

---

## Issue #70 — Per-question generation policy (PR #101, proposed for review) — 19/11/2026

- Đạt thay intersection toàn đề bằng policy theo câu cho job mới: values/context riêng từng Blueprint; chỉ Clone câu có policy hợp lệ nhưng không có chiều được hỗ trợ. Empty/malformed/stale vẫn fail closed. Public request giữ `active_variation_modes: []`.
- Forward migration 026 dùng mapping_version 1.1 hiện có, freeze `question_policies` trong snapshot JSONB; config modes/dimensions là union để giữ receipt. Không thêm bảng/cột, không backfill job lịch sử. SQL/Python kiểm kết quả theo policy từng câu; writer/claim/read/finish giữ auth, parent lock, fencing và idempotency.
- Worker dùng full source order cho seed/hash/fingerprint; Clone không reserve quota/call Gemini. Resume giữ nguyên snapshot1.0 hoặc1.1, bỏ slot AI/Clone/fallback đã commit. Original Clone khác fallback AI sau4attempt.
- Contract cập nhật: [config](api/generation-config-endpoint.md), [worker](api/generation-job-endpoints.md), [input handoff](api/generation-integration-inputs.md). Môi trường kiểm và giới hạn ghi ở [plan70](tasks/TASK-70-PER-QUESTION-GENERATION.md). Chưa là reviewer acceptance hay bằng chứng áp migration vào shared Supabase.

---

## TASK-306 / RENDER12-01: Typst math converter integral & multi-letter variable fix — 16/11/2026

- Fixed `latex_math_to_typst()` in `backend/app/services/exporter/typst_converter.py` so real Golden math fixtures (`\int_{0}^{1}`, `dx`, `Oxyz`) compile cleanly under Typst `v0.11.1`:
  - Added Typst math mappings for integrals/big operators (`\int`, `\iint`, `\iiint`, `\oint`, `\sum`, `\prod`), remaining `_MATH_COMMANDS` symbols/functions/Greek letters/style & accent wrappers (`\mathbb`, `\overline`, `\vec`, `\hat`, `\bar`, `\ddot`, etc.), spacing escapes, and math environments (`cases`, matrices, `aligned`, `alignedat`, `gathered`, `split`).
  - Normalized script attachment around `_` and `^` (e.g. `\int_{0}^{1}` -> `integral_(0)^(1)` instead of stray `\i`+`nt` escape).
  - Added quote-safe and case-sensitive `_split_multiletter_segment` logic separating adjacent LaTeX single-letter variables (`dx` -> `d x`, `Oxyz` -> `O x y z`, `IN` -> `I N`) while preserving Typst math identifiers/dot-symbols, `"..."` literals, `#`/`.method(`/`panic|eval|assert` security neutralization (`F03`), and decimal coefficients (`0.5(x+1)`, `F06`).
  - Resolved review finding F82-01: consume and validate mandatory alignment column-count arguments in `alignedat` (`\begin{alignedat}{n}`) and optional placement specifiers (`[t|b|c]`), preventing stray `{n}` metadata from corrupting exported formulas while keeping equations and row boundaries intact.
  - Resolved review finding F82-02: preserve `&` column separators inside `cases` (`\begin{cases}...\end{cases}`) instead of flattening expression/condition boundaries into spaces.
  - Resolved review finding F82-03: preserve unit and upright text labels inside `\mathrm{...}` (`\mathrm{cm}` -> `upright("cm")`, `\mathrm{kg}` -> `upright("kg")`) without splitting abbreviations into separate mathematical variables.
  - Resolved review finding F82-04: remove whole-argument quoting in `_convert_mathrm()` and process `\mathrm{...}` before structural/environment passes while propagating `quote_unknown=True` through nested expressions, preserving math operators (`\mathrm{x+y}`, `\mathrm{kg/mol}`) and nested fractions (`\mathrm{\frac{kg}{mol}}`).
  - Resolved review finding F82-05: protect converter-generated Typst tokens with internal provenance sentinels instead of matching `_TYPST_MATH_IDENTIFIERS` / `_TYPST_DOT_SYMBOLS` against raw source text, keeping raw Latin identifiers (`pi`, `in`, `sum`, `sin`), `\mathrm{...}` labels (`\mathrm{in}`, `\mathrm{pi}`, `\mathrm{sin}`, `\mathrm{\frac{in}{mol}}`, `\mathrm{\sqrt{pi}}`), and font/accent wrapper arguments (`\mathbf{pi}`, `\mathit{in}`, `\mathsf{sin}`, `\vec{pi}`) distinct from explicit LaTeX commands (`\pi`, `\in`, `\sum`, `\sin`).
- Added unit tests and `TestRealTypstIntegration` Golden snapshot & extended math tests in `backend/tests/exporter/test_typst_compiler.py`.

---

## DEC-TV7-W4-007-Q01: Verified empty fallback/clone solutions — 16/11/2026

- Hùng áp dụng Q01 revised của Duy tại PR74#issuecomment-6904736595, thay guard solution bắt buộc tuyệt đối. AI/regenerated giữ strict validation; fallback/Original Clone rỗng chỉ qua receipt/snapshot hợp lệ. Không tự thêm placeholder hoặc autoapprove.
- Nội dung và ownership vẫn dùng user RLS. Service client tùy chọn chỉ đọc provenance của session/question đã authorize; missing/invalid evidence fail closed. Không thay API JSON, revision/hash payload hoặc migration. Capability nội bộ giữ ngoại lệ qua compiler/bundler revalidation; dump JSON không tự mang quyền đó.
- Ảnh hưởng: snapshot reader/builder/models, pipeline revalidation, tests và export-snapshot contract; task08 nối client, task12 kiểm regression. Đã kiểm cục bộ được ghi tại plan07; không coi là producer/deployment/Golden PASS.

## DEC-TV7-W4-007: Approved export snapshot adapter

- Ngày/người: 12/11/2026 — Hùng; áp dụng [quyết định của Duy trên PR58](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/58#issuecomment-6801792075). Chưa là GitHub approval hay nghiệm thu tích hợp.
- Bối cảnh: task08 cần model export từ nội dung đã lưu và khóa; timestamp thay đổi khi approve nên không định danh đúng artifact.
- Quyết định: SHA-256 ID + title chuẩn hóa + versions đã validate; không status/timestamps. Giữ table reads qua user RLS, kiểm session trước/sau, không thêm RPC/migration. Giữ409 cho dữ liệu sai (`ERR_EXPORT_SNAPSHOT_INVALID`), không đổi network/SDK errors thành409.
- Sửa F01 sau review độc lập: chỉ display slots phải1..M; canonical giữ số câu nguồn nguyên dương/không trùng (ví dụ3,8,9). Mapping với nguồn vẫn do shuffle/approval xác thực; adapter giữ kiểm source coverage và key/canonical khớp nhau, không renumber dữ liệu nguồn. Bổ sung positive/negative regressions và PostgreSQL thật.
- Ảnh hưởng: package exporter, fixtures/tests, [contract](api/export-snapshot-contract.md), [plan/input07](tasks/W4-MVP-07.md). Chờ Tâm xác nhận fixture/đồng bộ docs preview. Export thiếu solution đã chốt fail-closed trên issue46; gate upstream Q01 còn riêng, không hỏi lại quyết định export.
- Kiểm: unit/stub và PostgreSQL15 dùng một lần với chain002–018; actual shuffle/approval, RLS, lock/fencing, concurrency và parity6slot với PR49 pinned. Chưa deployed Supabase/JWT/PostgREST, fullW2, PDF/Storage hay E2E08. Code test không cấp quyền cloud hoặc merge.

## OPS11/21 smoke tooling — 15/11/2026

- Đạt bổ sung anonymous session/metrics probes trực tiếp và qua proxy vào `scripts/w4_ops.py smoke`: HTTP401 phải kèm Bearer challenge; không lưu response content/headers hoặc gửi credentials. JSON checks tăng4→8; schema_version vẫn1, cấu trúc từng check và acceptance không đổi. Consumer không nên cố định độ dài checks.
- Runbook và bằng chứng local devc2ee9fd cập nhật cùng PR. Không đổi API/schema/Docker/auth policy, không kích hoạt export hoặc áp migration. Tooling chỉ chứng nhận các observations local, không tự nâng G0/G1/G2.

## W4-MVP-05: Post-shuffle pre-approval preview projection API — 08/11/2026 (proposed)

Introduces dedicated read-only endpoint `GET /api/sessions/{session_id}/finalize/preview`
providing post-shuffle examination preview projection before final approval. Enforces
full parity with exporter `DisplayQuestion` invariants (non-empty content/solution, 4
normalized distinct options, status='approved'), complete answer-key integrity checks,
and finalized shuffle provenance verification. Resolves Decision Q06. See the
[preview projection contract](api/preview-projection-contract.md).

### Review Round 2 & Q01 Revised Policy Alignment (`16/11/2026`):
- **Q01 Revised Policy (`W4-MVP-05` Preview Provenance Exception):** Aligned `FinalizeRepository.fetch_preview_snapshot()` and `GET /api/sessions/{session_id}/finalize/preview` with Duy's updated `Q01` decision on PR `#74` (`16/11/2026`):
  - AI-generated candidates and Stage 3 regenerated candidates (`regenerated_from_id` set) continue to fail closed (`409 ERR_INCONSISTENT_ANSWER_KEYS`) when `solution_md` is empty or missing.
  - Empty `solution_md` (normalized to `""` when `canonical_solution_md` is also empty) is permitted **strictly** for slots with verified `CONFIRMED_SOURCE_FALLBACK` provenance (migration `021` fallback report and `has_warning=True`) or `ORIGINAL_CLONE` provenance (explicit empty `active_variation_modes` and `canonical_dimensions`, non-warning empty report), including Stage 3 reverts back to those root rows.
  - On HTTP `GET /api/sessions/{session_id}/finalize/preview`, when empty solutions are present, `provenance_db` is resolved lazily after owner-RLS verification (`get_user_db`) and cross-checks `generation_target_results` (`result_kind`) and `generation_job_snapshots` read-only, failing closed with `409 ERR_INCONSISTENT_ANSWER_KEYS` whenever provenance verification is unavailable, missing, or mismatched (even for direct repository/service calls without a provenance client, per F13).

### Review Round 2 Findings (F01–F04) Resolution:
- **F01 (Real PostgreSQL integration & fixture):** Fixed `reviewed_exam_session` fixture
  schema compliance by populating `canonical_question_no` on `answer_keys` and valid
  `permutations` on `exam_versions`. Upgraded `test_preview_snapshot_on_real_pg` to exercise
  the complete `prepare_shuffle` -> `finalize_persist_shuffle` transactional RPC -> `get_preview_snapshot`
  pipeline on PostgreSQL, asserting slots, choices, answer keys, and canonical mappings.
- **F02 (Persisted shuffle provenance validation):** Replicated migration 008 invariants in
  `fetch_preview_snapshot()`: verified non-empty `shuffle_seed`, complete permutation map
  bijections, exact match between displayed options and `canonical_options` under `option_permutations`,
  `correct_key == perm_map[canonical_correct_key]`, and synchronized explanation markdown
  against `canonical_solution_md`.
- **F03 (Canonical & source lineage validation):** Enforced 1:1 set coverage of source questions
  for each version and verified `source_by_id[source_question_id] == canonical_question_no`,
  failing closed on swapped or omitted source references.
- **F04 (Export title mapping & mock column projection):** Added `title` to `.select()` in
  `FinalizeRepository.get_session_meta()` and updated `MockSupabaseClient` in `finalize_test_client.py`
  to project selected columns, preventing false-positive tests on unqueried fields.
- **F05 (Self-Review hardening & cache invariant alignment):**
  - Enforced `Cache-Control: no-store` on `GET /{session_id}/finalize/preview` and `GET /{session_id}/finalize/matrix` to prevent intermediate caching of sensitive exam projections, aligning with PR #54 (`w4-mvp-03-review-snapshot`).
  - Constrained `PreviewVersionItem.total_questions` to `ge=1, le=20` for strict parity with `PreviewSnapshotResponse.total_questions` and domain invariants ($1 \le M \le 20$).
  - Enforced strict dictionary length validation (`len(c_to_d) == m`, `len(d_to_c) == m`, `len(opt_perms) == m`) in `fetch_preview_snapshot()`, immediately failing closed on incomplete or extraneous permutation maps with descriptive errors.
  - Added session user ownership guard (`user_id` validation) in `FinalizeService.get_answers_matrix()`, aligning authorization defense-in-depth with `get_preview_snapshot()`.
  - Added test coverage for `Cache-Control: no-store` headers, permutation dictionary bounds, matrix cross-user authorization, and Pydantic validation of version item bounds.

---

## Issue #64 — C5 Python consumer cho migration 021 (Draft #67)

- AI job ghi `CONFIRMED_SOURCE_FALLBACK` sau bốn lượt đủ điều kiện trong một lần chạy slot. Writer đối chiếu provenance và ghi `pending_review`. Worker phát `GENERATION_RETRIES_EXHAUSTED` và `question_done` sau khi xác nhận ghi.
- Retry bỏ qua fallback hiện hành đã commit và giữ các receipt lịch sử ngoài tập completed và cache AI. Nếu mất phản hồi ghi, consumer đối chiếu record hiện hành và job token qua read-back.
- Q01 dùng migration 022 để kiểm lời giải trên cùng snapshot và khóa session của claim. SQLSTATE `22023` cung cấp `question_numbers` cho HTTP `422`. Lỗi phát hiện muộn vẫn kết thúc fatal và giữ slot đã commit. [Checkpoint C5](tasks/W4-MVP-02_IMPLEMENTATION_PLAN.md#bàn-giao--ghi-theo-bằng-chứng-thực-tế)

## 13/11/2026 — Issue #64: Python generation adapter cho migration 019 (Draft #67)

- `POST /api/sessions/{session_id}/config` nhận `n_versions` nguyên 1–4, modes bỏ qua hoặc `[]` và cờ shuffle mặc định OFF/OFF. RPC 019 suy ra modes từ canonical Blueprint của nguồn đã xác nhận. API trả cấu hình DB đã lưu cùng manifest. [Contract config](api/generation-config-endpoint.md)
- Claim đối chiếu receipt 015–017 với frozen config/context, manifest và các slot đã commit trước khi dispatch. Frozen dimensions hợp lệ chọn AI. Modes và dimensions cùng rỗng chọn Original Clone với 0 lượt Gemini. Retry giữ snapshot và slot đã commit, kể cả alias `1.0` đã lưu từ W2.
- Receipt sai trả `503 ERR_GENERATION_STORAGE_FAILURE` trước khi chạy worker. Nếu DB đã commit claim, recovery 017 xử lý job stale và chặn token cũ. [Bằng chứng và phần chờ trong M2](tasks/W4-MVP-02_IMPLEMENTATION_PLAN.md#bàn-giao--ghi-theo-bằng-chứng-thực-tế)

## OPS11/21 checkpoint — 13/11/2026

- Đạt tiếp nối PR51 đã merge bằng nhánh OPS mới từ dev294c69a. Cập nhật task/input-handoff, runbook và migration checkpoint017/018 merged; 019 đã merge qua PR61 tại devb47e4fa; giữ historical inventory73583d7, không tạo applied ledger giả.
- Independent review: #54 Approve (23 PostgreSQL +198 API/review tests pass), #56 Approve docs; #61@9fda6fd Approve, F01/F02 verified (345pass/1optional worker-skip); #30@66ad00c Approve phạm vi W2, adapter W4 tách issue64. Không sửa nhánh author.
- Static Docker build từ Git archive base294c69a, env mẫu rỗng/project riêng: healthy, preflight+HTTP smoke PASS, anonymous sessions401 direct/proxy, Typst0.11.1. Cleanup đúng project. Không dùng cloud hoặc env thật; chưa DB-applied/Auth/Gemini/SSE/Storage/Golden/G0/G1/G2 acceptance.
- Input còn thiếu giữ ID/source tại TASK-W4-OPS#input-handoff. Không đổi owner, lịch, prompt hoặc ENV0; từng module tự quản Docker của mình.



## DEC-W4-C5-021: Confirmed-source fallback writer and read-back contract (proposed)

- **Mã & Tiêu đề:** `DEC-W4-C5-021 — Confirmed-source fallback writer and read-back contract`.
- **Ngày & Người đề xuất:** 14/11/2026 — Senior Backend Engineer (tác giả PR #68, nhánh `feat/w4-c5-confirmed-source-fallback-db`), phối hợp reviewer @Thanhdat3010 (DAT-68-F01).
- **Ngữ cảnh & Vấn đề (Context):**
  - Khi quy trình sinh đề AI đã vét cạn toàn bộ lượt thử (1 lần chính + 3 lần retry = 4 attempts) mà vẫn thất bại hoặc không vượt qua thẩm định, hệ thống cần cơ chế dự phòng an toàn (confirmed-source fallback) sử dụng nội dung câu hỏi nguồn đã xác nhận (`confirmed_sources`).
  - Dữ liệu dự phòng đã lưu bền vững cần hỗ trợ cơ chế đọc lại có thẩm quyền (`load_generation_completed_results`) và phục vụ hiển thị/duyệt ở Stage 3 Review (`get_review_current_snapshot`).
  - **Sự cố DAT-68-F01 [P2]:** Trong bản ban đầu của migration 021, hàm `_generation_committed` chỉ lọc điều kiện `q.status = 'pending_review'`. Khi giảng viên thực hiện thao tác Accept câu hỏi dự phòng qua RPC chuẩn `review_accept_question`, hàm `_review_apply_action` cập nhật trạng thái candidate thành `approved`. Do đó, câu hỏi dự phòng hợp lệ bị loại bỏ sai lệch khỏi `_generation_committed`, khiến `load_generation_completed_results` giảm số lượng `completed` (ví dụ từ 4/4 xuống 3/4).
- **Quyết định mới (Decision):**
  1. **Migration 021 (`backend/migrations/021_w4_confirmed_source_fallback.sql`):**
     - Mở rộng ràng buộc `generation_result_kind` bổ sung nhánh `CONFIRMED_SOURCE_FALLBACK` (bắt buộc `request_fingerprint` 64-hex, `attempts = 4`, `error_code = 'GENERATION_RETRIES_EXHAUSTED'`, `is_success = true`, `clone_fingerprint IS NULL`).
     - Writer `persist_generation_result` ghi nhận nguyên tử bản ghi fallback, candidate trong `version_questions` với `status = 'pending_review'`, `has_warning = true`, `validation_report` (chứa `validation_status = 'not_validated'`), và kết quả vào `generation_target_results`.
     - Read-back `load_generation_completed_results` bổ sung mảng `fallback_receipts` chứa biên lai lịch sử của các slot fallback đã ghi nhận.
     - **Sửa lỗi DAT-68-F01:** Cập nhật điều kiện lọc trong `_generation_committed` thành `q.status IN ('pending_review', 'approved')` cho nhánh `CONFIRMED_SOURCE_FALLBACK`.
     - Giữ nguyên toàn bộ các chốt chặn bảo mật và toàn vẹn: `q.is_current = true`, ràng buộc session/snapshot, đối soát nội dung câu hỏi, đối soát options/correct_key/solution_md chuẩn hóa, tính toàn vẹn của `validation_report`, và tính toán độc lập `_generation_fallback_record`.
     - Các trạng thái loại trừ: candidate `rejected`, candidate `is_current = false` (lịch sử sau khi bị regenerate), nội dung hoặc báo cáo validation bị làm sai lệch/tampered đều bị loại khỏi `_generation_committed`.
- **Phạm vi ảnh hưởng (Impact):**
  - CSDL & Migration: `backend/migrations/021_w4_confirmed_source_fallback.sql`.
  - Integration Test Suite: `backend/tests/migrations/test_w4_confirmed_source_fallback_pg.py` (bổ sung test hồi quy `test_accepted_fallback_remains_completed_after_real_rpc` và kiểm chứng các ca phủ định).
  - Tương thích hợp đồng đọc kết quả sinh: `load_generation_completed_results` duy trì đủ các slot hoàn thành sau khi duyệt.
  - Tương thích Stage 3 Review: `get_review_current_snapshot` nhận diện đúng `origin = 'confirmed_source_fallback'`, `has_warning = true`, `validation_status = 'not_validated'`.
  - Hạ tầng tiêu thụ downstream: Module Python C5 consumer trong PR #67.
- **Phụ thuộc & Trạng thái (Dependencies & Status):**
  - PR #68 chỉ bao gồm CSDL writer/read-back checkpoints 1–2; PR #67 (Python consumer C5) và Q01 generation preflight/HTTP gate là các hạng mục riêng, chưa được coi là đã tích hợp.
  - Chưa áp dụng migration 021 lên shared Supabase hay môi trường production chung; không tự nhận `Accepted`/`Integrated` cho đến khi consumer tương ứng xác nhận tích hợp thành công.
- **Xác minh (Verification):**
  - Đã tái hiện lỗi red-phase trên migration 021 gốc: sau Accept, `completed` giảm từ 4/4 xuống 3/4 (`AssertionError: 3 != 4`).
  - Đã xác minh green-phase sau khi sửa SQL: `test_accepted_fallback_remains_completed_after_real_rpc` PASS (4/4 slots duy trì đầy đủ sau khi gọi RPC thực `review_accept_question`).
  - Kiểm chứng toàn bộ bộ kiểm liên quan trên Docker PostgreSQL 15 cô lập:
    - `test_w4_confirmed_source_fallback_pg.py`: 14 passed (100%).
    - `test_w4_baseline_chain.py`: 6 passed (100%).
    - `test_review_snapshot_pg.py`: 23 passed (100%).
    - `test_job_repository.py` & `test_review_snapshot.py`: 37 passed (100%).
    - Ruff check & Mypy: All checks passed.

---

## DEC-W4-MVP-01-019: Canonical-only generation configuration defaults and source readiness guards (proposed)

- **Ngày / người đề xuất:** 10/11/2026 — Duy (W4-MVP-01), phối hợp reviewer Hùng / Đạt.
- **Ngữ cảnh & Vấn đề:**
  1. Ingest (/ingest-file, /ingest-text) tự động kích hoạt trigger_blueprint_pipeline trước khi người dùng xác nhận đề nguồn, vi phạm ADR-0001 (xác nhận trước khi sinh canonical Blueprint).
  2. Bảng generation_configs và RPC save_generation_config có cấu hình mặc định ordering_preferences là {"shuffle_questions": true, "shuffle_options": true}, mâu thuẫn với yêu cầu Issue #45 (mặc định tắt cả hai tùy chọn xáo trộn).
  3. Cần kiểm tra chặt chẽ n_versions (1-4), ràng buộc boolean nghiêm ngặt cho shuffle_questions và shuffle_options (chấp nhận cả 4 tổ hợp), chặn client tự ý chọn variation modes, và chặn generation khi canonical Blueprint chưa ready.
  4. Thiếu RPC/endpoint cho phép chỉnh sửa ordering preferences ở Stage 3 trước finalization (S05-S06).
- **Quyết định mới:**
  1. Loại bỏ việc gọi trigger_blueprint_pipeline ngầm trong các endpoint ingest; biến hook cũ thành safe no-op.
  2. Đồng bộ mặc định ordering_preferences thành {"shuffle_questions": false, "shuffle_options": false} trên cả schema.sql và migration 019.
  3. Migration 019 (019_w4_source_readiness_config.sql):
     - save_generation_config: client chỉ được truyền active_variation_modes = '[]' (server tự suy ra từ canonical blueprint allowed transformations); chặn pending/failed/malformed canonical sources; kiểm tra N 1-4; validate strict booleans cho shuffle preferences; snapshot manifest check; session lock.
     - update_generation_ordering_preferences: RPC cho Stage 3 cho phép cập nhật shuffle preferences khi session ở trạng thái reviewed và chưa bị finalize/approve; khóa hàng session cha để chống race condition.
  4. Thêm API endpoint PATCH /api/sessions/{session_id}/ordering-preferences (alias PATCH /api/sessions/{session_id}/preferences).
- **Phạm vi ảnh hưởng:** backend/app/api/routes/sessions.py, backend/app/models/schemas.py, backend/app/services/parser/ingestion_service.py, backend/migrations/019_w4_source_readiness_config.sql, backend/scripts/schema.sql, docs/api/generation-config-endpoint.md, test suites.

## DEC-W4-MVP-03: Review Read API và Atomic Snapshot RPC (08/11/2026, proposed - remediated 09/11/2026)

- **Mã & Tiêu đề:** `DEC-W4-MVP-03: Review Read API / Current Candidate Snapshot`.
- **Ngày & Người đề xuất:** 08/11/2026 (cập nhật 09/11/2026 theo review) — Senior Backend Engineer cho Duy (BE owner).
- **Ngữ cảnh & Vấn đề (Context):**
  - Giao diện Stage 3 (Review FE - `htbaax`) cần hiển thị đầy đủ ma trận $N \times M$ slots ($N$ phiên bản đề $\times M$ câu nguồn đã xác nhận).
  - Trước đây chưa có endpoint đọc snapshot tập trung: frontend phải gọi các API rời rạc hoặc suy đoán câu hỏi hiện hành từ `exam_versions`, dễ gây sai lệch candidate cũ/mới (đặc biệt sau targeted regeneration, revert và F5).
  - Cần bảo đảm tính nhất quán nguyên tử (single-transaction atomic snapshot), bảo vệ quyền sở hữu (owner authorization không dùng `service_role`), và ẩn hoàn toàn tài nguyên không thuộc sở hữu người dùng (RLS concealment trả về `404 Not Found`).
- **Quyết định mới (Decision):**
  1. **Migration 018 (`backend/migrations/018_review_current_snapshot.sql`):** Bổ sung PostgreSQL read-only RPC `public.get_review_current_snapshot(p_session_id uuid) RETURNS jsonb` với `SECURITY DEFINER` và khai báo `STABLE` (lock-free owner verification trên `exam_sessions WHERE user_id = auth.uid()`). Không dùng lock `FOR SHARE`/`FOR UPDATE` trên session row, đảm bảo non-blocking MVCC statement snapshot nhất quán và che giấu session ngoại lai (404 Not Found) mà không gây tắc nghẽn với writer đồng thời. Tách hàm reader riêng `_get_source_artifacts_data` và cập nhật `_review_progress` thành `STABLE`.
  2. **Frozen Canonical Sources & Immutable Canonical Candidates:** Nguồn được đọc từ `generation_job_snapshots.snapshot_payload->'confirmed_sources'`, chuẩn hóa options 4 phần tử [A, B, C, D], không đọc live table để tránh lệch revision. Candidates được chiếu từ các trường bất biến `canonical_options`, `canonical_correct_key`, `canonical_solution_md` nhằm miễn nhiễm với display shuffle hay reset khi tái sinh.
  3. **Current-Only Candidate & Fail-Closed Guard:** Chỉ đọc candidate có `is_current = true`. Bổ sung kiểm tra version scope ($1..N$), canonical question mapping (`canonical_question_no` khớp `question_no` nguồn) và kiểm tra duplicate candidate. Mọi vi phạm lập tức fail-closed với mã lỗi `503 Service Unavailable`.
  4. **Lifecycle & Status Compatibility:** Bổ sung trạng thái `regenerating` vào schema DTO và contract, tương thích với enum `public.question_status`. Snapshot vẫn đọc được an toàn khi có candidate đang sinh lại (với `ready = false`).
  5. **Authoritative Readiness Consensus:** Tái sử dụng kết quả từ `public._review_progress(s.id)` để xác định `progress.ready` và đối soát `expected_slots`, bảo đảm không tồn tại hai định nghĩa readiness mâu thuẫn giữa Read API và Write API.
  6. **Deterministic Freshness Token:** Băm SHA-256 trên toàn bộ payload response chuẩn (trước khi gắn token), bảo đảm token thay đổi ngay lập tức khi bất kỳ trường dữ liệu nào trong snapshot thay đổi (candidate status, options, solutions, warnings, validation, v.v.).
  7. **Preserve Write API Exception Mapping & Sanitized Malformed Handling:** Phân định ngữ cảnh RPC trong `_map_rpc_exception` (`rpc_name = get_review_current_snapshot` trả 503 cho `REVIEW_SOURCE_MISMATCH`, trong khi Write RPCs giữ nguyên mã lỗi 422 `ERR_INVALID_PAYLOAD`). Schema validation error tại service layer được bắt và trả về mã lỗi 503 `ERR_SNAPSHOT_MALFORMED` với thông điệp an toàn, không rò rỉ chi tiết nội bộ của Pydantic ra ngoài client.
  8. **Authorization Boundary:** Loại bỏ preflight `assert_ownership` tại route GET snapshot, để database RPC làm authoritative security boundary và trả về `REVIEW_NOT_FOUND` (HTTP 404) nhằm che giấu sự tồn tại của session ngoại lai (RLS concealment).
- **Phạm vi ảnh hưởng (Impact):**
  - Cập nhật `backend/migrations/018_review_current_snapshot.sql`.
  - Cập nhật `backend/app/models/schemas.py`, `backend/app/services/review/repository.py`, `backend/app/services/review/service.py`, `backend/app/api/routes/review.py`.
  - Cập nhật `docs/api/review-snapshot.md`, `backend/tests/fixtures/review_snapshot/`.
  - Cập nhật `backend/tests/api/test_review_snapshot.py` (22 tests) và `backend/tests/migrations/test_review_snapshot_pg.py` (23 real PostgreSQL tests).
  - Handoff contract cho Stage 3 Review FE (`htbaax`) và resume routing (Philip).

## DEC-207-003 — Generation lifecycle recovery and durable error persistence (Migration 017)

- **Ngày / người phụ trách:** 07/11/2026 (cập nhật 10/11/2026 cho PR #52 HEAD 4403f3c), Duy / TASK-207, PR #52; consumer: Quỳnh / PR #30.
- **Trạng thái cập nhật 11/11/2026:** PR #52 đã được reviewer Approve và merge vào `dev@294c69a`; F01–F04 được xác minh độc lập trên `4403f3c` (23 passed, 0 skipped trên PostgreSQL 17 Docker cô lập), F05 tài liệu được xác minh trên bản sau đó. PR #30 đã merge `dev` chứa 017 trong code. Applied ledger 017 trên Supabase nhóm và PR #30 worker HTTPS E2E tiếp tục pending; merge code không chứng minh deploy.
- **Context / Ngữ cảnh:**
  - `updated_at` không phù hợp để phát hiện stale job vì metadata update (tiêu đề, môn, khối lớp) hoặc thao tác ngoài luồng làm mới timestamp này mà không phản ánh tiến trình sinh đề thực tế.
  - Sự cố tiến trình worker đột ngột dừng (crash, OOM, mất mạng) khiến generation job bị kẹt vô thời hạn ở trạng thái `running`.
  - Thiếu cơ chế lưu bền vững mã lỗi thất bại (`generation_error_code`) qua các lần khởi động lại worker và tái kết nối SSE client.
  - Cần cơ chế fencing chống xung đột giữa stale scanner và worker hợp lệ vừa hoàn thành (`finish`) hoặc job đã được retry với token mới.
- **Decision / Quyết định:**
  - Bổ sung migration 017 (`backend/migrations/017_generation_lifecycle_recovery.sql`) thêm hai cột độc lập trên `public.exam_sessions`:
    - `generation_last_activity_at TIMESTAMPTZ NULL`: cập nhật nghiêm ngặt khi claim, reserve quota, persist result/clone và heartbeat.
    - `generation_error_code TEXT NULL`: ràng buộc `CHECK (generation_error_code IS NULL OR generation_error_code ~ '^[A-Z0-9_]{3,64}$')`.
  - Thiết lập ngưỡng stale timeout 720 giây (12 phút) tính theo đồng hồ database (`clock_timestamp()`).
  - Cung cấp `list_stale_generation_jobs(p_cutoff_seconds, p_limit, p_after_activity_at, p_after_session_id)` sử dụng keyset pagination trên cặp `(generation_last_activity_at, id)` với index riêng `idx_exam_sessions_generation_stale`, chặn limit từ 1 đến 100.
  - Cung cấp `fail_stale_generation_job_if_current(p_session_id, p_expected_job_token, p_cutoff_seconds)` với row-level lock (`SELECT ... FOR UPDATE`), kiểm tra tính hợp lệ của token và trạng thái trước khi chuyển sang `failed` và ghi nhận mã lỗi `ERR_GENERATION_INTERRUPTED`. Trả về `recovered: false` an toàn nếu token đã đổi hoặc job đã kết thúc.
  - Đảm bảo tính đơn điệu của heartbeat (`heartbeat_generation_job`) bằng `GREATEST(generation_last_activity_at, clock_timestamp()) RETURNING ... INTO v_activity_at` dưới row lock để triệt tiêu race condition lùi mốc thời gian khi có transaction cạnh tranh lock (F02).
  - Ràng buộc bắt buộc mã lỗi không được NULL tại ranh giới RPC `finish_generation_job_with_error` với SQLSTATE tiêu chuẩn `22023` cho các trạng thái kết thúc thất bại (`failed`, `partial_generated`) (F03).
  - Cung cấp `load_generation_completed_results` trả kèm `generation_error_code` để worker PR #30 tái tạo terminal SSE event sau khi khởi động lại.
  - Xóa `generation_error_code` về NULL khi `claim_generation_job` retry nhưng bảo toàn quota đã trừ và các question targets đã persist trước đó.
  - Phân quyền theo nguyên tắc đặc quyền tối thiểu: thu hồi INSERT/UPDATE trực tiếp trên bảng `exam_sessions` từ `PUBLIC`, `anon`, `authenticated`; whitelist quyền UPDATE cột metadata `(title, subject, grade)` cho `authenticated`; bảo vệ cột worker bằng trigger chặn đứng cập nhật trực tiếp với SQLSTATE `42501`; giới hạn EXECUTE các RPC quản lý lifecycle cho `service_role`; ghim `search_path` cho các hàm SECURITY DEFINER.
- **Alternatives / Lý do chọn giải pháp:**
  - *Không dùng `updated_at`:* Tránh việc chỉnh sửa thông tin đề thi làm gia hạn sai lệch thời gian tính stale của tiến trình worker.
  - *Không theo dõi timeout in-memory tại worker:* Worker có thể bị kill bất ngờ; trạng thái in-memory mất hoàn toàn khi container khởi động lại.
  - *Dùng token fencing và khóa dòng (`FOR UPDATE`):* Ngăn chặn race condition giữa stale scanner chậm chạp và worker vừa hoàn thành nhiệm vụ hoặc job đã retry hợp lệ.
  - *Giữ nguyên migration 005/015/016 và `finish_generation_job` cũ:* Đảm bảo tương thích ngược hoàn toàn cho các pipeline không dùng error code bổ sung.
- **Tác động & Phạm vi:**
  - Schema: `public.exam_sessions` bổ sung 2 cột và 1 index.
  - RPCs: 5 RPC mới và cập nhật trong migration 017 (`list_stale_generation_jobs`, `fail_stale_generation_job_if_current`, `heartbeat_generation_job`, `finish_generation_job_with_error`, `load_generation_completed_results`).
  - Integration: PR #52 cung cấp SQL boundary; PR #30 tiêu thụ cho stale scanner, durable error recovery và SSE terminal emission. PR #52 không chứa Python worker code hay UI code.
- **Tài liệu & Liên kết liên quan:**
  - SQL migration: `backend/migrations/017_generation_lifecycle_recovery.sql`
  - Integration test suite: `backend/tests/migrations/test_generation_lifecycle_recovery.py`
  - API Contract: `docs/api/generation-lifecycle-recovery.md`
  - Task specification: `docs/tasks/TASK-207.md`
  - PR liên quan: [PR #52](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/52), [PR #30](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/30)

## DEC-OPS-LOCAL-DOCKER-20261109: Docker tự chạy trên máy từng thành viên (proposed)

- **Ngày / người đề xuất:** 09/11/2026 — Duy / @johannguyen015, tác giả [PR #56](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/56).
- **Trạng thái:** Policy đang đề xuất; chưa có bằng chứng nhóm chấp thuận áp dụng. GitHub Approve, merge tài liệu và organizational acceptance được ghi riêng; review/merge không tự chứng minh adoption hoặc từng thành viên đã chạy Docker.
- **Ngữ cảnh / lý do:** Cụm “shared development setup” trong [PR #8](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/8) nói về source, Dockerfiles, Compose, dependency locks và CI dùng chung, nhưng có thể bị hiểu thành Docker host trên máy Đạt. Day 0 đã đặt mục tiêu chạy trên máy cá nhân; hướng dẫn contributor cần nêu rõ trách nhiệm local.
- **Quyết định đề xuất:** Mỗi contributor phát triển hoặc kiểm thử ứng dụng đang chạy tự cài Docker/Compose, clone repo và chạy stack trên máy mình; tự quản lý checkout, `.env`, logs và bằng chứng `doctor/up/smoke` cùng tests liên quan. Ghi command/platform/error thật khi không chạy được; CI hoặc stack của người khác không thay bằng chứng local. Bản [UI walkthrough tĩnh](ui-walkthrough/README.md) được miễn vì chỉ xem dữ liệu mẫu.
- **Ranh giới / phụ thuộc:** [PR #51](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/51) đã merge phần OPS preparation; không chứng minh beta đã deployed. [Issue #53](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/issues/53) giữ production-first, private beta nội bộ nhóm, ưu tiên 0đ, không bắt buộc staging riêng. Máy nhóm + Tailscale chỉ là ứng viên có điều kiện; không chọn host/máy Đạt, không giao operator hay đổi HTTPS/OAuth/access control từ policy này. Deployment tập trung là hạng mục riêng, không thay local development/test.
- **Ảnh hưởng:** `README.md`, `CONTRIBUTING.md`, `docs/setup-docker.md`, Day 0 của `docs/planning.md` và mục changelog này. Không sửa runtime, Compose, cloud, API hoặc schema; không thêm approval gate. Chấp thuận policy cần quyết định của nhóm có dẫn chứng, độc lập với việc hoàn thiện đề xuất tài liệu.

---


## DEC-DOCS-INPUT-20261109: Đối chiếu yêu cầu và bàn giao input (proposed)

- **Ngày / người đề xuất:** 09/11/2026 — Trung Anh / philip-kkk, PM hỗ trợ soạn theo yêu cầu.
- **Trạng thái:** tài liệu đã vào `dev@7b7387f` qua PR #57; nội dung INPUT-20261109 và workflow v0.1 vẫn **proposed**, chưa có bằng chứng nhóm chấp nhận hoặc rollout. Không đổi ngầm quy tắc giữa vòng review đang chạy.
- **Ngữ cảnh:** audit thảo luận GitHub chốt 16:42:46 UTC+7 ngày 09/11 cho thấy trả lời lệch ID và nhầm mức quyết định/đã giao/đủ dùng/đã tích hợp. Chưa có bằng chứng thay đổi này giảm số vòng trao đổi.
- **Đề xuất:** ID input ổn định, yêu cầu có mục đích/điều kiện đủ dùng, người giao/nhận, need-by/ETA; reply đúng ID kèm artifact/phiên bản và phần còn thiếu; consumer xác nhận phạm vi dùng được. Các mức Requested/Decided/Delivered/Accepted/Integrated chỉ dùng khi phù hợp. Một nơi tổng hợp M2 hoặc comment đang dùng; M1/M3/PR dẫn link, không sao chép trạng thái.
- **Phạm vi ảnh hưởng:** `docs/review/WORKFLOW.md`, `docs/review/TEMPLATES.md`, `.github/pull_request_template.md` và mục log này. M1 đã có người giao/nhận/dependency/ETA; chỉ thêm hướng dẫn dẫn ID. Chưa có căn cứ dùng Issue task template làm nguồn giao việc chính nên giữ nguyên.
- **Giới hạn:** không đổi task/owner/deadline/MVP/kiến trúc, code hoặc gate approve/merge; các PR hiện có không tự được cập nhật. Merge tài liệu không chứng minh các owner đã đọc hay pilot đã chạy.

## DEC-DAT-W4-OPS-CI — OPS regression coverage (09/11/2026)

- PR51 review fix: CI chạy OPS unittest và Ruff cho `scripts/w4_ops.py`, `scripts/test_w4_ops.py` trên mỗi PR/push thuộc workflow hiện hành.
- Proxy observation kiểm JSON OpenAPI3.x và routes backend qua `/openapi.json`, tránh SPA fallback báo PASS nhầm. Không đổi API/schema, runtime hay Docker; kết quả vẫn không thay integrated acceptance.

## DEC-DAT-W4-OPS — Production private beta preparation

- Ngày/người:08/11/2026 — Đạt cập nhật theo [quyết định Duy](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/51#issuecomment-6719017111), [ENV0 Issue53](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/issues/53).
- Chọn một production HTTPS/private beta chỉ nhóm, free-first; không yêu cầu staging riêng. Static Compose một worker, private access gate thực, isolated destructive tests. Không chọn provider/mua dịch vụ/cấp quyền hoặc xác nhận lịch trực.
- Ảnh hưởng: docs OPS11/21 và candidate inventory017; historical inventory giữ nguyên, không sửa runtime/API/SQL/Docker. PR51 preparation merge độc lập deployment acceptance; G0/G1/G2/public proof vẫn pending. PR30 F02 sau đó đã được reviewer xác minh trên `b6b6422`; PR52 ACL/real-DB và tích hợp live PR30 vẫn còn gate riêng.

## DEC-BE2-207-F02: Reclaim four-tier validation workers

- Date / owner: 08/11/2026, Quỳnh / TASK-207b, Draft PR #30.
- Context: cancelling `asyncio.to_thread(validate_question)` released the async
  semaphore while the synchronous aggregator continued consuming resources.
- Decision: run the complete four-tier aggregator in a spawn process with a hard
  overall bound. Retain the semaphore permit until the process is reaped; signal
  cancellation to the process runner and drain outstanding work on runtime close.
  CAS runs within this outer process, while standalone CAS callers keep their
  existing isolated runner. The CAS timeout remains separate from the bounded
  allowance for process startup and the remaining tiers.
- Impact: Python validator process runner, AI runtime cleanup and F02 regression
  tests. No REST/SQL/FE contract changes. Đạt đã
  [verified F02 trên `b6b6422`](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/30#discussion_r4514331537);
  xác minh này không thay GitHub Approve, live resource measurements hoặc kiểm
  delta `114bfc7`.

## DEC-DOCS-W4-001: Đồng bộ hóa tài liệu W4 theo Review M4 và Quyết định Sản phẩm (08/11/2026, proposed)

- **Ngày / người đề xuất:** 08/11/2026 — Duy (PR #50), theo review M4 của Đạt (@Thanhdat3010).
- **Ngữ cảnh & Vấn đề:** Tài liệu kiến trúc, mô tả và kế hoạch còn chứa mô tả cũ mâu thuẫn với các quyết định kỹ thuật đã chốt: (1) Trích xuất Blueprint chạy trước Source Confirmation và còn checkbox an ninh bắt buộc của người dùng; (2) Stage 2 cho phép chọn variation modes và giao diện shuffle Stage 3 mô tả mutually exclusive; (3) Fallback sau retry và Revert tự động duyệt `approved` hoặc cho phép xuất bản candidate lỗi; (4) Tên file `W4_ASSIGNMENT (1).md` gây lỗi liên kết; (5) Chưa làm rõ trạng thái của đề xuất 3–5 sao; (6) Yêu cầu staging server riêng mâu thuẫn với quyết định mới tại Issue #53.
- **Quyết định mới:**
  1. **F01 (ADR-0001 / Issue #44):** Đồng bộ hóa thứ tự chuẩn: Ingest $\to$ Source Preview (read-only) $\to$ Confirmation (khóa nguồn & persist snapshot) $\to$ Kích hoạt Canonical Blueprint $\to$ Canonical Ready $\to$ Stage 2. Loại bỏ hoàn toàn hộp kiểm cam kết an ninh của người dùng (giữ server-side silent audit).
  2. **F02 (Issue #45):** Stage 2 chỉ chọn $N \in \{1, 2, 3, 4\}$ và hai checkbox xáo trộn độc lập (câu, đáp án) mặc định tắt (`false`/`false`), hỗ trợ 4 tổ hợp hợp lệ. Không hiển thị UI chọn variation modes (backend tự suy ra từ canonical Blueprint). Cấu hình xáo trộn hiển thị lại và cho phép cập nhật ở Stage 3 trước khi bấm final shuffle.
  3. **F03 (Issue #46):** Thử tối đa 4 lần (1 initial + 3 retries). Hết 4 lần thất bại: dùng confirmed source revision làm fallback với trạng thái `pending_review`, `has_warning = true`, `GENERATION_RETRIES_EXHAUSTED` (bắt buộc giảng viên duyệt lại, không tự động approved). Revert cũng về confirmed source revision và trả về `pending_review`. Nguồn thiếu đáp án hoặc lời giải bắt buộc cho downstream/export thì fail-closed.
  4. **F04:** Chuẩn hóa tên file thành `docs/tasks/W4_ASSIGNMENT.md`, cập nhật metadata bản v2.1 và snapshot PRs.
  5. **3–5-star verification:** Đánh dấu rõ trạng thái `PROPOSED / DEFERRED PENDING RUBRIC APPROVAL` theo thẩm quyền của Duy và Tâm; không ép buộc vào Golden MVP baseline.
  6. **ENV0 (Issue #53):** Định hướng Production-first / Private Beta nội bộ nhóm, ưu tiên chi phí 0đ, không bắt buộc staging server riêng biệt.
- **Phạm vi ảnh hưởng:** `docs/architecture.md`, `docs/description.md`, `docs/planning.md`, `docs/tasks/W4_ASSIGNMENT.md`, `docs/tasks/W4_TASK_DETAIL.md`. Không thay đổi code runtime.

## 05/11/2026 — W2 AI policy: owner confirmations

Duy/BE và Bội Anh/FE đã xác nhận mode aliases/NONE theo các link trong [contract AI](ai-w2-integration.md). Đạt cập nhật policy status và acceptance fixtures; không đổi generator/worker/SQL. Quỳnh giữ clone branch, SQL/RPC snapshot và clone persistence đã merge qua PR32; worker integration vẫn do Quỳnh thực hiện; xác nhận policy không phải nghiệm thu triển khai/E2E.

## DEC-DAT-W2-HANDOFF: Contract hash/resume và public-mode proposal

- Ngày/người: 04/11/2026 — Trương Thành Đạt, theo yêu cầu phối hợp I-B-AI/I-B-POLICY trên PR30.
- Contract AI hiện có được làm rõ tại [ai-w2-integration.md](ai-w2-integration.md): ordered batch hash khác per-question revision hash, full QuestionResult/provenance và immutable job snapshot cần giữ khi resume. Fixture/test offline bàn giao cho owner worker/SQL.
- Guard cục bộ: completed candidate.seed phải khớp expected slot seed, không chỉ request fingerprint. Không đổi prompt, provider, retry hoặc quota.
- Checkpoint04/11 ban đầu proposed; policy aliases/NONE đã được owners xác nhận05/11. SQL/RPC snapshot/result và Original Clone đã merge qua PR32 (migrations015/016); worker/FE E2E vẫn pending. Không sửa SQL/worker/FE/gateway/Docker hay nhận W2 E2E đã đạt. [Scope/phối hợp](tasks/TASK-AI-W2-CONTRACT.md).

## TASK-204 PR #43 review findings F01–F03 — 06/11/2026 (proposed)

Migration 014 revokes application access to the legacy confirmation RPC.
The confirmation API checks the draft revision from one snapshot before source
completeness, and credentialed preflight accepts `Idempotency-Key` from configured
origins. See the [confirmation contract](api/confirm-source-endpoint.md).

## TASK-204 postreview P1/P2/P3 — 05/11/2026 (proposed)

Migration013 freezes source rows and warning flags once confirmed, preserving draft
clone/edit and parent cascade. Ingestion lock races map to409. Confirmation now
requires a stable UUID Idempotency-Key (missing422, malformed400); shared review
endpoints are unchanged. This is a breaking FE1 contract pending owner adoption
and F5/timeout persistence acceptance. Existing migrations are unchanged; no public
reset workflow, FE2/BE2 changes or deployment is introduced. See the
[confirmation contract](api/confirm-source-endpoint.md).

## DEC-TASK204-001: Atomic source preview revision and canonical mode profile (proposed)

- Date: 05/11/2026. Author implementation on `fix/be1-source-confirm-contract`;
  independent review and FE/BE2 integration acceptance pending.
- Context: updated_at can repeat and independently queried preview rows can mix
  revisions; canonical readiness and FE mode metadata used incompatible shapes.
- Decision: additive migration011 introduces a per-session source UUID, transactional
  mutation trigger, locked preview RPC and worker-only UUID confirmation wrapper.
  Migration012 extends the existing canonical readiness RPC with public profile1.0
  mode objects, pinned to BE2 `7e9377f`, without reading legacy Blueprint modes.
- Impact: sessions/confirm/artifact APIs, repository validation, offline PostgreSQL
  tests and [handoff](api/source-confirm-handoff.md). Historical migrations006–010
  are unchanged. Deploy011/012 and the updated API together; old timestamp caller
  access is revoked. Supabase/PostgREST/JWT/RLS, FE integration and GitHub approval
  are not established by local SQL evidence.

## DEC-BE1-016: Original Clone SQL persistence (local implementation, pending review)

- Date / owner: 05/11/2026, TASK-207 / Duy, PR #32. Source:
  [PR #30 integration requirement](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/30#issuecomment-6635728977).
- Context: frozen W2 snapshots existed, but AI-only persistence could not store
  an honest Original Clone record for modes=[] or resume it after a restart.
- Decision: forward migration 011 adds persist_generation_clone, a result-kind
  discriminator and separate clone fingerprint in the existing result table.
  Frozen source and original display commit atomically; claim/resume/finish check
  exact current projections. Keep 010, AI result serialization/writer, owner/worker
  permissions, current-token fencing and session quota behavior.
- F12 remediation (06/11/2026, author implementation pending review): 011 wraps
  the unchanged 010 AI writer to reject clone-job AI success/failure before writes.
  Completed slots must match the frozen job's result kind. Claim/resume/finish
  report `55006 / ERR_CONFIG_CONFLICT` for historical wrong-kind rows, including
  failures; clone persistence preserves them for explicit reconciliation.
  New clone-job AI writes use the existing `22023 / ERR_CONFIG_CONFLICT` convention.
- Boundary: persist before shuffle. PR #30 owns Python record/adapter/worker,
  shuffle sequencing and answer/solution remapping. No AI validation/provider
  metadata is invented. No cloud writes, push, merge or review approval is implied.
- Evidence and limits: [local author handoff](tasks/TASK-207.md#original-clone-follow-up--local-author-handoff-05112026)
  and [RPC contract](api/generation-config-endpoint.md#original-clone-persistence-migration-011).
  Independent review, CI on a pushed head, worker integration and deployed E2E remain gates.
## 05/11/2026 — TASK-304: tiếp nhận vào dev qua TASK-301

Production adapter/schema/permit tests của PR26 đã có trên dev qua PR28. Đạt đồng bộ nhánh304, cập nhật [bàn giao](ai-w3-targeted-regeneration.md) và [trạng thái](tasks/TASK-304.md), không đổi production code hoặc contract. Consumer đã được kiểm tại31b7f4d; cloud/live Gemini/full product E2E vẫn là gate riêng.

## DEC-TASK305-001: Final approval display-key and principal guards (proposed)

- Date / owner: 04/11/2026, TASK-305 author; pending independent review.
- Context: a reviewed session could be approved without display answer keys; a
  caller able to set a JWT claim GUC could impersonate the service role in a
  local PostgreSQL test.
- Decision: migration 007 checks the structural display-key matrix under the
  session lock and uses the actual database role to identify service calls.
  Missing or inconsistent keys return `ERR_INCONSISTENT_ANSWER_KEYS` (HTTP 409).
  Matrix reads do not infer display answers from canonical questions.
- Impact: finalize SQL, repository, API and regression tests. The shuffle writer
  is implemented in migration 008, but its complete A+B gate, displayed-answer
  semantics, deployed PostgREST role behavior and immutable export integration
  remain unverified. Local PostgreSQL checks do not establish deployed behavior.

## 01/11/2026 — TASK-304: permit bền vững tại boundary dispatch (Draft)

Adapter real nhận operation_id và callback trả AttemptPermit, dùng hook gateway hiện có cho mỗi attempt/retry/repair. Không còn fallback local-only cho review production. DB ledger quyết toán; count adapter chỉ là acknowledged grants, không tự refund khi timeout/cancel hoặc mất response. [Handoff và giới hạn](ai-w3-targeted-regeneration.md), [điều phối #36](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/36#issuecomment-6551270882). Đã triển khai phía adapter; RPC/wrapper/E2E còn phụ thuộc Hùng/Duy, shared contract chưa coi đã được mọi owner chấp nhận.

## DEC-DAT-W3-307: Boundary bundler và dependency template

- Cập nhật 01/11/2026 — Đạt: tích hợp Typst compiler đã merge từ TASK-306 qua `build_compiled_bundle`. Một validated display snapshot cấp dữ liệu cho toàn bộ PDF/ma trận/TeX/Markdown trước khi đóng ZIP; tái sử dụng `build_bundle`, lỗi compiler không trả gói thiếu. Không thêm DB/API/cloud/dependency/Docker. Kiểm tích hợp module bằng fixture, snapshot đã khóa và Storage E2E vẫn pending; [interface/handoff](export-w3-bundler.md).
- Ngày/người: 29/10/2026 — Đạt. ZIP theo phản hồi Duy tại PR #27.
- Triển khai: typed display snapshot, Jinja2 XeLaTeX/Markdown, ZIP bytes + SHA-256, không DB/AI/cloud. Thêm Jinja2/MarkupSafe vào dependency lock cho Docker hiện hành.
- Boundary/bytes/giới hạn cần owner Duy/Tâm/Hùng xác nhận khi ráp; không sửa API/SQL của owner khác. [Handoff](export-w3-bundler.md).
- Chưa nghiệm thu: XeLaTeX compile/layout và E2E snapshot/PDF/Storage thật.

## DEC-BE1-013: Caller review dùng durable receipts và action keys

- CI Pipeline run241 tại be80d1b: backend867 pass/9 skip, lint/typecheck79
  files và frontend build success. Thêm chín TestClient tests đi qua actual
  caller/repository; chỉ inject auth/ownership/RPC/provider, không scheduling.
  Kết quả thực thi các ca mới và Docker/final-head checks được ghi trên PR;
  không nhận JWT/RLS/SQL/concurrency thật từ các fixtures này.

- Tích hợp 04/11/2026: caller `55449fc` ghép dev `8bdc3b1`; giữ cả ADR bundler
  và caller khi giải conflict changelog, không thay code review. Kiểm sau ghép:
  review/exporter/shuffler245 pass/7 skip do thiếu Typst CLI, Ruff pass, mypy79
  files pass, full suite876 collect. Chưa full async/DB/HTTP/concurrency hoặc CI;
  P1–P4/R1/progress IDs và owner artifacts vẫn pending.

- Ngày: 04/11/2026; người triển khai: Duy (`johannguyen015`) qua TASK-301.
- Trạng thái: caller để review, chưa nghiệm thu producer/storage/DB/AI E2E hoặc deployed.
- Bối cảnh: enum reserve làm mất snapshot/replay; validation tự dựng evidence và failure
  RPC nhận exception text; các wrapper/table fakes cũ không khớp SQL authority.
- Thay đổi: typed receipts, strict evidence/counts, worker tách owner, frozen input,
  same-ID retry/settlement/reconciliation, không local ledger/CAS/direct lifecycle writes.
  Accept/Revert thêm optional Idempotency-Key; client cũ không gửi header vẫn dùng được.
- Authority: [review RPC contract](api/review-rpc-contract.md). P1–P4/R1 vẫn proposed;
  yêu cầu progress IDs trong cùng RPC snapshot cần owner TASK-302 xác nhận. Không thay DDL.
- Kiểm: 148 caller tests pass, Ruff/mypy pass; 772 tests collect. Fake RPC/scheduling
  không thay kiểm PostgreSQL/concurrency/ASGI/JWT. Full async local chưa kiểm do quyền
  chạy ngoài môi trường hạn chế bị từ chối; CI/DB checks vẫn bắt buộc trước merge.
- Phạm vi: review routes/service/repository/models cục bộ, regression tests và docs.
  Không sửa nhánh #36/#26, deploy cloud, approve/merge hoặc đóng finding thay reviewer.

## DEC-BE1-012: Đề xuất confirmed artifacts và frozen review payload

- Ngày: 04/11/2026; người đề xuất: Duy (`johannguyen015`).
- Trạng thái: tài liệu gửi thảo luận #36; chờ Hùng/Đạt xác nhận bổ sung. Chưa
  triển khai storage/producer/RPC payload v1 hoặc nghiệm thu caller/E2E.
- Bối cảnh: baseline #36 `a2d2fc3` freeze database_rows; #28 `39083c2` còn đọc
  nguồn sống/tính hash lúc Reject. Chưa có persistence đúng input canonical #26.
- Đề xuất: lưu exact confirmed input, per-question fingerprint và immutable
  revision; lưu validated canonical Blueprint gắn cùng revision/hash; reservation
  freeze artifacts cho adapter. Caller không tự dựng hash/Blueprint để bù thiếu.
  Recovery worker theo session trước mỗi Reject; GET progress/list giữ thuần đọc.
- Authority: [review RPC contract](api/review-rpc-contract.md), kế thừa baseline
  owner #36 và ghi riêng phần đề xuất. Sau thống nhất, cập nhật cùng authority
  của owner, không duy trì contract cạnh tranh.
- Phạm vi: tài liệu TASK-301, liên quan TASK-302/304/305 và producer cần điều phối;
  không tự phân công thêm thành viên hoặc sửa nhánh Hùng. Giữ SQL 004/005 → 006 → 007.
- Kiểm: đọc code/trao đổi đúng các commit ghim trong contract; kiểm link/diff.
  Không chạy product tests trong thay đổi docs, không nhận finding đã verified.

## 24/10/2026 — AI W2 (thay đổi cục bộ, chưa merge)

Gateway async dùng chung, xác nhận nguồn trước Blueprint, canonical core dùng chung CLI/backend, generator theo Blueprint kèm lời giải, bounded validation/retry, resume/callback và lifecycle. [Chi tiết và giới hạn nghiệm thu](ai-w2-integration.md). Chưa tích hợp routes/DB/SSE/UI W2; chưa nghiệm thu Docker/live API.

# Nhật Ký Quyết Định Công Nghệ & Thay Đổi Kiến Trúc (Architecture & Tech Change Log)

> Checkpoint tích hợp 26/10/2026: Auth PR #7 đã squash merge vào dev tại `bbb7c5e`. Nhánh TASK-103 đang ghép nền dev và giữ list/phân trang/Clone Modal thật; chưa lưu merge commit. Các mục DEC-TV1 bên dưới ghi đúng phạm vi lịch sử ở ngày thực hiện, không ghi đè bằng chứng hoặc nhận TASK-103 đã hoàn tất.

> **Mục đích:** Tài liệu này dùng để lưu trữ các **quyết định kỹ thuật (Architecture Decision Records - ADR)**, các thay đổi công nghệ hoặc điều chỉnh quy trình phát triển phát sinh trong quá trình triển khai dự án so với tài liệu thiết kế ban đầu.
> Khi dự án triển khai, mọi thay đổi về stack, quy ước code, cấu trúc thư mục hoặc luồng phối hợp giữa các thành viên đều cần được ghi chép tại đây để đảm bảo tính minh bạch và thống nhất cho toàn đội.

---

## 📋 Mục lục các Quyết định

- [DEC-TV1-004: Bộ hướng dẫn giao việc và review chung v0.1 — proposed](#dec-tv1-004)
- [ADR-001: Chuẩn hóa Model AI `gemini-3.5-flash-lite`, Schema Repair Pass và Kiến Trúc Black-Box Generator](#adr-001-chuẩn-hóa-model-ai-gemini-35-flash-lite-schema-repair-pass-và-kiến-trúc-black-box-generator)
- [DEC-TV1-001: Chuẩn bị Login UI và kiểm tra frontend](#dec-tv1-001-chuẩn-bị-login-ui-và-kiểm-tra-frontend)
- [DEC-TV1-002: Tích hợp Google OAuth, profile và bootstrap Auth](#dec-tv1-002-tích-hợp-google-oauth-profile-và-bootstrap-auth)
- [DEC-TV1-003: Bổ sung DB cho Dashboard list/clone](#dec-tv1-003-bổ-sung-db-cho-dashboard-listclone)
- [DEC-TV6-001: Shared Docker development workflow](#dec-tv6-001-shared-docker-development-workflow)
- [ADR-002: In-Memory Pre-validation, Zero Cloud Mutation, và Atomic Ingestion Engine (TASK-202)](#adr-002-in-memory-pre-validation-zero-cloud-mutation-và-atomic-ingestion-engine-task-202)
- [DEC-BE1-003: Khắc phục Toàn Diện Phản Hồi Review PR #15 (Vòng 2)](#dec-be1-003-khắc-phục-toàn-diện-phản-hồi-review-pr-15-vòng-2)
- [DEC-BE1-004: Xử lý Triệt Để Ngoại Lệ Mạng và Khẳng Định Trạng Thái Commit CSDL (PR #15 Round 3)](#dec-be1-004-xử-lý-triệt-để-ngoại-lệ-mạng-và-khẳng-định-trạng-thái-commit-csdl-pr-15-round-3)
- [DEC-BE1-005: Chuẩn Hóa Bóc Tách Phương Án Bullet List Trong Parser Markdown & Text (PR #15)](#dec-be1-005-chuẩn-hóa-bóc-tách-phương-án-bullet-list-trong-parser-markdown--text-pr-15)
- [DEC-BE1-006: Khắc Phục Triệt Để Suy Luận Rollback CSDL & Ngoại Lệ Gateway (PR #15 / PR #16 Round 4)](#dec-be1-006-khắc-phục-triệt-để-suy-luận-rollback-csdl--ngoại-lệ-gateway-pr-15--pr-16-round-4)
- [DEC-BE1-007: Bảo Toàn Ranh Giới Câu Hỏi Bảng Nhiều Cột và Nhận Diện Bảng Đáp Án Ô Riêng Biệt (PR #15 Round 5)](#dec-be1-007-bảo-toàn-ranh-giới-câu-hỏi-bảng-nhiều-cột-và-nhận-diện-bảng-đáp-án-ô-riêng-biệt-pr-15-round-5)
- [ADR-003: Atomic Exam Confirmation và Blueprint Concurrency Protection (TASK-205)](#adr-003-atomic-exam-confirmation-và-blueprint-concurrency-protection-task-205)
- [DEC-BE1-008: Phân Loại Ngoại Lệ Mạng Phân Tán và Chuẩn Hóa Kiểm Quyền Migration 003 (TASK-205 Round 3)](#dec-be1-008-phân-loại-ngoại-lệ-mạng-phân-tán-và-chuẩn-hóa-kiểm-quyền-migration-003-task-205-round-3)
- [DEC-BE1-009: Loại Trừ PostgreSQL SQLSTATE Class 08 Khỏi Bằng Chứng Rollback CSDL (TASK-202 / TASK-205 Round 5)](#dec-be1-009-loại-trừ-postgresql-sqlstate-class-08-khỏi-bằng-chứng-rollback-csdl-task-202--task-205-round-5)
- [ADR-004: Tinh Giản Toàn Diện Stage 1 & Stage 2 Sang Kiến Trúc Black-Box, Silent Security Audit, và Chốt Nguồn Nguyên Tử Đơn Điểm](#adr-004-tinh-giản-toàn-diện-stage-1--stage-2-sang-kiến-trúc-black-box-silent-security-audit-và-chốt-nguồn-nguyên-tử-đơn-điểm)
- [DEC-BE1-010: Khắc Phục Triệt Để Fail-Closed Permit RPC, Strict Operation Binding, và Đồng Bộ Contract TASK-302 (TASK-301 F07 v3.0)](#dec-be1-010)
- [DEC-BE1-011: Chuyển Dịch Toàn Diện Review Lifecycle Sang Atomic PostgreSQL Stored Procedures và Kiểm Thử Trên CSDL Thật (Stage 3 Production-Ready)](#dec-be1-011)

---

## Chi tiết các Quyết định

<a id="dec-tv1-004"></a>

### DEC-TV1-004: Bộ hướng dẫn giao việc và review chung v0.1

- **Ngày soạn/người đề xuất:** 28/10/2026 — Trung Anh / philip-kkk / TV1.
- **Trạng thái:** proposed, chuẩn bị để review tài liệu và chọn pilot; chưa ghi nhận PR docs đã merge, toàn nhóm đã đồng bộ hoặc pilot đã chạy. Đây chưa phải ngày nhóm phê duyệt toàn bộ gói quy trình.
- **Ngữ cảnh:** phân công và review cần chung format, đúng phiên bản code, đầu vào có mốc giao rõ và phản hồi lỗi có bằng chứng để giảm chuyển lời/sửa lặp.
- **Phần đã được Trung Anh xác nhận:** Duy là leader; giao việc thứ 4 hoặc sáng thứ 5; thành viên/agent đọc, lập plan và tạo Draft PR để giải đáp trong thứ 5; code từ thứ 6; hạn đợt tối thứ 3 tuần sau. Mẫu leader phải có thứ tự task theo phụ thuộc, mốc cần input, ETA giao input và ETA xong task để task sau còn thời gian code/tích hợp/review/sửa. Chưa chốt giờ hạn hoặc ETA của task thật.
- **Nội dung gói đề xuất:** [WORKFLOW](review/WORKFLOW.md) là nguồn quy trình, [TEMPLATES](review/TEMPLATES.md) có 5 mẫu; hỏi input trên PR Conversation, finding/fix/verify trong cùng thread/ID; code head và kết quả kiểm được cập nhật cho từng lượt. Root AGENTS và hướng dẫn đóng góp dẫn về cùng nguồn.
- **Phạm vi ảnh hưởng:** `AGENTS.md`, `docs/review/WORKFLOW.md`, `docs/review/TEMPLATES.md`, `CONTRIBUTING.md`, `.github/pull_request_template.md`, `README.md` và mục này. Thành viên chỉ tạo file tuần/task khi có phân công thật, không bắt Issue hoặc thêm tracker cạnh tranh.
- **Giữ quy định hiện hành:** ít nhất 1 thành viên khác Approve, phối hợp owner, checks phù hợp/CI và quyền merge; verified của agent không thay GitHub Approve. Không thêm bot/messenger, token, CI mới hoặc branch protection.
- **Chờ xác nhận khi rollout:** PR/task pilot, hai owner, quyền cụ thể và cách xử lý bất đồng. Đề xuất chuyển người sau hai lần sửa cùng finding chưa đạt chưa phải luật bắt buộc. Cập nhật căn cứ chấp nhận và kết quả pilot khi thực sự có, không tự chuyển status thành active.

### ADR-001: Chuẩn hóa Model AI `gemini-3.5-flash-lite`, Schema Repair Pass và Kiến Trúc Black-Box Generator
* **Ngày quyết định:** 16/10/2026
* **Người đề xuất:** TV5 (AI Integration & Generator)
* **Bối cảnh:**
  1. Tài liệu ban đầu ghi model `gemini-2.5-flash`. Tuy nhiên, Google đã cập nhật dòng model thế hệ mới `gemini-3.5-flash-lite` với độ trễ cực thấp (khoảng 3s) và độ chính xác toán học cao hơn trên SDK chính thức `google-genai`. Model này không hỗ trợ custom temperature/top-p; việc bỏ tham số sampling tùy chỉnh giúp request luôn ổn định.
  2. Các công thức toán LaTeX (như `\pm`, `\frac`, `\sqrt`) trong phản hồi JSON từ LLM thường gặp lỗi escape ký tự `\` trái với chuẩn JSON của RFC 8259, dễ gây `json.JSONDecodeError` hoặc `ValidationError`.
  3. Giảng viên chỉ có nhu cầu chọn số lượng $N$ đề thi (Stage 02) và bấm tái sinh câu hỏi không đạt yêu cầu (Stage 03) chứ không can thiệp sâu vào cấu trúc Blueprint.
* **Quyết định:**
  1. Cấu hình biến mặc định `GEMINI_MODEL=gemini-3.5-flash-lite` trong `backend/app/core/config.py`.
  2. Xây dựng module `backend/app/services/ai/schema_repair.py` theo kiến trúc bảo vệ 2 lớp:
     - *Lớp 1 (Heuristic):* Tự động làm sạch markdown fences và chuẩn hóa escape backslash LaTeX (`sanitize_latex_backslashes`).
     - *Lớp 2 (AI-Assisted Repair Loop):* Nếu heuristic không đủ, tự động gửi lại phản hồi lỗi cho Gemini kèm thông tin Pydantic error để AI tái cấu trúc (tối đa 2 lần retry).
  3. Xây dựng `VariantGenerator` (`generator.py`) như một hộp đen tự động:
     - Gán seed ngẫu nhiên độc lập cho từng biến thể ở từng phiên bản đề thi để bảo đảm tính tái lập (reproducibility).
     - Hỗ trợ `regenerate_single_variant` kèm cơ chế **Feedback-guided Regeneration**: tiếp nhận feedback lý do từ chối từ tầng Validation (TV7) hoặc giảng viên để AI tránh lặp lại lỗi cũ.
* **Hệ quả / Tác động:**
  - 100% các unit test (11/11 tests) chạy độc lập siêu nhanh (< 1s) với Mock Client.
  - Smoke test với Google Gemini API thật đạt độ trễ ~3.05s với 100% độ chính xác Pydantic schema.
  - Backend Router (TV3) và Frontend (TV1/TV2) có thể cắm trực tiếp mà không cần cấu hình phức tạp.

### DEC-TV1-001: Chuẩn bị Login UI và kiểm tra frontend

- Ngày/người thực hiện: 16/10/2026 — Trung Anh, TV1.
- Bối cảnh: TASK-101 cần màn đăng nhập; frontend có script lint nhưng chưa có công cụ và cấu hình ESLint.
- Quyết định: bổ sung ESLint cho JavaScript/JSX và React Hooks, lockfile, trang /login và router đầu vào.
- Phạm vi ảnh hưởng: frontend package/config, App.jsx và features/auth/LoginPage.jsx.
- Giới hạn: nút Google chỉ hiển thị thông báo; chưa kết nối Supabase hoặc xác thực người dùng.
- Kiểm tra: mở/bấm/reload trang login; npm run lint và npm run build thành công.
- Bổ sung: auth store dùng Zustand, ProtectedRoute và trang thử /auth-preview chỉ trong development.
- Kiểm thử bổ sung: ba unit test cho auth store bằng Node test runner; thêm script npm run test.
- Giới hạn: phiên mẫu không lưu sau reload; chưa kết nối Supabase, Google login hoặc API thật.

### DEC-TV1-002: Tích hợp Google OAuth, profile và bootstrap Auth

- Ngày/người thực hiện: 19–23/10/2026 — Trung Anh, TV1; nhánh `feat/task-101-google-login`, PR #7 → `dev`, chưa nghiệm thu.
- Bối cảnh: thay phiên đăng nhập mẫu bằng Supabase Google OAuth; cần ghép profile của Duy, không xác nhận đăng nhập sản phẩm chỉ bằng việc nhận token. Project chung chưa có các đối tượng profile khi kiểm ngày 23/10.
- Quyết định: giữ một Supabase client, một Zustand store và một Axios API client. Frontend `/login` nhận OAuth redirect, khôi phục/theo dõi phiên; `profile_pending` tải `GET /api/users/me` trước khi mở Dashboard. Đối chiếu user ID/version để bỏ kết quả cũ sau đổi tài khoản, giữ profile khi refresh cùng user. Lỗi 401 refresh/retry tối đa một lần; 403/lỗi tạm được phân biệt. Navbar hiển thị tên backend, ảnh metadata của đúng phiên, fallback chữ viết tắt và SDK sign-out local.
- API không đổi: dùng trực tiếp `id/email/name/created_at`, không thêm avatar vào schema hoặc tạo backend riêng. Endpoint Duy có fallback claims khi query không có dòng; việc xác nhận trigger được kiểm riêng trên Supabase.
- SQL đã áp: `backend/scripts/setup_auth_profiles.sql` lấy bảng/FK/RLS/policy/function/trigger từ schema nhóm, thêm SELECT cho `authenticated` và bổ sung profile Auth đã có. TV1 và Duy cùng quản lý Supabase; TV1 báo đã áp ngày 23/10. Script chỉ dành cho project chưa có các đối tượng Auth, không phải migration chạy lại; khi triển khai schema còn lại cần tránh tạo lại đối tượng/policy trùng tên.
- Cấu hình: host Vite đọc `frontend/.env.local`, Docker đọc `.env` gốc; backend dùng `SUPABASE_URL/SUPABASE_ANON_KEY`, frontend dùng `VITE_SUPABASE_URL/VITE_SUPABASE_PUBLISHABLE_KEY`. Không đổi stack, dependency hoặc đưa secret vào Git.
- Kiểm: TV1 báo login/profile200, reload, logout/route guard, avatar fallback, user B mới tự tạo profile đúng ID, đổi lại A, SELECT profile A/B chỉ trả dòng chính mình và refresh chủ động/profile/reload đều đạt. Agent ngày 22/10 kiểm 51 Node tests/lint/build và 17 browser cases riêng với fixtures; TV1 báo npm checks đạt sau avatar. Chi tiết/giới hạn tại [frontend README](../frontend/README.md#kiểm-tra).
- Giới hạn: expiry/refresh thất bại thật chưa kiểm trên cloud; 401/lỗi phiên đã có kiểm giả lập. Chưa CI head mới, static Nginx hoặc review/nghiệm thu. Dashboard list/clone/create/open vẫn mock, sẽ ghép TASK-103 ở nhánh riêng sau Auth review/merge; không suy SELECT profile chứng minh quyền ghi/sessions/storage.

### DEC-TV1-003: Bổ sung DB cho Dashboard list/clone

- Ngày/người chuẩn bị và áp dụng: 24/10/2026 — Trung Anh/TV1 với hỗ trợ Codex; TV1 xác nhận đã chạy script trên Supabase chung. Nhánh `feat/task-103-dashboard-api` từ nền Auth `978003a`, được user cho tiếp tục trong lúc Auth chờ review. Sửa Auth vẫn ở nhánh Auth; trước merge Dashboard vào dev cần đối chiếu nền Auth đã được chấp nhận, đặc biệt khi squash.
- Bối cảnh: request list thật trả500/PGRST205 cho public.exam_sessions. TV1 kiểm SQL metadata: users có, ba bảng exam_sessions/source_questions/question_blueprints và hai enum session_status/question_status chưa có. Không chạy lại nguyên schema.sql vì Auth đã áp riêng.
- Quyết định: chuẩn bị `backend/scripts/setup_dashboard_sessions.sql` cho đúng trạng thái trên; lấy nguyên định nghĩa ba bảng/FK, session_status và ba policy sở hữu từ schema nhóm. Một transaction, chỉ tạo đối tượng chưa có, không thay thế users/Auth trigger/policy hoặc storage; xung đột đối tượng khiến transaction rollback.
- Quyền: đặt lại grants trên ba bảng mới rồi cấp authenticated SELECT/INSERT, thêm DELETE exam_sessions để backend dọn phiên clone lỗi; RLS vẫn kiểm sở hữu cha/con. Không cấp UPDATE, không cấp quyền bảng cho anon/PUBLIC. Các luồng Stage/editing cần thống nhất grants bổ sung với Duy; không đổi key hoặc dùng service-role để vòng qua quyền.
- Kiểm thật theo TV1: sau khi chạy SQL, request GET /api/sessions?page=1&page_size=20 bằng API client/phiên đăng nhập hiện hành trả200, items là mảng rỗng, total0/page1/page_size20. Chưa chạy clone thật hoặc kiểm RLS A/B cho sessions; list rỗng không chứng minh cách ly dữ liệu giữa hai tài khoản.
- Giới hạn: question_status không được ba bảng này dùng; API detail còn cần exam_versions, các bảng nghiệp vụ khác và storage chưa thiết lập bằng script này. Metadata kiểm cuối không thay kiểm bằng JWT user. Agent đối chiếu định nghĩa với schema, không trực tiếp chạy SQL hoặc gọi cloud thay TV1.
- Phạm vi code: chỉ setup SQL và tài liệu, chưa sessions service/UI/modal/navigation; chưa nghiệm thu TASK-103. Script không tạo dữ liệu thử. Khi Duy áp schema còn lại, tránh tạo lại các đối tượng/policy Auth và Dashboard đã có sau khi script được chạy.

### DEC-TV6-001: Shared Docker development workflow

- Date/author: 2026-10-19 — Khánh Tâm (TV6).
- Context: the original Compose stack serves a static frontend; host dependency
  installs, floating Python versions and fixed container/network names make team
  onboarding inconsistent.
- Decision: keep the static Nginx build, add a Compose Watch development overlay,
  a PowerShell setup/doctor/up/test/smoke/logs/down helper, Python dependency
  lock/hashes, pinned image digests, and container build/smoke CI.
- Node moves to the 22 line in Docker and existing CI to support the frontend's
  ESLint 10 engine requirements. Frontend packages and the build tool are unchanged.
- Frontend public Vite configuration is passed explicitly; backend secrets are not
  passed to frontend containers/builds. Vite's Docker proxy uses backend:8000.
- Impact/review: TV1 frontend startup/public env, TV3 backend startup/env/dependencies,
  TV4 CI. No API/schema, Gemini client, generator or validator implementation changes.
- Verification: see the Docker PR and docs/logbook.md for actual results; real cloud
  integration, another member's machine and ARM execution remain separate checks.

### ADR-002: In-Memory Pre-validation, Zero Cloud Mutation, và Atomic Ingestion Engine (TASK-202)
* **Mã quyết định:** ADR-002 / DEC-BE1-002
* **Ngày quyết định:** 22/10/2026
* **Người đề xuất:** BE1 (`johannguyen015` / Nguyễn Bá Duy)
* **Bối cảnh:**
  1. Trong quá trình nạp đề thi nguồn (Stage 1 Ingestion), đề thi từ giảng viên có thể bị thiếu đáp án, sai cấu trúc hoặc chứa công thức Equation / MathType OMML không parse được sang LaTeX. Nếu ghi dữ liệu dở dang vào CSDL, hệ thống sẽ rơi vào trạng thái "ô nhiễm dữ liệu" (dirty state).
  2. Việc upload file lên Supabase Storage ngay khi nhận request dẫn đến rác bộ nhớ (orphaned files) khi file bị từ chối ở tầng validation, gây lãng phí dung lượng storage và tăng độ trễ HTTP.
  3. Thư viện `supabase-py` giao tiếp qua PostgREST HTTP REST API không hỗ trợ khối `async with db.transaction()` trực tiếp, có nguy cơ gây mất dữ liệu cũ nếu xóa xong nhưng insert câu mới bị lỗi giữa chừng.
* **Quyết định:**
  1. **100% In-Memory Pre-validation:** Bóc tách file DOCX/LaTeX/MD, quét bảng đáp án rời, và phát hiện OMML hoàn toàn trong bộ nhớ.
  2. **Zero Cloud Mutation (Phương án 1C):** Nếu phát hiện bất kỳ câu hỏi nào lỗi (thiếu đáp án, lỗi OMML, số câu không thuộc $[1, 20]$), backend **tuyệt đối không ghi đè CSDL và không upload Storage**. Trả về ngay **HTTP 422 Unprocessable Entity** kèm schema `errors: [{"question_no": X, "error_type": "..."}]` cho FE1 hiển thị modal hướng dẫn (`TASK-203b`).
  3. **Chỉ tải file lên Supabase Storage (Bucket `exam-sources`)** với prefix `{session_id}/{uuid}_{clean_name}` khi và chỉ khi 100% câu hỏi đã hợp lệ.
  4. **Atomic Replace qua PostgreSQL Stored Procedure (Phương án 2A):** Viết hàm SQL RPC `replace_source_questions(p_session_id, p_questions)` thực hiện xóa cũ (`question_blueprints`, `source_questions`) và bulk insert mới trong **1 Transaction ACID duy nhất** ở tầng CSDL (kèm fallback an toàn ở tầng ứng dụng nếu RPC chưa được migrate).
  5. **Bảo vệ File Upload (SEC-04):** Làm sạch filename chống Path Traversal (`re.sub` triệt tiêu `..`), chặn đuôi `.pdf` ngay từ vòng ngoài (HTTP 400), kiểm tra Magic Bytes `PK\x03\x04` và giới hạn giải nén $\le 50\text{MB}$ chống Zip Bomb.
* **Hệ quả / Tác động:**
  - Đảm bảo tính toàn vẹn dữ liệu đề thi: CSDL và Storage không bao giờ chứa dữ liệu rác hay trạng thái dở dang.
  - Tối ưu hiệu năng: Giảm số lượng network round-trips từ 3 xuống 1 khi cập nhật đề thi.
  - Phù hợp và ăn khớp 100% với hợp đồng API của Frontend (FE1) tại TASK-201, TASK-203b, và TASK-204.

### DEC-BE1-003: Khắc phục Toàn Diện Phản Hồi Review PR #15 (Vòng 2)
* **Mã quyết định:** DEC-BE1-003
* **Ngày quyết định:** 26/10/2026
* **Người đề xuất:** BE1 (`johannguyen015` / Nguyễn Bá Duy)
* **Bối cảnh:**
  1. Parser DOCX bỏ qua các đoạn có text rỗng trước khi kiểm tra cờ OMML, khiến công thức hiển thị đứng riêng 1 dòng bị mất khỏi thân câu hoặc phương án mà không báo lỗi.
  2. Parser LaTeX trích xuất `\item[A.]` nhưng để sót môi trường bao ngoài danh sách (`\begin{enumerate}`, `\begin{tasks}`) ở cuối thân câu và phương án D.
  3. Stored Procedure `replace_source_questions` khai báo `SECURITY DEFINER` nhưng dùng `current_user` để nhận diện admin, khiến điều kiện luôn đúng vì `current_user` trong hàm này luôn là `postgres`.
  4. Ingestion Service trả về thông báo "Session state was not modified" cho mọi ngoại lệ còn lại, gây ngộ nhận khi gặp timeout mạng (máy chủ có thể đã commit thành công nhưng HTTP response bị timeout).
* **Quyết định:**
  1. **DOCX Parser:** Kiểm tra `content_omml_flags` ngay cả khi text đoạn rỗng; bật cờ `has_unparsed_omml = True` và chèn placeholder nhận diện, kích hoạt HTTP 422 `UNPARSED_OMML` từ chối đề thi thiếu nội dung công thức.
  2. **LaTeX Parser:** Xây dựng `clean_latex_list_wrappers` bóc tách sạch sẽ các thẻ mở/đóng môi trường danh sách (`enumerate`, `tasks`, `itemize`, `multicols`) khỏi thân câu và phương án, đồng thời bảo toàn 100% các môi trường toán học (`pmatrix`, `cases`, `aligned`).
  3. **SQL RPC:** Thay thế `current_user` bằng `session_user IN ('postgres', 'supabase_admin')` kết hợp `v_role = 'service_role'`, bảo đảm chỉ caller tin cậy mới được phân quyền quản trị.
  4. **Phân loại Ngoại lệ Ingestion:** Phân biệt lỗi timeout mạng (HTTP 504 Gateway Timeout với cảnh báo trạng thái chưa xác định, không cam kết dữ liệu chưa đổi) với lỗi SQL đã rollback (HTTP 500).
  5. **Tài liệu & Test:** Bổ sung script kiểm thử SQL 5 kịch bản phân quyền trên DB test; bổ sung unit tests cho OMML đứng riêng, LaTeX clean stem/options, và Timeout 504.

### DEC-BE1-004: Xử lý Triệt Để Ngoại Lệ Mạng và Khẳng Định Trạng Thái Commit CSDL (PR #15 Round 3)
* **Mã quyết định:** DEC-BE1-004
* **Ngày quyết định:** 26/10/2026
* **Người đề xuất:** BE1 (`johannguyen015` / Nguyễn Bá Duy)
* **Bối cảnh:**
  1. Exception handler trước đây chỉ nhận diện lỗi mạng dựa trên từ khóa trong `str(exc)` (như "timeout", "connection reset").
  2. Các ngoại lệ HTTPX thực tế như `httpx.ReadTimeout("")`, `httpx.ReadError("")` có chuỗi thông báo rỗng, hoặc `RemoteProtocolError("Server disconnected without sending a response.")` khi mô phỏng rớt kết nối sau commit, dẫn đến việc lọt xuống nhánh mặc định HTTP 500 và khẳng định sai "was rolled back".
  3. Khi xảy ra lỗi mạng hoặc mất phản hồi, giao dịch có thể đã commit thành công trên PostgreSQL, việc khẳng định rollback hoặc chưa thay đổi là sai thực tế và nguy hiểm cho tính toàn vẹn dữ liệu.
* **Quyết định:**
  1. **Nhận diện theo Kiểu Ngoại lệ:** Sử dụng `isinstance(exc, ...)` để phân loại trực tiếp các lớp ngoại lệ `httpx.TimeoutException`, `httpx.TransportError`, `httpx.NetworkError`, `httpcore.ProtocolError`, `RemoteProtocolError` và các lớp con (kể cả khi chuỗi thông báo rỗng).
  2. **Trạng thái Chưa Xác Định (HTTP 504):** Mọi lỗi mạng và rớt kết nối trả về HTTP 504 Gateway Timeout với thông điệp rõ ràng: trạng thái chưa xác định, giao dịch có thể đã hoàn tất, và hướng dẫn frontend/người dùng kiểm tra lại phiên trước khi thử lại (`Please verify session state before retrying`).
  3. **Chỉ Khẳng định Rollback khi có Bằng chứng CSDL (HTTP 500):** Chỉ trả về thông báo "Database atomic replacement failed and was rolled back" khi nhận được ngoại lệ xác nhận từ CSDL (`postgrest.exceptions.APIError`). Các lỗi không xác định khác trả về HTTP 500 yêu cầu kiểm tra phiên và tuyệt đối không khẳng định đã rollback.
  4. **Kiểm thử Toàn Diện:** Bổ sung unit tests sử dụng trực tiếp các đối tượng ngoại lệ HTTPX thật gồm `httpx.ReadTimeout("")`, `httpx.ReadError("")`, `httpx.RemoteProtocolError("Server disconnected without sending a response.")`, `httpcore.RemoteProtocolError`, `APIError` có bằng chứng DB, và unconfirmed errors không khẳng định rollback.

### DEC-BE1-005: Chuẩn Hóa Bóc Tách Phương Án Bullet List Trong Parser Markdown & Text (PR #15)
* **Mã quyết định:** DEC-BE1-005
* **Ngày quyết định:** 26/10/2026
* **Người đề xuất:** BE1 (`johannguyen015` / Nguyễn Bá Duy)
* **Bối cảnh:**
  1. Đề thi Markdown hoặc raw text từ giảng viên thường sử dụng danh sách gạch đầu dòng (`- A. ...`, `- B. ...`) hoặc dấu sao (`* A. ...`).
  2. Biểu thức chính quy `opt_pattern` trong `utils.py` trước đây chỉ nhận diện tiền tố phương án `[A-D][\.\)]`, khiến ký tự bullet đứng trước bị nuốt vào cuối thân câu hỏi (`stem`), đồng thời bullet của phương án kế tiếp bị dính vào đuôi nội dung phương án trước (ví dụ: `stem: 'Cho x = 1\n-'`, `options: {'A': '1\n-'}`).
  3. Tầng `markdown_parser.py` có khối fallback tìm bullet nhưng bị che khuất do `extract_options_from_text` vẫn nhận diện được 4 phương án dù bị dính ký tự bullet rác.
* **Quyết định:**
  1. **Nâng cấp `opt_pattern` tại nguồn `utils.py`:** Mở rộng pattern hỗ trợ `(?:[\-\*]\s*)?` trước nhãn phương án ở cả đoạn so khớp chính và lookahead kết thúc, bảo đảm điểm bắt đầu `first_opt_pos` bao gồm cả bullet của phương án A.
  2. **Làm sạch Thân câu và Phương án:** Cắt gọt triệt để ký tự bullet thừa, bảo đảm `stem` chỉ chứa nội dung câu hỏi và các giá trị trong `options` thuần khiết, không rò rỉ gạch đầu dòng hoặc dấu sao.
  3. **Bổ sung Unit Test Hồi quy:** Thêm test `test_markdown_parser_bullet_list_options` trong `test_parsers.py` kiểm chứng cho cả hai dạng bullet `-` và `*`.

### DEC-BE1-006: Khắc Phục Triệt Để Suy Luận Rollback CSDL & Ngoại Lệ Gateway (PR #15 / PR #16 Round 4)
* **Mã quyết định:** DEC-BE1-006
* **Ngày quyết định:** 26/10/2026
* **Người đề xuất:** BE1 (`johannguyen015` / Nguyễn Bá Duy)
* **Bối cảnh:**
  1. `is_database_rollback_evidence()` trước đây coi mọi instance của `postgrest.exceptions.APIError` hoặc exception có thuộc tính `code` là bằng chứng khẳng định PostgreSQL đã rollback transaction (`was rolled back`).
  2. Khi các reverse proxy / API Gateway trung gian (Cloudflare, Kong, Nginx) gặp sự cố, chúng trả về phản hồi HTML `502 Bad Gateway`, `503 Service Unavailable`, hoặc `504 Gateway Timeout`. PostgREST Python SDK khi nhận response HTML không parse được JSON sẽ đóng gói thành `APIError` với `code=502/504` và `message="JSON could not be generated"`.
  3. Lỗi gateway chỉ là sự cố lớp mạng chuyển tiếp; server CSDL phía sau có thể đã commit thành công transaction trước khi mất phản hồi. Việc khẳng định "was rolled back" là False Rollback Assertion nguy hiểm cho toàn vẹn dữ liệu.
* **Quyết định:**
  1. **Nhận diện chính xác SQLSTATE:** Chỉ coi là bằng chứng rollback từ CSDL khi `code` là mã PostgreSQL SQLSTATE hợp lệ gồm đúng 5 ký tự alnum (`^[0-9A-Z]{5}$`), đồng thời loại trừ triệt để các mã HTTP gateway (`500, 502, 503, 504`), loại trừ phản hồi không phải JSON (`message == "JSON could not be generated"`), và loại trừ nội dung HTML.
  2. **Thông điệp trung tính cho mọi trường hợp chưa xác định:** Mọi lỗi gateway, phản hồi không phải JSON, `APIError` có code không xác định, hoặc lỗi runtime chưa được chứng minh rollback đều trả về thông báo trung tính yêu cầu kiểm tra phiên (`"Database atomic replacement failed. Please verify session state before retrying."`) và tuyệt đối không khẳng định đã rollback hay dữ liệu chưa đổi.
  3. **Bảo toàn các ca timeout 504:** Giữ nguyên 100% hai hàm `is_network_timeout` và `is_network_transport`, không tự động gửi lại RPC mù quáng ở backend.
  4. **Kiểm thử mô phỏng Gateway chân thực:** Bổ sung unit tests trong `test_ingest.py` và `test_confirm_source.py` kiểm chứng các ca Gateway HTML 502, Gateway HTML 504, non-JSON proxy error, và unknown code.

### DEC-BE1-007: Bảo Toàn Ranh Giới Câu Hỏi Bảng Nhiều Cột và Nhận Diện Bảng Đáp Án Ô Riêng Biệt (PR #15 Round 5)
* **Mã quyết định:** DEC-BE1-007
* **Ngày quyết định:** 27/10/2026
* **Người đề xuất:** BE1 (`johannguyen015` / Nguyễn Bá Duy)
* **Bối cảnh:**
  1. Khi đề thi DOCX sử dụng bảng nhiều cột để bố cục câu hỏi (ví dụ 1 hàng 2 ô, mỗi ô là một câu hỏi trọn vẹn), parser trước đây ghép các ô trên cùng hàng thành chuỗi duy nhất bằng `"  ".join()`. Việc này làm gộp các câu hỏi vào nhau, khiến câu đứng trước nuốt nhầm các phương án A, B, C, D của câu đứng sau và làm mất câu đứng sau trong khi API vẫn trả về 200.
  2. Bảng đáp án trong tệp DOCX thường được tách riêng biệt giữa ô số thứ tự và ô phương án chọn (ví dụ: ô 1 là "1", ô 2 là "A", ô 3 là "2", ô 4 là "B", hoặc bảng lưới 2 hàng). Khi ghép nối theo hàng, văn bản trở thành "1 A 2 B", không khớp với regex `KEY_PAIR_PATTERN` vốn yêu cầu dấu phân tách (như "1.A", "1: A"), dẫn đến lỗi từ chối sai 422 `MISSING_ANSWER`.
* **Quyết định:**
  1. **Bảo toàn ranh giới câu hỏi trong bảng nội dung:** Duyệt bảng câu hỏi theo từng ô riêng biệt (`cell-by-cell`) theo đúng thứ tự tài liệu thay vì gộp các ô trong hàng. Mọi đoạn văn và dòng ngắt (`\n`) trong từng ô được giữ nguyên thứ tự, bảo toàn tuyệt đối số lượng câu hỏi, thân câu và 4 phương án độc lập. Nếu bố cục ô bị sai lệch hoặc thiếu phương án, hệ thống từ chối ngay với HTTP 422 `INVALID_FORMAT`.
  2. **Chuẩn hóa nhận diện bảng đáp án dạng bảng ô riêng biệt:** Bổ sung hàm `try_parse_table_as_answer_key(tbl)` nhận diện tự động các kiểu bảng đáp án DOCX:
     - Dạng các cặp ô xen kẽ trong hàng (`1 | A | 2 | B` hoặc `Câu 1 | A`).
     - Dạng lưới 2 hàng (`Hàng 0: 1 2 3`, `Hàng 1: A B C`) có hoặc không có ô tiêu đề.
     - Dạng ô chứa sẵn cặp khóa (`1.A | 2.B`).
     - Bảng có tiêu đề "BẢNG ĐÁP ÁN" / "ĐÁP ÁN".
     Chuẩn hóa các cặp này thành chuỗi đáp án chuẩn `BẢNG ĐÁP ÁN: 1.A  2.B ...` ở cuối tài liệu để `parse_separate_answer_key` bóc tách đồng bộ và cô lập hoàn toàn khỏi thân câu hỏi.
  3. **Kiểm thử Toàn Diện:** Bổ sung 4 unit tests trong `test_parsers.py` và 2 API integration tests trong `test_ingest.py`, kiểm chứng chính xác số câu, thân câu, phương án và quy tắc Zero Cloud Mutation. Toàn bộ 270 backend tests đều đạt 100%.

### ADR-003: Atomic Exam Confirmation và Blueprint Concurrency Protection (TASK-205)
* **Mã quyết định:** ADR-003 / DEC-BE1-004
* **Ngày quyết định:** 25/10/2026
* **Người đề xuất:** BE1 (`johannguyen015` / Nguyễn Bá Duy)
* **Bối cảnh:**
  1. Trong quy trình xác nhận đề thi nguồn (Stage 1 Confirmation / TASK-205), việc cập nhật `confirmed_at` trên bảng `question_blueprints` và chuyển `status = 'blueprinted'` trên `exam_sessions` qua 2 lệnh client-side riêng rẽ có nguy cơ gây lỗi trạng thái dở dang (partial lock) hoặc báo thành công giả `HTTP 200` khi bản ghi session bị xóa / đổi trạng thái song song.
  2. Bảng `question_blueprints` thiếu ràng buộc `UNIQUE (source_question_id)`, dẫn tới nguy cơ tác vụ nền (TASK-203) và thao tác xác nhận đồng thời tạo ra các bản ghi blueprint trùng lặp cho cùng một câu hỏi nguồn.
  3. Cơ chế trích xuất fallback biến số ±5 trong `blueprint_service.py` cần được định danh rõ ràng để phân biệt với Blueprint toán học do AI sinh ra ở TASK-203.
* **Quyết định:**
  1. **Ràng buộc Toàn vẹn 1-to-1:** Thêm `CONSTRAINT uq_question_blueprints_source_question UNIQUE (source_question_id)` trên bảng `question_blueprints` và sử dụng `upsert(..., ignore_duplicates=True)` khi sinh blueprint dự phòng.
  2. **Chốt Nguồn Nguyên Tử qua Stored Procedure:** Triển khai hàm PostgreSQL RPC `confirm_exam_source(p_session_id, p_expected_question_count)` thực hiện:
     - Khóa dòng phiên (`FOR UPDATE`).
     - Kiểm tra xác thực và quyền sở hữu (bảo mật SEC-04).
     - Kiểm tra điều kiện trạng thái `status = 'draft'` và đối chiếu số lượng câu hỏi thực tế.
     - Đồng thời khóa `confirmed_at = now()` trên các blueprints và chuyển session sang `'blueprinted'` trong 1 ACID transaction duy nhất.
  3. **Kiểm tra Kết quả Ghi Thực Tế:** Loại bỏ hoàn toàn fallback cập nhật rời; chỉ chốt bằng transaction/RPC. Nếu RPC gặp timeout mạng, trả về HTTP 504 Gateway Timeout không cam kết trạng thái chưa đổi.
  4. **Phân Định Rõ Ràng Hợp Đồng Blueprint:** Đánh dấu rõ cờ `is_fallback: true` và `extraction_source: "FALLBACK_DETERMINISTIC"` cho các blueprint dự phòng từ `extract_default_blueprint` để Stage 2 phân biệt với Blueprint chính thức của AI pipeline (TASK-203).
* **Hệ quả / Tác động:**
  1. Loại bỏ hoàn toàn nguy cơ race condition, nhân bản blueprint và báo thành công sai.
  2. Dữ liệu đề thi và blueprint luôn đồng bộ 100% trong CSDL.
  3. Đáp ứng toàn diện các tiêu chí đánh giá khắt khe trong Code Review từ Lead Reviewer.

### DEC-BE1-008: Phân Loại Ngoại Lệ Mạng Phân Tán và Chuẩn Hóa Kiểm Quyền Migration 003 (TASK-205 Round 3)
* **Mã quyết định:** DEC-BE1-008
* **Ngày quyết định:** 26/10/2026
* **Người đề xuất:** BE1 (`johannguyen015` / Nguyễn Bá Duy)
* **Bối cảnh:**
  1. Trong endpoint `confirm-source` (`sessions.py`), việc dùng chuỗi ký tự `"timeout" in err_lower` để bắt ngoại lệ mạng không phát hiện được các lỗi mạng phân tán với thông báo rỗng (`httpx.ReadTimeout("")`, `httpx.ReadError("")`, `RemoteProtocolError`). Khi đó, request rơi vào khối HTTP 500 với thông điệp sai lệch *"was rolled back"*, dù giao dịch có thể đã commit thành công trên PostgreSQL.
  2. Script kiểm quyền CSDL `verify_migration_003_permissions.sql` chưa khởi tạo dữ liệu người dùng mẫu trong `auth.users` và `public.users`, gây lỗi khóa ngoại `exam_sessions_user_id_fkey` khi kiểm thử trên database trắng.
  3. Kịch bản kiểm thử quyền `anon` trong `verify_migration_003_permissions.sql` chạy trực tiếp dưới kết nối superuser `postgres`, khiến RPC tin cậy `session_user` và bỏ qua kiểm tra quyền, không xác thực được cơ chế cấm `EXECUTE` (SQLSTATE 42501).
* **Quyết định:**
  1. **Phân loại ngoại lệ phân tán theo kiểu `isinstance`:** Xây dựng các helper `is_network_timeout`, `is_network_transport`, `is_database_rollback_evidence` kiểm tra cây ngoại lệ `__cause__`/`__context__`. Trả về HTTP 504 Gateway Timeout khi trạng thái commit chưa rõ ràng; chỉ trả về HTTP 500 khẳng định hoàn tác khi có bằng chứng từ `postgrest.exceptions.APIError`.
  2. **Chuẩn hóa script kiểm quyền migration 003:**
     - Thêm preflight tạo mock users trong `auth.users` và `public.users`.
     - Giả lập caller PostgREST qua `SET SESSION AUTHORIZATION authenticator; SET ROLE anon / authenticated / service_role;`.
     - Xác thực role `anon` bị từ chối `EXECUTE` ở tầng PostgreSQL Engine (SQLSTATE 42501 / Least Privilege SEC-04).
     - Thêm Scenario 11 kiểm chứng trực tiếp Quản trị viên CSDL (`session_user IN ('postgres', 'supabase_admin')`) thực thi bảo trì thành công không cần JWT claims.
     - Đóng gói toàn bộ script trong transaction kết thúc bằng `ROLLBACK;`.
  3. **Kiểm thử tự động:** Bổ sung failure mode unit tests với instance ngoại lệ thật trong `test_confirm_source.py`.

### DEC-BE1-009: Loại Trừ PostgreSQL SQLSTATE Class 08 Khỏi Bằng Chứng Rollback CSDL (TASK-202 / TASK-205 Round 5)
* **Mã quyết định:** DEC-BE1-009
* **Ngày quyết định:** 26/10/2026
* **Người đề xuất:** BE1 (`johannguyen015` / Nguyễn Bá Duy)
* **Bối cảnh:**
  1. Regex `^[0-9A-Z]{5}$` chỉ kiểm tra hình thức độ dài 5 ký tự của mã SQLSTATE, chưa phân biệt ngữ nghĩa nghiệp vụ của các nhóm lỗi trong PostgreSQL.
  2. Khi PostgREST SDK nhận mã lỗi kết nối thuộc SQLSTATE Class 08 (như `08007` - *transaction resolution unknown* hoặc `08006` - *connection failure*), hàm `is_database_rollback_evidence()` vẫn trả về `True`.
  3. Khi gặp lỗi kết nối `08007` / `08006`, máy chủ CSDL có thể đã commit thành công giao dịch trước khi kết nối bị ngắt. Việc khẳng định *"was rolled back"* là sai thực tế.
* **Quyết định:**
  1. **Loại trừ Class 08 và 40003:** Bổ sung `POSTGRES_NON_ROLLBACK_SQLSTATE_PREFIXES = ("08",)` và `POSTGRES_NON_ROLLBACK_SQLSTATES = {"40003"}` vào `ingestion_service.py`. Mọi mã lỗi bắt đầu bằng `08` hoặc `40003` đều bị loại khỏi bằng chứng rollback CSDL.
  2. **Thông báo Trung tính Cho Trạng thái Chưa Xác Định:** Khi gặp lỗi kết nối Class 08, service trả về HTTP 500 trung tính yêu cầu kiểm tra lại phiên (`"Database atomic replacement/confirmation failed. Please verify session state before retrying."`), tuyệt đối không khẳng định đã rollback.
  3. **Bảo toàn Khẳng định Rollback cho Lỗi Dữ liệu Xác định:** Các mã lỗi ràng buộc toàn vẹn thực tế (`23505`, `23503`), lỗi PL/pgSQL (`P0001`) vẫn được khẳng định rollback chính xác.
  4. **Kiểm thử Hồi quy Toàn diện:** Bổ sung các unit tests cho mã `08007`, `08006` và `23505` trên cả 2 endpoint Ingestion và Confirm Source.

### ADR-004: Tinh Giản Toàn Diện Stage 1 & Stage 2 Sang Kiến Trúc Black-Box, Silent Security Audit, và Chốt Nguồn Nguyên Tử Đơn Điểm
* **Mã quyết định:** ADR-004 / DEC-ALL-001
* **Ngày quyết định:** 27/10/2026
* **Người đề xuất:** Toàn đội kỹ thuật (Lead Bá Duy, Frontend Philip, AI & Math Validator)
* **Bối cảnh:**
  1. **Quá tải giao diện & Phức tạp hóa luồng người dùng ở Stage 1:** Thiết kế ban đầu yêu cầu xây dựng trình chỉnh sửa câu nguồn (`PUT /api/source-questions/{id}`), trình sửa tham số Blueprint (`PATCH /api/blueprints/{id}`), và hộp kiểm cam kết an ninh người dùng. Tuy nhiên, qua khảo sát sư phạm, giảng viên chỉ có nhu cầu xem trước đề nguồn để kiểm tra bóc tách đúng hay sai, không có nhu cầu can thiệp sâu vào cấu trúc toán học của Blueprint. Việc cho phép sửa tay trực tiếp dễ gây rủi ro phá vỡ tính giải được của đề thi hoặc tiêm nhiễm mã độc (XSS/SQLi).
  2. **Trải nghiệm người dùng bị ngắt quãng bởi cảnh báo an ninh:** Việc hiển thị huy hiệu đỏ cảnh báo prompt injection và bắt buộc giảng viên tick vào checkbox xác nhận an ninh gây hoang mang, vì người dùng không có chuyên môn bảo mật và không thể xử lý các vấn đề này.
  3. **Rời rạc hóa API chuyển trạng thái:** Các endpoint `/extract-all`, `/confirm`, `/confirm-all` riêng rẽ dễ gây race condition và trạng thái dở dang nếu gọi không đúng thứ tự.
  4. **Cấu hình Stage 2 quá phức tạp:** Việc bắt giảng viên chọn các hộp kiểm chế độ biến thể (`variation_modes`) dễ gây xung đột (Config Conflict) với các câu hỏi lý thuyết không có tham số số học.
* **Quyết định:**
  1. **Stage 1 Read-Only & Black-Box Blueprint Engine:**
     - Chuyển giao diện Stage 1 sang chế độ thẩm định thuần túy (Read-only Previewer bằng KaTeX). Bãi bỏ hoàn toàn các API sửa tay `PUT /api/source-questions/{id}` và `PATCH /api/blueprints/{id}`.
     - Toàn bộ cơ chế bóc tách Blueprint vận hành ngầm tự động (Black-Box AI Pipeline ở TASK-203), không phơi bày endpoint thủ công `/extract-all`.
  2. **Ghi vết an ninh âm thầm (Silent Security Audit Logging - SEC-02):**
     - Khi hệ thống phát hiện chuỗi khả nghi (prompt injection), backend ghi log âm thầm vào bảng `public.security_events` phục vụ kiểm toán nội bộ của quản trị viên.
     - **Tuyệt đối KHÔNG hiển thị cảnh báo an ninh hay bắt người dùng tick cam kết an ninh trên giao diện.** Giao diện chỉ hiển thị các cảnh báo nghiệp vụ: thiếu đáp án (`has_missing_answer`), công thức chưa đọc được (`has_unparsed_omml`).
  3. **Chốt đề nguồn nguyên tử đơn điểm (Single Atomic Confirm-source Endpoint):**
     - Gom toàn bộ quy trình chốt đề vào 1 endpoint duy nhất: `POST /api/sessions/{session_id}/confirm-source`.
     - Thực thi thông qua PostgreSQL Stored Procedure `confirm_exam_source` khóa dòng `FOR UPDATE`, kiểm tra 100% câu hỏi có blueprint, và chuyển `exam_sessions.status = 'blueprinted'` trong 1 ACID transaction.
  4. **Stage 2 Black-box Variation:**
     - Loại bỏ các hộp kiểm chọn `variation_modes` từ Frontend. Backend và AI tự động quyết định chiến lược biến thể đẳng cấu tối ưu cho từng câu hỏi (thay số, đổi ngữ cảnh, hoặc giữ nguyên nguyên văn nếu là câu lý thuyết).
     - Giảng viên chỉ cần chọn số lượng mã đề $N \in \{1, 2, 3, 4\}$ (mặc định $N=4$) và tùy chọn xáo trộn (`shuffle_questions`, `shuffle_options`).
  5. **Thẩm định Stage 3 thuần túy:**
     - Bảng cảnh báo Warning Badge chỉ hiển thị lỗi thẩm định toán học/sư phạm (SymPy không giải được, vi phạm nghiệm). Tuyệt đối không hiển thị cảnh báo hệ thống hoặc kỹ thuật.
* **Hệ quả / Tác động:**
  - Giảm thiểu triệt để số lượng endpoint và form UI cần phát triển/bảo trì, tiết kiệm ít nhất 4 ngày công cho FE và BE.
  - Giao diện đạt chuẩn Zero-Friction: Giảng viên chỉ cần nạp đề $\rightarrow$ xem trước KaTeX $\rightarrow$ bấm 1 nút "Xác nhận đề gốc và tiếp tục" để chuyển sang sinh đề.
  - Bảo đảm an toàn tuyệt đối cho CSDL và hệ thống.

<a id="dec-be1-010"></a>

### DEC-BE1-010: Khắc Phục Triệt Để Fail-Closed Permit RPC, Strict Operation Binding, và Đồng Bộ Contract TASK-302 (TASK-301 F07 v3.0)
* **Mã quyết định:** DEC-BE1-010
* **Ngày quyết định:** 02/11/2026
* **Người đề xuất:** BE1 (`johannguyen015` / Nguyễn Bá Duy)
* **Bối cảnh:**
  1. Review finding F07 (P1, Changes requested) từ Đạt (@Thanhdat3010) trên PR #28 chỉ ra 3 lỗ hổng bảo mật và toàn vẹn:
     - Wrapper RPC `acquire_attempt` bắt generic `Exception` và tự động fallback sang bảng CAS khi RPC không tồn tại (PGRST202) hoặc lỗi quyền/mạng, dẫn đến fail-open cấp permit và tăng counter sai trái tại production.
     - Migration 008 có điều kiện `OR (q.status = 'regenerating' AND q.is_current)` cho phép `operation_id` ngẫu nhiên chiếm đoạt câu hỏi đang tái sinh của phiên khác; thiếu kiểm tra hạn lease 180s và khóa phiên.
     - Operation identity chưa bền vững và chưa đồng bộ chặt chẽ với schema foundation của TASK-302 (PR #36).
* **Quyết định:**
  1. **Fail-Closed Production Policy:** Loại bỏ hoàn toàn fallback ngầm trong production (`allow_table_fallback=False`). Mọi lỗi RPC (PGRST202, lỗi quyền, ngắt kết nối mạng, malformed payload) đều ghi log ERROR đầy đủ context và raise `ReviewAcquireUnavailableError` (HTTP 503 `ERR_AI_GATEWAY_PERMIT_FAILURE`), triệt tiêu rủi ro rò rỉ quota. Nhánh table CAS chỉ được kích hoạt tường minh trong môi trường test (`allow_table_fallback=True`).
  2. **Strict Operation Binding & Guard trong Stored Procedure (Migration 008):**
     - Bỏ hoàn toàn nhánh OR nguy hiểm; bắt buộc `q.regeneration_id = p_operation_id AND q.is_current = TRUE`.
     - Bổ sung các guard nghiêm ngặt: kiểm tra lease hết hạn sau 180s (`OPERATION_EXPIRED`), kiểm tra trạng thái câu hỏi (`OPERATION_INACTIVE`), chặn phiên đã khóa (`SESSION_LOCKED` cho `approved`/`exported`), chặn phiên đang bận sinh (`SESSION_BUSY` cho `generating`).
     - Trả về mã lỗi từ chối rõ ràng trong payload JSONB (`rejection_reason`), không ném unhandled exception làm crash worker.
  3. **Đồng Bộ Hoàn Toàn Schema và Contract TASK-302:**
     - Ghi nhận `regeneration_id` vào `version_questions` trong TX1 (`reserve_max_quota_and_start_regenerating`) và dọn dẹp khi rollback (`emergency_rollback_tx`).
     - Đồng bộ hóa toàn bộ các cột bổ sung của Migration 006 (`regeneration_id`, `display_no`, `display_correct_key`, `canonical_question_no`, `session_id`, `user_id`, `api_calls_used`, `ck_review_logs_actor_required`) vào `backend/scripts/schema.sql`.
* **Phạm vi ảnh hưởng:** `backend/app/models/schemas.py`, `backend/app/services/review/repository.py`, `backend/app/services/review/service.py`, `backend/migrations/008_stage3_review_acquire_attempt_rpc.sql`, `backend/scripts/schema.sql`, `backend/tests/services/test_review_lifecycle.py`, `docs/tasks/TASK-301.md`.
* **Kiểm chứng:** 58/58 unit/lifecycle tests pass, Ruff check pass, Mypy pass (67 files).

<a id="dec-be1-011"></a>

### DEC-BE1-011: Đồng Bộ Toàn Diện Review Lifecycle Caller Với Hợp Đồng RPC CSDL Của Hùng (TASK-302 / Migration 006)
* **Mã quyết định:** DEC-BE1-011
* **Ngày quyết định:** 02/11/2026
* **Người đề xuất:** BE1 (`johannguyen015` / Nguyễn Bá Duy)
* **Bối cảnh:**
  1. Hùng (TASK-302, PR #36) đã hoàn tất và bàn giao nền tảng CSDL Stage 3 tại Migration `006_stage3_review_and_shuffle.sql` kèm 45/45 test cases pass trên container PostgreSQL 15 thật và tài liệu hợp đồng `docs/api/review-rpc-contract.md`.
  2. Để tránh dẫm chân lên phạm vi công việc của Hùng (không tạo 2 migration cạnh tranh, không sửa đè schema CSDL), Duy (TASK-301) xóa bỏ hoàn toàn migration 008 tự tạo và file test real-db trùng lặp.
  3. Thay vào đó, Duy tập trung làm đúng vai trò Caller: Tái cấu trúc `ReviewRepository` thành Thin Wrapper Client ăn khớp 100% với 8 RPCs chuẩn của Hùng.
* **Quyết định:**
  1. **Xóa bỏ triệt để triển khai CSDL cạnh tranh:**
     - Xóa `backend/migrations/008_stage3_review_acquire_attempt_rpc.sql` và `backend/tests/migrations/test_stage3_lifecycle_real_db.py`.
     - Hoàn nguyên `backend/scripts/schema.sql` khớp hoàn toàn với bản chuẩn của Hùng.
     - Xác nhận: Migration 008 chưa từng chạy lên Supabase Cloud dùng chung.
  2. **Ghép nối Caller `ReviewRepository` với 8 RPCs của Migration 006:**
     - Tách biệt 2 Client: `self.db` (Owner JWT client) cho các RPC Owner (`reserve`, `accept`, `revert`, `get_progress`), và `self.worker_db` (Worker `service_role` client) cho các RPC Worker (`acquire_attempt`, `complete_regeneration`, `fail_regeneration`, `recover_regeneration`).
     - Chuẩn hóa tham số gọi RPC theo đúng `review-rpc-contract.md`:
       - `review_complete_regeneration(p_operation_id, p_candidate)`: Bỏ `p_user_id` và `p_actual_calls` (CSDL tự suy từ ledger và operation context).
       - `review_fail_regeneration(p_operation_id, p_error_code)`: Bỏ `p_user_id` và `p_actual_calls`.
       - `review_accept_question(p_session_id, p_question_id, p_action_id)` và `review_revert_question`: Dùng `p_action_id` (CSDL tự lấy actor từ `auth.uid()`).
     - Chuẩn hóa payload `AttemptPermit` đúng 6 trường: `operation_id, attempt_id, dispatch_permitted, calls_used, remaining_calls, replayed`.
  3. **Ánh xạ ngoại lệ tập trung (`_map_rpc_exception`):**
     - Bắt các mã domain exception sanitized do CSDL ném ra (`REVIEW_NOT_FOUND` $
ightarrow$ 404, `REVIEW_BUSY` $
ightarrow$ 409, `REVIEW_STALE` $
ightarrow$ 409, `REVIEW_LOCKED` $
ightarrow$ 423, `REVIEW_QUOTA_EXHAUSTED` $
ightarrow$ 429, `REVIEW_IDEMPOTENCY_CONFLICT` $
ightarrow$ 409) và chuyển thành `ReviewDomainException`.
* **Phạm vi ảnh hưởng:** `backend/app/services/review/repository.py`, `backend/tests/services/test_review_lifecycle.py`, `docs/tasks/TASK-301.md`.
* **Kiểm chứng:** 58/58 Stage 3 review tests pass (52 lifecycle + 6 API), ruff check clean.


### TASK-301 follow-up to DEC-BE1-013: uncertain reservation response

04/11/2026 — caller draft: bounded reservation reconciliation reuses the original
IDs. Active replay never authorizes AI or a failure write; unresolved responses
return sanitized503 with same-key retry guidance. Seven added regression cases;
five caller modules148 passed, Ruff and mypy69 source files passed. These are
offline RPC-boundary tests, not DB/HTTP/concurrency proof. Proposed P1–P4/R1,
producer/persistence, progress IDs, integration/conflict and review gates remain.


# DEC-DAT-W3-304: Adapter sinh lại từng câu cho review API

- Ngày/người: 29/10/2026 — Đạt; triển khai theo phản hồi Duy trên PR #26.
- Quyết định: không text giáo viên; đầu vào snapshot in-memory + canonical Blueprint/hash xác nhận, dùng lại GenerationService. Pydantic result có report trung thực và api_calls_count; mock chỉ inject tường minh.
- Phạm vi: models/targeted.py, generation/targeted_service.py, giới hạn 2 math retries trong trần 4 attempts ở đường targeted. Không đổi DB/endpoints hoặc sửa nhánh Duy.
- Tích hợp: [handoff](ai-w3-targeted-regeneration.md). Reservation 3 calls và snapshot mapper trong PR #28 còn cần owner đồng bộ; chưa coi E2E hoàn tất.

## DEC-BE1-014: TASK-301 nhận producer confirmed artifacts và tích hợp adapter

- 04/11/2026 — Duy chỉ đạo đưa producer confirmed source/canonical Blueprint vào
  TASK-301. Owner update: PR36 comment6621050876. Storage/frozen envelope/R1 còn
  phối hợp authority TASK-302; chưa nhận persistence đã triển khai/được chấp nhận.
- Tích hợp adapter #26 pin a8f61d5 vào nhánh301; không sửa nhánh Đạt. Giữ cả ADR
  TASK-304 và caller khi giải changelog; không đưa lại các bản ADR trùng lịch sử.
- Repository dùng AttemptPermit thật từ adapter. Hai ca caller→TargetedRegenerator
  dùng generation/RPC fixtures kiểm input frozen, permit và denial settlement.
- Producer preparation dùng existing per-question fingerprint, exact source và
  revision mới; validate canonical0.4.0 cùng source/revision/hash trước publication.
  Prepared payload không phải bằng chứng DB đã confirm; chưa nối write RPC/job/API.
- Local166 tests caller/producer pass; Ruff pass, mypy83 source files pass.
  CI/final-head/DB acceptance vẫn phải kiểm; không deploy, Approve hoặc merge PR.


## DEC-TV7-005: Nền schema Stage 3 tương thích dữ liệu cũ (TASK-302)

- Ngày: 31/10/2026; người đề xuất/triển khai: Hùng (`benalexx007`).
- Trạng thái: nền schema để bàn giao/review trong Draft PR; không phải toàn bộ TASK-302 đã hoàn tất.
- Bối cảnh: schema dev đã có canonical nhưng thiếu cột audit của TASK-301; `answer_keys` dùng tên cũ. Migration `CREATE TABLE IF NOT EXISTS` không nâng cấp bảng đã tồn tại.
- Thực hiện: migration 006 có transaction; backfill session audit và ánh xạ answer key khi suy ra duy nhất, giữ các cột cũ đồng bộ với `display_*`, chặn UPDATE canonical của cùng candidate. Dữ liệu thiếu/mâu thuẫn phải rollback, không tự xóa hay chọn giá trị.
- Ngoại lệ actor được người phụ trách chốt 31/10/2026: giữ NULL cho lịch sử chưa biết, không suy ra actor từ owner. Dùng CHECK NOT VALID để giữ dữ liệu cũ nhưng chặn INSERT/UPDATE thiếu actor; fresh schema dùng CHECK bình thường. Không tự VALIDATE/SET NOT NULL khi lịch sử chưa có backfill đã xác minh. Đây là ngoại lệ đối với W3 NOT NULL toàn bộ dữ liệu, chưa phải đồng nghiệp đã xác nhận đọc hoặc PR đã approve.
- Tại mốc nền 31/10: interface RPC, quota/concurrency, revert và readiness còn chờ; các xác nhận/triển khai sau đó ghi ở DEC-TV7-006. Không dùng schema tests để nhận đã có transaction lifecycle an toàn.
- Phạm vi ảnh hưởng: schema/migration và tests PostgreSQL; không sửa nhánh TASK-301, frontend, cloud hoặc description PR/issue.
- Plan và kết quả kiểm: [TASK-302](tasks/TASK-302.md). [Contract RPC](api/review-rpc-contract.md) giữ interface hiện tại; ledger/RPC được bổ sung sau mốc nền theo DEC-TV7-006.

## DEC-TV7-006: Ledger và RPC review nguyên tử (TASK-302)

- Ngày: 01/11/2026; triển khai: Hùng (`benalexx007`), theo xác nhận policy/boundary của Duy và callback của Đạt trên [PR #36](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/36).
- Trạng thái: đã code để bàn giao kiểm/tích hợp; chưa deploy, approve hoặc nghiệm thu toàn luồng.
- Bối cảnh: upfront reservation/local dictionaries không bảo vệ permit sau restart/đa worker; acknowledged count không biết chắc số grant đã commit khi mất response.
- Thực hiện: mở rộng migration 006 của cùng PR bằng private operation/attempt/action receipts và tám RPC; khóa session trước mutation; reserve không charge, grant charge từng lượt dưới trần 30/session và 4/operation; replay không cấp quyền dispatch lần nữa. Complete gộp candidate/audit/invalidation; fail/recover quyết toán theo ledger, giữ uncertain charge và prior candidate; canonical của candidate mới độc lập.
- Policy đã xác nhận: JWT-owner cho user actions, service-role worker với actor từ reservation; Model A; binary reject; revert candidate đầu; readiness theo đủ source/version slots; invalidation toàn phiên khi replacement. [Contract](api/review-rpc-contract.md) dẫn từng comment quyết định và mô tả lost-response reconciliation.
- Cập nhật 02/11: [Tâm đã xác nhận canonical/display và invalidation](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/36#issuecomment-6555305930); [Duy xác nhận actor/thứ tự](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/36#issuecomment-6567937686). Owner quyết định giữ tên 006 hiện có, thứ tự 004/005 → 006 → 007, yêu cầu Duy bỏ implementation ledger/acquire trùng trong 008; [comment phối hợp](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/36#issuecomment-6568374582). Nếu 008 đã được áp dụng thì cần báo trạng thái trước khi chuyển đổi, không reset quota/receipts. 006 có guard dừng an toàn trước ledger không tương thích.
- Giới hạn: snapshot DB legacy chưa là canonical blueprint/hash đã confirm của TASK-304; Duy/Đạt cần xác nhận mapper/storage, không tự bịa hash hay thêm source columns. TASK-301 đã có acquire wrapper nhưng còn direct lifecycle writes/parser; SQL 007 TASK-305 đã khóa session nhưng còn readiness/config compatibility. Caller/shuffle/Supabase/AI E2E chưa kiểm.
- Phạm vi: SQL/schema, PostgreSQL tests và docs TASK-302; không sửa nhánh tác giả khác hoặc description PR/issue đã có. Không đánh dấu finding #28 verified thay reviewer; PR giữ Draft đến khi đủ bàn giao/tích hợp.
- Cập nhật local 03/11: bổ sung worker-only `review_recover_session(UUID)` để discovery + recovery theo session dưới cùng khóa DB, không mở SELECT ledger. Có chín RPC; recovery theo operation ID vẫn giữ nguyên. Kiểm thêm restart, cạnh tranh recovery/completion, rollback, quota và chuỗi 004/005 (`31ed3bc`) → 006 → 007 (`d7a3d3f`) trên fresh/upgrade. Duy đã xác nhận 008 chưa chạy Cloud và đã bỏ. Theo chỉ đạo mới, chỉ hoàn thiện/kiểm local; giao tiếp và commit/push để sau. Không mở rộng source storage hoặc nhận canonical blueprint/hash đã đầy đủ.

## DEC-TV7-007: Nguồn DB duy nhất cho review RPC và confirmed artifacts (TASK-302)

- Ngày/người: 06/11/2026, Hùng (`benalexx007`); chế độ author, workflow v0.1 proposed.
- Bối cảnh: migration 006 đã vào `dev` qua #28 (`f6b3c73`), lấy từ head `d94f138` của #36 (SQL giống hệt, cùng blob). Sổ này mới ghi DEC-TV7-005/006 và phần persistence của TASK-301, chưa ghi các quy tắc bên dưới.
- Quyết định: 006 là nguồn DB duy nhất cho ledger/RPC review, lưu source/Blueprint canonical, receipt lookup và producer lease; không giữ 006/008 cạnh tranh. Reserve đóng băng `confirmed_artifacts_v1` (revision nguồn/Blueprint, candidate hiện tại và peer); acquire/complete kiểm lại revision và candidate hiện tại, không kiểm peer, nên Accept/Revert ở slot khác không làm hỏng operation đang chạy. Readiness tính trên toàn bộ source đã xác nhận, không cần dòng Blueprint legacy; review chỉ-legacy vẫn dùng đường cũ nhưng không dispatch regeneration. Không viết lại receipt, lịch sử hay khoản đã tính quota.
- Bằng chứng: Duy Approve `d94f138` ngày 04/11. Ngày 06/11 chạy lại trên PostgreSQL 15 (Python 3.11 Windows): schema, RPC review, review artifacts và chuỗi 004/005 → 006 → 007 ghim, 83 test OK, không skip. Chưa chạy lại: test producer/consumer TASK-301, toàn bộ backend, và 006 trên chuỗi migration 008–016 hiện tại của `dev`. Không kiểm Supabase/JWT thật hay Gemini thật.
- Phạm vi ảnh hưởng: chỉ tài liệu trong PR này; contract chuẩn nằm ở [review-rpc-contract.md](api/review-rpc-contract.md), plan ở [TASK-302](tasks/TASK-302.md).

## DEC-BE1-015: TASK-301 producer persistence và dependency AI đúng Settings

- 04/11/2026 — Duy/TASK-301, theo scope producer đã giao. Tích hợp baseline #36
  a2d2fc3 vào nhánh301; không sửa nhánh Hùng, deploy hoặc tự nhận owner accepted.
- Cùng migration006 thêm private source/Blueprint revision storage và current
  heads; worker-only confirm_source_artifacts/publish_canonical_blueprint, owner/
  worker read-only get_source_artifacts. Exact source compare,003 transition/audit
  và revision commit nguyên tử; publication compare current revision sau AI.
- Giữ history khi source bị xóa/sửa, chỉ cascade theo xóa session; replay không
  khôi phục pointer cũ. Producer Python dùng BlueprintService, typed receipt và
  same-publication retry; chưa nối existing HTTP confirm-source/background flow.
- Progress cùng snapshot có IDs chưa approved. Reject dependency nay dùng đúng
  Settings.get_gemini_api_keys(); bốn configuration regressions đạt.
- Đã kiểm baseline PostgreSQL57 pass, producer12 pass trước bổ sung history/list
  cases; đang kiểm full expanded suite. Caller/preparation/config170 pass,
  Ruff/mypy84 files pass. Kết quả cuối/head và CI ghi trên PR; không lấy kết quả
  cũ hoặc tests skipped để nhận schema/deployment/E2E đã hoàn tất.
- Authority: docs/api/review-rpc-contract.md. Storage implementation là đề xuất
  cụ thể trên301 để owner đối chiếu; P1–P4/R1 acceptance, frozen mapping và public
  endpoint integration vẫn là gate còn mở.

### Verification follow-up for DEC-BE1-015

Full expanded PostgreSQL71 cases passed, including14 producer cases and pinned
004/005→006→007 chain. Added two producer replay races with independent connections;
targeted16-case result is recorded on PR. Local170 caller/preparation/config tests,
Ruff and mypy84 files pass; full backend/Blueprint1007 collect, not execution.
Public confirm-source/background and frozen-v1 RPC wiring remain in progress.

## DEC-BE1-016: F11 reconcile receipt trước adapter

- Duy/TASK-301: thêm owner-only review_lookup_regeneration(UUID,UUID,UUID), chỉ đọc
  receipt với shared lock, ownership/resource binding. Không reserve/recovery/audit
  hoặc charge. Worker không được EXECUTE lookup của owner.
- Caller xử lý completed/active/failed/recovered replay trước adapter guard;
  fresh key thiếu adapter chỉ lookup rồi503, không tạo operation. Failure outcome
  reconciliation cũng dùng lookup thay reserve. Không thay validator F10.
- Đã kiểm125 tests caller liên quan, ba PostgreSQL lookup cases, Ruff/mypy84 files.
  HTTP regression thêm adapter unavailable khi completed replay, chờ CI thực thi.
- Chưa nhận C03/bootstrap/background/frozen-v1 hoặc toàn TASK-301 đã hoàn thành;
  authority và kế hoạch đã cập nhật thứ tự theo chỉ đạo của Duy.

## DEC-BE1-017: Bootstrap nguồn không phụ thuộc legacy Blueprint

- Duy/TASK-301: worker confirm_source_artifacts không gọi003 và không yêu cầu/
  tạo legacy Blueprint. Source revision, status blueprinted và silent security
  audit commit cùng transaction; canonical_status pending/total_blueprints0.
- Python confirmation DTO không coi legacy blueprint count là canonical ready;
  review readiness của session đã có artifacts dùng canonical heads.
- PostgreSQL18 cases pass, gồm bootstrap khi xóa legacy row và bỏ hẳn function003,
  silent audit/replay, rollback, publication/revision và producer→SQL.
- Public route/background/resume/lease và frozen-v1 vẫn tiếp tục theo kế hoạch;
  không coi blueprinted là canonical ready hoặc báo task Done.


## DEC-BE1-018: TASK-301 background canonical production and frozen-v1

- Ngày/người đề xuất:04/11/2026, Duy theo kế hoạch đã giao.
- Ngữ cảnh: nguồn xác nhận chưa bootstrap canonical; reservation database_rows
  không qua validator, recovery chỉ chạy sau busy.
- Quyết định triển khai trên301, chờ owner #36 adopt: một public confirmation,
  worker producer với lease420s/deadline360s, status GET thuần đọc và retry; frozen
  canonical snapshot từ persisted heads, revision checks ở permit/complete;
  recovery trước fresh reserve sau replay/adapter/guards. Không backfill legacy.
- Phạm vi: cùng migration006, source/review caller và HTTP, authority review-rpc-contract.
  Chưa là chấp nhận của Hùng/Đạt, rollout hay GitHub Approve; kết quả kiểm ở PR #28.

## DEC-T305-AB-001: Shuffle receipt, SQL parity và post-write integrity

- Ngày: 05/11/2026; phạm vi author/self-review TASK-305 A+B trên PR #33,
  baseline `3bb481a`; proposed, chưa thay GitHub review/Approve hoặc deployment.
- Giữ nguyên shuffler TASK-303 và một RPC `finalize_persist_shuffle(uuid,jsonb)`;
  không thay SQL006/007 hay thêm writer/fallback. SQL008 thuộc PR chưa merge;
  thay đổi này không chứng nhận ledger của môi trường đã triển khai.
- Receipt parser thu hẹp kiểu trước khi đọc/hash metadata; malformed receipt
  tiếp tục fail-closed. Chuẩn hóa UUID tại shuffle service để uppercase UUID
  hợp lệ không trở thành lỗi receipt sau khi DB đã commit.
- SQL phải kiểm JSON shape/type, dịch lỗi cast/overflow thành input error và
  đọc lại display/canonical/seed/permutations sau ghi, kiểm số finalized thực;
  trigger sửa âm thầm hoặc bỏ UPDATE phải rollback toàn bộ.
- SQL validator vẫn cần đồng bộ solution độc lập để không tin payload owner.
  Giữ regex SQL với corpus parity chạy qua PostgreSQL thật thay vì bỏ guard
  hay viết lại Fisher-Yates. Đã tái hiện Python/SQL lệch với NBSP; SQL dùng tập
  whitespace Unicode của Python. Corpus regression không phải chứng minh mọi
  Unicode/locale hoặc deployed Supabase/PostgREST.
- Retry khi mất receipt sau commit: trả lỗi transport, không giả định rollback;
  retry cùng snapshot xác minh no-op qua state đầy đủ. Race tests xác nhận
  blocking PID thật và timeout hữu hạn, không suy khóa từ sleep.
- Bằng chứng và gate từng mục: [TASK-305 A+B](tasks/TASK-305_A_B_GATE_2026-11-05.md).

## DEC-T305-SEC-002: Forward remediation F01–F03, PR #33

- Ngày/người phụ trách: 05/11/2026, TASK-305/Duy; user yêu cầu xử lý review
  tại `9e9ec146`. Implemented/local verified, **proposed pending independent
  review**, không thay GitHub Approve hoặc rollout cloud.
- Repro PostgreSQL15: owner UPDATE nội dung và xóa approved_at sau approval được;
  key sai vẫn approve; một permutation khác nhưng tự nhất quán vẫn persist.
- Giữ nguyên lịch sử006–008; migration009 forward-upgrade atomic thay definitions
  Finalize, ACL, owner SELECT-only policies và direct-DML triggers. Revoke cả
  column grants, TRUNCATE/TRIGGER và profile DELETE cascade; quyền đọc owner giữ.
- Approval kiểm đúng current display slot, đáp án thực và canonical mapping dưới
  root lock trước timestamp/audit. Không dùng canonical key làm display fallback.
- Contract TASK-303 yêu cầu tái lập theo seed. Chọn **trusted backend attestation**:
  HTTP owner JWT/RLS reader → Python shuffler hiện có → service-only writer với
  actor từ CurrentUser đã xác thực. SQL revalidates owner/snapshot/integrity dưới
  lock. Không viết lại Python RNG trong SQL, không cho browser gửi permutation,
  không tin JWT role claim để nâng principal, không owner-client fallback.
- Thay đổi caller cần backend và009 rollout đồng bộ; mixed versions fail closed.
  Config finalized cần RPC invalidation riêng nếu muốn reconfigure; export cần
  legal transition qua RPC. Không triển khai thêm hai workflow đó trong lượt này.
- Ảnh hưởng/handoff: TASK-305 caller/migration/tests; owner SQL006 (#36) và TASK-303
  giữ nguyên code nhưng cần biết principal boundary mới. Contract chuẩn tại
  [Finalize RPC](api/finalize-rpc-contract.md); evidence/M5 tại
  [remediation](tasks/TASK-305_REVIEW_REMEDIATION_2026-11-05.md).


## DEC-207-001 — Canonical generation snapshot and durable W2 results

- **Ngày / người phụ trách:** 05/11/2026, Duy / TASK-207a/b, PR #32.
- **Trạng thái:** implementation và author self-check; chờ independent review,
  GitHub Approve và CI trên head được push. Không phải rollout Supabase/E2E worker.
- **Context:** canonical producer không tạo legacy Blueprint rows; config/preflight
  cũ có thể báo readiness lệch nhau, và display-only persistence không đủ resume.
- **Decision:** migration 010 sau 004–009; canonical source manifest được so sánh
  dưới parent lock ở save/initial claim. Snapshot cố định giữ seed/config/source/
  Blueprint/public modes/resolved dimensions/mapping version; retry chỉ đổi token.
  SQL hash projection có parity tests với helper AI hiện có.
- **Policy:** public profile 1.0 chỉ NUMERICAL/parameter_variation→values,
  context_swap→context; exact ["NONE"]→[]; unknown/mixed/sai case bị từ chối.
  GET không fallback legacy khi canonical lỗi/not-ready.
- **Persistence/security:** full QuestionResult và display projection nguyên tử;
  successful target immutable; finish kiểm đúng successful slots. Private wrappers
  giữ đường legacy. Quyền service dựa connection principal, không JWT role GUC.
  Authenticated không ghi config trực tiếp để bypass manifest validation.
- **Compatibility:** canonical caller PR #30 phải truyền p_expected_snapshot và
  tiêu thụ context/result envelopes; bốn tham số legacy vẫn resolve qua default.
  Clone worker/record không bị viết lại hoặc giả lập AI validation trong PR này.
  Giữ 006–009; không automatic backfill/down migration/new-generation workflow.
- **Tests/CI:** đồng bộ asyncio_mode=auto ở root với backend để lệnh CI thu cả
  backend và scripts/blueprint xử lý async fixtures đúng. SQL opt-in chạy riêng,
  bao gồm review/shuffle/final approval; không coi skipped DB tests là pass.
- **Impact:** SQL/session detail/test contract PR #32; Python preflight/worker PR #30;
  canonical producer ownership giữ nguyên. [Contract](api/generation-config-endpoint.md),
  [implementation/evidence](tasks/TASK-207.md).


## DEC-207-002 — F11 numeric fingerprint parity and AI fixture evidence

- **Ngày / phụ trách:** 05/11/2026, Duy / PR #32; author remediation, pending
  independent F11 verification and GitHub Approve.
- **Context:** Quỳnh reproduced a valid Blueprint tolerance 1e-7 whose SQL hash
  differed from Python, rejecting a valid result at persist. The old result_for
  copied SQL's fingerprint, concealing cross-language mismatch.
- **Decision:** change only migration010's number serialization: preserve integer
  precision; match Python decimal/binary64 roundtrip, notation, exponent padding,
  signed underflow and midpoint shortening under a pinned output GUC. Keep
  fingerprint validation; do not coerce numbers to strings.
- **Regression:** independent Python expected hashes, full 1e-7 RPC lifecycle,
  wrong-hash no-write, exact immutable replay/retry/resume, nested JSON/Unicode,
  precision boundaries and a deterministic 256-pattern binary64 sample.
- **AI fixture follow-up:** restore w2_ai_contract.json byte-identically from
  owner handoff 6b0558b (blob 3b0ac5b2117001285b2eb72b37c2c790b6091991).
  Re-export SQL receipt; verify QuestionResult/rendered solution/key/seed evidence.
  Explicitly label the SQL sample's synthetic slot/version hash; it is not native
  GenerationService completed-cache evidence.
- **Compatibility:** same SHA256, RPC signatures, manifest, mapping version and
  seed. No generator/worker changes, new migration, immutable-context rewrite,
  historical backfill or deployed Supabase claim. Existing F02/F07/F09/F10 remain
  reviewer verified; F11 stays in its original
  [thread](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/32#discussion_r4479665885).

## DEC-BE2-207-HTTP — Stage 2 durable generation HTTP wiring

- **Ngày / người phụ trách:** 06/11/2026, Quỳnh / TASK-207b, PR #30; agent hỗ trợ Dev.
- **Trạng thái:** đã push trên Draft PR #30; chưa nghiệm thu DB/FE/proxy thật.
- **Context:** FE2 đã merge cần snapshot bền vững, cursor và epoch để phục hồi sau reload, mất history hoặc restart; Python job/stream factories chưa mount vào app.
- **Decision:** dùng migrations thực tế 005/015/016 để claim/quota/save full AI result hoặc ORIGINAL_CLONE/finish/load; owner claim bằng JWT, worker writes bằng service role và job token. `GET /api/sessions/{id}/generation-snapshot` đọc completed/failures từ RPC. Ticket kiểm epoch/cursor trước khi EventSource mở; cursor được chụp trước DB read để replay không bỏ event. Sau restart, ticket khôi phục terminal event từ trạng thái và counts bền vững nếu broker chưa có.
- **Impact:** backend job repository, runner, main, generation snapshot/stream routes, FE2 Stage 2 API contract. Không thay SQL/AI generator/FE. [Contract và giới hạn](api/generation-job-endpoints.md), [bàn giao](tasks/TASK-207b.md).

## DEC-BE2-207-SNAPSHOT — Chặn snapshot tiến độ trộn hai revision

- **Ngày / người phụ trách:** 10/11/2026, Quỳnh / TASK-207b, PR #30 commit `7666247` (head tích hợp `114bfc7`).
- **Ngữ cảnh:** `load_generation_completed_results` và phép đọc `exam_sessions.status` là các thao tác DB riêng; finish hoặc retry ở giữa có thể ghép counts cũ với status mới, khiến FE2 hiển thị tiến độ sai.
- **Quyết định:** chụp broker cursor trước khi đọc DB; đọc `id,status,updated_at` của session trước và sau RPC. Nếu hai lần đọc khác nhau, trả `409 ERR_CONFIG_CONFLICT` với yêu cầu tải lại trạng thái; không xuất snapshot trộn revision. FE2 tiếp tục lấy durable snapshot/cursor mới trước ticket/SSE. Không thay SQL, không tự retry mutation.
- **Phạm vi và bằng chứng:** `generation_snapshot.py` và regression stable/finish-during-read/same-status-new-revision; [contract snapshot](api/generation-job-endpoints.md#event-stream-and-reconnect). CI 5/5 trên `114bfc7`; full backend/Blueprint offline 1759 passed, 274 skipped theo M3 PR #30. Chưa có FE–BE–DB/SSE thật trên cùng image/head hoặc G0 HTTPS; migration 017 đã merge qua PR #52, còn applied ledger và recovery live là gate riêng.

## DEC-BE2-207-LIFE — W2 recovery and runtime wiring (author implementation)

- Date/owner: 07/11/2026 — Quỳnh, PR #30 commit `bb86423`; author implementation pushed, not accepted.
- Context: on-access stale recovery and an in-memory SSE broker could not independently recover an abandoned job or retain its error after restart. The public metrics stub did not report the shared worker's live activity.
- Decision: consume Duy's PR #52 migration 017 RPC contract for cursor-paged stale scanning, token-fenced failure and durable error read-back. Start one scanner on startup/every 30 seconds, retain terminal buffers for at least 15 minutes, clean every 60 seconds and hold a broker lease for issued SSE tickets. Use PR #32 admin dependency and the existing Gemini observer/collector for protected metrics.
- Impact: generation repository/runner/recovery, snapshot/SSE/ticket/broker, validator adapter, app lifespan and metrics route. The follow-up patch aligns dev and Docker smoke with metrics Auth (anonymous 401 + Bearer challenge) and fixes the CI test fixture for collector 503. PR #52 later merged into dev; applied DB ledger, one-worker deployment and live FE/DB/proxy acceptance remain pending. No migration, AI generator, validator aggregator or FE owner code is changed here.

## DEC-TV7-W4-008: Private export integration draft (12/11/2026, proposed)

Hùng triển khai pipeline độc lập trên dependency PR #58: manifest/checksums,
immutable upload/read-back verification, durable ledger ports và safe error/
lost-response handling. [Contract Q09/Q10](api/private-export-contract.md) là đề
xuất chờ Duy/Đạt/Philip; chưa bật RPC/migration/HTTP hay thay ACL/cloud config.
Plan và evidence/giới hạn: [W4-MVP-08](tasks/W4-MVP-08.md). Không coi fake-port
tests là PostgreSQL/Storage live proof hoặc GitHub approval.

12/11, cập nhật theo [quyết định Q09 của Duy](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/63#issuecomment-6819045971):
thêm forward migration020, service-only RPC ledger, root-first locks, immutable
receipt checkpoint và atomic ready/exported; recovery giữ object cũ với quyền
fencing mới, chỉ restart khi xác minh missing/checksum mismatch. Backend adapter
và service đã nối; HTTP/Storage thật chưa bật. Targeted restrictive Storage policy
chặn owner export mutations, giữ raw/source behavior. 900s còn provisional,
chưa phải shared applied manifest. PostgreSQL15 isolated tests kiểm concurrency,
response loss/recovery/rollback và ACL; [plan08](tasks/W4-MVP-08.md) giữ kết quả và
giới hạn. Các chữ ký RPC và semantics hiện hành ở [contract08](api/private-export-contract.md).
## DEC-TV7-W4-008-HTTP — Q10 implementation and checkpoint acknowledgments (14/11/2026)

- Hùng triển khai synchronous worker-thread HTTP theo [Philip chấp nhận Q10](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/63#issuecomment-6825618302): POST export200/202, GET read-only, POST download-url3600s/no-store. Runtime opt-in mặc định tắt, timeout từng IO phải cấu hình; không tự apply DDL/cloud.
- Sửa Q09 review: chỉ structured NoSuchKey/404 cho restart missing, mọi404 chưa kết luận giữ checkpoint. RPC020 checkpoint trả token + persisted receipt, adapter xác minh exact trước upload. Đổi payload acknowledgment nội bộ cần Duy kiểm lại; không đổi chữ ký RPC/public JSON.
- Trạng thái code local/test theo [plan08](tasks/W4-MVP-08.md); chưa live Storage/JWT/PostgREST, chưa xác nhận lease900s/proxy budget hoặc shared applied manifest.
# DEC-TV7-W4-008-Q01 — 16/11/2026

- Theo Q01 sửa đổi của Duy tại PR74, runtime08 truyền worker RPC client có
  timeout vào verifier provenance của07, sau owner/approval và chỉ scoped ledger.
  Nội dung vẫn đọc bằng user RLS; empty AI/missing verifier fail closed trước claim.
- Revalidation giữ capability nội bộ cho fallback/clone, không đổi JSON/hash
  của snapshot cũ. Thêm HTTP/SQL/Typst regression; private Storage/live Golden
  chưa được nghiệm thu. Không thay migration/API hay bật runtime.

## DEC-ISSUE80 — Optional source explanations

- Date: 2026-11-16; authority: Issue #80 product decision.
- Migration 024 replaces the Q01 claim guard and source-reuse projection; no schema or RPC signature changes.
- AI validation remains required. Clone/fallback/Revert use the agreed missing-solution disclosure.
- New Revert actions restore frozen sources pending teacher review; historical receipts remain immutable.
- Deploy with workers drained and matched backend; use forward fixes rather than replaying historical migrations.

## 24/11/2026 — Proposed generation batching và xuất file riêng

Theo yêu cầu Đạt và phối hợp PR #109, gom các biến thể của một câu vào một request, xử lý theo câu nguồn/mã đề. UI chọn PDF/LaTeX/Markdown, thêm API tải file riêng từ artifact private hiện có. Gate xác thực, approval và checksum tiếp tục dùng logic hiện hành. Xem [plan và giới hạn](tasks/DAT-question-batch-formats.md). Chờ review và kiểm tích hợp live.
## DEC-UIV2-LOCAL — Prototype walkthrough chỉ lưu local — 03/12/2026

- **Quyết định của owner:** ngừng tracking `docs/ui-walkthrough_v2/`, giữ toàn bộ
  source/media/helpers/PREVIEW local; bỏ các rule walkthrough trong `.gitignore`
  chung, dùng `.git/info/exclude` riêng tại clone owner.
- **Triển khai cleanup:** gỡ file khỏi index bằng `--cached`; source trên đĩa được
  phục hồi từ backup đã đối chiếu hash. Snapshot `8b99578` được lưu cả Git bundle.
  Nhánh integration mang commit cleanup, còn đưa vào `dev` chờ review/merge theo quy trình.
- **Ảnh hưởng:** README không dẫn tới PREVIEW vắng mặt trong checkout. Product
  tiếp tục dùng assets/source riêng trong frontend; provenance trong manifest giữ
  nguyên. Tích hợp mẫu bằng snapshot local có hash, không merge branch prototype.
  Không đổi API/backend/dependency, không xóa lịch sử hoặc dữ liệu local.

---

## DEC-EXT03-G5-INTEGRATION — Thống nhất kiến trúc Export G5, tách tài liệu PDF và OMR pilot — 04/12/2026

- **Ngữ cảnh:** PR #143 (`feat/ext-03-g5-export-routes`) triển khai nền tảng identity I-EXT-05, ledger RPC 035 và API; PR #144 (`feat/enable-all-features-g5-omr`) triển khai tách tài liệu PDF (`exam_<mã>.pdf`, `answer_key.pdf`, `solutions.pdf`), phiếu OMR `omr_sheet.pdf` và mở khóa UI.
- **Quyết định:**
  1. Lấy PR #143 làm chuẩn cho `export_identity.py`, `private_repository.py`, `private_models.py`, `private_service.py`, `private_runtime.py`, `private_export.py` và migration `035_ext03_export_identity.sql`; loại bỏ cơ chế hash identity tự phát của PR #144.
  2. Giữ `PACKAGER_VERSION = "w4-export-v2"` cho `legacy_default` và `ext_default` (layout W4 gộp); dùng `CONFIGURED_PACKAGER_VERSION = "ext03-configured-v2"` và domain tag `i-ext-05/configured/v2` (manifest `"format": "ext03-configured-v2"`) cho gói `configured` tách tài liệu PDF từ PR #144.
  3. Mở rộng `ExportConfig` thêm `documents` (`exam`, `answer_key`, `solutions`), từ chối cấu hình non-PDF mang tùy chọn PDF không mặc định (`422 ERR_EXPORT_CONFIG_INVALID`), và giữ gate I-EXT-04 OMR qua `EXT03_OMR_EXPORT_ENABLED` kèm kiểm mã đề 3 chữ số (`^\d{3}$`).
  4. Sửa `_identity_fields()` trả `effective_config: null` cho `legacy_default` và sửa RPC `035` phân biệt lượt chưa từng Export với lượt lịch sử mơ hồ (`409 ERR_EXPORT_SNAPSHOT_INVALID`).
  5. Đồng bộ frontend `exportController.js` / `SessionExportPage.jsx` gửi explicit `config` cho luồng Export mới khi `VITE_EXT03_CONFIGURED_EXPORT_ENABLED=true`, giữ khóa riêng `GET /answer-key` CSV/JSON (`VITE_EXT03_ANSWER_KEY_API_ENABLED=false`) vì backend chưa triển khai route này.
- **Phạm vi ảnh hưởng:** `backend/app/services/exporter/*`, `backend/app/api/routes/private_export.py`, `backend/app/core/config.py`, `backend/migrations/035_ext03_export_identity.sql`, `frontend/src/features/export/*`, `.env.example`, `docker-compose*.yml`, `frontend/Dockerfile`, tài liệu contract/task.

## 05/12/2026 — Early Review, Resume và kiểm Grading EXT-04 trên PR #144

- Stage 2 cho phép mở Review thủ công trong lúc sinh lazy sau khi snapshot xác nhận đã lưu biến thể của câu nguồn đầu tiên. Điều hướng kiểm tài khoản, phiên và lượt sinh. Luồng S05 tự chuyển sau khi sinh hoàn tất tiếp tục dùng điều kiện hiện hành.
- Stage 3 khôi phục vị trí câu từ backend kể cả khi storage trình duyệt lỗi hoặc khi mở lại phiên trước lúc phiên trung gian tải xong. Dashboard tiếp tục mở phiên đang sinh ở Stage 2.
- Test HTTP của Grading chạy qua bộ đọc snapshot chung cho hai lượt EXT với cùng mã nội bộ, mã công khai khác nhau và đáp án theo thứ tự in. Các ca kiểm gồm mã sai lượt, revision cũ, sai owner, lượt chưa duyệt và thiếu snapshot.
- Nghiệm thu chuỗi trình duyệt có xác thực và in/tô/scan vật lý vẫn cần bằng chứng riêng. Xem [contract Grading](api/exam-grading.md) để bật pilot PDF.
## DEC-DEPLOY-001 — Azure production CI/CD preparation — 2026-12-10

- **Context:** Production uses Azure Static Web Apps and Azure Container Apps; the deployment branch previously had no automated release pipeline.
- **Decision:** Reuse CI through `workflow_call`, build Docker on deployment-branch pushes, and gate sequential backend digest/frontend releases behind the production Environment and one repository-level `AUTO_DEPLOY_ENABLED` switch. Keep it false until first release acceptance. No automatic migrations or database rollback.
- **Impact:** `.github/workflows/deploy-production.yml`, reusable CI entry, production runbook, and sanitized `.env.example`. CI preparation passed at `8309cbdc`; production deployment, IAM setup, registry write access, credential revocation and initial frontend rollback artifact remain pending. This entry does not claim release acceptance.

## 11/12/2026 — DEC-UX166: LaTeX formatting and completed-result compatibility

- Context: explicit delimiters/escaping strengthen generated-content formatting; changing versioned prompts would otherwise reject completed slots when resuming an existing generation session.
- Decision: use prompt 2.0.2/2.1.1 for new requests; allow only the complete fingerprints of their known 2.0.1/2.1.0 predecessors for already completed, otherwise valid cached results. Never rewrite stored hashes or relax source/config/validation/uniqueness checks.
- Impact: generation service cache validation and W2 integration documentation/tests. No migration, database backfill, scheduler or lookahead change. Shared metadata UI retains existing REST payload contracts and patches touched fields only.

## DEC-TV7-20261211 — Gemini 503 streak and pool cooldown waiting

- Date/owner: 11/12/2026, Hùng; requested by the project owner in the local TASK-12 continuation. Implementation under local verification; not a statement of team-wide acceptance.
- Context: one transient 503 caused immediate cooldown and queued Blueprint failures when every configured key was cooling.
- Decision: default cooldown 5s; support `GEMINI_API_KEY_4`; enter temporary cooldown only after two consecutive completed provider 503 responses for the same key. Success/non-503 HTTP responses reset the streak; transport/timeouts do not. Existing active cooldown is never shortened by an in-flight response. Expiry starts a new streak. Auth 401/403 remains a separate disabling condition.
- Waiting/retries: when keys are cooling, wait for availability within the original deadline; every SDK dispatch still requires the caller reservation. No task restart, deadline renewal or request/durable-budget increase. Blueprint batch budgets remain shared and can be exhausted by repeated failures.
- Impact: backend settings/gateway and AI callers; owner Hùng for this patch, AI integration Đạt for peer review. No schema/migration changes. Local E2E uses synthetic data only; results recorded separately from the implementation decision.
