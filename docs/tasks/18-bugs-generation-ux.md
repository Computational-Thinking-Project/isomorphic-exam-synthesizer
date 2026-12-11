# 18 BUG — implementation plan

- Source: user supplied UX requirements, BUG-01–03 and BUG-05–19; BUG-04 excluded.
- Mode: author; workflow v0.1 proposed, M2/M3. Base: dev f71e56978ae99279baae96976e76223d7f7e3457, fetched 2026-12-11.
- One branch and Draft PR into dev; separate functional commits. No merge or production deployment.

## Verified baseline and implementation

| Group | Evidence and change | Main files | Acceptance and regression checks |
| --- | --- | --- | --- |
| 1: LaTeX | Structured parsing first accepts valid JSON, including accidentally valid control escapes; repair excludes b/f/n/r/t/u escapes. Generation prompts lack an explicit math delimiter/JSON escaping contract. Trace and repair AI boundary, preserve valid math and ordinary JSON escapes; avoid broad prose rewriting. | backend/app/services/ai/{structured_output,schema_repair,client}.py; backend/app/services/generation/prompts.py; relevant parser/render/export tests | Inline/display math, subscripts, fractions, roots, multiplication, Greek letters; correctly escaped input unchanged; control escape cases; preview/export roundtrip. |
| 2: generation/review | S05 auto-exit requires generated, early readiness accepts any source; next-slot search skips missing candidates and wraps; Accept advances only after snapshot. Reuse focus API/scheduler and candidate keyed optimistic state. Advance before awaiting, reconcile independent requests and preserve newer optimistic work. | frontend/src/features/stage2-config/{Stage2ConfigPage,GenerationProgressView}.jsx; s05Presentation.js; frontend/src/features/stage3-review/Stage3ReviewPage.jsx and related cards/tests | Persisted first-source candidate opens Review once; missing slots remain navigable; focus changes only across sources; slow/out-of-order Accept, timeout reconciliation and scoped rollback; finalization blocked until backend confirmation. |
| 3: config | Shuffle value currently comes directly from checkbox state; redundant back button and confirmation row present. Force effective shuffle for shuffle-only and hide its section; remove specified controls. | frontend/src/features/stage2-config/{Stage2ConfigCard,S04ConfirmDialog}.jsx | Both modes, mode switching, actual payload; shuffle-only performs no AI generation; other confirmation controls preserved. |
| 4: ingestion | Stage1Route renders subject/grade row; selected file includes prefix/size; Blueprint card exposes proceed action. Reuse controller canonical readiness and existing stale-response guards for automatic transition. | frontend/src/features/stage1-ingestion/{Stage1Route,Stage1SourcePanel,BlueprintStatusCard}.jsx | Success/retry transition once only after canonical readiness; failed/pending/stale session cannot navigate; picker/remove unchanged. |
| 5: metadata | CreateSessionModal and preview edit have separate inputs; canonical grade/exam/school catalog already exists. Share metadata input presentation while preserving independent submit/patch flows and existing validation. | frontend/src/features/dashboard/CreateSessionModal.jsx; frontend/src/features/stage1-ingestion/SessionMetadataFields.jsx; frontend/src/features/stage3-preview/Stage3PreviewMetadataCard.jsx; frontend/src/features/settings catalogs/forms; library consumers | Math fixed on new inputs/payload; legacy untouched unless edited; standard exam types with legacy display/filter; account-scoped accent-insensitive unique school suggestions; cancel and lock behavior; no duplicate title. |

## Dependencies and risk

Implement groups 1–5 in order; group 2 shares navigation, focus, pending and snapshot logic and must be integrated as one package. Group 5 reuses catalog and validation without schema changes or rewriting Settings. Preserve outputs/ (pre-existing untracked directory). No backfill, scheduler rewrite, lookahead/quota/concurrency change or semester 3.

Highest risks: control escapes versus intentional newlines; stale snapshots overwriting pending approvals; lost responses mistaken for failed writes; source/session changes causing stale navigation; default settings overwriting legacy metadata. Add focused regressions for each boundary before broad checks.

## Validation and handoff

After each group run related tests and diff check, fix regressions and commit. Final checks: frontend tests/lint/build; backend tests/lint/type checks as applicable; actual import-to-export workflow including 10-source lookahead with 1/4 versions and dispatch evidence; independent full-diff review. Record mock versus live evidence and NOT_RUN explicitly. PR body will include all 18 BUG IDs, commit list, checks and remaining limitations. Agent review does not constitute GitHub Approve.

