# UI Walkthrough v2 — M2 tích hợp vào frontend sản phẩm

## Stage3 (S06): chuyển 2 thẻ phẳng (CSS 3D) & dọn video S05/S06 — 07/12/2026

Baseline `feat/frontend-vector-migration-v2@44a473a`. Đã triển khai 2 commit code/cleanup local:
C1 `0755e9f` (`refactor(stage3): flatten S06 paper-mirror cards and migrate arrival to CSS 3D`) và
C2 `e4d3cff` (`chore(stage3): remove obsolete S05 and S05-S06 transition videos and playback layer`).
Không sửa backend/API, nghiệp vụ duyệt, Skeleton Loader Giai đoạn 2 hoặc dependency; chưa push/tạo PR.

- **2 thẻ phẳng S06 ([stage3Review.css](../../frontend/src/features/stage3-review/stage3Review.css)):** bỏ
  `transform: rotateY(±8deg)` và `rotateY(±4deg)` (`@media (max-width: 1120px)`); hai thẻ nghỉ ở trạng
  thái phẳng hoàn toàn (`transform: none`), giữ `perspective: 1400px` trên `.stage3-comparison` cho
  duy nhất pha xoay 3D lúc arrival.
- **Motion xoay vào S05 → S06 CSS 3D (`4,4s`, bỏ 2s đứng im):** dùng trực tiếp 2 thẻ DOM/CSS
  (`strategy: 'css-cards'`, bỏ toàn bộ nhánh `<video>` / `lease` / `ReviewArrivalLayer`):
  - `0 → 2200ms`: thẻ trái (`+108deg → 0deg`) và thẻ gương phải (`-102deg → 0deg`) xoay mượt theo
    `smoothstep` từ hai biên về phẳng `0deg` rồi xóa sạch inline `transform`; kèm mặt sau kraft/bạc
    (`--review-back-opacity`, `--review-mirror-back-opacity`) và vệt sáng gương (`--review-glint-x`).
  - `2200 → 2560ms`: fade nội dung thẻ trái; `2700 → 4100ms`: mask tích lũy + sweep mặt gương phải;
    `4400ms`: hoàn tất scene (`phase: 'complete'`). Click/phím hoặc resize thật vẫn settle tức thì về
    hai thẻ phẳng; tab ẩn (`document.hidden`) tạm dừng clock.
- **Dọn dẹp asset & code thừa (C2):** xóa `25` file (~`9,69 MB`), gồm `10` file video/poster trong
  `frontend/src/assets/exam-mirror/s05-s06-transition/` (`7,28 MB`), `9` module/test video-layer trong
  `stage3-review/arrival/`, cùng `6` file video mồ côi của S05 (`s05Assets{,.test}.js` và `assets/exam-mirror/s05/`
  — `2,41 MB`). `dist/assets/` sau build không còn `.mp4` của S05 hay S05→S06.
- **Kiểm tra:** targeted C1 (**175/175 PASS**) và ESLint scoped PASS; sau C2: `eslint . --max-warnings 0`
  PASS, `vite build` PASS (`26,86s`), full serial `npm.cmd run test -- --test-concurrency=1` đạt **1120/1121 PASS**
  (1 fail sẵn có không liên quan tại `StatisticsPage.test.js:80` kiểm link `/dashboard` vs `/`).
