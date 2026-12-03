# W4-MVP-12 — Security/negative baseline và regression tích hợp

## Current integration checkpoint — 03/12/2026

- **Controlled live scope and AI budget are approved.** Duy's
  [scope confirmation](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#pullrequestreview-6146794600),
  reaffirmed in the [worker review](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#pullrequestreview-6153044122),
  permits only controlled accounts' own sessions, API-only retry/faults,
  no direct DB changes, DDL, 031/032, cutover or EXT-04 activation.
  Limit: **2 questions × 2 versions per generation, 10 generation runs per
  person for TASK-12**. Retain candidate `2190c0e`; TASK-13's separate Golden
  budget is not borrowed. Do not ask for this scope/budget again.
- **I-W412-03 received in part:** Quỳnh's
  [G0 handoff](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#issuecomment-7346643442)
  and [receipt](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/a3897b50d4441e4f0af133b2bbee5c0e5af62ce7/docs/tasks/W4-MVP-13_EVIDENCE.md#g0-live-20261202)
  identify run `w4-task13-20261202-g0-2190c0e-01`: SSE 200, final progress 3/3,
  F5/Resume after export, one generate POST and one export POST. Accepted as
  provider evidence for those observations only. Its Stage 1 Blueprint retry
  is not a generation retry. Disconnect/reconnect during generation,
  partial/retry-generation, fallback live and B's direct ZIP-link issuance
  remain NOT RUN. G1 waits for TASK-12 baseline on the same candidate/runtime/DB.
- **Execution input still missing:** independently usable controlled A/B access
  and verification of the actual runtime against the agreed candidate.
  Hùng requested that environment files not be read; neither `.env` nor
  `abcd.env` is an authorized input to this preparation. Do not start Compose
  or an app that would implicitly load them. Keep credentials, tokens and
  signed URLs out of evidence, GitHub and generated artifacts.

### Next live run sequence (prepared, NOT RUN)

1. Confirm the supplied runtime is candidate `2190c0e`, its DB is the repaired
   DB0 target and EXT-04 remains off. Reuse Đạt's clean-archive instructions;
   do not apply the repair again or substitute current dev. Obtain controlled
   A/B sessions through an explicitly authorized private login/config path.
2. Start a case-level receipt with candidate/runtime/DB references, expected,
   actual, PASS/FAIL/BLOCKED/NOT RUN and generation-run count (initially zero).
   Record anonymous/invalid-token auth and owner-vs-other-user API reads first.
3. Create fresh permitted A-owned fixtures through APIs. Reuse at most a
   2-question × 2-version round for generation/review/shuffle/approve/export
   checks; record pre-approval rejection, lock/conflict behavior, duplicate
   requests and B's denial at the direct link-issuance endpoint. Do not use
   historical session IDs after the cleanup or expose a signed URL.
4. Run only authorized API-level interruption/retry cases; distinguish a
   lost response from a confirmed rejection and account for uncertain AI
   attempts within the 10-run ceiling. If the outcome cannot be reconciled,
   stop that write path and mark it BLOCKED instead of blindly generating again.
   Any visual/browser run still needs its own scoped UI approval.
5. Publish sanitized per-case results and remaining gaps on #73, link accepted
   I-W412-03 evidence, and hand the baseline to Quỳnh for G1. Do not mark the
   complete baseline, G1/G2 or PR Ready from preparation or partial G0 evidence.

### Earlier checkpoint — 02/12/2026 (historical)

- Author Hùng; workflow v0.1 proposed + INPUT-20261109, docs baseline `7b7387f`.
  Latest local test revision follows merge `deea384` of `dev@4f7e64b` into
  #73. This changes the local regression context, not the hosted candidate.
  No shared DB writes or new live run were performed.
- **DB0 is applied, PASS within its recorded scope, with acceptance limitations.**
  Duy's [hosted receipt](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#issuecomment-7315841892)
  records candidate `dev@2190c0e9ec83b2b7d40b5156d8eaf8d85f90e683`, repair
  #125 at `379105bc9b26f610026cacb94137ae7a23d0720c`, applied on 01/12 around
  21:41 ICT. Do not rerun the repair, replay 026/031 or reset the shared database.
- Received evidence: SQL postconditions 8/8; Stage 1 confirmation, config,
  generation (2 questions × 2 versions), review 4/4, shuffle, approve, ZIP and
  HTTP PDF download passed. Signed HTTPS download: 200, TTL 3600s, no-store.
  User B received 404 on seven protected endpoints; anonymous session GET 401;
  owner draft DELETE 204; exported-session DELETE 423 with subsequent GET 200.
  These are **provider-reported smoke results**, not Hùng's independent rerun,
  complete TASK-12 coverage, Golden 3-question acceptance or a visual PDF check.
  The initial answer-recognition failure noted in the receipt remains unexplained;
  the successful retry must not be recorded as proof that its cause was fixed.
- Đạt's [full catalog follow-up](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#issuecomment-7316210582)
  closes the historical baseline comparison gap: all 13 catalog groups plus
  column ACLs compared, zero changes outside repair; all 110 hosted functions
  match the isolated repaired reference. This does **not** prove writers stopped
  writing data during repair; writer-freeze evidence remains UNVERIFIED.
- No new DDL is needed for the DB0 target defects. Keep EXT-04 disabled until a
  compatible caller/runtime cutover is separately accepted. This receipt does
  not validate newer dev commits or #119/#122/#124. No candidate is newly frozen.
- Đạt's [stack handoff](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#issuecomment-7330439862)
  supplies clean-archive Docker build instructions for `2190c0e`, single-process
  worker, image references and export configuration. Accepted for preparation;
  controlled A/B access and Duy's confirmation of the proposed own-session
  writes, API-only faults and AI budget remain pending. No credentials were
  delivered through this document. G0 is **not pending DB0 repair**.
  Quỳnh [received the receipt for G0 preparation](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/74#issuecomment-7316881751),
  The stack instructions have now been received; access and allowed A/B scope
  must be confirmed before execution.
  G1/G2 NOT RUN; #73 stays Draft. No deployment/test ETA is inferred.

### Local CI repair — 02/12/2026

Follow-up for the eight local failures: isolated PDF boundary tests reproduced
5 failures before any model call. Independent cold-import profiling found
`pdf_parser` taking 3.0–4.4 seconds against a 3-second process deadline and
validator pipeline import taking 2.8–5.5 seconds before validation work in the
initial profile (warm runs were faster). Locked
dependencies matched; no cgroup CPU throttling was recorded in that profile.
The implementation moves the unchanged PDF inspector into `services/pdf_inspection.py`
and the unchanged four-tier worker into `validator/worker.py`. Old PDF exports
retain identity. Deadline values, cancellation, cleanup and fail-closed behavior
are preserved. New subprocess tests guard against SDK/blueprint imports in worker
entrypoints; existing boundary and real-process tests provide behavior coverage.
This is internal startup isolation, not a hosted candidate change. Final checks
and independent review are recorded in the publication comment.

After the split, Docker Linux-native/network-none full backend + blueprint run:
**2813 passed, 457 skipped**, with original deadline settings. New import tests
were separately verified **3 passed** from repository root with `PYTHONPATH`
unset. Backend Ruff passed; mypy passed for 137 source files. Independent review
initially observed two batch timeouts under simultaneous diagnostic load;
serialized follow-up and its limits are reported with the published revision.
That independent serialized batch run passed **19/19**, with 12 real workers
finishing in 1.39–1.88 seconds under the unchanged fixture limits. No guarantee
of completion under arbitrary concurrent load is inferred.
Skipped database/live tests remain unverified.

- The merged CI context failed 12 auth cases: disabled EXT-04 metadata/receipt
  routes intentionally return `404 ERR_EXT04_UNAVAILABLE` before authentication.
  The baseline incorrectly expected 401 with the feature gate off. Production
  dependency ordering and the default-off gate remain unchanged.
- The auth inventory now includes `/api/exam-bank`; its fixture enables the
  rehearsal gate to reach the real auth boundary. Separate disabled-gate tests
  require 404 for anonymous/invalid-token calls and verify no auth/DB transport.
- Docker, network disabled, actual merged source with locked `pypdf==7.2.0`:
  security suite plus `api/test_exam_bank.py`: **348 passed**. Independent
  GPT-6.1 Sol High run: **286 passed** for the changed baseline plus Bank API
  suite. Ruff for the changed test passed after import ordering correction.
  Broad backend/blueprint run on the read-only Windows bind mount: **2801
  passed, 457 skipped, 12 failed**, with PDF inspection/validator process
  deadlines (not auth failures). A Linux-native source rerun is recorded in
  the publication comment. These results do not establish a code root cause
  for the timing failures; no production timeout was changed to mask them.
- These are local tests with controlled substitutes at external boundaries;
  they do not validate hosted JWT/PostgREST or complete G0/G1/G2.
- Duy's [test-data cleanup](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/113#issuecomment-7337444746)
  removed prior sessions/artifacts. Create fresh owner-controlled fixtures in
  the approved scope; historical fixture IDs are not usable acceptance inputs.

### Remaining execution after the handoff

1. Record the actual runtime SHA/images, non-secret config, DB repair identity,
   test URL or clean local setup, controlled A/B principals and permitted fixtures.
   If the runtime differs from `2190c0e`, obtain owner compatibility confirmation
   and rerun affected checks; do not borrow the old receipt for the new head.
2. Hùng runs TASK-12 negatives against the confirmed stack: auth variants/SSE
   ticket boundary, cross-user access and signed-link issuance, 409 conflicts,
   423 mutation lock/replay, export before approval, duplicate export and
   fallback/revert provenance. Execute controlled fault/recovery cases only
   within the confirmed scope; record BLOCKED/NOT RUN for unavailable cases.
   A received smoke result is partial evidence for its exact case, not closure
   of the full SEC12 matrix below.
3. Coordinate SSE/F5/resume and Golden UI-to-artifact evidence with Quỳnh's
   TASK-13; share case/run IDs rather than duplicate or assume ownership of
   that task. Clone/Reuse/shuffle-only remain unverified in the DB0 receipt;
   include only the modes selected by the integration owners for this run.
4. Publish expected/actual/status and sanitized evidence for each case; hand
   failures to the module owner. Full PDF inspection/LaTeX recompilation remain
   NOT RUN for the hosted artifact. Any browser inspection needs Hùng's scoped
   approval under the current working agreement. Duy selects the frozen candidate;
   Đạt hands off the actual deployed SHA/stack. Rerun affected security checks
   before final acceptance.

## Integration checkpoint — lịch sử 25/11/2026

- Author; workflow v0.1 proposed + INPUT-20261109, docs baseline `7b7387f`.
  Đồng bộ `origin/dev@efed79b` vào TASK12 từ `95d957a`, không conflict.
  Candidate đã gồm PR105 Stage3 UI, PR99 recovery marker và PR100 Stage1 UI.
  PR109/110 còn mở và **không nằm trong candidate này**; proposed batching/
  tải file riêng của110 chưa thay contract export của TASK12.
- Delta dev kể từ base tích hợp `ad7c313` chỉ có frontend/docs; backend và SQL
  không đổi. Không chạy lại PG để biến bằng chứng22/11 thành nghiệm thu mới.
  PostgreSQL full chain027/Storage-double trước đó vẫn là receipt có ngày.
- Docker candidate25/11: Ruff PASS; mypy128 files PASS;
  security/API/services/exporter **1349 passed, 2 skipped**,6 cảnh báo, có
  Typst/XeLaTeX thật. Hai module asyncpg thiếu dependency vẫn skip, không phải PG
  hoặc live PASS. Frontend Node22 **607 passed**, lint/build PASS (chunk warning).
- Working delta TASK12 tiếp tục chỉ gồm tests/docs, không đổi production contract.
  Review Đạt273 PASS thuộc `ffeb4f0`, CI5/5 trước đó thuộc `95d957a`; không tự
  gán review/checks đó cho merge head mới. Review độc lập và CI mới ghi tại PR73.
- Chưa có DB0/runtime receipt mới tại handoff chuẩn #101 hoặc Golden #74 so với
  lần tiếp nhận23/11. I-W412-01/02 chưa đủ; I-W412-03 mới nhận kế hoạch, chưa live
  evidence. Giữ PR73 Draft, G0 BLOCKED, G1/G2 NOT RUN; không apply shared DB,
  chọn frozen head thay Duy, bật export hoặc gọi Gemini thật.

## Peer review và tiếp nhận input — 23/11/2026

- Đạt kiểm độc lập đúng candidate `ffeb4f0` (base `ad7c313`): security và
  statistics API **273 PASS**, gồm Golden full/empty, Windows + Typst0.11.1.
  [Review COMMENTED](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#pullrequestreview-6018152739)
  không có finding cần sửa fixture. Không phải GitHub Approve hoặc kiểm lại PG/live;
  số273 của Đạt không cộng với các lượt author/agent bên dưới. CI candidate5/5 PASS.
- I-W412-03: [Quỳnh đã giao kế hoạch kiểm](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/101#issuecomment-7081748500),
  nhận đủ để phối hợp thứ tự SSE/F5/reconnect, partial/retry và fallback riêng.
  **Chưa nhận live evidence**, chưa Accepted/Integrated cho mục tiêu runtime.
  Kế hoạch chạy còn cần runtime/proxy, DB/applied receipts, principals, quota và
  fault scope được xác nhận; ETA TBD. Giữ ID và trao đổi tại handoff chuẩn #101.
- DB0/I-W412-01/02 chưa có receipt/quyết định mới thay checkpoint22/11.
  Chỉ cập nhật tiếp nhận bằng chứng; không đổi contract hoặc tự chọn frozen head.
  PR73 vẫn Draft, G0 BLOCKED, G1/G2 NOT RUN; không apply shared DB/bật export.

## Integration checkpoint — lịch sử 22/11/2026

- Author; workflow v0.1 proposed + INPUT-20261109 (docs baseline `7b7387f`).
  Đồng bộ `origin/dev@ad7c313` vào TASK12 từ `bf04c31`, merge không conflict.
  PR103/104 đã merge: glyph Liberation2 và `w4-export-v2` là code trên dev,
  không còn là dependency chờ merge. Dev cũng có Stage2 PR108 và statistics
  migration027; PR105 Stage3 UI còn là review riêng, chưa nằm trong candidate này.
- Giữ nguyên phạm vi TASK12: negative/security, Golden renderer/bundle oracle và
  snapshot regression; không đổi production contract hoặc áp migration lên DB nhóm.
  Các số ngày20/11 bên dưới chỉ là bằng chứng lịch sử, không tự chuyển sang head mới.
- Sửa fixture auth để giữ dependency graph thật của `get_user_db`: endpoint
  statistics mới xác thực qua dependency lồng này. Override DB bằng Mock cũ làm
  mất bước auth và gây422 giả trong6 ca. Nay guard client factories để kiểm
 401 thật và chứng minh chưa mở DB transport, không đổi code production.
- Docker local candidate22/11: Ruff PASS, mypy128 files PASS;
  security/API/services/exporter **1349 passed, 2 skipped**,6 cảnh báo.
  Hai skip là modules asyncpg thiếu dependency trong image, không là PG PASS.
  Có Typst/XeLaTeX thật. Frontend Node22 **592 passed**, lint/build PASS
  (build còn cảnh báo chunk size). Không cộng các suite chồng lặp.
- PostgreSQL15 disposable internal network: exporter/snapshot/private export/Q01
  **370 passed, 21 subtests passed**, không skip, full migration chain đến027;
  kiểm SQL/RLS/transaction thật, thay JWT/PostgREST bằng SQL transport và Storage
  bằng double. Đây không phải applied receipts DB nhóm hoặc live acceptance.
- Reviewer độc lập **GPT-6.1 Sol High** đã kiểm lại fixture sửa và Golden full/empty
  với compiler thật cùng statistics API: **213 passed**; lượt security/statistics
  rộng hơn **273 passed** (không cộng gộp). Kết luận cuối ghi tại gói review PR73.
- OPS báo ngày21/11 tại [PR74](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/74#issuecomment-7055801711):
  runtime local `6131352`, ledger và bucket private ZIP50MiB có mặt,
  `PRIVATE_EXPORT_ENABLED=false`, thiếu helper026. Đây là receipt có ngày,
  không phải quan sát DB mới ngày22/11 hoặc nghiệm thu runtime `ad7c313`.
- I-W412-01/02/03 vẫn chưa Accepted cho live run: cần runtime/frozen SHA cùng
  applied receipts, backup/restore và GO; controlled A/B principals, fixtures,
  fault/budget scope và producer SSE. Dùng [DB0 handoff chuẩn](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/101#issuecomment-7027700960)
  để bổ sung phần còn thiếu. G0 BLOCKED; G1/G2 NOT RUN; giữ PR73 Draft.

## Integration checkpoint — lịch sử per-version v2, 20/11/2026

- Author; workflow v0.1 proposed + INPUT-20261109. Tích hợp local candidate
  packaging `8dde84e`, phụ thuộc glyph PR103@3f58c23, vào baseline12 `b4d3d4e`.
  `dev` vẫn `e7e0088`. Đây là candidate chưa merge dev, không phải deployed head.
- Theo yêu cầu mới của Hùng, `w4-export-v2` có mỗi mã một PDF/TeX/MD:
  đề → ma trận đáp án riêng mã → lời giải; PDF/TeX ngắt trang trước ma trận.
  Golden oracle cập nhật chính xác N PDF và tổng3N+3 entries, giữ cả hai fixture
  full/empty, hash/size, revision/session, không duplicate và thêm format v2.
- v2 tạo packaging identity mới; giữ nguyên ledger/object v1, không overwrite.
  Exporter331 PASS (có XeLaTeX thật); PostgreSQL full chain026 **368 passed,
  1 skipped, 21 subtests** trên branch packaging. FE Docker Node22 **560 passed**,
  lint/build PASS. Không cộng các suite chồng lặp.
- GPT-6.2 Sol High đã review layout/identity/FE và recheck F01 cache URL cũ,
  F02 footer trang; không còn actionable finding. Reviewer độc lập chạy PG v1/v2
  **1 PASS**,331 exporter và11 controller; đã kiểm trang/ma trận trên20 tài liệu
  Typst/XeLaTeX. Đây không phải GitHub Approve hoặc live acceptance.
- Combined TASK12 security/API/services/exporter với actual Typst/XeLaTeX:
  **1332 passed, 2 skipped**,6 cảnh báo; Ruff PASS, mypy128 PASS. Hai skip là
  modules asyncpg không có dependency trong image, không phải PASS live DB.
  Reviewer GPT-6.2 Sol High rerun độc lập Golden v2 **2/2 PASS**, xác nhận fixture
  gốc không đổi và oracle đủ3N+3 entries; không có actionable finding.
  I-W412-01/02/03 và G0/G1/G2 vẫn chưa đủ input; giữ Draft, không deploy/activate.

## Integration checkpoint — lịch sử v1, 20/11/2026

- Author; workflow v0.1 proposed + INPUT-20261109, docs baseline `7b7387f`.
  Tích hợp local `origin/dev@e7e0088` vào head12 `1436bcf`, merge sạch,
  chưa commit/push. PR82/83/91/101 đã merge; candidate có migration026.
- RENDER12-01 đã hết tái hiện trên combined tree: giữ nguyên hai fixture Golden
  (solution đầy đủ/rỗng), bỏ strict XFAIL và bắt buộc compile thành công. Kiểm thêm
  đủ `2N+1` PDF, magic bytes, revision/session của manifest, tập entry và SHA256/
  kích thước từng entry ZIP. **2/2 PASS** với Typst0.11.1. Đây là renderer/bundle
  regression; không phải toàn luồng Golden hay nghiệm thu G0/G1/G2.
- Docker local: Ruff PASS; mypy **128 files PASS**; security/API/services/exporter
  **1325 passed, 3 skipped**, không còn XFAIL, 8 cảnh báo. Skip: hai module asyncpg
  không có dependency trong image kiểm và XeLaTeX. Image kiểm cũ chưa có font fix92;
  kết quả compile thành công không chứng minh glyph được vẽ đúng.
- PostgreSQL15 isolated, full migration chain đến026: exporter/snapshot/private
  export/Q01 **362 passed, 1 skipped** (XeLaTeX), **21 subtests**, 2 cảnh báo.
  SQL/RLS/transaction thật qua test transport; Storage/JWT/PostgREST vẫn là double.
- OPS ngày20/11 đã báo runtime candidate `e7e0088` và private bucket/ledger có mặt.
  Đây là báo cáo có ngày, chưa phải TASK12 live acceptance. Read-back báo thiếu
  `_generation_question_policy` (026); cần applied manifest cùng candidate, backup/
  forward-only GO trước thay đổi DB. Không tự apply DB, bật export hoặc sửa cloud.
- I-W412-01/02/03 còn cần controlled A/B principals, fixtures/fault/budget scope,
  config/applied manifest đầy đủ và producer SSE trên cùng runtime. Giữ PR73 Draft;
  không đánh dấu TASK12 Done. Review độc lập sau thay đổi được ghi bổ sung bên dưới.
- Prospective integration với image fix glyph92 (nhánh riêng, chưa merge/push):
  cùng security/API/services/exporter **1325 passed, 3 skipped**, 6 cảnh báo.
  Golden full/empty đều compile và đủ file; sau review tăng guard kiểm chính xác
  cả TeX/MD/README/manifest, count và duplicate entries, rerun **2 passed**.
  Đã xem PDF exam/solutions/matrix với font mới; không coi compile/PDF magic bytes
  là bằng chứng glyph. Kết quả chi tiết fix92 nằm ở plan của nhánh tương ứng.
- M4/M5 độc lập **GPT-6.2 Sol High**, 20/11: security **256 passed** ở vòng đầu;
  finding F12-01 (thiếu oracle độc lập cho TeX/MD trong Golden) đã sửa bằng exact
  entry/count ở trên và reviewer rerun **2/2 PASS**. Reviewer xác nhận không còn
  finding cần sửa trong phạm vi; đã xem thêm PDF Golden và bộ20 câu với font mới.
  Reviewer không chạy lại PG/live; kết quả author và review không cộng gộp.
  Đây là xác minh local, không phải GitHub Approve hoặc chấp nhận G0/G1/G2.

## Integration checkpoint — lịch sử 18/11/2026

- Author, workflow v0.1 proposed + INPUT-20261109. Đồng bộ `dev@43e1e26`
  (07/#58, 08/#63, Resume/#66 và UI/#84 đã merge; có migration025).
  Merge local sạch, không còn tái hiện conflict GitHub từng báo. PR73 hiện base
  `dev`; giữ Draft cho tới khi compiler và các gate tích hợp được kiểm đủ.
- [Re-review #82](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/82#pullrequestreview-5953968554)
  tại `af0cb4f`: APPROVED cho converter scope. Exporter/security **320 passed,
  1 skipped** (XeLaTeX), Ruff PASS; sáu probe lồng nhau compile thật. Overlay
  converter lên fixture Golden gốc của12 vẫn cho **2 XPASS(strict)**. Đây là
  bằng chứng prospective; #82 chưa merge vào dev khi chụp checkpoint, nên giữ
  strict markers trên nhánh hiện tại. Gỡ sau khi tích hợp và rerun thành công.
- [Review #83](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/83#pullrequestreview-5953968992)
  tại `05d8289`: APPROVED cho preparation/handoff. **24/24 checksum Git blob**
  khớp inventory rehearsal `ad87643`; query chỉ đọc được kiểm tĩnh. Không chạy
  catalog/shared runtime trong lượt này. Inventory final phải tính từ candidate
  chung, gồm025; không coi inventory rehearsal là applied manifest.
- Duy/Đạt đã COMMENT không có finding bắt buộc mới trong baseline12 `5890c05`;
  chưa GitHub Approve hay live acceptance. OPS báo ngày17/11 còn thiếu020 và
  bucket export; đây là quan sát có ngày, không thay read-back hiện tại.
- I-W412-01/02/03 tiếp tục cần common runtime/applied manifest, private bucket/
  ACL/limits, controlled A/B principals và safe fault/budget scope, producer SSE.
  Runtime vẫn disabled. Không apply DB/cloud, không tự merge dependency hoặc
  đổi PR/issue descriptions. G0/G1/G2 chưa được nghiệm thu.
- Kiểm combined tree trên Docker local/Python3.11/Typst0.11.1: Ruff PASS,
  mypy **128 files PASS**; security/API/services/exporter **1289 passed,
  3 skipped, 2 xfailed**, 8 cảnh báo hiện có. Skip: hai module asyncpg chưa
  có dependency trong image, XeLaTeX. Không tính strict XFAIL là Golden PASS.
- PostgreSQL15 isolated + exporter/snapshot/private export: **328 passed,
  1 skipped** (XeLaTeX), **21 subtests**, 2 cảnh báo. Fixture áp full chain
  đến025, gồm SEC12-08, ba Preview parity cases, concurrency/replay/recovery/
  rollback. SQL/RLS thật qua test transport; private PDF/Storage là double.
  Không có thay đổi product/test logic trong lượt sync này.

## Integration checkpoint — lịch sử 16/11/2026

- Author, workflow v0.1 proposed + INPUT-20261109 (`7b7387f`). Đã đồng bộ
  dependency08 `ad87643`, gồm `dev@26af798`: PR49 Preview và PR81/migration024
  đã merge. PR58/PR63 chưa merge; PR73 tiếp tục Draft/stacked trên08.
- Policy hiện hành là [Issue80](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/issues/80):
  nguồn tái sử dụng thiếu lời giải dùng `Không có lời giải cho câu hỏi này.`;
  AI vẫn phải có lời giải validated, mọi câu vẫn cần teacher approval. Ngoại lệ
  empty có provenance của07/08 chỉ còn cần cho dữ liệu lịch sử.
- [Incident75 đã có báo nghiệm thu](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/issues/75#issuecomment-6907435471).
  Không giữ NO-GO cũ làm blocker chung; vẫn chưa có bằng chứng applied020/024,
  private bucket và export runtime của cùng candidate để thay I-W412-01/02/03.
- **RENDER12-01:** overlay riêng converter PR82 `7965b29` lên TASK12 giữ nguyên
  fixture và strict marker: **2 XPASS(strict)** với Typst0.11.1. Cả hai bundle
  đã tạo thành công; đây là prospective compiler proof, không phải PASS của
  nhánh hiện tại hoặc Golden E2E. Không thay fixture, không sửa nhánh Tâm.
- [Review PR82](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/82#pullrequestreview-5920320208)
  yêu cầu sửa F82-01: `alignedat` đưa tham số số cột vào công thức. Giữ nguyên
  hai strict XFAIL ở12 đến khi bản compiler được chấp nhận/tích hợp; sau đó rerun
  và gỡ marker. Runtime vẫn disabled; chưa nghiệm thu toàn luồng hay retarget `dev`.
- Checkpoint phía dưới là lịch sử trước tích hợp; trạng thái producer/incident
  hiện hành theo mục này. Không suy GitHub approval trên head cũ thành xác minh
  head mới; không sửa PR/issue descriptions hoặc apply shared DB/cloud.
- Kiểm lại combined tree: Ruff PASS, mypy **128 files PASS**;
  `pytest backend/tests/security backend/tests/api backend/tests/services backend/tests/exporter`
  với Typst thật: **1286 passed, 3 skipped, 2 xfailed**, 8 cảnh báo hiện có.
  Skip: hai module asyncpg không có dependency trong image, XeLaTeX. Hai XFAIL
  vẫn đúng lỗi compiler hiện tại; không phải Golden PASS. SEC12-08 trên PostgreSQL15
  áp chain đến024: **1 passed, 10 deselected**, 2 cảnh báo; cả ba route trước
  approval không claim/build/upload/sign. Không có thay đổi testcase/product code
  trong lượt đồng bộ này.

## Q01 và checkpoint tích hợp — lịch sử trước dev integration, 16/11/2026

- Author mode, workflow v0.1 proposed + INPUT-20261109 (docs `7b7387f`).
  Baseline hiện tại: merge `2329eaf`, dependency08 `1d61406`, dependency07 `1c01ad3`,
  đồng bộ `dev@a379ec1`. PR73 vẫn Draft/stacked trên nhánh08; không sửa description.
- Q01 của Duy đã chốt; matrix SEC12-17 theo ngoại lệ provenance của07/08, không
  yêu cầu solution cho mọi câu nữa. AI/regenerated vẫn phải có solution; fallback/
  Original Clone chỉ rỗng khi được xác minh. Human approval vẫn bắt buộc.
- Q20 đã chốt local `.artifacts/<run-id>/` ignored; Docker local được dùng cho
  Golden. Không đợi shared evidence store hoặc HTTPS. I-W412-01/02/03 đã Requested;
  runtime/config, actual ledger, controlled principals, private bucket/fault scope
  và producer SSE còn thiếu cho tích hợp thật, không hỏi lại quyết định Q01/Q20.
- **RENDER12-01 / TASK-306 — BLOCKED Golden:** fixture gốc có `\int` hiện gây
  Typst `unknown variable: nt`, cả khi solution đầy đủ và khi rỗng. Đây là lỗi
  đã tái hiện, khác với thiếu input. Converter thuộc Tâm; không sửa nguồn ngoài
  ownership. Test `security/test_golden_renderer_regression.py` giữ nguyên math,
  dùng compiler thật và strict expected failure chỉ cho lỗi này. Lỗi khác FAIL;
  compiler được sửa sẽ XPASS(strict) để yêu cầu kiểm lại và gỡ marker.
- Probe độc lập chỉ trong bộ nhớ: đổi control-word integral thì tiếp tục lỗi
  `dx`, rồi `Oxyz`; sau chuyển cả hai nhóm chữ theo cú pháp Typst thì compile được.
  Đây là chẩn đoán, không đề xuất hard-code thay nội dung đề. Owner cần giải pháp
  xử lý cú pháp có nguyên tắc và regression cho cả hai biến thể Golden.
- Chỉ các fixtures HTTP nhỏ ở08 đã kiểm Typst thành công; test private PG dùng
  PDF/Storage double và source ZIP/manifest thật. Không gọi chúng là Golden PASS.
- Review độc lập gpt-6.1-sol high trên `2329eaf` + delta12: **307 passed,
  2 xfailed**, 3 cảnh báo; không có actionable finding mới trong phần 07/08/12.
  Hai XFAIL đúng RENDER12-01, không phải PASS. PostgreSQL SEC12-08 rerun **1 passed**
  (10 deselected, 2 cảnh báo): unapproved cả ba routes không claim/build/upload/sign.
  Author full security/API/services/exporter: **1.223 passed, 3 skipped, 2 xfailed**,
  8 cảnh báo. Skip: hai module asyncpg không có dependency trong image này và
  XeLaTeX; không suy thành kiểm DB/renderer đã đạt. Ruff pass, mypy128 pass.
  TASK12 chưa Done,
  không apply DB chung (Issue75 NO-GO), không bật runtime hoặc merge PR.

## Phạm vi và kế hoạch (M2)

- Owner: Hùng. Chế độ author; workflow v0.1 proposed + INPUT-20261109.
- Nguồn: [phân công W4](W4_ASSIGNMENT.md), [chi tiết task 12](W4_TASK_DETAIL.md#w4-mvp-12--securitynegative-smoke--frozen-head-regression).
- Baseline lịch sử 15/11: `f74e34c74cfbc2b24f7fb28da02fad02458f896e` + các thay đổi test TASK-12 trong working tree; ngày kiểm 15/11/2026 (UTC+7).
- Nhánh `test/w4-mvp-12-security-baseline` tách từ head task08 trên, **có dependency PR58/PR63 chưa merge**. Draft PR tạm base vào `feat/w4-mvp-08-private-export` để diff chỉ chứa TASK-12; chuyển base về `dev` sau khi dependency merge và kiểm lại phạm vi ảnh hưởng. Không trình bày kết quả này như kiểm `dev` hay deployed head.
- Được làm: thêm test, chạy local/DB tạm, lập bằng chứng và danh sách đầu vào. Không thay product contract, migration, cloud hoặc description PR/issue.
- Thứ tự: đối chiếu coverage → bổ sung khoảng trống HTTP/DB đã có contract → chạy baseline → khi có môi trường, chạy integrated smoke → rerun trên frozen head và giao task13/21.
- Các mốc 12/11 baseline và 14/11 regression trong phân công đã qua; bản này không tự đổi deadline hoặc nhận G0/G1 đã đạt.

## Đầu vào và bàn giao

Bảng này là nơi tổng hợp input TASK-12. Các ID dưới đây đã **Requested** tại [PR73](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#issuecomment-6890215490). Requested không đồng nghĩa Delivered/Accepted; ETA và input cụ thể chưa được xác nhận đầy đủ.

| ID | Người cung cấp / nhận | Điều kiện đủ dùng | Hiện có / còn thiếu |
|---|---|---|---|
| I-W412-01 | Duy + Đạt → Hùng | Candidate/frozen FE/BE SHA, manifest migrations thực áp, config/runtime export và môi trường Docker local hoặc deployed được phép test | Đã nhận DB0 receipt/catalog và stack handoff: Docker clean archive `2190c0e`, image/config references, worker topology. Accepted cho preparation; Duy đã duyệt scope/budget, xem checkpoint 03/12 ở đầu file. Còn controlled A/B access và xác minh runtime thực tế. Không chọn dev mới thay candidate. ETA chạy TBD. |
| I-W412-02 | Đạt hỗ trợ OPS, Duy auth/RPC → Hùng | Hai tài khoản kiểm soát được, session riêng của A/B; approved/unapproved/partial fixtures; private bucket và cách gây lỗi an toàn | Đã nhận smoke A/B và private Storage trong DB0 receipt. Scope ghi/fault và budget đã được Duy duyệt tại checkpoint 03/12; không hỏi lại. Còn cách truy cập controlled A/B cho lượt kiểm độc lập của Hùng và tạo fixture mới bằng API trong phạm vi đã duyệt. Không gửi credential/token lên GitHub hoặc dùng lại fixture đã bị cleanup. ETA TBD. |
| I-W412-03 | Quỳnh SSE, Hùng consumer | Đường SSE triển khai, fixture reconnect/retry/fallback và kết quả kỳ vọng theo contract | Received/accepted một phần: G0 `w4-task13-20261202-g0-2190c0e-01` ghi SSE 200/final 3/3 và F5/Resume sau export; nguồn và giới hạn ở checkpoint 03/12. Blueprint retry không phải generation retry. Reconnect khi đang sinh, partial/retry-generation, fallback live và B gọi API cấp link ZIP vẫn NOT RUN. G1 chờ baseline TASK-12 cùng candidate/runtime/DB; còn controlled A/B access và runtime verification, không còn chờ duyệt scope/budget. ETA TBD. |
| Q13 / Q20 (ID gốc W4_TASK_DETAIL) | Hùng + Duy + Đạt; người nghiệm thu theo phân công | Chốt nơi lưu, quyền xem, retention/consent và hình thức evidence sanitized | Q20 **Decided/Accepted** theo [Duy 16/11](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/74#issuecomment-6904736595): raw ở `.artifacts/<run-id>/` ignored local, commit testcase synthetic và summary sanitized; không cần shared evidence store/HTTPS để chạy Golden local. Không lưu token/link còn hạn; private bucket thật vẫn cần khi kiểm Storage. |

Đầu ra: matrix + kết quả/giới hạn cho Quỳnh (13) và Đạt (21); Duy review auth/RPC. Đạt đã có [review độc lập COMMENT](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#pullrequestreview-5910075363) trên baseline cũ; đây không phải GitHub Approve hoặc xác minh head mới. Cần rerun/xác minh phạm vi thay đổi trước DoD.

## Ma trận baseline

Local evidence and `BLOCKED live` entries below belong to the historical baseline;
Hùng has not rerun this matrix on the hosted candidate in this documentation refresh.
The received DB0 smoke covers only the exact actions listed in the current
checkpoint above; it does not replace the remaining tests in any whole SEC12 case.

`PASS local` chỉ áp dụng cho lớp được ghi. `BLOCKED live` là thiếu đầu vào để chạy tích hợp, không phải lỗi product đã tái hiện. Mỗi dòng vẫn phải rerun trên frozen head trước nghiệm thu. Test HTTP dùng TestClient/fixture; các ca PostgreSQL dùng SQL thật nhưng thay JWT/PostgREST bằng SQL transport. Không dùng số lượng test để suy ra coverage live.

| Case ID | Action / expected HTTP và invariant | Bằng chứng local | Kết quả local / phần tích hợp |
|---|---|---|---|
| SEC12-01 | Các route session/user thiếu/sai Bearer: 401 + challenge, không gọi DB | `security/test_w4_negative_baseline.py::test_w4_registered_routes_fail_closed_before_database` (30 route-method × 6 input) | PASS local; BLOCKED live JWT hết hạn/sai chữ ký |
| SEC12-02 | Ticket SSE không tồn tại: 401, không mở stream/lookup owner | Cùng module, `test_w4_unknown_sse_ticket_cannot_reach_owner_lookup` | PASS local; BLOCKED proxy/browser |
| SEC12-03 | User B không đọc session/content của A, không export hoặc xin link tải | `migrations/test_export_snapshot_pg.py::test_real_rls_hides_session_and_every_content_table_from_foreign_owner`; `test_private_export_pg.py::test_http_sql_owner_and_replay_boundary` | PASS SQL/RLS + HTTP/SQL; BLOCKED live identities |
| SEC12-04 | Ownership guard từ chối: 403 khi thấy foreign row; RLS che row: 404; không lộ artifact | `api/test_ownership.py`, `api/test_review_snapshot.py` (403/404); `exporter/test_snapshot_reader.py`; SEC12-03 | PASS local; giữ status theo contract endpoint, không ép mọi endpoint 403 |
| SEC12-05 | Confirm-source revision/key xung đột: 409, không ghi lại hoặc chạy worker trái phép | `api/test_confirm_source.py` (mismatched revision, changed source, idempotent replay) | PASS fixture; BLOCKED deployed RPC/worker |
| SEC12-06 | Generate trùng lúc active: 409, không schedule job mới | `api/test_generation_jobs.py::test_duplicate_state_conflict_does_not_schedule_job` | PASS fixture; BLOCKED producer live |
| SEC12-07 | Sau approval, mutation mới: 423; replay cùng action đã commit trả receipt, không ghi action mới | `api/test_review_rpc_http.py::test_http_action_key_replays_after_lock_but_new_action_is_locked`; PG locked writers / generation fencing | PASS HTTP fixture + SQL locks; BLOCKED toàn chuỗi live |
| SEC12-08 | Trước approval, export/status/download-url: 409; không claim/build/upload/sign, session không đổi | `migrations/test_export_snapshot_pg.py::test_task12_unapproved_http_export_never_claims_uploads_or_signs` | PASS HTTP/SQL; BLOCKED live |
| SEC12-09 | Input sai bị từ chối theo endpoint; không mutation | `api/test_ingest.py` zero-mutation 422; private HTTP body injection 400 | PASS local; không đồng nhất mọi input thành 422 |
| SEC12-10 | Duplicate export/claim race: một build authority, replay ready dùng cùng artifact | `migrations/test_private_export_pg.py` concurrent claims, complete replay, HTTP replay; `exporter/test_private_export.py` parallel request | PASS SQL/service; BLOCKED nhiều worker triển khai thật |
| SEC12-11 | Mất response upload/complete: giữ unknown checkpoint, reconcile; không báo rollback giả hoặc upload mù | `test_private_export_pg.py` response-loss/recovery tests; `exporter/test_private_http.py::test_lost_upload_response_requires_status_reconciliation` | PASS SQL/fake Storage; BLOCKED Storage thật |
| SEC12-12 | Upload lỗi/Storage 404 mơ hồ: không publish ready hay rebuild sai; RPC hoàn tất lỗi rollback ledger | `test_private_export_pg.py` ambiguous404, recovery network, lifecycle rollback; `test_private_export.py` upload failure | PASS SQL/fake Storage; BLOCKED SDK/Storage deployment |
| SEC12-13 | Thiếu config export/service key: fail closed, không mở HTTP client hay tạo privileged client | `security/test_w4_negative_baseline.py::test_w4_incomplete_export_config_never_opens_privileged_transport` (6 cấu hình: disabled, thiếu từng timeout, sai bucket, thiếu URL/key) | PASS local; thiếu service-role trên target chưa kiểm |
| SEC12-14 | Client không gọi privileged RPC/ghi ledger/ghi đè object export được | `test_private_export_pg.py` RPC ACL/forged-role/ledger RLS + restrictive Storage mutation policy | PASS PG policy fixture; BLOCKED Supabase/PostgREST/Storage ACL thật |
| SEC12-15 | Mỗi lần cấp link đều kiểm owner; TTL 3600, no-store; bucket private và URL hết hạn bị từ chối | Private service/HTTP tests kiểm reauthorize/TTL/header; SEC12-03 kiểm B không xin link | PASS local issuance; BLOCKED direct-object/TTL enforcement thật. URL đã cấp là bearer, không kiểm lại user khi mở |
| SEC12-16 | SSE ticket single-use, owner thay đổi 403, stale/future cursor 409/resync, reconnect không leak stream | `api/test_generation_stream.py` | PASS fixture; BLOCKED proxy/browser/Supabase live |
| SEC12-17 | Fallback/revert warning, provenance/flags và thiếu solution phải hiện đúng, không xuất đề sai | `exporter/test_private_q01.py`, `migrations/test_export_q01_pg.py`, `migrations/test_private_export_q01_pg.py`: AI thiếu solution fail closed; fallback/clone rỗng chỉ khi provenance hợp lệ; giữ mục lời giải rỗng | PASS consumer/SQL và Typst fixture; producer code/022 đã tích hợp. **PARTIAL toàn case**: chưa chứng minh toàn chuỗi producer → review → preview → export trên runtime chung |
| SEC12-18 / RENDER12-01 | Fixture Golden gốc phải tạo đủ PDF/TeX/MD/manifest cho cả solution đầy đủ/rỗng | `security/test_golden_renderer_regression.py` (Typst thật, positive assertions và kiểm checksum/entry) | **PASS renderer/bundle local 20/11**; lỗi compiler cũ đã hết sau tích hợp82. Chưa phải Golden E2E hoặc bằng chứng glyph92 |
## Cách chạy lại

Tại root, dùng môi trường backend đã cài dependencies; chỉ dùng test values, không cần API key thật:

```powershell
$env:PYTHONPATH = "$PWD/backend;$PWD/backend/tests/migrations"
$env:SUPABASE_URL = 'https://mock.supabase.co'
$env:SUPABASE_ANON_KEY = 'mock-key'
$env:SUPABASE_SERVICE_ROLE_KEY = 'mock-key'
python -m ruff check backend/tests/security backend/tests/migrations/test_export_snapshot_pg.py
python -m pytest backend/tests/security backend/tests/api backend/tests/services backend/tests/exporter -q -rs
$env:RUN_POSTGRES_MIGRATION_TESTS = '1'
python -m pytest backend/tests/migrations/test_export_snapshot_pg.py backend/tests/migrations/test_private_export_pg.py -q -rs
```

Hai module PostgreSQL yêu cầu Docker CLI (`DOCKER_BIN` nếu ngoài PATH) và image `postgres:15-alpine`; tự tạo container/DB tạm, không nhận URL DB chung. Xem [harness PostgreSQL](../../backend/tests/migrations/README.md). Các suite `services/*real_db*` có opt-in riêng; skip của chúng không phải PASS. Typst/XeLaTeX có thể skip nếu thiếu compiler. Chỉ chạy trên môi trường kiểm soát, không đưa key thật vào command/output.

Trên máy Hùng, baseline dùng Docker image local `export07-backend-check:20261112`, backend mount read-only, network none, fake Supabase settings; PG dùng `postgres:15-alpine` trên mạng Docker internal, SQL transport thay HTTP, không gọi cloud. Harness SQL transport nằm ở scratch local, không phải công cụ bàn giao; lệnh chuẩn ở trên dùng Docker CLI của suite. Image local này không được coi là manifest deployment.

## Kết quả author và việc còn lại (15/11/2026)

- Security suite cuối: **248 passed**, 3 cảnh báo deprecation; gồm **188 checks mới** (180 auth variants + inventory + SSE + 6 missing-config). Log cục bộ ignored `scratch/task12-security-final.log`.
- Security + API + services + exporter trước 6 ca missing-config cuối: **1.173 passed, 3 skipped**, 8 cảnh báo deprecation; log cục bộ ignored `scratch/task12-local-baseline.log`. Sáu ca mới được kiểm trong security run cuối ở trên; không cộng thành một lần run tổng giả định. Các skip không được tính là bằng chứng DB/renderer.
- PostgreSQL + exporter sau khi thêm SEC12-08: **277 passed, 2 skipped, 21 subtests passed**; 2 cảnh báo harness/TestClient, log cục bộ ignored `scratch/w4-08-pg-harness/results.log`. Hai skip là XeLaTeX và preview repository chưa tích hợp; không nhận coverage cho chúng. Ca SEC12-08 mới đạt, không thay RPC/product code.
- Ruff check hai file test đạt. Code sản phẩm không thay đổi nên không chạy lại mypy của app cho thay đổi chỉ test/docs.
- Không commit raw log, signed URL, token, PII hoặc ZIP thật. Chưa có deployment test, Gemini thật, Golden E2E hoặc frozen-head sign-off.
- Baseline này sau đó đã được Đạt kiểm độc lập COMMENT (link ở trên); không suy thành approval/head mới/deployed proof. TASK-12 **chưa Done**, chưa đủ điều kiện xác nhận G0/G1.

Khi nhận đủ input: ghi SHA frontend/backend, manifest migration/config không chứa secret, thời điểm UTC+7 và case-id/request-id sanitized; chạy A positive trước B negative, so state/DB trước-sau. Ghi expected/actual/status cho từng case, lỗi có PR/owner và retest. Request-id dùng giá trị server thực cấp nếu có; không giả định header chưa có trong contract. Evidence có link tải phải xóa toàn bộ URL/query/token còn hiệu lực. Duy/Đạt xác nhận frozen candidate rồi rerun phạm vi liên quan trên đúng head; thay đổi sau đó phải kiểm lại.