## Group 1 evidence

- Fixed known single-backslash commands before JSON decode; preserved escaped pairs and JSON containing fenced text. Prompt requires math delimiters in prose fields and raw math in step.latex (render_solution wraps it).
- Extended existing generated-content formatting gate with explicit scripts/equalities and times/Greek commands. Existing retry/solution repair handles failures; no renderer guessing or legacy backfill.
- Independent read-only review caught fenced-string parsing and step.latex delimiter conflicts; both corrected. It also isolated valid TeX fraction whitespace rejected by the fallback parser; normalized fraction macro whitespace.
- Windows Python 3.14 lacked the declared antlr runtime. Installed antlr4-python3-runtime 4.11.1 into ignored .artifacts/test-python-deps and included it in PYTHONPATH (no dependency manifest change).
- Related backend suites: 266 passed plus 3 assertion failures caused by comparing an unevaluated SymPy expression structurally; corrected assertions and reran those 3: passed. Frontend MathRenderer: 14 passed. Changed production Python files Ruff: passed. git diff --check: passed.
- Browser, database roundtrip and generated PDF checks remain pending. Groups 2–5 pending.


## Group 2 evidence

- Reused generation-focus API and scheduler. Persisted first-source readiness now automatically enters Review, including restored completed lazy runs. No SSE-only readiness or restarted generation.
- Accept updates overlay/count and navigates before API completion, including missing slots; source focus moves immediately. Independent candidate reads can reconcile even when superseded without repainting; a timeout confirmed approved is success. Explicit focus resync retains latest conflict revision; automatic wakeup cannot dispatch an old window after failed focus.
- Removed answer-inspection-only entry; retained shared regenerate/revert dialog coverage. Finalization still requires backend reviewed/ready and no pending or unresolved writes.
- Native test worker owned only Stage3Review.test.js; parent inspected diff and independently ran integrated suites. Independent review caught restored-lazy completion regression; fixed with route regression.
- Frontend related suites: 189 passed; additional superseded-read regression: 1 passed. Target production ESLint and diff check passed.
- PostgreSQL 15 disposable container, synthetic fixture: lazy-generation window suite 8 passed (20 sources, 1/4 versions, focus revision, lease fencing, HTTP early review, first-source retry and validator timeout). AI transport mocked; real SQL and dispatch assertions. Initial fixture setup lacked Supabase roles; created roles only in test container, rerun passed. Live Gemini not tested.
- Groups 3–5 are recorded below; browser import-to-export remains NOT_RUN.


## Group 3 evidence

- Shuffle-only uses an effective true value both in confirmation and submitted ordering_preferences; its complete ordering section is hidden. AI-mode checkbox preference survives mode switching. Preserved shuffle_options behavior and existing no-AI backend path.
- Removed lower dashboard button, right-aligned submit, removed only the redundant final confirmation row; adjusted mode hint to match automatic shuffle.
- Related frontend config suite: 19 passed; backend generation-mode suite: 66 passed. Changed-file lint and diff check passed.

## Group 4 evidence

- Removed redundant source metadata row, selected-file prefix/size and routine Blueprint label/Continue action. Auto-proceed uses canonical backend readiness, idle state and session/revision guard; retry/error paths preserved.
- Parent inspected worker test changes and independently ran Stage1SourcePanel: 61 passed; unchanged sourceIngestion controller: 86 passed. Stale account/session/PATCH and retry/readiness guards covered. Production lint and diff check passed.

## Group 5 evidence

- SharedMetadataFields supplies create/edit grade labels, fixed new-session Mathematics, canonical exam-type selects, semester 1/2 and existing validation. Settings exam-type choices now share the catalog; legacy edit/filter values remain available without backfill.
- Reused CreatableCombobox for accent/case-insensitive unique school suggestions from presets, account-local hierarchy/history and ACL-protected paginated bank data; stale account/session responses are discarded. Free typing remains supported. Successful new school use is remembered under the current account.
- Preview uses the same modal field controls, preserves legacy subject/type, only patches touched metadata, and sends an edited title separately via the existing top-level title API. Cancel leaves metadata unchanged. Append-existing identity remains; duplicate create-new title removed. PDF preview grade label is Khối.
- Full frontend suite: 1222 passed, 0 failed. Frontend lint and production build passed (existing bundle-size warning). Backend Ruff passed; mypy passed across 144 files. Final backend results are recorded below.
- Independent full-diff review found consumed Escape cancelling metadata edits and AI control-escape collisions. Escape propagation corrected with regression; parser correction and roundtrip regressions are recorded in a separate review-fix commit.
- Browser NOT_RUN: in-app localhost connection timed out; native Brave access was denied by the computer-use tool. No browser or live import-to-export PASS claimed.