- **Native browser fixture (`127.0.0.1:3020`):** xem cả chế độ tĩnh (`1366×650`, `1440×915`, `1920×1080`)
  và `?arrival=1` (`1440×915`): `0` console error, `0` request thất bại/MP4, hai thẻ nghỉ phẳng tuyệt
  đối (`transform: none`, kích thước bằng nhau `621,90×534px` ở `1440×915`), xoay CSS 3D mượt về `0deg`,
  click giữa pha xoay settle ngay về `complete` và chuyển tab `#ALG-B` bình thường (xem
  [checklist review](../../frontend/tests/browser/review/README.md#s06-2-thẻ-phẳng--css-3d-arrival--07122026)).

## Cập nhật sau cutover Exam Mirror (PR #144 — 05/12/2026)

Các mục checkpoint ngày 04/12/2026 bên dưới ghi nhận lịch sử tích hợp ban đầu. Kể từ PR #144 (tham chiếu [DEC-PR144-CUTOVER-01](../change_log.md#dec-pr144-cutover-01) và [exam-mirror-ia-cutover.md](../decisions/exam-mirror-ia-cutover.md)):
- **Quy trình tạo đề chuẩn 4 bước** dùng chung `ExamFlowStepper` (`01 Nhập đề gốc`, `02 Cấu hình và sinh đề`, `03 Kiểm duyệt`, `04 Rà soát và phê duyệt`), thay cho nhãn `3 bước`, `3/4` hoặc `"Thư viện đề"` trong các checkpoint cũ.
- **Thuật ngữ điều hướng:** đổi `"Thư viện đề"` sang `"Tổng quan"` (route `/dashboard` giữ nguyên).
- **S05 → S06:** giữ nguyên auto-transition (`canLeaveS05` với gate `generated`) cho luồng sinh hoàn tất, đồng thời hỗ trợ **Lazy Early Review** cho phép mở kiểm duyệt sớm thủ công đối với bất kỳ biến thể nào đã được lưu trong backend snapshot.

## PR #139: plan xử lý review Duy — 04/12/2026

Baseline đã push `686ffca`, PR mở vào dev. User giao code/commit theo
[follow-up S05](UI_WALKTHROUGH_V2_S05_PLAN.md#follow-up-pr-139--plan-sửa-review-duy-04122026):
C1 `e8e54a6` reset recovery/operation isolation; C2 `19a9d05` unknown khác confirmed
missing, giữ tổng partial; C3 `0cb6eae` elapsed UX giữ12360ms nhưng không copy/tick
khẳng định kiểm xong theo timer. C4 ghi [evidence mới](evidence/ui-v2-s05/README.md#pr-139-follow-up--04122026).
Hai P1 author claimed_fixed, chờ reviewer reverify; chưa push hoặc đăng comment.
Full serial853/853/lint/build PASS; Docker rebuild/source5hash/smoke PASS. Native
fixture có kiểm copy/unknown/partial/dialog/generating100%, còn true zoom200% và
native reduced/hidden matrix chưa đủ. Virtual merge dev168710f sạch, không đổi
frontend; chưa actual merge, chưa CI cho commit mới. Giữ generated-only gate,
DOM fallback và scope frontend; không backend/API/prototype/PDF timeout.

## Stage3 (S06): đồng bộ thanh tiến độ với Stage 1 và Stage 2 — 04/12/2026

Baseline `feat/integrate-ui-walkthrough-v2-stage2@6b6d936`. Đã triển khai commit C1 `db0a5a7`
(`refactor(stage3): align S06 progress stepper with stage1 and stage2`). Không sửa backend/API,
Stage 1/2, prototype `docs/ui-walkthrough_v2/` hoặc dependency; chưa push/tạo PR.

- **Wording, màu sắc & font S06 ([Stage3ReviewHeader.jsx](../../frontend/src/features/stage3-review/Stage3ReviewHeader.jsx), [stage3Review.css](../../frontend/src/features/stage3-review/stage3Review.css)):**
  đổi `aria-label` của `ol.stage3-flow-stepper` sang `"Tiến trình tạo đề"`; hai bước hoàn thành dùng
  vòng check `22×22` (`#FBF7EE`, viền `rgba(170,102,39,0.5)`, icon `#AA6627`), `<span className="sr-only">01 </span>`
  `Chuẩn bị đề gốc` và `<span className="sr-only">02 </span>` `Cấu hình và tạo mã` (`#48443B`);
  bước 03 (`aria-current="step"`) bọc trong pill espresso `.stage3-step-pill` (`#221D18`/`#FBF7EE`,
  số `03` `#E39B56` `11px` `700` `tabular-nums`, nhãn `Duyệt và sử dụng`), đồng bộ `Plus Jakarta Sans`
  `13px` (`500`/`600`), connector `20px × 1.25px` `rgba(175,142,104,0.45)`. Bổ sung
  `.stage3-review-workspace .sr-only` để tương thích cả production Tailwind lẫn fixture Vite
  `configFile: false`.
- **Kiểm tự động:** `Stage3Review.test.js` `80/80 PASS` (thêm ca regression S06 stepper trong
  [Stage3Review.test.js](../../frontend/src/features/stage3-review/Stage3Review.test.js)); sau chỉnh sửa cuối
  (`stage3Review.css`), full serial `npm.cmd run test -- --test-concurrency=1` đạt **840/840 PASS**
  (`0` fail/skip/cancel, `131,25s`) → `eslint . --max-warnings 0` PASS → `vite build` PASS (`14,42s`, giữ
  chunk-size warning hiện hành).
- **Native browser fixture (`127.0.0.1:3020`):** kiểm ở `1366×650`, `1440×915`, `1920×1080`
  (xem [checklist review](../../frontend/tests/browser/review/README.md#s06-header-stepper-alignment--04122026)):
  `0` console error, `.sr-only` ẩn sạch, stepper một hàng (`516.16×29.5px`) cách đều giữa
  `Thư viện đề` và `BrandLogo` (`gap >= 192.35px` tại `1366×650`). Chưa kiểm live API/Auth và true zoom
  `200%`; server `3020` đã tắt sau kiểm.

## Stage2: làm rõ nút Xem đề gốc, đồng bộ thanh tiến độ và đơn giản badge — 04/12/2026

Baseline `feat/integrate-ui-walkthrough-v2-stage2@cdc0b2e`. Đã triển khai 2 commit code/test local:
C1 `399c17b` (`fix(stage2): give source navigation a paper button surface`) và C2 `a7f0696`
(`refactor(stage2): align progress labels and simplify source badge`). Không sửa backend/API,
prototype, motion hoặc dependency; chưa push/tạo PR.

- **Nút "Xem đề gốc" (`.s04-header-back`):** thêm bề mặt pill `#FBF7EE`, viền nâu nhạt, chữ
  `#1D1813`, padding `8px × 14px`, cao tối thiểu `36px` (đo thực `37.1px`), hover `#EFE8D9`, giữ
  outline focus cobalt và trạng thái disabled rõ (`opacity: 0.55`, `cursor: not-allowed`).
- **Thanh tiến độ S04 (`.s04-stepper`):** đồng bộ wording với Stage 1 trên một hàng: bước hoàn
  thành check + `01` (`.s04-sr-only`) `Chuẩn bị đề gốc`, bước hiện tại (`aria-current="step"`) pill
  espresso `02` `Cấu hình và tạo mã`, bước tiếp `03` `Duyệt và sử dụng` (`width: 24px`, không
  xuống dòng). Vẫn giữ chỉ báo không tương tác.
- **Badge nguồn (`.s04-source-pill`):** bỏ riêng phần `{summary.questions} câu đã xác nhận`
  (`.s04-source-count`); giữ chấm cam, tên bộ đề + tooltip `title`. Thanh khối lượng, dialog xác
  nhận và payload config giữ nguyên số câu thật.
- **Kiểm tra:** targeted Stage 2 & route **85/85 PASS** (C1 & C2); candidate cuối full serial
  `npm.cmd run test -- --test-concurrency=1` **839/839 PASS** (`0` fail/skip/cancel, `158,43s`) →
  `eslint` PASS (`0` errors/warnings) → `vite build` PASS (`22,87s`, giữ chunk-size warning hiện
  hành). Logs local lưu tại `scratch/s04-header-{tests,lint,build}.txt`.
- **Native browser fixture (`3018`):** xem trực quan ở `1366×650`, `1440×915` và `1920×1080`
  (xem [checklist config](../../frontend/tests/browser/config/README.md#stage2-header-button-stepper-wording-and-badge--04122026)):
  nút rõ trên artwork, hover/focus ring cobalt/N=1–4/AI & Chỉ xáo trộn/dialog số câu thật đều hoạt
  động, 0 console error, không chồng lấn hay che CTA. Live API/Auth và true zoom 200% chưa xác
  minh trên fixture này; server `3018` đã tắt sau kiểm.

## Stage1: bỏ nội dung phụ ở ba trạng thái xác nhận — 04/12/2026

Baseline `a46295a`, cùng nhánh integration stage2. C1 `1253979` bỏ banner read-only
trong SourcePanel và chuyển note xác nhận thông thường thành `sr-only`. Không giữ
footer trống; nguồn bẩn, thiếu revision, xác nhận chưa rõ kết quả và nút khôi phục
storage vẫn hiển thị. Cảnh báo route riêng cho phiên đã khóa/stage khác giữ nguyên.
C2 `92621e6` đơn giản copy Blueprint: running không còn explanation dưới heading; ready bỏ
caption hoàn tất, giữ progress100 và live announcement ẩn thị giác. Không đổi gate,
polling/retry, metadata lock, thanh01, artwork hoặc motion/backend/API/dependency.

C3 bổ sung `?canonical=running` trong adapter config fixture để giữ đúng trạng thái
cho local review; scenario mặc định pending→ready không đổi, không ghi DB thật.
[Checklist/kết quả native](../../frontend/tests/browser/config/README.md#compact-stage1-states--04122026),
[phạm vi source fixture](../../frontend/tests/browser/source/README.md#follow-up-compact-confirmation-states--04122026).
Native đã xem đủ ba trạng thái ở1366×650,1440×915,1920×1080: bỏ đúng vùng khoanh,
running khóa Continue, ready progress100/Continue mở, không tràn ngang/che CTA;
reader1366×650 cuộn tới lời giải. Không console error quan sát được. Đây là fixture,
chưa xác minh live API/zoom200% thật/full keyboard/screen-reader. Chưa push/tạo PR.

Kiểm tự động: C1 source/route75/75, scoped lint/build PASS; C2 SourcePanel56/56.
Candidate cuối `npm.cmd test -- --test-concurrency=1`838/838pass,0fail/skip,168,48s.
Sau đó lint PASS và build PASS20,39s; chỉ cảnh báo chunk-size hiện hành.
Không sửa assertion nghiệp vụ để bỏ gate hoặc mô phỏng backend ready; regression
giữ pending/failed/retry, UUID, stale metadata PATCH, input dirty và recovery.

## Stage1: gọn cột nhập và thêm tiến độ chuẩn bị nguồn — 04/12/2026

Baseline `feat/integrate-ui-walkthrough-v2-stage2@be50968`. Chỉ thay presentation
Stage1 hiện hành: bỏ dòng bước/badge ở header trái, chuyển hướng dẫn nhập trực tiếp
thành `sr-only` và giữ mô tả truy cập của textarea. Môn/khối lớp, title editor,
validation, khóa metadata sau xác nhận và gate canonical/preload S03 → S04 giữ nguyên.

Thanh `01 Chuẩn bị đề gốc → 02 Cấu hình và tạo mã → 03 Duyệt và sử dụng` đặt ngoài
thẻ Bản đọc, phía trên trong cột phải, gap16px. Bước01 là pill espresso
`#221D18`/`#FBF7EE`, hai bước sau muted/viền nâu theo S04. Dùng `ol` với duy nhất
`aria-current="step"` ở01, không phải nút/link và không thêm Tab stop. Phân bổ
chiều cao trong vùng reader hiện hành, không đẩy đáy thẻ xuống artwork. Chưa đổi
stepper/nhãn của S04/S06, màn `/session/new` hoặc prototype local.

Đóng gói theo ba mục đích: C1 `0499e01` dọn header/hướng dẫn và cập nhật assertion phụ thuộc
badge; C2 `07e4a32` component `Stage1FlowStepper`, bố cục và regression pending/ready;
C3 tài liệu kiểm local. [Source fixture/checklist và giới hạn](../../frontend/tests/browser/source/README.md#stage1-compact-header-and-preparation-progress--04122026).
Không đổi backend/API/dependency hoặc motion S05 → S06. Không push/tạo PR trong lượt này.

Kiểm tự động: C1 targeted75/75; C2 source/route/paper-layout78/78; candidate cuối
`npm.cmd test -- --test-concurrency=1`838/838 pass,0fail/skip; lint PASS và build PASS
22,79s (cảnh báo chunk-size hiện hành). Native Chrome đã xem
1366×650,1440×915,1920×1080, đo gap16px và không tràn ngang/che CTA trên ca đã kiểm.
Zoom200% thật, native nguồn dài và live API chưa nghiệm thu; viewport hẹp chỉ là
kiểm reflow. Không dùng DOM tests/build thay visual acceptance.

## S05 → S06 staged motion — 04/12/2026

Đã nối scene10s vào S06 product hiện hành, giữ layout và nghiệp vụ. S05fade220ms,
chrome200ms, trái5s, phải theo code sweep7,1–8,9s. MP4 chỉ phát khi product profile
verified/geometry khớp/media ready; cả3profile hiện pending nên dùng DOM rotation.
[Plan/commit scope](UI_WALKTHROUGH_V2_S05_S06_MOTION_PLAN.md),
[packet native/tests/giới hạn](evidence/ui-v2-s05-s06-motion/README.md).
Không backend/API/Auth/dependency/prototype change; không bỏ tính năng review.

## Plan đồng bộ dev — 04/12/2026

[Plan 7 checkpoint merge dev](UI_WALKTHROUGH_V2_DEV_SYNC_PLAN_20261204.md):
integration `2ab90af` ahead59/behind43 so dev đã fetch `54ac517`. Bảy merge-tree
mô phỏng không conflict, giữ nguyên tree frontend và walkthrough vẫn untracked.
Backend/export/API có thay code cũ; tác động và files từng lượt được báo riêng
trong plan. Đã merge7lượt local tới `c208025`, dev target behind0, frontend giữ nguyên.
[Packet kiểm](evidence/ui-v2-dev-sync-20261204/README.md): frontend815pass/lint/build,
Ruff/Mypy và smoke PASS; full backend2752pass/2PDFtimeout/458skip, hai lỗi tái hiện
trên baseline trước merge. Chưa push chuỗi merge hoặc xác nhận full suite xanh.

## Quản lý nguồn prototype local-only — 03/12/2026

User quyết định ngừng tracking `docs/ui-walkthrough_v2/` và bỏ các rule walkthrough
khỏi `.gitignore` chung. Owner giữ bản đầy đủ local và cấu hình
`/docs/ui-walkthrough_v2/` trong `.git/info/exclude` của clone riêng. Cleanup được
đóng gói trên nhánh integration để review/merge vào `dev`; các mục lịch sử bên dưới
vẫn giữ đúng nguồn/commit tại thời điểm triển khai.

- Snapshot tham chiếu đã lưu: `feat/ui-walkthrough_v2@8b99578`, gồm runtime scene10s
  ở `f53856b`. PREVIEW SHA256 `0624c400b606bd857ac50a4ba59c4bc955f7e1becdcc786470754a1317a69b00`.
- Tích hợp tiếp theo copy có chọn lọc component/style/runtime từ snapshot local
  vào `frontend/`, ghi nguồn/hash và kiểm product. Không merge nhánh prototype
  để đồng bộ mẫu, không import media/source từ thư mục docs local trong build/CI.
- Các trường `source` trong manifest product là provenance lịch sử; payload
  frontend phải có sẵn trong Git và test integrity không phụ thuộc prototype local.
- Xóa branch prototype sau khi giữ đủ copy/hash và Git bundle độc lập. Xóa ref
  không xóa lịch sử commit. Không xóa source local hoặc rewrite history.
- `.git/info/exclude` không được push; clone khác tự cấu hình nếu giữ prototype.
  Tránh switch cùng checkout sang nhánh cũ còn tracking walkthrough, vì Git có
  thể thay đổi file local dù đã exclude; dùng worktree riêng cho nhánh cũ.


## S05 Glass Mirroring — implementation local 03/12/2026

User giao triển khai plan C1–C8. [Plan/checklist S05](UI_WALKTHROUGH_V2_S05_PLAN.md) và
[packet kết quả](evidence/ui-v2-s05/README.md): video/poster nguyên byte, script12360ms độc lập
API, Chi tiết native dialog, giữ Stage2 controller/recovery và generated-only auto handoff sang S06.
Bỏ UI tiến trình/stylesheet cũ; không backend/Auth/dependency/prototype. WIP S06 giữ nguyên,
hai file runtime S06 dùng chung chỉ thêm arrival. Full cuối813/813PASS; các checks còn lại và
native giới hạn xem packet. Chưa stage/commit/push. Các mốc bên dưới giữ như lịch sử từng đợt.


## Plan S06 Paper-Mirror — 02/12/2026

**Implementation local sau lệnh bắt đầu code:** đã nối Paper-Mirror vào route Stage3
với controller/API thật hiện có, 16 file frontend (6 sửa/10 mới), không thay review order hoặc
readiness. [Packet S06](evidence/ui-v2-s06/README.md) ghi targeted Stage 3 145/145, full suite 813/813,
lint/build (23,41s), Docker smoke cuối PASS tại `http://127.0.0.1:3000` và native Chrome fixture một phần;
zoom 200%/live API/user nghiệm thu còn pending. Chưa commit/push. Phần “chỉ lập plan” bên dưới là checkpoint trước implementation.

[Plan S06 chi tiết và checklist](UI_WALKTHROUGH_V2_S06_PLAN.md) đối chiếu walkthrough
`b44e207` với frontend cùng cây, không khác frontend tại remote-tracking local
`origin/dev@8d8aae5`. S06 mới đã có trong prototype, thay trạng thái “chưa có S06”
của checkpoint 30/11. Đợt này chỉ lập plan, không sửa runtime hoặc kiểm browser mới.

Phạm vi đề xuất: 19 file frontend (9 sửa, 10 mới), controller/service review hiện có
điều phối giấy–gương CSS/DOM, giữ Accept/reasons/Revert/recovery/read-only/shuffle-only
và gate Preview từ server. Giữ thứ tự duyệt trong mã hiện tại; câu-trước/mã-sau của
demo là delta I-UI2-ORDER cần quyết định riêng. Không lấy readiness mock/timer S05
làm tín hiệu API: contract hiện `generating → 409`, `partial_generated → read_only`.
Port S06 không cần chép video S05 hoặc thêm Framer Motion; S05/early streaming
và S07/S08 redesign ngoài phạm vi này. Giữ WIP S05/video chưa commit.

## Plan sửa UUID khác hoa/thường — Duy F128-02, 02/12/2026

**Trạng thái: đã triển khai và commit code local `1a55092`, author claimed_fixed.**
User đã giao code và commit sau lượt plan; chưa push/đăng M5 hoặc reviewer xác minh lại.
Nền plan `6cfb804`; commit asset độc lập `0196c7e` xuất hiện trong lúc triển khai và là
parent của commit UUID. Nhánh `feat/integrate-ui-walkthrough-v2-stage1` giữ nguyên.
86file WIP asset/test thuộc công việc khác khớp hash lúc bắt đầu và đã được công việc đó
đóng gói ở0196c7e; không lấy vào commit UUID.
Task/checklist nằm ngay trong mục này, không tạo folder hoặc tracker kế hoạch riêng.

**Finding:** [Duy F128-02, re-review](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/128#discussion_r4765908905).
`Stage1Route` so sánh snapshot ID với route ID bằng strict string equality tại callback
source status và preload, trong khi service/openConfirmed chấp nhận ID khác case.
URL UUID uppercase và API lowercase làm snapshot bị bỏ, header/live metadata guard giữ
draft. Đã tái hiện cả canonical pending/ready bằng adapter mock: badge vẫn Bản nháp;
probe stale handler phát3PATCH thay vì chỉ1PATCH draft bắt đầu trước confirm.
Lượt sửa trước thiếu ca route khác case; fixture UUID toàn chữ số không kiểm được A–F.

### 1. Quyết định triển khai

- Dùng một helper so sánh session ID cục bộ trong `Stage1Route.jsx`: hai giá trị phải
  là chuỗi không rỗng, so sánh lowercase. Helper chỉ so sánh identity, không thêm validator
  UUID mới hoặc đổi phạm vi ID mà service đã chấp nhận.
- Dùng helper tại `onSourceStateChange`, `onConfigPreloadChange` và `openConfirmed`;
  đồng nhất thêm các phép ghép `sourceState`/`metaOverride` với detail trong cùng component.
  Chỉ chấp nhận cùng một ID sau khi bỏ khác biệt hoa/thường; ID khác thật sự vẫn bị loại.
- Không rewrite URL hoặc mutate ID trong payload/detail. Giữ nguyên React key/remount,
  storage key, accountKey, routeKey, preload owner, revision và các guard `isCurrent()`.
  Không lowercase accountKey/pathname chung hoặc bỏ guard phiên/tài khoản.
- `PublicEntryShell` đã đối chiếu UUID không phân biệt case; giữ source shell nguyên trạng
  và kiểm bằng integration tests. Không sửa backend/API/schema/Auth, dependency, UI copy,
  motion MP47,5s, artwork hoặc prototype. Không xử lý Q-PR-UI2-01/CodeQL trong fix UUID.

### 2. Các bước và tiêu chí đạt

- [x] **U1 — Viết regression trước sửa.** Mở rộng `Stage1SourcePanel.test.js` với UUID
  hợp lệ chứa A–F. Tách route ID khỏi canonical API ID: adapter nhận nguyên ID trong URL
  rồi trả payload canonical như API thật; không lowercase đầu vào router để test qua.
  Giữ ca hiện có và thêm URL uppercase/mixed-case, response lowercase cho pending/ready;
  kiểm chiều ngược API uppercase/URL lowercase để xác nhận ghép snapshot/detail nhất quán.
  Quan sát ca mới thất bại vì hành vi sai trên code trước sửa, không vì lỗi mock/harness.
- [x] **U2 — Sửa identity trong S03.** Thêm helper cục bộ và đổi các phép so sánh ở mục1.
  Sau confirm, badge đổi ngay, đóng form sửa title, không còn sửa title/grade, cả khi canonical
  còn pending. PATCH đã bắt đầu ở draft được phép hoàn tất nhưng response draft không mở khóa.
  Gọi lại handler title/grade đã giữ từ trước confirm không phát sinh PATCH mới.
- [x] **U3 — Kiểm preload và ownership.** Mở rộng `AppConfigRoute.test.js` với URL có A–F
  viết hoa, API lowercase, canonical pending/ready: draft chưa preload; confirm bật preload
  ngay từ child state. Pending vẫn khóa Continue; khi ready và pointer Continue thì sang S04
  theo ID canonical, giữ video instance và các nhánh lifecycle hiện hành.
  Kiểm ID khác thật sự, tín hiệu cũ sau đổi phiên/tài khoản và cleanup null không mở khóa
  hoặc ghi đè owner mới. Giữ các ca keyboard/reduced/direct/back và stale owner đang có.
- [x] **U4 — Kiểm bản cuối và bàn giao.** Chạy targeted tests, lint, full frontend suite,
  build và Docker smoke trên bản sửa. Cập nhật packet với bước mở URL uppercase có A–F,
  kết quả thực, HEAD và giới hạn. Kiểm browser bằng phiên thử riêng nếu công cụ cho phép;
  không dùng Node harness thay native pass, không đổi surface để vượt policy stop cũ.

### 3. Ma trận bắt buộc

| Nhóm | Ca kiểm | Expected |
|---|---|---|
| Identity | URL/API lowercase; URL uppercase hoặc mixed/API lowercase; URL lowercase/API uppercase. UUID phải có A–F. | Cùng UUID được chấp nhận ở status/preload/ghép metadata; không phụ thuộc case. |
| Confirm | Mỗi biến thể trên với canonical pending và ready. | Header Đã xác nhận đề gốc; title/grade khóa; pending không bỏ qua readiness. |
| Mutation | PATCH draft pending trước confirm, handler cũ sau confirm, response PATCH draft trả muộn. | Chỉ PATCH khởi tạo trước confirm tồn tại; không mở lại editor hoặc trạng thái draft. |
| Ownership | Đổi một ký tự hex thành UUID khác; đổi phiên hoặc tài khoản khi request pending; cleanup owner cũ. | Loại cập nhật cũ/sai scope; không unlock hoặc preload cho phiên mới. |
| Motion | Draft → confirm → pointer Continue qua shell trên URL uppercase. | Preload đúng lúc, giữ cùng video; S04 endpoint224/deadline7500ms không đổi. |
| Negative | Snapshot null/thiếu ID hoặc ID không phải chuỗi. | Không nhận snapshot sai và không làm rơi guard; cleanup không mở lại metadata confirmed. |

### 4. Kiểm chứng và checkpoint

Chạy từ `frontend/`, tuần tự; tests mới phải đỏ trước U2 rồi xanh sau U2/U3:

```powershell
node --test --test-concurrency=1 src/features/stage1-ingestion/Stage1SourcePanel.test.js src/features/entry/AppConfigRoute.test.js
npm.cmd run lint
npm.cmd test -- --test-concurrency=1
npm.cmd run build
```

Sau đó từ root repo chạy `.\scripts\dev.ps1 up -NoWatch` và `.\scripts\dev.ps1 smoke`.
Kiểm source container khớp bản sửa trước khi dùng làm evidence. Manual check bằng phiên
thử có UUID chứa A–F: mở URL uppercase, confirm pending/ready, kiểm header/Network PATCH,
preload và Continue. Không tạo lượt sinh mới hoặc thao tác dữ liệu duyệt chỉ để kiểm UUID.

- [x] Checkpoint A: regression identity/metadata đỏ trước sửa, xanh sau sửa; ownership và
  preload tests xanh, không sửa fixture ID về lowercase trong đường đi của URL để test qua.
- [x] Checkpoint B: lint/full tests/build và Docker smoke đạt trên candidate; native đã kiểm
  hay pending ghi riêng. Nếu WIP asset khác làm check fail, ghi đúng phạm vi/nguyên nhân,
  không sửa/skip test hoặc lấy WIP đó vào fix UUID.
- [x] Checkpoint C: packet/HANDOFF cập nhật đúng; author chỉ `claimed_fixed`, Duy kiểm lại
  trong thread F128-02 mới `verified_fixed`. Không tự resolve hoặc coi fix này giải quyết scope PR.

### 5. Đóng gói theo yêu cầu code và commit

| Commit | File dự kiến | Điều kiện |
|---|---|---|
| `1a55092` — `fix(stage1): compare source session IDs without case sensitivity` | `frontend/src/features/stage1-ingestion/Stage1Route.jsx`, `Stage1SourcePanel.test.js` cùng thư mục, `frontend/src/features/entry/AppConfigRoute.test.js` | Chứa helper, guards và regression tests; targeted/full tests, lint/build đạt. |
| `docs(review): record PR128 UUID regression verification` | Tài liệu tích hợp này và `docs/tasks/evidence/pr128-local-review/README.md` | Ghi commit sửa, matrix UUID, kết quả thực và giới hạn; không thêm raw log lớn. |

`context/HANDOFF.md` ở workspace cập nhật riêng sau mốc quan trọng, không nằm trong commit
repo sản phẩm. Chỉ stage từng path/hunk, giữ toàn bộ WIP khác. User đã cho phép code/commit;
chưa cho phép push, đăng M5, sửa PR body hoặc gọi merge hai nhánh.

**Kiểm thực tế02/12/2026:** regression metadata trước sửa2/10pass (8fail), preload2/8pass
(6fail); sau sửa metadata10/10 và preload8/8. Hai file route/panel74/74; full cuối809/809,
0fail/skip/cancel,134,15s; lint0warning; build2119modules/24,52s, còn chunk-size warning.
Full đầu808/809 vì test preload dùng chờ50ms cố định cho import URL; đã đổi test sang
kiểm readiness ngay, chờ import có giới hạn1s rồi chạy lại toàn suite. Không nới deadline
runtime, bỏ assertion hay skip test. Docker up/smoke đạt;3/3file source/test container khớp
host SHA256. Native browser vẫn pending vì policy stop trước, không đổi surface để vượt chặn.
[Packet UUID và cách reviewer chạy lại](evidence/pr128-local-review/README.md#uuid-case-follow-up--duy-f128-02-02122026).

---

**PR128 remediation 02/12/2026:** user giao triển khai toàn bộ feedback FE trên nền `0a1cffd`.
[Packet local review và commit](evidence/pr128-local-review/README.md) là mốc mới cho phân trang,
metadata sau confirm, SVG LF, copy/cảnh báo S04, portal/inert, semantic HTML, font head và CI.
Candidate source/CI `00e04db`: Windows và Linux 789/789, lint/build 2119 modules và Docker health đạt.
Native candidate còn pending vì Computer Use dừng do không xác định được URL Chrome đủ chắc chắn;
không mang native evidence lịch sử sang nghiệm thu bản này. Chưa push/đăng phản hồi hoặc reviewer verified.
Các banner bên dưới là checkpoint lịch sử, không ghi đè packet hiện hành.

**Plan mới02/12:** user chọn giữ MP4; [S04 mục8](UI_WALKTHROUGH_V2_S04_PLAN.md#8-plan-giữ-mp4-và-sửa-luồng-tảiphát-sau-xác-nhận-nguồn---02122026)
lập6task sửa readiness từ panel con, cold poster/bridge và đo playback thật cho nhánh draft→confirm→pointer.
Chỉ plan, chưa sửa runtime; ưu tiên frontend, prototype giữ làm mốc asset/visual, không chuyển frame.

**Cập nhật02/12:** [S04 mục7](UI_WALKTHROUGH_V2_S04_PLAN.md) đã sửa preload/late readiness,
18test mới đạt, full738/739 với1CRLFfail baseline, lint/build2115modules/5asset hash/Docker3000 đạt.
Native directS04/chọnN/modal/Escape đã kiểm; playback cold/warm/FPS/RAM vẫn pending. Chưa commit/push.

**Ngày:** 30/11/2026 (UTC+7). **Trạng thái:** S00/S01/S02 và transition đã commit local,687tests/lint/build cùng native một phần có evidence; chưa nghiệm thu toàn luồng, các lát Stage1 khác còn plan. **Vai trò chính:** FE Developer, dùng góc nhìn Designer để giữ Paper Atelier. **Nguồn giao việc:** user giao plan/code/commit S00/S01 rồi S02/S01→S02.

- Repo/nhánh: `isomorphic-exam-synthesizer`, `feat/integrate-ui-walkthrough-v2-stage1`, HEAD source trước commit docs `a3d6da9`; lượt kiểm S02 dùng base `e1f2534`, các mục audit/plan ban đầu bên dưới dùng baseline `7c1007f` theo mốc tương ứng.
- Nền sản phẩm mục tiêu: `dev@34604c5` tại lượt kiểm; nguồn visual: `docs/ui-walkthrough_v2` tại `7c1007f`.
- Chế độ author/lập plan, workflow [v0.1 proposed + INPUT-20261109](../review/WORKFLOW.md), theo [M2](../review/TEMPLATES.md#m2). Không tạo PR/commit/push/merge từ việc lưu plan.
- Người phụ trách phần user giao: Trung Anh/philip-kkk; reviewer tích hợp chưa được chỉ định. Không biến owner của các EXT thành reviewer đã nhận việc. ETA và lịch tích hợp mới TBD; không tự gán deadline đợt EXT cho task UI này.
- [Snapshot25branch/14PR và tiến độ mới nhất](UI_WALKTHROUGH_V2_BRANCH_STATUS_20261130.md) là bằng chứng nền ở lượt audit. Quyền hiện tại gồm implementation S00/S01/S02 và transition S00→S01→S02 theo các lệnh bắt đầu code; các giới hạn cũ chỉ sửa prototype không được dùng để chặn phần đã giao. Không tự mở rộng sang S03/Bank/các màn còn lại hoặc thao tác Git chưa được giao.
- **Ưu tiên mới theo user30/11:** đã lập [phụ lục S00 chi tiết](UI_WALKTHROUGH_V2_S00_PLAN.md). S00 được tách thành Hero/route thật (mốcA) và shared-paper sangS01 (mốcB). S00 không cần chờ PDF; gate PDF bên dưới chỉ áp dụng khi sửa controller/panelStage1. Đã triển khai phương án chính exact `/` và thông báo khi bắt đầu code; không có `/welcome`.
- **Implementation sau lệnh bắt đầu code:** mốc A S00 đã có trên exact `/` theo phương án chính đã thông báo. [Packet checks/native/giới hạn](evidence/ui-v2-s00-20261130/README.md):649tests/lint/build pass; native guest desktop3viewport và Tab/Enter/Back đạt trong phạm vi đã kiểm. MốcB/S01 mới và các lát Stage1 phía dưới chưa triển khai; chưa commit/push hoặc user/Designer nghiệm thu. Các mô tả “chưa source implementation” trước đó là checkpoint của lượt lập plan.
- **Implementation mới nhất:** [S01 + transition S00–S01, mục 11](UI_WALKTHROUGH_V2_S01_PLAN.md#11-kết-quả-implementation-sau-lệnh-bắt-đầu-code) đã có trên code local: shared public shell, Login Auth thật, paper780ms/logo450ms/card520ms và decorative CTA bridge. [Packet S01](evidence/ui-v2-s01-20261130/README.md) ghi checks/native và phần pending. Các dòng mốc A/lượt plan ở trên là lịch sử; Dashboard chưa port, chưa nhận Checkpoint M Ready hoặc user/Designer nghiệm thu.
- **Refine sau ảnh user:** [S01 mục13](UI_WALKTHROUGH_V2_S01_PLAN.md#13-implementation-hiện-đáy-trên-cả-hai-bản) hiện đáy khối giấy trên sản phẩm và prototype, fit giữa copy+32px và host bottom−24px. [Packet mới](evidence/ui-v2-s01-bottom-20261130/README.md):660product tests/lint/build,64prototype tests/build/verify142assets; native product3desktop đã kiểm. Native prototype/crop nguồn còn finding, chưa visual approval. PREVIEW được build từ source, không thay asset hoặc thêm dependency.
- **Đóng gói Git theo user:** product `383b941`, prototype `b78773d`; docs/evidence đóng gói riêng sau code. Các HEAD `7c1007f` và trạng thái local/chưa commit ở snapshot/packet là baseline khi kiểm, không phải HEAD sau đóng gói. Không chạy lại checks khi source không đổi; chưa push/merge/PR. Xem [S01 mục14](UI_WALKTHROUGH_V2_S01_PLAN.md#14-đóng-gói-commit-theo-lệnh-user).
- **Plan kế tiếp theo user:** [S02 Library và motion S01→S02](UI_WALKTHROUGH_V2_S02_PLAN.md) chi tiết Dashboard của UI2-07 và nhánh S01→S02 của UI2-06. Kế thừa frontend tại `e1f2534`, ưu tiên S02 tĩnh với paging/create/clone/open thật trước motion33pose/1100ms. API local hỗ trợ exact status nhưng chưa search toàn thư viện; plan dùng tìm trong trang và tách server count. Đề xuất ticket presentation một lần qua OAuth, chỉ phát sau verified route commit; callback thiếu intent/direct/F5/POP/keyboard/reduced vẫn tĩnh. Chưa implementation, chưa sửa Auth/runtime hoặc chạy checks S02.
- **Implementation S02 mới nhất:** [S02 mục11](UI_WALKTHROUGH_V2_S02_PLAN.md#11-implementation-sau-lệnh-bắt-đầu-code) và [packet](evidence/ui-v2-s02-20261130/README.md): shared shell sang protected Dashboard, folio5/7/menu/account/modal/data thật, optional server status/current-page search;33pose1100ms sau verified OAuth intent, keyboard/F5/direct/reduced static.687tests/lint/build1996modules và35asset output hash đạt. Native product list/filter/form-cancel và fixture playback/3desktop đã kiểm trong phạm vi packet; live OAuth/Docker/full native matrix/performance/acceptance còn pending. Source đã commit local `fba0260`/`a992604`/`a3d6da9`, tài liệu/evidence đóng gói riêng; chưa push. Các dòng “chưa implementation/chưa commit” của lượt trước là lịch sử. Xem [đóng gói S02](UI_WALKTHROUGH_V2_S02_PLAN.md#12-đóng-gói-git-sau-implementation).
- **Đồng bộ & Implementation S03/S04 mới nhất (02/12/2026):** [S04 Config & Transition S03→S04](UI_WALKTHROUGH_V2_S04_PLAN.md) đã hoàn tất lượt sửa MP4 (Mục 8 `MP4-01..06`, Mục 9) trên nhánh `feat/integrate-ui-walkthrough-v2-stage1` (`cf670dc` + working tree chưa commit): nối preload `draft → confirm` từ `Stage1SourcePanel` lên `PublicEntryShell`, bổ sung bridge artwork S03 (`configSourceBridge.js`), giữ một `<video>` instance (`configArrivalPlayback.js`, `ConfigMotionLayer.jsx`), giữ nguyên 5 binary assets/10s, đạt 50/50 motion/route tests, lint 0, build/Docker healthcheck pass và kiểm MP4 thật trên browser `http://127.0.0.1:3018` (`scratch/s04-mp4-ready-20261202/README.md`); S05, Auth/API, hai file W4 vẫn ngoài scope và còn chờ nghiệm thu trực quan cuối từ user/Designer.

## 1. Kết quả cần đạt

Đưa hình thức Paper Atelier của walkthrough vào **route và quy trình thật**, giữ Auth, controller, API, state/revision/ownership/recovery và các gate duyệt. Đi từng lát cắt chạy được; không thay app sản phẩm bằng demo `screen` state, mock data hoặc timer.

Đợt đầu trên nhánh này ưu tiên **Stage 1**, gồm nền visual có scope, entry/create thật, nhập/đọc/xác nhận nguồn và navigation từ Dashboard. S00/S01 đã có implementation theo phụ lục; Dashboard/S02 còn plan riêng. Exact root route đã có, người dùng verified đi Dashboard theo Auth hiện hành. Stage 2/3/Bank/Export giữ roadmap riêng bên dưới.

Tiêu chí xuyên suốt:

- Desktop-only; warm editorial, tactile paper, artwork/tỷ lệ/type hiện hành. Không thêm mobile layout, Blender/model runtime hoặc thư viện. Không đưa note kỹ thuật lên UI, không dùng U+00B7; màn chức năng S03–S08 dùng chữ thẳng.
- Typography1:1, scale phân cấp theo source; không scale toàn trang. Tờ đọc/list cuộn cục bộ, CTA luôn dùng được. Kiểm zoom và desktop thấp để tránh min-height hoặc overflow cắt mất tác vụ.
- Style giống source không thay nghiệm thu chức năng; tests/build không thay native visual pass. Prototype63tests và các log cũ không được dùng làm kết quả của frontend mới.
- Không mở rộng số câu/input/edit/viewer vượt contract sản phẩm: Đại số không hình, hiện1–20câu/request và1–4mã theo contract đã đọc. Mục tiêu toàn mảng Đại số không có nghĩa coverage đã đạt.

## 2. Nền đã có và khác biệt phải xử lý

| Phần | Sản phẩm hiện có | Walkthrough v2 | Quyết định triển khai đề xuất |
| --- | --- | --- | --- |
| Router/Auth | React Router, Supabase, profile bootstrap, ProtectedRoute, F5/deep link | State `screen`, fixture account | Giữ router/Auth và URL sản phẩm, port presentation qua props/callbacks |
| Nguồn dữ liệu | `sourceIngestion`, session entry, API services, Zustand auth | `ALGEBRA_QUESTIONS`, file/input mẫu | Controller/server là source of truth; không copy `src/data`, `DevJumpBar`, query scenario hoặc sample handlers vào runtime |
| Nền code | HEAD có EXT-01; thiếu #110 đang ở `dev@34604c5` | Commit asset/source/docs trên cùng nền | Trước code, đồng bộ dev theo thao tác Git được giao, giữ9commit riêng hiện có; không reset/checkout đè. Tại lượt plan chưa merge/rebase |
| PDF | Dev hiện chưa nhận PDF; #121 có parser/controller/receipt mới, chưa merge | Thả file chỉ mô phỏng | Giữ hai checkpoint: Stage1 trên dev hiện hành và Stage1 sau PDF được ghép. Không chỉ đổi `accept=.pdf` rồi nhận tích hợp xong |
| CSS/Tailwind | `index.css` global và palette hardcoded trong `tailwind.config.js` | `tokens.css` có global `:root`/html/body/#root và palette giấy ấm | Tách tokens/layout vào namespace `.exam-atelier`; không import nguyên CSS global hoặc coi chỉ đổi CSS variable là đã đổi các class màu hardcoded |
| Motion | Frontend không khai báo `framer-motion` | `AtelierStage`/screens phụ thuộc Framer Motion; hai paper layers và pure playback dùng React/browser API | Tái dùng playback/timing/layout helper; port wrapper/reveal bằng CSS/WAAPI trong stack hiện có. Chưa thêm dependency hoặc copy wrapper Framer trực tiếp |
| Build/tài nguyên | Vite build frontend, asset URL/hash/caching | Portable PREVIEW nhúng140binary, runtime S02–S03~10,13MB | Product dùng asset URL do Vite phát hành, load theo route; không nhúng PREVIEW33MB, không trỏ runtime vào docs/reviews/script local |
| Tái lập | CI/build phải chạy từ clone mới | `plans/reviews/scripts` prototype đã ignore và bỏ tracking | Tạo test/helper sản phẩm trong `frontend/` được tracked. Không phụ thuộc các thư mục ignored. Tại audit `make-portable.mjs`, test script motion và publication30/11 README đã không tồn tại local; không tự restore |

## 3. Ánh xạ màn và quy trình thật

| Source thiết kế | Đích sản phẩm / file chính hiện có | Điều phải giữ và phần chưa có |
| --- | --- | --- |
| S00 Hero | Exact `/` đã có local; [plan và kết quả](UI_WALKTHROUGH_V2_S00_PLAN.md) | Hero+CTA tới Login thật, giữ wildcard `/login`, ProtectedRoute/Help và một Auth bootstrap. Verified user bypass intro; mốcB shared-paper/S01 mới còn pending |
| S01 Login | `/login`, `features/auth/LoginPage.jsx`, `BrandLogo.jsx` | Google auth thật, profile/loading/error/reauth/sign-out và return/deep link; animation không được giả login success |
| S02 Library | `/dashboard`, `DashboardRoute.jsx`, `DashboardPage.jsx`, create/clone modals, `sessionDestination.js` | Paging/loading/empty/error, open GET trạng thái mới nhất, create/clone theo ID. EXT-04 sẽ phân biệt draft và Bank approved/exported; không dùng4filter mock làm data contract hoặc tự gộp hai nguồn |
| S03 Source | `/session/new/stage1`, `/session/:sessionId/stage1`; `Stage1Route.jsx`, `Stage1SourcePanel.jsx`, `SourceQuestionPreview.jsx`, `BlueprintStatusCard.jsx`, `IncompleteContentDialog.jsx` | New không tự tạo session trên mount/F5; create rõ ràng rồi thay URL. Các câu/options/key lấy API/MathRenderer. Nạp, confirm-source, canonical readiness và retry là các trạng thái thật, không có nút luôn-success |
| S04 Config | `Stage2ConfigPage.jsx`, Stage2 URL hiện hành | N/mode/policy/ordering từ API; #112 thêm `generation_mode` và shuffle-only. Chưa port trong lượt Stage1 |
| S05 + Summary | Progress/job state trong Stage2, sau đó destination thật | SSE/poll/retry/readiness từ server; không timer fake hoặc suy số slot xong từ fixture |
| S06 Review | `Stage3ReviewPage.jsx`, EXT-01 đã merge | S06 Paper-Mirror đã có tại19b14a6/b44e207; [plan mới02/12](UI_WALKTHROUGH_V2_S06_PLAN.md) giữ candidate/reasons/revert/recovery và product review order, chưa port vào frontend |
| S07 Finalize / Bank | `Stage3PreviewPage.jsx`, #122 `ExtFinalizePage.jsx`, backend #114 | Revision opaque, confirmation và GET receipt recovery; cờ EXT-04 giữ theo Q05, không tự bật |
| S08 Export | `SessionExportPage.jsx`, service/controller; #110/#116/#117/#118 | Version ID khác public code, session/packaging key identity/reload. G5/OMR còn pending; không dựng success/PDF giả |

## 4. Kiến trúc UI và motion

Đề xuất `frontend/src/components/atelier/` cho shell/controls dùng lại, `frontend/src/styles/atelier.css` cho tokens/type/layout có scope, `frontend/src/features/paper-motion/` cho artwork state và playback. Tên file dưới đây là dự kiến, chưa được tạo.

- Container/controller hiện có tiếp tục gọi services và đọc state; presentation nhận data thật và callbacks. Chỉ tách view khi có trách nhiệm rõ, không dựng một store/router/API adapter cạnh tranh.
- Giữ text/form/CTA là HTML thật phía trên artwork. Artwork `pointer-events:none`, không lấy focus, không kéo dài request hoặc chặn thao tác chờ7giây. Không copy `replayNonce` làm key remount controller khi animation replay.
- Chuyển cảnh gắn với navigation epoch đã commit; history back/direct/F5/reduced-motion dùng poster. Phân biệt lần tạo draft/load detail với lần đổi screen: Dashboard → create → UUID không tự tương đương một S02→S03 mock liền mạch. Chỉ phát artwork khi view đến đã sẵn sàng, không trì hoãn navigation để chờ decode.
- Giữ S01→S02 bộ33pose/1100ms và S02→S03 bộ93pose/v004/7000ms: mở1250, lăn3250 tới4500, endpoint4600, hold2400. Giữ crop[0,428,1440,778], canvas1440×350, x=0 viewport ởS03, desired band36vh co theo controls; S02 artwork theo5/7 ở đúng trang Library. Tỷ lệ cột S03 theo source4/8, không nhầm với5/7 củaS02.
- Không đổi pose/crossfade/per-pose recenter hoặc suy FPS từ lịch ảnh. Hidden-tab/decode-late/cancel/account-change/session-change/resize/fallback phải được port cùng lifecycle. Giữ bounded decode, giải phóng cache33 trước93 và cache93 khi rời/kết thúc; estimate178,8MiB decoded không phải peak đo thật.
- Product không copy300raw/300alpha nguồn vào public bundle. Tạo danh mục runtime/hash/start/end cần thiết trong frontend, có provenance trỏ source tracked; serving bằng asset URL, không lấy tài nguyên từ URL tạm hoặc ignored review metadata.
- S03 heading chỉ nhận focus khi việc điều hướng cần và người dùng chưa bắt đầu dùng form. Không chờ artwork, không lấy focus lại sau decode hoặc poll. Dialog cần native focus/Tab/Escape kiểm thật.

## 5. Task list và thứ tự triển khai

Mỗi task dưới đây là đề xuất cho phần UI mới, không phải phân công thêm cho thành viên khác. Checkbox chưa hoàn tất biểu thị chưa implementation. Các tên/lệnh test mới là đầu ra dự kiến khi file được tạo; chưa có kết quả pass.

### UI2-00 — Chốt baseline và điểm ghép PDF (S)

- [ ] Ghim dev/head mới và delta cần ghép; đồng bộ dev khi được giao thao tác Git, không kéo các nhánh Draft hàng loạt.
- [ ] Chốt I-UI2-PDF: dùng dev-only trước hay ghép một head PDF đã review; giữ riêng trạng thái PDF chưa có trên base. Không tự merge #121 từ plan.
- Files dự kiến: M2 này và tài liệu contract chỉ khi owner cập nhật; không sửa parser.
- Phụ thuộc: snapshot mới, owner PDF/FE. Kiểm: ancestry/diff, status và các test Stage1 baseline trên đúng head; ghi các failure có sẵn trước thay UI.

### UI2-01 — Runtime asset và test có thể chạy từ clone mới (M)

- [ ] Chuẩn bị runtime manifest/import map trong `frontend/src/features/paper-motion/` và chỉ các binary được cần trong `frontend/src/assets/exam-mirror/`; ghi license/provenance/hash, không đưa source300frames vào bundle.
- [ ] Dependency graph của build/test không đọc `docs/ui-walkthrough_v2/reviews/`, `scripts/`, `plans/` hoặc PREVIEW; không sửa ignore để lén đưa lại toàn bộ folder.
- Files dự kiến: runtime asset directory, `paperAssets.js`, `sourcePaperAssets.js`, runtime asset check test, asset README (5nhómfile; binary là một packet asset để review riêng).
- Phụ thuộc: UI2-00 cho baseline; không chờ backend PDF. Kiểm: tập index33/93, hash/crop/endpoints, build URL resolution và build từ checkout sạch có tracked files. Chưa gọi asset pass là visual pass.

### UI2-02 — Tokens và shell Paper Atelier có scope (M)

- [ ] Tạo `.exam-atelier`, font/type/layout cho desktop, logo và lớp artwork; không global reset palette/body của các màn chưa chuyển.
- [ ] Cập nhật component tokens đúng source warm palette/type, giữ UI thao tác không italic/U+00B7. Giữ MathRenderer riêng.
- Files dự kiến: `styles/atelier.css`, `main.jsx` (import), `components/atelier/AtelierShell.jsx`, `AtelierButton.jsx`, `AtelierField.jsx` (5file).
- Phụ thuộc: UI2-01 cho asset dùng; độc lập input PDF. Kiểm: lint/build, desktop1366×650/1440×915/1920×1080, chữ1:1/contrast/focus/zoom; ảnh trước/sau cùng state.

**Checkpoint A:** shell/assets có thể build từ files tracked; không đổi API/Auth/route semantics. Khi thiếu browser evidence giữ visual pending. Đây là checkpoint review, không tự coi plan đã duyệt.

### UI2-03 — Entry/create thật trong nền mới (M)

- [ ] Tạo/mở draft vẫn theo `sessionEntry` và modal/route hiện hành; không tự POST ở mount/F5 hoặc create lại khi navigation/motion đổi.
- [ ] Form metadata giữ validation/pending/uncertain-write/account guard; create thành công nhận ID server rồi `replace` URL đúng cơ chế entry.
- Files dự kiến: `Stage1Route.jsx`, `SessionMetadataFields.jsx`, `Stage1SourcePanel.jsx` (shell hook tối thiểu), `sessionEntry.test.js`, test view entry nếu cần (≤5file).
- Phụ thuộc: UI2-00/02. Kiểm: `node --test src/features/stage1-ingestion/sessionEntry.test.js`; new/F5/no POST, one submit, pending duplicate, uncertain outcome, A→B→A và current-account guard.

### UI2-04 — S03 input và bản đọc lấy từ controller (M)

- [ ] Port visual S03, hai vùng input/bản đọc, metadata và controls; giữ file picker/drop/text/validation/cancel cùng state thật. Không thêm extraction editor hoặc original-file viewer mới.
- [ ] Nguồn/options/key/solution thiếu vẫn theo contract và MathRenderer; list cuộn nội bộ, câu dài/công thức không phá CTA hoặc artwork band.
- Files dự kiến: `Stage1SourcePanel.jsx`, `SourceQuestionPreview.jsx`, view CSS Stage1, `Stage1SourcePanel.test.js`, test view nếu tách (≤5file).
- Phụ thuộc: UI2-03 và điểm ghép PDF được chốt ở UI2-00. Kiểm: service/controller/component tests hiện có, nội dung0/1/20câu và công thức dài, nhập/đổi/chọn lại cùng file, chưa submit không POST. Nếu có PDF: revision/key giữ qua F5, latePOST/reconcile, invalid response/unknown outcome, reload không resend upload tự động.

### UI2-05 — Xác nhận nguồn, Blueprint và lỗi giữ gate thật (M)

- [ ] Giữ confirm-source revision+idempotency intent, known failure khác unknown outcome; input/source không bị clear do layout hoặc animation.
- [ ] canonical pending/running/failed/retry/ready có presentation trong shell mới; chỉ callback sang Stage2 sau readiness/server state hợp lệ. State khác draft chỉ đọc, khóa phiên đã đi bước sau giữ nguyên.
- Files dự kiến: `Stage1SourcePanel.jsx`, `BlueprintStatusCard.jsx`, `IncompleteContentDialog.jsx`, `Stage1SourcePanel.test.js`, `IncompleteContentDialog.test.js` (5file).
- Phụ thuộc: UI2-04. Kiểm: `sourceIngestion.test.js`, `sourceConfirmation.test.js`, `confirmationIntent.test.js`, dialog/component suites; native Tab/Escape/focus/close before picker, lỗi422 giữ dữ liệu,409/423/retry/F5/expired canonical lease.

**Checkpoint B:** đi new → draft → ingest → confirm → canonical ready → Stage2 bằng backend thật trên môi trường đã được giao, đủ bằng chứng; fixture và live được ghi tách. Nếu PDF chưa được ghép/rollout, ghi rõ acceptance chỉ DOCX/TeX/MD/text, không nhận PDF đã có.

### UI2-06 — Nối S02/S03 artwork với history và account/session lifecycle (M + M)

Phần **S01→S02** được chi tiết tại [plan S02 mục6–9](UI_WALKTHROUGH_V2_S02_PLAN.md#6-motion-và-oauth-thật), task S02-07..10; dependency cho phần này là shared entry + protected Library, **không cần chờ UI2-04/05 của S03**. Phần S02→S03 giữ lát/source dependencies bên dưới và chưa được giao implementation từ lượt lập plan S02.

- [x] Lát S01→S02 đã code tại `features/paper-motion/`: playback/timing/LibraryPaperLayer/useLibraryFrames, tests/geometry/asset adapter theo các increment của plan S02. CSS/WAAPI/canvas, bounded cleanup và product manifest riêng; không thêm Framer. Automated và native một phần có packet, chưa full visual/performance acceptance.
- [ ] Lát2: `SourcePaperLayer.jsx`, `sourcePaperTiming.js`, `sourcePaperLayout.js`, `sourcePaperState.js`, lifecycle test (5file); gắn shell/navigation ở một lát nhỏ tiếp theo nếu vượt5file.
- [ ] Thêm navigator integration hook/test (≤3file) khi route/session mapping đã ổn định: click, keyboard, deep link, back, refresh, resize, tab hidden, rời/đổi account trong decode, load fail. Async late results không được remount hoặc sửa controller.
- Phụ thuộc: UI2-01/02/04/05; static posters đi trước, motion không là gate cho thao tác dữ liệu. Kiểm: focused Node playback lifecycle rồi native Chrome trên product route hợp lệ; đo layout/decode/frame cadence/memory, không báo maxposegap là FPS. Không host/CDP/surface khác vượt hạn chế file:// prototype.

### UI2-07 — Login và Dashboard cùng hệ, giữ hợp đồng EXT-04 (M + M)

- [x] Login slice đã có implementation local theo phụ lục S01: `LoginPage`/`LoginView`/`PublicEntryShell`, CSS riêng và regression. Giữ Google/Auth/profile/retry/sign-out thật; Help thay demo Library. Native guest đã kiểm, phần Auth thật/zoom/acceptance còn mở trong packet; không sửa BrandLogo toàn app.
- [x] Dashboard slice đã implementation theo [plan S02 mục11](UI_WALKTHROUGH_V2_S02_PLAN.md#11-implementation-sau-lệnh-bắt-đầu-code): static shell/view/data/dialog/placement và checks; visual5/7 theo Library nhưng paging/open/create/clone giữ behavior. Server status dùng contract đã có, search trong trang có nhãn/count rõ; không dùng fixture trong product runtime. Native/live acceptance còn các mục riêng trong packet, không coi checkbox code là toàn bộ nghiệm thu.
- [ ] Bank/reuse UI chưa có consumer hoàn chỉnh phải giao diện theo contract EXT-04, không mock dữ liệu Bank hoặc thay navigate `next_step` bằng click-success. Tách phần ghép Bank thực thành task sau của owner, chưa tự nhận việc đó từ plan này.
- Phụ thuộc: UI2-02; UI2-06 cho shared motion; I-UI2-BANK cho phần chạm draft/Bank/reuse. Kiểm: Auth/profile/F5/logout, pagination/empty/error/search theo API đang hỗ trợ, create/clone one submit, stale detail destination, account-switch; native cả2nhánh text/file vàoS03.

**Checkpoint C / kết thúc đợt Stage1:** full frontend tests/lint/build trên source cuối, desktop visual + keyboard/reduced/resize/zoom và server acceptance tương ứng trên cùng head. Mọi phần PDF/Bank/S00 chưa đủ điều kiện ghi pending riêng. Không gọi toàn bộ flow S00–S08 đã tích hợp.

## 6. Roadmap sau đợt Stage1

| Đợt | UI đích | Logic/handoff phải có trước | Output và cách kiểm |
| --- | --- | --- | --- |
| Stage2 | S04/S05/Summary | Dev #110; #112 mode/shuffle/auto-review, config/job/SSE contracts | Form N/mode thật, streaming counts/readiness thật; test reload/retry/partial/shuffle-only0AI; không copy progression timer |
| Review | S06 | EXT-01 merged; spec DesignerS06 mới nhất và xử lý delta review order | Giữ candidate identity/reasons/revert/inline accept và readiness; static/source evidence không thay user visual acceptance |
| Bank/Finalize | S07 và màn sau duyệt | #114/Q05, #122/receipt, #119/Settings, Dashboard/Bank consumer của Hùng | Đích create/append, metadata, public code, one approve/reconcile/reload/ownership; cờ bật chỉ trên head/môi trường đủ contract |
| Export | S08 | #116 UI, #117→#118, G5 runtime và mapping/packaging key; #110 direct formats | Tải đúng session/version/key, recovery mất response, frozen snapshot không drift; OMR chỉ mở theo evidence in/chấm thật |
| Kết thúc visual rollout | Shell các màn phụ | Settings/Help/Statistics owner và API/head đã thống nhất | Cùng palette/type/controls, không mang mock transport vào runtime; review desktop theo từng màn/state/head |

Không tự tạo nhánh/agent, phân công hoặc deadline cho các đợt này. Giữ quyền owner theo EXT v3.1; đề xuất lát cắt để phối hợp, chưa là input đã Accepted/Integrated.

## 7. Input và điểm cần chốt (nơi tổng hợp của task UI)

| ID | Người cung cấp → nhận | Cần trước / điều kiện đủ dùng | Mức và bằng chứng hiện tại | Phần tiếp theo / ETA |
| --- | --- | --- | --- | --- |
| I-UI2-BASE | Owner tích hợp/user → FE | Trước UI2-00/code; head dev và cách đồng bộ nhánh giữ WIP | Đã kiểm remote `34604c5`, local HEAD `7c1007f`; chưa thao tác ghép | Đồng bộ khi được giao implementation/Git; ETA TBD |
| I-UI2-PDF | Duy/#121 → FE | Trước thay controller/panel dùng PDF; head được ghim, receipt/reconcile DTO và trạng thái migration030 | Code/contract **Delivered cho đọc plan**, chưa consumer runtime Accepted/Integrated. Body PR chậm hơn code | Chọn dev-only trước hoặc head PDF ghép được review; giữ key/revision/reconcile. Không yêu cầu lại toàn bộ contract; hỏi phần head/rollout còn thiếu. ETA TBD |
| I-UI2-BANK | Hùng + Quỳnh/#114/#119/#122, Tâm/#112 → FE | Trước thay draft/Bank/reuse navigation/metadata/Settings; consumer boundary và next_step | Contract EXT v3.1, thread Reuse mới30/11 đã đọc; Q05 DB đích pending; Dashboard/Bank consumer còn thiếu | Dẫn I-EXT-02/03/05 và Q05 hiện có, không mở tracking quyết định trùng. ETA từ owner TBD |
| I-UI2-VISUAL | User/Designer → FE | Trước visual acceptance từng màn; candidate/source và state/viewport rõ | S06 master Inward Depth user duyệt về hình thức30/11; prototype source19b14a6/b44e207 đã có, code đọc02/12. Chưa nghiệm thu product S06 mới | [Plan S06](UI_WALKTHROUGH_V2_S06_PLAN.md) port visual và bổ sung states product; browser/reviewer đúng candidate sau implementation. Không dùng source approval thay nghiệm thu runtime |
| I-UI2-ORDER | Owner EXT-01/Designer/user → FE Stage3 | Trước thay đổi thứ tự duyệt S06 | Product ưu tiên mã hiện tại; prototype câu-trước/mã-sau. Plan02/12 đề xuất giữ product order để port UI, chưa có quyết định đổi nghiệp vụ mới | Không đổi next helper từ việc port visual; nếu user chọn thứ tự prototype phải chốt và sửa tests riêng. Không chặn port giữ nguyên order; ETA TBD |
| I-UI2-RUNTIME | Owner tooling/FE → CI/FE | Trước nhận clone/build tái lập | Prototype scripts/reviews ignored; một số entry scripts/publication không còn local | Tạo test/asset contract sản phẩm tracked ở UI2-01. Không tự undo ignore hoặc khôi phục folder. ETA cùng UI2-01, chưa cam kết giờ |

Output của FE: source UI theo lát cắt, bảng route/state/input/output có head, asset packet tối thiểu, checks và ảnh/runtime thực; bàn giao cho owner backend/Designer/reviewer ở đúng phạm vi. Thiếu input cuối luồng không chặn phần shell/static/contract đã rõ.

## 8. Kế hoạch kiểm và gate vào quy trình repo

1. **Trước code:** kiểm status/nhánh/HEAD, head providers và diff; chạy baseline product tests phù hợp và ghi môi trường. M2/Draft theo workflow của repo khi user giao tạo/push PR; lập plan không tự đăng hoặc request reviewer.
2. **Sau mỗi lát chức năng:** focused tests thật của service/controller/component; đối với UI layout chỉ cần kiểm browser và regression liên quan, không viết test chỉ lặp CSS. Test mới cho state/motion/recovery phải bắt được ca hỏng thực.
3. **Trước Ready:** trong `frontend/`, chạy `npm.cmd test`, `npm.cmd run lint`, `npm.cmd run build`; build hoàn tất rồi kiểm output asset graph/dependency không đọc folder ignored. Chạy checks phù hợp CI hiện hành, không miễn Docker/CI vì thay đổi thiên UI.
4. **Native desktop:**1366×650,1440×915,1920×1080; zoom100/200; keyboard Tab/ShiftTab/Enter/Escape, focus hiện rõ và không bị artwork lấy lại. Direct/F5/back/accountA→B→A/session-change/hidden-tab/resize/reduced-motion/load-fail; CTA/form còn dùng được trong7s artwork.
5. **API/DB thật:** dùng môi trường được giao, kiểm create/detail/ingest/confirm/canonical→Stage2. Nếu dùng PDF, kiểm idempotency/reconcile/receipt và revision sau mất response; không nhận ảnh fixture/Node DOM là live Gemini/DB evidence. Không thao tác cloud/migration chỉ vì plan có nhắc.
6. **Packet M3/M4/M5:** ghi nguồn visual+head, phần đã đổi, lệnh/môi trường/coverage/limits, input còn chờ và finding IDs. Designer review đúng màn/state/head, GitHub approval theo CONTRIBUTING; không đánh đồng chúng. Cập nhật `context/HANDOFF.md` sau mốc quan trọng.

Không chạy3lệnh prototype trong lượt chỉ viết Markdown. Prototype hiện thiếu các entry script đó và không thay source; khi được giao sửa source prototype riêng phải giải quyết tooling được phép trước khi báo các checks đã chạy. Lượt tích hợp sản phẩm dùng scripts frontend đã tracked, không ghi pass từ log publication lịch sử.

## 9. Rủi ro thực và giới hạn plan

| Rủi ro | Bằng chứng | Cách xử lý |
| --- | --- | --- |
| Mất receipt/recovery khi copy S03 | S03 mock có `handleLoadSample`/`handleSwapFile`, #121 thêm key/revision/persist/reconcile | Controller/service làm chuẩn, port view theo props, khóa input outcome-unknown bằng state thật |
| Xung đột nhánh và ghi đè ownership | #121 sửa cùng Stage1panel/controller; #119/#122 sửa Settings/App/Preview; Statistics branch chạmApp/Dashboard | Chốt head/interface và chia lát; không cherry-pick toàn bộ các PR Draft vào nhánh visual |
| Tải/decode quá lớn | S02–S03 packet~10,13MB, decoded estimate178,8MiB; chưa đo peak | Static posters trước, lazy assetURL, bounded decode/release; native profiling trước nhận motion đạt |
| Asset/tooling không tái lập | Ignore reviews/scripts; current make-portable/tests/publication path thiếu | Tracked product runtime manifest/tests và provenance source; không phụ thuộc máy author |
| CSS global làm đổi màn ngoài scope | Prototype có `:root`/body reset, product Tailwind hardcode màu | Scope shell/tokens và port từng màn; chỉ nhận các màn đã được kiểm, không gọi toàn app khớp thiết kế |
| Quy trình cũ lệch EXT mới | Review order, draft-vs-Bank, public code, `next_step` mới | Giữ latest merged contract, ghi điểm cần owner chốt trước đợt tương ứng; không tự làm thêm backend |

**Completion:** S00/S01/S02 và motion S00→S01→S02 đã commit local, có checks/packet riêng. S03 và roadmap sau chưa port; native/live/performance/visual acceptance còn một phần. Product có nghiệp vụ thật không có nghĩa toàn bộ UI v2 đã tích hợp. Kết quả tests/native chỉ áp dụng candidate và phạm vi đã ghi, không thay nghiệm thu toàn luồng.

**Creativity:** hướng Paper Atelier và shared paper motion là thiết kế đã có, không tính thành tính năng mới hay novelty đã kiểm. Đợt này ưu tiên hoàn thiện trải nghiệm trên dữ liệu thật và giữ rõ nháp/Bank/duyệt/xuất; chưa có bằng chứng hiệu quả sử dụng hoặc đánh giá mới của lớp/GV.
