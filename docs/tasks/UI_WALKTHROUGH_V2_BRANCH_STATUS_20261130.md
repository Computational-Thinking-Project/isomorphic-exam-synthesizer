# Snapshot task và hướng code phục vụ tích hợp UI v2

Ngày kiểm: **30/11/2026, UTC+7**. Đây là snapshot phục vụ [M2 tích hợp](UI_WALKTHROUGH_V2_INTEGRATION.md), không thay M1, EXT v3.1 hoặc tracker của từng owner. Không tự đánh dấu task Done, cập nhật PR hoặc đổi phân công.

## 1. Căn cứ và mức bằng chứng

- Đọc trực tiếp GitHub REST qua connector: danh sách branch hiện hành (25 branch), PR đang mở (14 PR), 35 PR closed cập nhật gần nhất, changed files của #114/#116/#121/#122 và Conversation #112/#114/#116/#121. Không coi ref `origin/*` còn local là branch chắc chắn vẫn tồn tại trên GitHub.
- Đối chiếu SHA remote với các ref local liên quan; dùng `git show`/`git diff` đọc nhánh mà không checkout, merge, fetch hoặc prune. Kiểm sâu nhất ở Stage 1 và delta PDF; các phần khác là inventory/head/contract, không phải code review toàn bộ.
- Đã đọc workflow **v0.1 proposed + INPUT-20261109**, EXT v3.1, code route/controller/UI liên quan. Kết quả tests/CI nêu trong PR vẫn là bằng chứng của author/GitHub tại head đó, chưa được chạy lại trong lượt lập plan.
- Snapshot GitHub có thể thay đổi sau lượt kiểm. Các link blob bên dưới ghim SHA; PR links dùng để đọc trạng thái mới hơn.

## 2. Checkout và nền tích hợp