## Independent review and closeout corrections

- Native Codex independent reviewer inspected the full diff and verified eight focused parser/validation assertions; no remaining confirmed blocker in the reviewed corrections. This is agent verification, not GitHub Approve. Parent integrated and ran checks independently. Native workers owned only bounded test files; no AGY used, model/usage not separately reported. Group 4 worker stopped at a usage limit; parent completed verification of its edits.
- Fixed fenced JSON parsing, solution.latex delimiter ownership, ordinary prose and display whitespace collisions, raw solution.latex field escaping, and C0-corruption validation. New math formatting never backfills or guesses already-corrupted stored formulas.
- Prompt versions advance for new output while exact known predecessor fingerprints remain compatible for completed results, including siblings outside the lazy window. Source/config/model/seed/Blueprint/validation/uniqueness checks remain enforced and old results are returned unchanged; 44 cache/union contract tests passed. See W2 integration documentation and DEC-UX166.
- Updated route regression tests to automatic Blueprint navigation (including StrictMode/UUID case/readiness) and removed obsolete pointer/button/warning expectations; lower-level media tests remain.
- Changed backend suites at final code: 191 passed. Real Typst export suites in isolated no-network Linux: 89 passed. Frontend all tests: 1222 passed. Ruff, mypy and frontend lint/build passed.
- User explicitly chose to record browser verification as NOT_RUN (11/12/2026). No browser or authenticated live Gemini/Supabase import-to-export acceptance is claimed; no production deploy or merge performed.

## Final validation

- Final no-network Linux backend suite, run without concurrent heavy tests: **3453 passed, 425 skipped, 0 failed**, 170.49s. Skips remain skips, not PASS. Synthetic Supabase URL/anon key only allow mocked dependency construction; no real credentials or external API calls.
- Earlier Windows run: 25 failures (encoding/subprocess environment and prompt-fingerprint compatibility); compatibility fixed and covered. Earlier Linux run: missing synthetic dependency settings, then one PDF-inspection 3-second deadline under concurrent load; isolated recheck passed and final complete serial run passed. No unrelated PDF runtime timeout was relaxed.
- Frontend **1222 passed**, lint/build passed; backend Ruff/mypy passed; real Typst **89 passed**; disposable PostgreSQL lazy-window **8 passed**. Independent review corrections and delegated test changes verified by primary.
- All 18 BUG implementations are committed. Browser acceptance remains NOT_RUN by the user's explicit choice; authenticated live Gemini/Supabase workflow is not claimed. Keep Draft for human review; no merge/deploy.
- Final aggregate diff whitespace validation: `git diff origin/dev --check` passed.


## Follow-up cuối — baseline 513581fe, ngày 11/12/2026

- Author, WORKFLOW v0.1 proposed / M2-M3-M5; tiếp tục PR #166 trên `fix/18-bugs-generation-ux`, target `dev`.
- Đã fetch và xác nhận local/remote `513581fe54d2dee3c4f3b23d8933145f1a8451c4`, đã tích hợp PR #167 (`92822b25`). Giữ thư mục `outputs/` có sẵn.
- Scope mới chỉ gồm ba finding dưới đây, thực hiện/commit theo thứ tự F166-02 → F166-01 → F166-03. Không đổi gateway/cooldown/quota, scheduler/lookahead, fingerprint, DB schema, dependency hoặc dữ liệu cũ. Không merge/deploy/Approve.
- Các chính sách trong phần này thay thế kết luận cũ về preserve ambiguous math whitespace và superseded mutation reconciliation. Bằng chứng cũ phía trên giữ làm lịch sử, không đại diện HEAD mới.

