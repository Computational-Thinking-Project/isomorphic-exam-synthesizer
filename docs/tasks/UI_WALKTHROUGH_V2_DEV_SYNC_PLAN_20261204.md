# Đồng bộ dev vào integration stage2 — plan merge theo checkpoint

Ngày 04/12/2026. FE Developer, author; workflow v0.1 proposed / INPUT-20261109.
User yêu cầu lập plan lấy cập nhật dev, bảo toàn code hiện có và báo phần thay đổi.
Plan đã commit `5fe57c1`; user đã giao triển khai. Bảy merge commit local hoàn tất
tới `c208025`, không conflict, tree frontend giữ nguyên. Full backend còn hai lỗi
PDF inspection timeout tái hiện được trên baseline trước merge. Chưa push chuỗi merge.
[Packet kết quả và giới hạn](evidence/ui-v2-dev-sync-20261204/README.md).

## 1. Baseline và kết luận

- Checkout: `feat/integrate-ui-walkthrough-v2-stage2@2ab90af` (full
  `2ab90afdae2aeb88a57148430224dcf9673a221c`), tree/index sạch trước khi viết plan.
- Dev đã fetch: `origin/dev@54ac517`, merge PR #118. Merge-base:
  `2c33fd37ea5fde7ee100f78f696f7def493e3f97`.
- Integration ahead59 / behind43. 43 là số commit theo ancestry, gồm các merge
  nội bộ của nhánh tác giả; không phải 43 thay đổi độc lập để cherry-pick.
- Dev thay 32 file: backend/exporter, tests, contract/docs và một workflow Overleaf.
  Không có diff `frontend/`, lockfile/dependency hoặc migration SQL trong đoạn dev mới.
- Hai phía chỉ cùng sửa một path: `docs/change_log.md`. Merge-tree hiện tự kết hợp
  được, giữ mục cleanup local-only. Không có conflict text ở bảy target đã kiểm.
- Final tree mô phỏng: `ec7eaed29eab4d60925ef627f9f513b2f31c38f8`.
  Tree `frontend/` trước và sau đều là
  `74ca1a43d3b779c4a75f81ba3b3f4e12ba391fee`: toàn bộ tên/mode/blob frontend giữ nguyên.
- Walkthrough sau mỗi tree mô phỏng vẫn có **0 tracked file**. Bản ignored local
  không được đưa vào merge hoặc build product.

**Không thể merge hết dev mà giữ nguyên mọi backend code cũ:** R2, R4–R7 thay
logic exporter/API. Mục tiêu khả thi là giữ nguyên frontend S00–S06, assets, Auth,
timing/gates hiện có, đồng thời tiếp nhận thay đổi backend đã được merge trên dev.
Không conflict chỉ chứng minh Git kết hợp được text, không chứng minh tương thích nghiệp vụ.

## 2. Chiến lược và giới hạn

Merge theo **7 mốc first-parent của dev**, đúng thứ tự dưới đây. Mỗi lượt tạo một
merge commit `--no-ff` sau khi kiểm, không cherry-pick các commit con, không squash,
không dùng `-s ours`, `-X ours/theirs` hoặc checkout toàn bộ frontend theo một phía.
Giữ ancestry để sau R7 dev target là ancestor và behind target trở về0.

Các target cố định tại lần fetch này. Nếu dev tiến thêm, hoàn tất tới `54ac517`
hoặc đánh giá lại phần delta mới trước khi đổi target; không âm thầm merge HEAD mới.
7 lượt là checkpoint review/test, không phải 7 PR bắt buộc hoặc thời hạn được nhóm chốt.

Nếu yêu cầu “không thay code cũ” bao gồm backend, chỉ R1 hiện không đổi product code;
R3 là docs nhưng target R3 có R2 trong ancestry. Không thể bỏ R2 rồi merge R3 để
chỉ lấy docs. Có thể chỉ đọc contract hoặc copy docs thành task riêng, nhưng cách đó
không đồng bộ ancestry và không làm hết behind43. Không thực hiện cách thay thế này ở lượt plan.

## 3. Các lượt merge dự kiến

### R0 — Chuẩn bị và bảo vệ baseline