| Mục | Trạng thái thực tế |
| --- | --- |
| Nhánh đang làm | `feat/integrate-ui-walkthrough-v2-stage1` |
| HEAD local | `7c1007fbc27429f6b6e53ef664c665848901d2d5` |
| Remote cùng nhánh | `a8c23003fa601aa556c14baf501a5e8f40b73771`: local hơn 2 commit về ignore/tracking |
| Remote nhánh prototype | `feat/ui-walkthrough_v2@7c1007f` |
| Nền chung với dev mới | `b19eb0c1b489260eed9af42e7246699145d12c9f` (merge EXT-01) |
| Remote dev hiện hành | `34604c5b9d` (#110 batch generation/download formats đã merge) |
| So sánh HEAD với dev | `HEAD...origin/dev`: 9 commit phía HEAD, 1 commit phía dev; chưa đưa commit dev còn thiếu vào nhánh hiện tại |
| Local dev | `efed79b`, chậm hơn remote dev 3 commit; không dùng local dev làm nguồn tiến độ mới nhất |
| Working tree lúc bắt đầu audit | Không staged/tracked modification hoặc untracked hiện trong status; các thư mục ignore vẫn cần bảo toàn |

Không có thao tác đồng bộ nền hoặc đổi branch trong lượt này. Hai file snapshot/M2 là thay đổi tài liệu mới sau audit.

## 3. Từng branch hiện còn trên GitHub

SHA rút gọn là head tại lượt kiểm. Merged nghĩa là GitHub có `merged_at`, không phải đã rollout hoặc nghiệm thu toàn luồng.

| Branch / head | Task, PR và tiến độ có bằng chứng | Hướng code và tác động tới UI v2 |
| --- | --- | --- |
| `dev` / `34604c5` | Nền tích hợp; #109, #111, #110 đã merge | Lấy state/contract sản phẩm hiện hành; cần đồng bộ commit #110 trước implementation |
| `main` / `0c152a9` | Initial commit, không phải nền phát triển đang dùng | Không lấy main làm base |
| `feat/integrate-ui-walkthrough-v2-stage1` / remote `a8c2300`, local `7c1007f` | Chưa thấy PR mở cho nhánh này; mới có prototype/ignore, chưa implementation UI v2 trong frontend sản phẩm | Nhánh của M2 này; bắt đầu bằng Stage 1 và nền visual có scope |
| `feat/ui-walkthrough_v2` / `7c1007f` | S00–S05/Summary mock; nguồn hình/motion, chưa native acceptance | Dùng source/tokens/runtime hiện hành, không copy fixture hoặc demo router vào frontend |
| `feat/ext-01-review` / `a3153c4` | [#111](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/111) **merged**, merge commit `b19eb0c` | Review theo candidate/snapshot, reject/revert/recovery, readiness; giữ logic này khi làm Stage 3 sau |
| `feat/dat-question-batch-formats` / `94e2c2c` | [#110](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/110) **merged** vào `dev@34604c5` ngày30/11 | Generation batch các mã theo câu nguồn; tải từng định dạng. Đây là delta dev nhánh UI hiện chưa có |
| `feat/ext-02-reuse-shuffle` / `54558e0` | [#112](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/112) **Draft, đã có code**, chưa merge | `generation_mode`, shuffle-only, confirm copies, reuse original/version, capacity guard. Đã ghép dev #110. Stage 2 và entry Reuse phải theo mode/next_step thực |
| `feat/ext-04-bank-finalize` / `bda1b48` | [#114](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/114) **Ready, chưa merge** | Backend Settings/Bank/metadata/Approve/receipt/DELETE; rehearsal có code và evidence. Q05 DB đích/cutover, Reuse và Export G5 còn pending |
| `codex/ext04-ui-foundations` / `7c07bf2` | [#119](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/119) **Draft, có frontend** | Settings tám field metadata, sparse/null PATCH, account guards; tách save metadata và default số mã local. Chưa API/DB acceptance |
| `codex/ext04-preview-receipt` / `9b5e9f6` | [#122](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/122) **Draft, có frontend** | Preview submit revision opaque, GET receipt recovery, màn sau duyệt; route/caller sau cờ `VITE_EXT04_FINALIZE_ENABLED`. Cờ chưa được mặc định bật khi port UI |
| `docs/ext-03-export-omr-plan` / `f6b6604` | [#113](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/113) **Draft, docs** | M2 Export/OMR và I-EXT-05; code chia sang #115/#117/#118, G5 runtime còn chờ |
| `feat/ext-03-r09-provenance` / `82e23f0` | [#115](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/115) **Draft, regression tests** | G1 tái hiện R09 mixed-policy/lời giải rỗng; chưa nhận product fix hoàn tất |
| `feat/ext-03-g4-print-layout` / `951c841` | [#117](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/117) **Draft, có code** | G4 cấu hình `visible_fields`, `written_boxes`, formats; phần thuần, chưa route/identity G5 |
| `feat/ext-03-g3-bank-snapshot` / `3791f7f` | [#118](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/118) **Draft**, base là `feat/ext-03-g4-print-layout` | G3 đọc frozen Bank snapshot/legacy projection, revision opaque. Chưa nối reader mới vào HTTP Export; không merge như nhánh độc lập trên dev mà bỏ qua base |
| `feat/ext-03-export-ui` / `5cfb10f` | [#116](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/116) **Draft, đã có code** | Export form, config identity/reload, written-box preview, tải đáp án riêng; OMR khóa tới in/chấm thật. Body/M2 còn nói chuẩn bị code, chậm hơn diff thực |
| `feat/pdf-input` / `4003adc` | [#121](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/121) **Draft, đã có code** | PDF parser/Gemini, migration030 receipt, frontend idempotency/reconcile. Sửa trực tiếp Stage1SourcePanel/sourceIngestion/ingestion service. Body còn mô tả commit khởi tạo rỗng; không dùng nó để kết luận chưa code |
| `feat/statistics-vite-mock` / `b650fc3` | Có code/diff; không thấy PR mở tương ứng trong14PR hiện hành | Statistics UI, service/API/migration027, dev mock transport, Vite/config/App/Dashboard có delta. Chỉ ghép theo phần cần và kiểm fixture tách runtime; sign-off trong doc nhánh không thay GitHub approval |
| `feat/issue-70-per-question-policy` / `a6d525e` | [#101](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/101) **merged** | Chính sách biến đổi frozen theo câu; không đổi sang mode giả của prototype |
| `codex/issue-92-per-version-documents` / `8dde84e` | [#104](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/104) **merged** | Đóng gói tài liệu theo từng mã; giữ khi triển khai Export v2 sau |
| `fix/issue-92-vietnamese-pdf` / `3f58c23` | [#103](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/103) **merged** | Font/glyph PDF tiếng Việt; không thay font PDF bằng font UI |
| `docs/ops-20261117-input-handoff` / `05d8289` | [#83](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/83) **merged** | Checkpoint OPS lịch sử, không là bằng chứng DB đích đã áp EXT/PDF mới |
| `test/w4-mvp-12-security-baseline` / `86f93b5` | [#73](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73) **Draft** | Security baseline và live matrix; chưa chứng minh release security gate toàn bộ đạt |
| `test/w4-mvp-13-golden-e2e` / `3a06b91` | [#74](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/74) **Draft** | G0 BLOCKED, G1/G2 NOT_RUN theo packet; không đổi thành E2E pass vì UI đã build |
| `dependabot/npm_and_yarn/frontend/multi-3396ed4ae4` / `192284a` | [#48](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/48) Open | Đề xuất Vite/esbuild; không gộp nâng dependencies vào đợt tích hợp visual |
| `dependabot/npm_and_yarn/frontend/npm_and_yarn-b7b5d81f33` / `8f6dbf2` | [#47](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/47) Open | Đề xuất nhóm dependency frontend; xử lý riêng, không dùng làm lý do đổi stack |

Các ref local của `feat/issue-93-stage1-redesign`, `feat/issue-94-stage2-ui-redesign`, `feat/issue-95-stage3-redesign`, `feat/issue-96-settings`, `feat/issue-97-statistics`, `feat/issue-98-help-center`, `fix/stage3-ui`, `pr-106`/`pr-107`/`pr-108` không có trong25branch remote hiện hành. PR #100/#108/#105/#106/#102/#107/#109 đã merge theo metadata; đây là nền chức năng, không phải việc cần làm lại. #120 PDF đã closed không merge; PR hiện hành là #121.

## 4. Điều mới nhất cần mang vào plan

1. **Stage 1/PDF:** contract1.1 tại [4003adc](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/4003adcee0/docs/api/ingestion-endpoints.md) nhận PDF với `source_revision` và `Idempotency-Key`; reconcile riêng, receipt và revision ghi atomically. Pending không phải parser xong khi upload đạt100%. Không thêm trình xem file gốc hoặc editor chỉ vì prototype có bố cục tờ giấy.
2. **Reuse:** [reply mới30/11](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/114#issuecomment-7266666008) nâng integration SHA EXT-02 từ `dbcea7f` lên `54558e0`. `original` legacy phải có nguồn nguyên vẹn; bộ đầy vẫn tạo draft; `next_step` do evidence của draft quyết định. Hiện draft reuse mới vẫn cần `confirm_source`; consumer phải hiểu cả hai giá trị được contract cho phép.
3. **Bank/Finalize:** #114 có rehearsal/caller ghép #122, nhưng Q05 DB đích chưa đạt. Không suy Ready hoặc tests cô lập thành live cutover. Khi UI port phải giữ receipt ID/version/code/revision từ server.
4. **Export:** #118 phụ thuộc #117; G3 chưa thay route, G5 và OMR thực còn pending. [Mapping ID/mã](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/116#issuecomment-7239016403): chọn bằng `version_id`, hiển thị `public_version_code`; đi Export bằng đúng `session_id` của lượt.
5. **Review:** EXT-01 đã merge có `findNextUnreviewed`, ưu tiên câu chưa duyệt trong mã hiện tại rồi mã khác, khác context29/10/23/11 cũ theo câu nguồn trước. Đây là delta quy trình cần đối chiếu với owner khi làm Stage 3; đợt Stage 1 không sửa thứ tự Review hoặc SHARED_CONTEXT.

## 5. Việc cập nhật tiếp theo

- Theo dõi snapshot này bằng cách đối chiếu lại head/PR thực trước mỗi lượt tích hợp; không mang trạng thái tests/review từ head cũ sang head mới.
- Nơi theo dõi task tích hợp mới là [M2](UI_WALKTHROUGH_V2_INTEGRATION.md); các I-EXT/Q05 vẫn theo thread/plan của owner, không tạo bảng điều hành EXT cạnh tranh.
- Chưa gửi comment, yêu cầu reviewer, tạo PR, commit, push hoặc merge trong lượt audit này.
