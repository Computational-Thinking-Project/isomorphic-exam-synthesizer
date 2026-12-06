# EXT-03 — Đạt: plan Export/OMR và bàn giao (M2)

- Author: Đạt (`@Thanhdat3010`, backend); Bội Anh (`@htbaax`, giao diện, mẫu và đối soát bản in) theo EXT v3.1 §1. Reviewer đề xuất: Quỳnh (receipt/ledger/Finalize), Hùng (canonical contract), Duy (Review integration); chưa thay phân công reviewer của leader.
- Workflow: v0.1 proposed + INPUT-20261109; [M2](../review/TEMPLATES.md#m2), [quy trình](../review/WORKFLOW.md).
- Nhánh: `docs/ext-03-export-omr-plan` → `dev`. Base đã đối chiếu: `dev@4f7e64b` (sau #114 và #126); bản đầu đối chiếu `b292443`, sau Stage 3 #109.
- Nguồn giao việc: [`Ke-hoach-phan-cong-EXT-v3.1-final.md` tại #111 `8fb21e6`](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/8fb21e6/Ke-hoach-phan-cong-EXT-v3.1-final.md), EXT v3.1 ngày 25/11/2026: §1 (phân công, I-EXT-01…05), §EXT-03, §6 (A02, A10, A13–A18, A20). Plan tham chiếu thêm [EXT-01/07 provenance](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/350f6d8/docs/tasks/EXT-01/07-preview-export-provenance.md), [EXT-02 tại 68ed813](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/68ed813/docs/tasks/EXT-02.md) và [EXT-04 tại 38aa8df](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/38aa8df5d19a525080cab9bec39e8b52e45bec49/docs/tasks/EXT-04.md).
- Trạng thái (02/12): **plan proposed theo EXT v3.1**, đang sửa theo re-review M5 của Duy (F113-01/02 còn một phần; F113-03…05 đã xác minh). Code EXT-03 chưa vào dev: #115 G1 (test hồi quy) và #125 (DB0 forward repair) đã merge; #117 G4 Ready; #118 G3 và #132 G2 đang Draft. #112 (EXT-02, `2190c0e`) và #114 (EXT-04, `8b427bd`) đã merge vào dev. PR #110 đã merge tại `34604c5` ngày 30/11.
- Lịch đợt: M2/Draft 26/11, code từ 27/11, báo kết quả tối 01/12/2026. Hạn báo kết quả không thay ETA hoàn tất task. ETA tổng EXT-03 **TBD**: phụ thuộc I-EXT-02 (snapshot thật), #112 vào dev và mẫu OMR.

## 1. Phạm vi EXT-03 phía Đạt (EXT v3.1)

1. **Snapshot.** Đơn vị export là một lượt đã duyệt (`session_id`). Lượt EXT đọc snapshot bất biến do Approve ghi (I-EXT-02); lượt MVP cũ giữ projection hiện tại. Không đọc live config để đoán mode/policy.
2. **R09/Q06.** Export reader → provenance → builder/renderers xác minh câu thiếu lời giải bằng ledger và policy frozen theo slot. Placeholder `Không có lời giải cho câu hỏi này.` được coi là thiếu lời giải khi kiểm provenance, hiển thị `Chưa có lời giải`. Không sửa chuỗi DB, canonical content, fingerprint hoặc hash để đổi nhãn. Nhãn không cấp ngoại lệ cho AI-generated/regenerated thiếu lời giải.
3. **Định danh gói.** Ba nhánh identity (MVP cũ không body/key, EXT mặc định, có cấu hình) với `packaging_key`; tên quản lý, tag và thời điểm tải không đổi identity.
4. **Tùy chọn export.** `visible_fields`, `answer_sheet`, `formats` theo EXT v3.1 §EXT-03; 1–20 câu/đề.
5. **Đáp án.** Định dạng đáp án và tải đáp án riêng của đề gốc hoặc từng mã, tách khỏi gói export.
6. **Contract OMR (I-EXT-04).** Xác minh tập con mã/số câu sau khi in, tô, chấm thật; OMR đóng cho tới khi có bằng chứng. Bội Anh kiểm PDF/bản in.

Ngoài phạm vi: Review/regenerate (Duy), mode/reuse/shuffle (Tâm), Bank/Finalize/cấp mã/receipt (Quỳnh), UI Bank/Preview (Hùng), UI Export (Bội Anh), chấm bài trên web, gộp nhiều lượt, PDF riêng cho đề gốc, trang lịch sử file, sửa historical receipts, apply shared DB hoặc merge PR người khác.

## 2. Tái sử dụng phần đang có

Đã đọc tĩnh trên dev; chưa là xác nhận runtime/cloud:

- `backend/app/services/exporter/snapshot_reader.py`: owner/RLS, phiên approved/exported, đọc lại session để phát hiện thay đổi; privileged client chỉ đọc provenance giới hạn theo session/question đã được xác thực. Hiện chỉ đọc `public_modes`, `canonical_dimensions` của job snapshot.
- `snapshot_provenance.py`: ngoại lệ lời giải rỗng kiểm ledger; nhánh clone phụ thuộc modes/dimensions rỗng toàn phiên; chưa có nhánh revert; coi placeholder là có lời giải.
- `snapshot_builder.py`, `snapshot_common.py`: kiểm `version_code` theo `VERSION_CODE_PATTERN`, sắp mã bằng `code_order`; sẽ chuyển sang `public_version_code` cho lượt EXT.
- `bundle_models.py`, `manifest_bundle.py`, `export_pipeline.py`: artifact/manifest; không xây pipeline export song song.
- `private_models.py`, `private_service.py`, `private_repository.py`, `private_storage.py`, migration 020: identity/hash/receipt, claim/fencing/recovery, storage bất biến theo `<session_id>/<packaging_key>/`. `PACKAGER_VERSION` hiện là `w4-export-v2`.
- `source_renderer.py`, `typst_compiler.py`: renderer đề/đáp án/lời giải; tái sử dụng cho mẫu mới.
- `backend/app/api/routes/private_export.py`, `frontend/src/features/export/`: API/status và controller; #110 bổ sung chọn PDF/TeX/MD và tải từng file cho gói mặc định.
- `backend/app/services/generation/mode_mapper.py` (#112 `68ed813`): `job_generation_mode`, `slot_result_kind`; Export import, không viết lại quy tắc (Q-I03-b).

## 3. Trình tự triển khai

| Lượt / file dự kiến | Mục đích và đầu ra | Điều kiện bắt đầu | Cách kiểm |
|---|---|---|---|
| G0 — đối chiếu EXT v3.1, inventory contracts/migrations | Plan này theo EXT v3.1; contract I-EXT-05 đề xuất (§4) | Đã có file phân công | Đối chiếu từng yêu cầu với §EXT-03/§6; không tạo bản phân công khác |
| G1 — tests exporter reader/provenance/builder | Fixture R09 positive/negative chạy qua reader → builder, tái hiện lỗi compatibility thực sự | Fixture I-EXT-01 `8fb21e6`, I-EXT-03 v2 `452937a`; ledger dựng theo schema (Q-I03-a) | Reproduce trước sửa; không chỉ truyền fixture giàu field thẳng vào predicate |
| G2 — `snapshot_reader.py`, `snapshot_provenance.py`, renderers | Projection frozen evidence (`mapping_version`, `generation_mode`, `snapshot_payload`); verifier theo slot qua `mode_mapper`; nhánh revert; nhãn `Chưa có lời giải` | G1; Q-I01-R Decided 28/11; #112 vào dev; Quỳnh dùng cùng quy tắc ở Finalize | Cùng evidence cho cùng kết quả ở Preview/Export; fail closed |
| G3 — đọc `approved_exam_snapshots`, identity v2, ledger/manifest, migration nếu cần | Ba nhánh identity; `public_version_code`; `snapshot_revision` trong key; gói cũ giữ nguyên | I-EXT-02 mục 1–3 + câu hỏi provenance/quyền đọc; số migration theo Q05 | Replay, fencing, interrupted recovery, owner isolation; không overwrite artifact/receipt cũ; A15/A16 |
| G4 — mẫu PDF (`visible_fields`, `written_boxes`), OMR khi đủ điều kiện | Mẫu PDF có cấu hình; OMR chỉ cho tổ hợp đã kiểm (I-EXT-04) | Miền `101`–`999` từ I-EXT-02; phần mềm/mẫu OMR được ghi nhận | Render và xem artifact thật; biên mã/số câu, ngoài miền, key A–D hậu shuffle; A17/A18 |
| G5 — routes export có cấu hình/key, tải đáp án riêng | API theo contract Export (§4); #110 đã vào dev tại `34604c5` | I-EXT-05 được Hùng/Bội Anh xác nhận; G3 | Owner auth, 422/404/409, filename/format, bytes/hash, reload/retry; A13/A14/A16 |
| G6 — tích hợp và M3 | Evidence đầu-cuối, CI và request review trên head cuối | Code EXT-01/02/04 đã bàn giao | AI → Review → Preview → Approve → Export; shuffle-only không gọi Gemini; báo rõ mock/live/skip; A20 |

Thứ tự tích hợp: EXT-01/02 → EXT-04 → EXT-03. G0/G1/mẫu PDF có thể làm độc lập; identity mới và OMR không mở từ contract suy đoán. Thay đổi file chung phải chốt trước trên PR Conversation. Không rewrite historical migration hay deploy cloud từ một plan được duyệt.

### R09: điều kiện không được làm mất

- Đúng một successful ledger cho question, gắn đúng session/source/snapshot; kiểm fingerprint shape, report/warning và regenerated identity.
- Kiểu slot lấy từ `mode_mapper.slot_result_kind`: 1.0 giữ quy tắc legacy, 1.1/1.2 theo policy frozen từng slot, `shuffle_only` luôn `ORIGINAL_CLONE`; `GenerationModeConflict` → từ chối. Ledger `result_kind` phải khớp kiểu slot.
- Không chấp nhận chỉ vì `result_kind == ORIGINAL_CLONE`; không dùng live config để nới policy. Nhánh revert theo [Q-I01-R](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/111#issuecomment-7232757638): `w4_frozen` cần `version_questions.is_reverted = true`, `validation_report.reason = "REVERT"`, và `source_revision_id`, `source_fingerprint`, `confirmed_source_hash` khớp job snapshot đóng băng của đúng phiên, đúng `source_question_id`; không có dòng ledger riêng, không đọc Review receipt. Placeholder chỉ hợp lệ khi lời giải trong frozen source thực sự thiếu (null/rỗng/trắng); nguồn có lời giải thì revert phải mang đúng lời giải đó. Phiên legacy không có confirmation/job snapshot đi theo `legacy_root`, không yêu cầu report `REVERT`.
- Reader phải SELECT đủ frozen evidence và giới hạn provenance bằng các ID đã được owner/RLS authorize. Unit helper pass chưa chứng minh query/projection đúng.
- Display key, thứ tự câu/phương án và lời giải khớp permutation/answer_keys đã persist hoặc snapshot đã duyệt; không shuffle lại khi tải hoặc reuse seed cũ.

## 4. I-EXT-05 — contract phía Export

**Accepted, chưa triển khai.** Contract đã chuyển vào [`docs/api/private-export-contract.md`](../api/private-export-contract.md#ext-03--i-ext-05-export-boundary-accepted-not-implemented). Nếu hai file lệch nhau thì theo file contract. Bản đề xuất gốc vẫn xem được ở [§4 tại `624089a`](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/624089a/docs/tasks/EXT-03.md#4-i-ext-05--contract-đề-xuất-phía-export).

- Bội Anh nhận phía UI Export ([28/11](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/113#issuecomment-7238328814)). Hùng nhận phía Bank → Export ([29/11](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/113#issuecomment-7258020391)).
- So với bản đề xuất có hai thay đổi:
  - `effective_config` có trong cả response `preparing`, theo yêu cầu của Hùng. Lượt `legacy_default` trả `null`.
  - `configured` áp dụng cho cả lượt MVP backfill, theo EXT v3.1.
- Đã chốt trong contract: request có `config` luôn là `configured`, kể cả khi trùng layout mặc định. Khi bàn giao G5 sẽ chốt cách serialize byte của key `ext_default`/`configured`, và cùng lúc đó dẫn SHA và DTO `preparing`/`ready` cho Hùng và Quỳnh.

## 5. Nơi tổng hợp input duy nhất

Các reply trên Conversation là bằng chứng của cùng ID; chỉ bảng này tổng hợp trạng thái consumer. Không coi provider Deliver/PR merge là Integrated.

| ID / nguồn | Provider → consumer; cần để làm gì | Need-by / ETA | Mức nhận / phần thiếu / bước tiếp |
|---|---|---|---|
| Q-EXT03-SOURCE | Duy → Đạt: file EXT v3.1 | Đã giao | **Resolved**: file có ở [#111 `8fb21e6`](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/8fb21e6/Ke-hoach-phan-cong-EXT-v3.1-final.md); plan này đã đối chiếu theo file |
| I-EXT-01 / Q06 | Duy → Đạt: accept/revert/readiness, nguồn thiếu lời giải, fixture R09 | Fixture đã giao; Q-I01-R Decided 28/11 | [Consumer 28/11](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/111#issuecomment-7231242497): Accepted cho lập plan + G1 với `ext01_review_transitions.json` và `ext01_policy_compatibility.json` tại `8fb21e6`. [Q-I01-R Decided](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/111#issuecomment-7232757638) (Duy): bằng chứng revert ghi tại §3; consumer Accepted cho G2 nhánh revert. Chưa Integrated |
| I-EXT-02 | Quỳnh → Đạt: snapshot sau Approve, metadata, mã công khai, miền mã | Decided 27/11; ba câu G3 Decided 28/11 | [Quỳnh Decided](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/112#issuecomment-7216662803): `approved_exam_snapshots`, `public_version_code` `101`–`999`, sắp tăng dần, legacy giữ mã. [Consumer 28/11](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/112#issuecomment-7231246520): Accepted mục 1–3, 5 cho lập plan; hỏi thêm provenance trong snapshot, quyền đọc, lượt không có snapshot. [Quỳnh Decided 28/11](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/112#issuecomment-7235458622): `questions[]` mang `version_question_id`/`source_question_id`/`canonical_question_no`, Approve kiểm R09 trước khi ghi; đọc bằng client caller (RLS owner); MVP chọn projection qua liên kết backfill, EXT thiếu snapshot fail closed. [Consumer](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/112#issuecomment-7238428209): Accepted cho G3; hỏi tên liên kết backfill và mã lỗi thiếu snapshot. [Quỳnh Decided](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/112#issuecomment-7238996072): `public.exam_bank_rounds` theo `session_id`, `is_legacy = true` → projection MVP, `false` → snapshot; thiếu snapshot → `409 ERR_EXPORT_SNAPSHOT_INVALID`. [Consumer](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/112#issuecomment-7239414118): Accepted. [Quỳnh 29/11](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/112#issuecomment-7252968145): `snapshot_revision` = `sha256:<64 hex>`, lượt đã duyệt thiếu Bank link → `409 ERR_EXPORT_SNAPSHOT_INVALID` sau khi đối soát backfill. [Consumer](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/112#issuecomment-7253567745): Accepted, revision là token opaque; #118 `3791f7f` fail closed khi thiếu link; reader đọc đúng mẫu rehearsal #114 `d70e6ff`. Chưa Integrated |
| I-EXT-03 | Tâm → Đạt: projection hậu shuffle, frozen mode/policy | Fixture v3 đã giao; G2 cần #112 vào dev + 028 | [Fixture v2 `452937a`](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/452937a7215a8354a601377f5fc004ec57163306/docs/tasks/fixtures/I-EXT-03.json): Accepted cho lập plan + G1, đối chiếu bằng script không lệch ([consumer](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/112#issuecomment-7207576807)). [v3 `b230f7b`](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/112#issuecomment-7232959616): `new_source` của reuse lưu `null` thay placeholder; không đổi ngữ nghĩa Export, đã nhận. Q-I03-a/b/c Decided ([Tâm](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/112#issuecomment-7208123829), [Đạt](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/112#issuecomment-7208478586)). Chưa Integrated |
| I-EXT-04 | Đạt → Quỳnh: tập con mã/số câu OMR đã kiểm | Trước mở OMR; ETA TBD | Chưa Delivered. **03/12: đổi sang chấm trực tiếp trên web theo [#123](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/123)**, không dùng TNMaker (trước đó [Bội Anh 28/11](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/113#issuecomment-7238328814) chọn TNMaker). EXT-03 thiết kế phiếu và giao thông số mẫu `ext03-omr-a4-v2` ([đề xuất](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/f140c6c/docs/api/omr-sheet-template.md), [#135](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/135) stacked trên #117): A4, 4 điểm định vị và 1 thanh định hướng, SBD 6 số, mã đề 3 số, tối đa 20 câu. Còn cần: in, tô, scan nhiều mã qua bộ đọc web của #123 và đối chiếu đáp án; ghi tổ hợp mã/số câu đã kiểm |
| I-EXT-05 / F-018 | Đạt/Bội Anh ↔ Hùng/Quỳnh: ID lượt, tải đáp án riêng, gói cũ/mới, key/reload | Accepted 29/11; runtime ở G5 | [Đề xuất Hùng](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/113#issuecomment-7222799471) nhận làm ranh giới. F-018 Decided (Quỳnh/Hùng). Contract Export đề xuất tại §4. [Bội Anh xác nhận phía UI](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/113#issuecomment-7238328814) ([ghi nhận](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/113#issuecomment-7238428506)). [Hùng Accepted Bank → Export 29/11](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/113#issuecomment-7258020391); đã chuyển vào [contract Export](../api/private-export-contract.md#ext-03--i-ext-05-export-boundary-accepted-not-implemented). Chưa Integrated: chờ runtime G5 |
| Q05 | Quỳnh/Tâm/Duy ↔ Đạt: thứ tự/số migration | Trước migration Export; ETA TBD | #111 và #112 đều đang dùng `028` tạm. Migration Export (nếu cần) lấy số sau khi integration head được ghim; #110 không thêm migration |

ETA triển khai/tích hợp/review/sửa ước lượng lại theo thời điểm input giao thực tế, báo Duy nếu không đủ đến tối 01/12; không cắt kiểm tra để bù dependency trễ.

## 6. Tự kiểm và tiêu chí bàn giao

- R09 positive: legacy 1.0 clone; 1.1 mixed AI + clone null/placeholder; nguồn có lời giải; fallback; revert theo Q-I01-R; 1.2 `shuffle_only`. Negative: thiếu projection/policy, policy lệch frozen, sai binding, duplicate ledger, fingerprint lỗi, AI_RESULT giả clone, regenerated thiếu lời giải, AI slot mang placeholder.
- Preview/Export đồng bộ qua repository/reader; key và lời giải hậu shuffle; artifacts PDF/TeX/MD và đáp án riêng. Nhãn hiển thị không đổi checksum input hoặc nội dung đã persist.
- Gói: reload, mất response, export lặp, hai cấu hình song song, claim đồng thời và worker cũ; cùng identity đọc lại artifact cũ, identity mới không ghi đè artifact khác (A15/A16).
- Mã: hai lượt cùng bộ, mã nội bộ 101–104 và công khai 105–108; mã 106 khớp Preview/matrix/Bank/PDF/phiếu/đáp án theo `version_id` (A14).
- PDF: metadata null, không trường, ô điền, nhiều format, công thức, phân trang, bản thí sinh/giáo viên; non-PDF kèm tùy chọn PDF trả 422; trên 20 câu báo lỗi (A17).
- OMR: kiểm mẫu/artifact thật, biên mã/số câu và ngoài miền; chưa có mẫu thì ghi chưa kiểm, không báo hỗ trợ OMR chỉ vì tạo được PDF (A18).
- Checks khi có code: pytest exporter/API và integration Finalize do owner bàn giao; Ruff/mypy; frontend tests/lint/build nếu đổi UI. Compiler/PG qua Docker; không nhận skip host thành pass artifact. CI bắt buộc trước merge.
- UI theo bố cục/palette `docs/ui-walkthrough`, kiểm browser thực tế trước khi yêu cầu review UI; Bội Anh phụ trách UI Export.

## 7. Bàn giao hiện tại — 30/11

- Đã làm: plan đối chiếu EXT v3.1; consumer reply I-EXT-01 (#111), I-EXT-02 và I-EXT-03 (#112); Q-I03-a/b/c Decided; contract I-EXT-05 đề xuất tại §4. #110 chuyển Ready, chờ reviewer submit trên `03e1504`.
- Phát hiện cho G2: Finalize và Export trên dev coi placeholder là có lời giải và kiểm clone theo cả phiên; Export sẽ kiểm theo slot và coi placeholder là thiếu lời giải, Quỳnh cần cùng quy tắc ở Finalize.
- Chưa có code EXT-03, migration, mẫu OMR hoặc consumer acceptance. Kiểm plan: link và diff. Product checks của #110 ghi tại #110, không tính thành kiểm EXT-03.
- Q-I01-R Decided (Duy) và I-EXT-03 v3 đã nhận; test revert thêm vào #115.
- I-EXT-02 ba câu G3 Decided (Quỳnh); §4 được Bội Anh xác nhận phía UI; OMR dùng TNMaker. G4 (`visible_fields`, `written_boxes`) bắt đầu.
- I-EXT-02 liên kết backfill (`exam_bank_rounds.is_legacy`) và mã thiếu snapshot Decided 28/11; G3 reader bắt đầu bằng fixture. G4 ở #117 chờ Bội Anh xem bố cục.
- 29/11: I-EXT-02 Accepted `snapshot_revision` opaque và quy tắc thiếu Bank link → 409; #118 `3791f7f` đọc đúng mẫu Approve rehearsal của #114. Khi G5 nối route trên head ghép Q05 sẽ dẫn SHA và ba ca kiểm (EXT, MVP, thiếu link).
- 30/11: #110 merge vào dev (`34604c5`). Hùng Accepted I-EXT-05; contract chuyển vào `docs/api/private-export-contract.md`, chưa triển khai.
- Còn cần: mẫu OMR (Đạt/Bội Anh), G5 trên head ghép, Approve thật trên DB tích hợp cho A14/A15.

## 8. Cập nhật 02/12

- #112 và #114 đã vào dev. Mục "#112 và #114 vào dev" ở trên không còn chặn.
- **Q05 sau cleanup.** Duy dọn toàn bộ dữ liệu test trên DB nhóm; Quỳnh và Đạt đồng ý bỏ backfill `09c67330` và gói v1 `4c8a0dfc` khỏi nghiệm thu đợt này. Yêu cầu tương thích gói giữa các packager version vẫn giữ (contract §Legacy identity). Candidate cutover EXT-04 đề xuất `4f7e64b`; `2190c0e` chỉ là mốc đối chiếu MVP vì có trước #114, G0/G1/G2 cần chạy lại ([đính chính](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/113#issuecomment-7340676458)). Q05 vẫn NO-GO.
- **Review M4 của Duy (F113).** Contract bổ sung: legacy identity qua packager version (F113-01); explicit config luôn là `configured` và bảng replay theo `identity_kind` (F113-02, chốt cho G3); tách hành vi W4 hiện tại với chính sách hiển thị R09 của G2 (F113-03). [Contract](../api/private-export-contract.md#legacy-identity-across-packager-versions-f113-01)
- **G2 (#132).** Placeholder giữ nguyên trong snapshot nên `snapshot_revision` và key `legacy_default` không đổi; chỉ renderer in nhãn `Chưa có lời giải`.
- **G3 (#118).** Sửa F01/F02 của Quỳnh (metadata đã Approve không bị cắt; snapshot phải cùng `bank_item_id` với Bank link); Quỳnh đã xác minh F01/F02 tại `31f1aa4`. F03 (nhãn câu gốc > 20) chờ Hùng.
- **Re-review M5 của Duy.** Contract làm rõ thêm:
  - F113-01: một `(session_id, revision)` có thể có nhiều dòng ledger khác packager version; ánh xạ legacy chọn đúng một dòng theo thứ tự cố định (key runtime lúc migration → dòng `ready` duy nhất → không ghi ánh xạ, `409`, liệt kê trong báo cáo migration). Thêm ca này vào nghiệm thu G3/G5.
  - F113-02: phục hồi gói cũ đi qua `packaging_key` đã lưu; `POST` lại là request mới, chỉ ra cùng key khi các input identity không đổi. Chỉ `legacy_default` giữ key qua các packager version.
  - Làm rõ trên slot AI: `AI_RESULT` thiếu lời giải bị từ chối, còn fallback nguồn đã xác minh thì được chấp nhận.
- **#115 F115-01 chuyển sang #132** theo gợi ý của Duy: test reader → builder cho các ca R09 nằm ở #132.
- **dev sau `4f7e64b`.** dev có thêm #128 (UI Paper Atelier) và #129 (sửa giới hạn thời lượng EXT-04, có đổi backend, không có migration). Candidate Q05 cần Duy/Quỳnh xác nhận lại; EXT-03 không tự chọn.

## 9. Cập nhật 03/12

- **OMR: đổi từ TNMaker sang chấm trên web ([#123](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/123)).**
  - TNMaker chỉ đọc phiếu theo mẫu của họ và không công bố thông số, nên EXT-03 không tự in được trang phiếu mà chắc chắn app đọc được. [#134](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/134) (xuất đáp án TNMaker) đã đóng.
  - Theo #123, trình duyệt đọc ô tô trên ảnh scan và gửi JSON lên API chấm. EXT-03 thiết kế phiếu và giao thông số mẫu.
  - Phiếu `ext03-omr-a4-v2` ([#135](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/135)) nằm sau phần đề trong PDF có cấu hình. Trang in và JSON thông số được sinh từ cùng một bộ số; test render bằng Typst đo tâm từng ô lệch dưới 0,3 mm so với JSON. v2 thêm thanh định hướng 8 × 12 mm dưới ô góc trên phải theo review F135-02, để bộ đọc phân biệt phiếu bị xoay 180°. [Thông số](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/f140c6c/docs/api/omr-sheet-template.md)
  - `omr_bubbles` vẫn đóng cho request tới khi có lượt in, tô, scan qua bộ đọc web.
- **Còn cần chốt cho mẫu phiếu** (trao đổi tại #135):
  - ai viết bộ đọc ô tô (OpenCV.js) của #123;
  - độ dài SBD, đang theo fixture #123 là 6 số;
  - mỗi trang scan là đúng một phiếu, như #123 v1 đang giả định;
  - thí sinh tự tô mã đề, phiếu không in sẵn mã, nên một mẫu dùng chung cho mọi mã đề cùng số câu.

## 10. Cập nhật 04/12 — Tích hợp G5 (#143 → #144)

- **Kiến trúc backend thống nhất:** Tích hợp backend `export_identity.py`, `private_repository.py`, `private_models.py`, `private_service.py`, `private_runtime.py`, `private_export.py` và migration `035_ext03_export_identity.sql` từ PR #143 vào nhánh PR #144 (`feat/enable-all-features-g5-omr`).
- **Packager version và tách tài liệu PDF (`documents`):**
  - Bổ sung `documents` (`["exam", "answer_key", "solutions"]`, mặc định đủ cả 3; chỉ áp dụng cho PDF; non-PDF truyền `documents` khác mặc định trả `422 ERR_EXPORT_CONFIG_INVALID`).
  - `legacy_default` và `ext_default` giữ `PACKAGER_VERSION = "w4-export-v2"` và layout W4 gộp.
  - Gói `configured` dùng `CONFIGURED_PACKAGER_VERSION = "ext03-configured-v2"`, domain tag `i-ext-05/configured/v2`, `manifest.json` `"format": "ext03-configured-v2"`, tách `pdf/exam_<mã>.pdf` (không đáp án/lời giải), `pdf/answer_key.pdf`, `pdf/solutions.pdf`, và `pdf/omr_sheet.pdf` khi `answer_sheet="omr_bubbles"`.
- **R09 trên lượt EXT:** `load_export_source` kiểm tra provenance R09 theo slot cho các câu thiếu lời giải trên `approved_exam_snapshots` qua `verified_empty_solution`.
- **Sửa contract từ #143:** `_identity_fields()` trả `effective_config: null` cho `legacy_default`; `private_export_ledger_command` (`legacy`) phân biệt lượt chưa từng Export với lượt có nhiều dòng lịch sử mơ hồ (`409 ERR_EXPORT_SNAPSHOT_INVALID`).
- **OMR & API answer-key:**
  - Giữ gate OMR qua `EXT03_OMR_EXPORT_ENABLED` (mặc định `false` trong code; bật `true` trong `.env` pilot) và kiểm mã đề 3 chữ số (`^\d{3}$`), 1–20 câu, đáp án A–D. Phần mềm sinh và kiểm pixel/geometry `ext03-omr-a4-v2` đã hoàn tất; nghiệm thu in/tô/scan vật lý thực tế vẫn cần xác nhận riêng.
  - `GET /api/sessions/{session_id}/answer-key` (CSV/JSON): **không làm** (trưởng nhóm chốt 06/12/2026). Đáp án riêng dùng `pdf/answer_key.pdf` trong gói export `configured`; EXT-03 coi như xong. UI giữ khóa mục này (`VITE_EXT03_ANSWER_KEY_API_ENABLED=false`). Bản thử đã đóng ở #148, branch `feat/ext-03-answer-key` giữ lại nếu cần mở lại.
- **Migration 035:** Đã kiểm trên PostgreSQL 15 Docker (`test_private_export_035_pg.py`); trên Supabase hosted cần người quản lý chạy `backend/migrations/035_ext03_export_identity.sql` trước khi bật `EXT03_CONFIGURED_EXPORT_ENABLED=true`.