- Khi được giao triển khai: kiểm lại branch/index/WIP, ghi hash HEAD, source local
  và backup, cập nhật snapshot nếu prototype đã sửa sau backup03/12.
- Tạo worktree triển khai riêng từ integration để không đặt prototype ignored local
  vào vùng thao tác merge. Worktree mới không chứa prototype vì branch đã untrack.
- Ghi tree frontend hiện hành, diff protected paths, danh sách untracked và full SHA
  của các target. Không stash/clean/reset checkout có prototype.
- Khi tạo branch/worktree phụ dùng tên task riêng; chỉ đưa chuỗi merge đã kiểm trở
  lại integration bằng fast-forward nếu integration chưa tiến thêm. Nếu tiến thêm,
  đánh giá lại thay vì reset nhánh chung.
- Lượt plan chưa tạo worktree/branch hoặc chạy product tests trên candidate merge.

### R1 — PR #137: Overleaf schedule

Target `68d9f31`. Message dự kiến:
`chore(sync): merge dev Overleaf schedule checkpoint`.

- File: `.github/workflows/overleaf-pull.yml`.
- Đổi cron từ phút17 sang phút7 mỗi giờ; đây là thay đổi lịch workflow, không đổi FE/backend.
- Kiểm diff workflow và YAML. Không tự chạy workflow import hoặc đụng secret/Overleaf.

### R2 — PR #132: R09 provenance của lời giải thiếu

Target `ab0524f`. Message:
`chore(sync): merge dev R09 export provenance checkpoint`.

File code cũ sẽ đổi dưới `backend/app/services/exporter/`:

- `bundle_models.py`, `snapshot_builder.py`, `snapshot_provenance.py`,
  `snapshot_reader.py`, `source_renderer.py`, `typst_compiler.py`.

Tests đổi/thêm:

- `backend/tests/exporter/test_private_q01.py`, `test_snapshot_q01.py`,
  `test_snapshot_r09.py`, `test_snapshot_r09_reader.py` (mới).
- `backend/tests/generation/test_job_repository.py`.

**Ảnh hưởng cần báo:** placeholder cũng được coi là thiếu lời giải, cần bằng chứng
provenance theo slot/frozen job; không mặc định tin chuỗi hiển thị. Renderer xuất
nhãn `Chưa có lời giải` cho trường hợp đã xác minh; reader lấy thêm `is_reverted`.
Có thể thay kết quả chấp nhận/từ chối export của dữ liệu cũ. Không đổi approval frontend.

Kiểm: toàn suite exporter và test_job_repository; phân biệt empty/placeholder hợp lệ,
thiếu provenance, clone/fallback/revert và canonical source label trên20.

### R3 — PR #136: tài liệu OMR web grading

Target `666d106`. Message:
`chore(sync): merge dev OMR contract documentation checkpoint`.

- Files: `docs/change_log.md`, `docs/tasks/EXT-03.md`.
- Đổi hướng tài liệu từ TNMaker sang chấm trên web; không tự coi reader/web grading
  đã triển khai hoặc nghiệm thu giấy thật.
- Kiểm giữ cả entry local-only của `2ab90af`, link contract và trạng thái đề xuất.
  Đây là file chung duy nhất hai phía cùng sửa; hiện auto-merge đạt.

### R4 — PR #117: cấu hình bản in và format export

Target `71356ec`. Message:
`chore(sync): merge dev configured print layout checkpoint`.

- Code đổi: `backend/app/services/exporter/bundle_builder.py`,
  `export_pipeline.py`, `typst_compiler.py`.
- Code mới: `backend/app/services/exporter/print_layout.py`.
- Test mới: `backend/tests/exporter/test_print_layout.py`.

**Ảnh hưởng cần báo:** builder/pipeline nhận config/metadata, chỉ tạo format được
chọn, PDF có config dùng layout/header đã cấu hình, kể cả config mặc định. Nhánh
`config=None` giữ đường MVP theo code/docstring nhưng cần kiểm regression, không
nhận byte parity chỉ từ merge. Thứ tự/mẫu phiếu, trường tên và answer grid thay đổi.
Không tự thêm UI S08 hoặc bật cờ export từ việc merge hạ tầng.