| Finding | Trạng thái | Commit code | Cách xử lý / regression |
| --- | --- | --- | --- |
| F166-02 P1 | RESOLVED | `8421bd9f` | Stage 2 truyền `viewSourceOnly`; chặn cả route-effect và panel-effect tự chuyển khi xem lại nguồn. Nút Tiếp tục cấu hình chỉ hiện khi canonical-ready, vẫn dùng callback/guard cũ. Normal auto-advance, retry và session/account guards giữ nguyên. Tái hiện 3 failure trước sửa; primary source/config 141 PASS, worker bộ liên quan 259 PASS. |
| F166-01 P1 | RESOLVED | `d8808e9` | Bỏ whitelist command và heuristic riêng cho nu; single b/f hoặc n/r/t + chữ trong math/raw latex là mơ hồ, trả `AI_AMBIGUOUS_MATH_ESCAPE` cho bounded schema retry. Invalid JSON escapes sửa được vẫn được sửa; correctly escaped LaTeX/prose/code/Unicode giữ nguyên. Kiểm lại actual Unicode context sau decode, validator bắt control corruption; legacy repair bắt lỗi heuristic và giữ raw response. Tái hiện 25 failure trước sửa; 399 targeted Linux PASS, gồm generation retry và fingerprint/union regression. |
| F166-03 P2 | RESOLVED | `5908ae71` | Unresolved reconciliation theo candidate độc lập pending request; ghi read watermark khi HTTP resolve/reject. Chỉ applied snapshot có GET bắt đầu sau watermark mới settle candidate tương ứng. Superseded/pre-completion GET không xóa overlay/key. Finally chỉ dọn network pending; failed reread giữ workspace/overlay và khóa finalize. Applied replacement rollback đúng candidate; reset khi đổi account/session. Hai deferred repro mới thất bại trước sửa; 4 regression mới PASS cùng Review suite. |

### Contract và kiểm chứng độc lập

- Read-operation watermark chỉ xác định eligibility đối với mutation trong UI, không phải DB revision. Không so sánh freshness hash hay coi thứ tự response là revision.
- S1 approved → S2 supersede nhưng GET lỗi: overlay/unresolved còn nguyên, không gửi Accept trùng. GET lỗi nhiều lần rồi đọc lại approved/replacement đều được kiểm; Accept vẫn chuyển câu ngay và request song song.
- GET trước HTTP completion không đủ để rollback; canonical replacement không kế thừa approval. Issue #85 regression vẫn kiểm pending replacement, giờ xác nhận replacement có thể tiếp tục duyệt và finalize vẫn khóa khi canonical chưa ready. Đây là cập nhật theo contract mới về settlement, không bỏ coverage.
- Regression account/polling F144 dùng mock timers và focus stub thay sleep, giữ nguyên assertions chống stale account response. Không tăng timeout, retry budget hoặc nới readiness.
- Native Codex worker phụ trách source navigation rồi backend theo thứ tự, primary kiểm diff và chạy lại bộ tích hợp; không dùng AGY/provider ngoài. Model/usage worker không báo riêng.
- Native reviewer độc lập tại `5908ae71`: không còn actionable blocker; 4 deferred tests và 2 replacement/account tests PASS, source probes/tests PASS, 29 backend policy probes PASS. Đây không phải GitHub Approve.

### Validation HEAD mới

- Frontend full: **1241 PASS, 0 FAIL, 0 skipped**; ESLint PASS; production build PASS (bundle-size warning hiện hữu).
- Backend targeted Linux: **399 PASS**; Ruff PASS; mypy PASS (144 files); diff check PASS.
- Full Linux backend + Blueprint scripts: **3716 PASS, 426 skipped, 0 FAIL**, 227.12s, Python 3.11 image dự án, `--network none`, cấu hình Supabase giả, không API/credential thật. Skipped không phải PASS.
- Regression Gemini gateway/Blueprint riêng (PR #167): **86 PASS**; actual Typst export riêng: **94 PASS**.
- Full Review/presentation trước regression quiet-poll bổ sung: **118 PASS**; cả 4 deferred F166-03 PASS và đã nằm trong frontend full **1241 PASS**.
- Các lượt full cũ trước HEAD này có PDF deadline/rate-boundary failure dưới tải; không sửa ngoài scope hay tăng timeout. Lượt full serial hiện tại PASS toàn bộ test được chạy.
- Aggregate diff với `origin/dev`: đã kiểm phạm vi file và `git diff origin/dev --check` PASS; PR #167 nằm trong base, không sửa lại gateway.
- Browser smoke / authenticated live Gemini-Supabase acceptance: **NOT_RUN**; không có phiên browser kiểm thử đã được nối để xác minh luồng đã đăng nhập. Không gọi DOM regression hoặc mock transport là browser/live PASS.
- CI trên HEAD cuối và mergeability: kiểm trên PR sau push, ghi link/kết quả trong PR description. Local checks không thay hosted CI hoặc approval.