Kiểm: suite exporter (bao gồm print_layout), format pdf/tex/md riêng/phối hợp,
config có/không, metadata null và metadata đã khóa; case F117-01 default config.
Render test cần Typst; thiếu công cụ ghi blocked đúng case, không thay bằng mock rồi báo visual pass.

### R5 — PR #135: phiếu OMR riêng và orientation marker

Target `55e5169`. Message:
`chore(sync): merge dev standalone OMR sheet checkpoint`.

- Mới: `backend/app/services/exporter/omr_sheet.py`,
  `backend/scripts/omr_sample_pack.py`, `backend/tests/exporter/test_omr_sheet.py`,
  `docs/api/omr-sheet-template.md`.
- Code vừa nhận ở R4 tiếp tục đổi: `backend/app/services/exporter/print_layout.py`.

**Ảnh hưởng cần báo:** mẫu `ext03-omr-a4-v2`, phiếu một trang A4 riêng với marker
định hướng; không chèn phiếu vào PDF đề. `omr_bubbles` vẫn bị chặn request bằng
`422 ERR_EXPORT_OMR_UNAVAILABLE` cho tới kiểm in/tô/scan thật, không mở từ merge này.

Kiểm: test_omr_sheet, print_layout và suite exporter; tọa độ marker/bubbles,
phiếu riêng, orientation và giới hạn1–20 câu. Phân biệt test render với giấy/scan thật.

### R6 — PR #133: Dashboard drafts theo owner

Target `7d3c674`. Message:
`chore(sync): merge dev owner-scoped Dashboard drafts checkpoint`.

- Code cũ đổi: `backend/app/api/routes/sessions.py`, `backend/app/models/schemas.py`.
- Tests: `backend/tests/api/test_sessions.py`,
  `backend/tests/migrations/test_ext04_finalize_pg.py`.
- Docs: `docs/api/dashboard-drafts-contract.md` (mới), `docs/tasks/EXT-04.md`,
  `docs/change_log.md`.

**Ảnh hưởng cần báo:** endpoint list thêm `bucket=drafts`, lọc owner/chưa duyệt,
`display_name`, `private,no-store`, và response page rỗng/tổng chính xác khi
PostgREST báo PGRST103. Bucket phụ thuộc cờ rehearsal EXT04; bỏ bucket giữ nhánh
list cũ theo contract, vẫn phải regression status/filter/page/count.

Frontend hiện gọi `listSessions` qua `frontend/src/services/sessions.js` và
`DashboardRoute.jsx`, chưa gửi bucket drafts. Vì vậy merge này không tự chuyển
Dashboard sang quản lý nháp/display_name mới. Muốn dùng tính năng đó là task FE
riêng, cần báo trước khi sửa service/card/pagination; không gộp vào lượt sync.

Kiểm: API sessions và migration test hiện có; auth/owner/flag-off, không bucket,
bucket drafts, status intersection, 0items/total thật và trang vượt phạm vi.
DB/rehearsal/Q05 là kiểm môi trường riêng, không chạy migration vào DB thật từ plan.

### R7 — PR #118: export source dựa Bank Approve snapshot

Target `54ac517`. Message:
`chore(sync): merge dev Bank snapshot export checkpoint`.

- Code mới: `backend/app/services/exporter/bank_snapshot.py`.
- Code cũ đổi: `snapshot_adapter.py`, `snapshot_reader.py`, `snapshot_rows.py`
  trong cùng thư mục exporter.
- Test mới: `backend/tests/exporter/test_bank_snapshot.py`.

**Ảnh hưởng cần báo:** thêm `load_export_source`, phân loại legacy/EXT dựa Bank link;
EXT đọc approved snapshot, thiếu link fail closed409. Nhánh này cần EXT04 tables/
backfill và Q05 trước khi route chuyển dùng. Việc merge module không phải đã bật
route/cutover hoặc đã chạy backfill. Legacy/provenance R09 phải được kiểm chung R2.

Kiểm: toàn exporter suite, snapshot legacy so baseline, EXT linked, missing/wrong
owner link, snapshot thay đổi giữa lần đọc và thiếu evidence. Không tự sửa schema/API
hoặc bật route mới để làm test pass.

## 4. Điều kiện giữ code frontend cũ

Sau mỗi merge, trước commit:

- `git diff <baseline-integration> -- frontend` phải trống hoàn toàn, kể cả tests,
  CSS, assets, manifests và lockfile. So tree frontend thay vì chỉ tìm conflict.
- `git ls-files -- docs/ui-walkthrough_v2` phải trống; `.gitignore` không hồi phục
  rule prototype, README/plan vẫn mô tả local-only.
- Không sửa UI flow, Auth, source confirmation lock, S05 generated-only gate,
  S06 approval/selection/revision hoặc timing để thích nghi backend trong lượt sync.
- Khi phát hiện thay đổi ngoài dự kiến/conflict FE hoặc API khác contract:
  ghi path/hunk, trigger và tác động, dừng checkpoint liên quan và báo user;
  không chọn ours/theirs hàng loạt hoặc tự refactor.
- Nếu test baseline đã lỗi, ghi riêng lỗi tồn tại trước merge; không quy mọi lỗi
  cho RAM/cache hay bỏ assertion để đồng bộ được dev.

## 5. Verification và đóng gói

- R1/R3 kiểm docs/workflow; R2/R4/R5/R7 chạy nhóm exporter liên quan; R6 chạy API
  sessions/migration với môi trường test hợp lệ. Nếu sửa conflict chung ngoài plan,
  mở rộng tests đúng phần bị ảnh hưởng.
- Candidate cuối: frontend `npm.cmd test`, `npm.cmd run lint`, `npm.cmd run build`
  tuần tự; backend Ruff/Mypy và suite theo `.github/workflows/ci.yml`, gồm
  `python -m pytest backend/tests scripts/blueprint/tests -q`. Không cài/sửa dependency
  để chữa môi trường nếu chưa cần; ghi rõ thiếu Typst/DB/Docker và các case chưa chạy.
- Docker smoke trên source candidate; API thật riêng với fixture. Chỉ thao tác DB
  thử được chỉ định, không migration/reset dữ liệu cá nhân đang có.
- So baseline trees, final diff chỉ 32 path dev đã liệt kê và docs plan nếu commit
  riêng. Backend changes là incoming code có chủ đích, không coi là FE regression
  chỉ vì thay file cũ; vẫn báo tác động trong body merge.
- Final ancestry: target `54ac517` là ancestor integration, behind target0;
  nếu remote dev mới hơn báo delta còn lại đúng SHA. Không force-push/đẩy vào dev.
- Commit plan riêng nếu user giao commit. Push chuỗi merge integration và PR/review
  theo quyền được giao; không gộp commit plan với backend implementation tự viết.

## 6. Bằng chứng hiện có và progress

| Mốc | Trạng thái |
| --- | --- |
| Fetch và xác nhận behind43/ahead59 | Đã kiểm |
| Đọc diff, phân loại code cũ bị thay và ảnh hưởng FE | Đã phân tích code/contract |
| Bảy tree mô phỏng với HEAD baseline và từng prefix dev | 7/7 exit0, FE diff0, walkthrough tracked0 |
| Merge tuần tự trong worktree | Đã commit7lượt tới c208025, FE tree giữ nguyên, dev target behind0 |
| Frontend tests/lint/build, Ruff/Mypy, checkpoint tests | PASS; chi tiết tại packet |
| Full backend/Blueprint | 2752pass/2fail/458skip; hai PDF timeout tái hiện trên baseline |
| Push merge và native/live API | Chưa push/native/live API; Docker HTTP smoke cách ly PASS |

Mô phỏng dùng `git merge-tree --write-tree HEAD <target>` riêng cho từng prefix,
không phải đã tạo bảy merge commit liên tiếp hoặc chạy runtime. Chỉ tạo Git objects
không tham chiếu; branch/index/working files không đổi. Evidence local:
`workspace/tmp/integration-dev-merge-plan-20261203/simulation.json`,
`final-paths.txt` và bảy log merge-tree. Thư mục evidence dùng ngày bắt đầu phiên
03/12; plan hoàn thiện04/12 theo giờ client. Không commit raw log.
