# S04 Config và Transition S03→S04 — Báo cáo tích hợp frontend

> Cập nhật02/12/2026 sau baseline7cca811: user giao cắt trực tiếp đoạn cuối motion,
> không tạo folder/version asset mới. Cả frontend và walkthrough hiện dùng MP4
> 225frame/30fps/7,5s (3.135.298bytes), poster cuối `pose-0224.webp` từ frame224.
> Frame225–299 đã bỏ khỏi MP4; `pose-0239.webp` cũ đã xóa. Clock/cache/fallback
> dùng endpoint224 và deadline7500ms. Poster đầu/camera/hai PNG fallback không đổi.
> Các số300frame/10s, hash và browser evidence bên dưới thuộc các mốc lịch sử;
> chưa nghiệm thu native browser cho bản cắt. Manifest runtime và HANDOFF giữ
> hash/kết quả kiểm mới. Frontend đã đóng gói local ở `39d0d27`; walkthrough được
> đóng gói riêng theo yêu cầu commit mới. Không sửa backend/API/Auth/S05, chưa push.

**Ngày:** 01/12/2026 (UTC+7).
**Vai trò chính:** FE Developer (giữ góc nhìn Designer theo chuẩn Paper Atelier).
**Nhánh / commit nền:** `feat/integrate-ui-walkthrough-v2-stage1`, merge commit đồng bộ `cf670dc` (`merge: sync S04 and S03-S04 motion from feat/ui-walkthrough_v2` từ `feat/ui-walkthrough_v2@a2b72ad` trên nền `f151e4b`).
**Trạng thái:** Code, unit/route tests, ESLint và production Vite build + kiểm SHA-256 asset đã chạy; các thay đổi làm việc trong `frontend/`, `docs/tasks/` và `context/HANDOFF.md` đang giữ ở working tree (chưa `git add`/`commit`/`push`). Browser QA trực tiếp với backend/Auth thật tại `1440×915`, `1366×650`, `1920×1080` còn mở do chưa cài Playwright trong workspace.

Đây là phụ lục của [UI_WALKTHROUGH_V2_INTEGRATION.md](UI_WALKTHROUGH_V2_INTEGRATION.md).

**Cập nhật triển khai 02/12/2026:** Đã triển khai xong **mục 8 (`MP4-01..06`)** trên nhánh `feat/integrate-ui-walkthrough-v2-stage1` (working tree `cf670dc`, chưa commit), kiểm tra tự động/Docker/asset parity và kiểm **MP4 thật trên browser** tại fixture `http://127.0.0.1:3018`; xem **mục 9** và [`scratch/s04-mp4-ready-20261202/README.md`](../../scratch/s04-mp4-ready-20261202/README.md).
Mục 6–7 và kết quả mục 1–5 giữ làm lịch sử; riêng nghiệm thu trực quan cuối từ user/Designer vẫn chờ xác nhận.

---

## 1. Phạm vi và nguyên tắc giữ nguyên

- **Trong phạm vi:**
  - Đồng bộ nhánh từ `feat/ui-walkthrough_v2@a2b72ad` (`cf670dc`) để lấy source/assets S04 và motion S03→S04 mới nhất trong `docs/ui-walkthrough_v2/`.
  - Trích xuất 5 file binary runtime vào `frontend/src/assets/exam-mirror/s03-s04/` và `s04/`.
  - Xây dựng runtime motion `frontend/src/features/paper-motion/` (`configMotionVideoAsset.js`, `configPaperAssets.js`, `configMotionLayout.js`, `configMotionPlayback.js`, `configVideoPlayback.js`, `S04Background.jsx`, `ConfigMotionLayer.jsx`).
  - Nối `PublicEntryShell` (`mode === 'config'`), `configArrivalIntent.js`, `Stage1Route.jsx` / `Stage1SourcePanel.jsx` / `sourceIngestion.js` cho pointer handoff S03→S04 và preload gate.
  - Redesign UI S04 theo Paper Atelier (`Stage2ConfigCard.jsx`, `S04ConfirmDialog.jsx`, `s04ConfigModel.js`, `s04ModalFocus.js`, `config.css`) và cập nhật `Stage2ConfigPage.jsx` giữ nguyên contract API/state.
- **Ngoài phạm vi / giữ nguyên:**
  - Desktop-only (`1440×915`, `1366×650`, `1920×1080`), không tối ưu mobile.
  - Không thêm `framer-motion` hay dependency mới trong `package.json`; motion dùng scoped CSS (`src/styles/config.css`) + WAAPI/Canvas.
  - Không dùng ký tự `U+00B7` (`·`) trong các file S04 mới/sửa; giữ nguyên `'Bước 1/3 · Đề gốc'` của S03 để không phá contract test hiện hành.
  - Không redesign S05 (`GenerationProgressView.jsx`), không chạm backend/API/Auth/RLS, không chạm 2 file WIP `docs/tasks/W4-MVP-09.md` và `docs/tasks/W4-MVP-10.md`, và không tự ý sửa/skip test baseline Windows CRLF (`sourcePaperAssets.test.js:14`).

---

## 2. Tài nguyên nhị phân và kiểm soát Preload

| File đích trong `frontend/src/assets/exam-mirror/` | Bytes | SHA-256 (khớp `a2b72ad`) |
| --- | ---: | --- |
| `s03-s04/motion.mp4` | `4,490,397` | `ba0bcb05ef88239f89c46920c24ef7507515b62cd6867cae3159c618d895ead1` |
| `s03-s04/pose-0000.webp` | `27,412` | `346845e469a26b54c6545517e1fde730049cf6ff20b43557a0d5983767d081a9` |
| `s03-s04/pose-0239.webp` | `41,998` | `b0761018468b22864056d164b50cafb865bdfc5ef9baa2dd22a3431e6bcb5ae8` |
| `s04/s04-incoming-algebra-paper.png` | `1,838,893` | `67fb8907ffb5fe279e277a852f9e05f986d199582911ad0f6419e1b0dbf4ff17` |
| `s04/s04-roller-fanning-paper.png` | `1,221,673` | `ff57ad6c5d861d445068e1cf5314ea7d647a44678c3b65d1b1161ab95699cfe4` |

- `manifest.json` (`s03-s04`): `1440×810`, `30 fps`, `frameCount: 300`, `durationMs: 10000` (`CONFIG_DURATION_MS = 10000`).
- `s04-assets.json` (`s04`): `referenceSize: [1440, 915]`.
- `loadConfigMotionVideo()` dynamic import `./configMotionVideoAsset.js` để tách chunk `motion.mp4`.
- **Gate preload tại S03:** `Stage1Route.jsx` báo `setConfigPreloadReady(detail?.status === 'blueprinted')` lên `PublicEntryShell`, giúp `ConfigMotionLayer` không preload `pose-0000.webp`, `pose-0239.webp` hay `motion.mp4` khi phiên vẫn đang ở `draft` (bảo toàn bất biến S02→S03 trên `AppSourceArrival.test.js`).

---

## 3. Handoff S03→S04, Shell và cô lập S05

- `isConfigRoutePath(pathname)` trong `configArrivalIntent.js` đưa `/session/:sessionId/stage2` (trừ `new`) vào `PublicEntryShell` (`mode === 'config'`). `/help` vẫn nằm ngoài `PublicEntryShell`.
- `BlueprintStatusCard` → `Stage1SourcePanel` (`onProceed={(event) => controller.proceedToStage2(event)}`) → `Stage1Route` gọi `prepareConfigArrival(triggerEvent, path)` trước khi `navigate(path, { replace: true })`.
- `makeConfigArrivalIntent` + `committedConfigIntent` chỉ kích hoạt `configArrival` khi chuyển trang bằng click chuột/pointer hợp lệ từ S03 đã có `sourceRect` đo được (`x`, `y`, `width`, `height` hữu hạn, dương) và `isVideoReady() === true`; nếu điều hướng trực tiếp, F5/reload, `POP`, keyboard, `prefers-reduced-motion`, auto-redirect không có `triggerEvent`, hoặc video chưa decode sẵn (bao gồm môi trường Node `domHarness`), shell hạ cấp an toàn về instant static reveal (`data-config-reveal="false"`).
- **Khắc phục lỗi nền đen `#000000` trên Docker (02/12/2026):**
  - `sourceConfigRect(rect)` trong `configMotionLayout.js` đọc cả `rect.x ?? rect.left` và `rect.y ?? rect.top` (tương thích trực tiếp với `{ left, top, width, height }` do `SourcePaperLayer` / `fitSourcePaperRect` phát ra) và trả `null` nếu thiếu tọa độ hữu hạn; `configCamera` và `createConfigPainter` bổ sung guard `Number.isFinite` để không bao giờ truyền `NaN` vào `ctx.drawImage` trên canvas `{ alpha: false }` (tránh xóa canvas về `#000000` rồi im lặng không vẽ).
  - `ConfigMotionLayer.jsx` bỏ inline `style={{ opacity: 0 }}` trên `<canvas>` và đồng bộ hiển thị qua CSS `[data-config-artwork='canvas'] .config-motion-canvas { opacity: 1 }`, đồng thời vẽ đồng bộ `pose-0000` ở `elapsed = 0` trước tick `requestAnimationFrame` đầu tiên để không bị nháy 1 frame hoặc bị React re-render reset `opacity`.
- `Stage2ConfigPage.jsx` đọc `useOutletContext()` (`configArrival`, `settleConfigMotion`, `setConfigSurfaceActive`), đồng bộ `setConfigSurfaceActive(isS04Surface)`:
  - Khi `isS04Surface === true` (kể cả lúc `isLoadingSession` để giữ nền video/sand liền mạch, và khi render `Stage2ConfigCard`): render S04 Paper Atelier không kèm wrapper `.paper-ui.bg-canvas` hay nút "Quay lại Bảng điều khiển (Dashboard)" cũ ở trên cùng.
  - Khi chuyển sang S05 (`isGenerating === true`), `draft`, `failed`, hoặc `reviewed`/`approved`/`exported`: `isS04Surface` chuyển thành `false`, `PublicEntryShell` bật `.entry-mode-config-flow` và gỡ `S04Background` / dừng `ConfigMotionLayer`, giữ nguyên `GenerationProgressView` và toàn bộ các gate cũ.

---

## 4. Redesign S04 Paper Atelier (`Stage2ConfigCard` & `S04ConfirmDialog`)

- **Bố cục & Copy (`config.css` + `Stage2ConfigCard.jsx`):**
  - Header trên cùng gồm nút `Xem đề gốc` (`onReturnToStage1`) và stepper 3 bước `Đề gốc` → `Cấu hình` → `Duyệt & xuất PDF`.
  - Khối Double-Bezel (`.s04-tray` / `<form className="s04-inner">`) với `#config-heading` (`Tạo mã đề`), source pill (`{fileName}`, `{N} câu đã xác nhận`), mô tả nguồn Đại số.
  - Hai vùng cảnh báo inline (`.s04-notice.is-error` ngoài `<fieldset>`): khi `!isBlueprintReady` (hiển thị `'Đề nguồn chưa hoàn tất phân tích cấu trúc đề'` + nút `'Quay về Giai đoạn 1'` vẫn bấm được) và khi `error` / `submitError` xảy ra.
  - Bộ chọn số mã đề 1–4 (`s04ConfigModel.js`): Numeral tile `01`..`04` (`Mã 101 – ...`) + 4 Radio Cards (`1..4`), hỗ trợ `Home`/`End`, note giới hạn `N = 4` (`Đã chọn mức tối đa 4 mã đề cho một lượt tạo.`). Không render checkbox shuffle hay variation mode selector (Issue #94); chỉ hiện `.s04-notice.is-readonly` nếu `initialConfig.ordering_preferences.shuffle_options === true` và giữ nguyên giá trị trong payload gửi API (`n_versions`, `active_variation_modes: []`, `ordering_preferences`).
  - Thanh espresso `.s04-workload` tính tổng số biến thể (`N câu gốc × M mã đề = ... biến thể`), không hiển thị ETA giây giả.
  - Footer `.s04-footer`: `Quay về Thư viện đề` (`onBack`) và nút Cobalt pill `Tạo {N} mã đề` (`type="submit"`).
- **Modal xác nhận (`S04ConfirmDialog.jsx` + `s04ModalFocus.js`):**
  - Mở khi submit form hợp lệ và gọi `onOpenConfirmModal?.()` để settle `ConfigMotionLayer`.
  - Render inline (`fixed`) với class `.s04-modal-outer.flow-modal` và nút `.atelier-btn-cobalt.s04-primary.button-primary` (`Bắt đầu sinh đề`), khóa background `inert` an toàn trên cả trình duyệt và `domHarness`, xử lý `Escape` / focus trap / trả focus, chống double-submit (`submittedRef` + `disabled`), và đóng modal khi submit để lỗi khởi tạo (nếu có) lộ rõ trên `.s04-notice.is-error`.

---

## 5. Kết quả kiểm chứng

Tất cả các lệnh kiểm cuối cùng được chạy sau đợt fix nền đen S04 (02/12/2026):

| Hạng mục | Lệnh / phạm vi | Kết quả thực tế |
| --- | --- | --- |
| ESLint | `node node_modules/eslint/bin/eslint.js . --max-warnings 0` | **PASS** (`0` errors, `0` warnings) |
| Suite regression motion & route (S02→S03 + S03→S04) | `node --test --test-concurrency=1 ./src/features/paper-motion/configMotionLayout.test.js ./src/features/paper-motion/configVideoPlayback.test.js ./src/features/entry/configArrivalIntent.test.js ./src/features/entry/AppConfigRoute.test.js ./src/AppSourceArrival.test.js` | **21 / 21 PASS** (bao gồm test full decoded posters + buffered video kiểm tra mọi tọa độ `drawImage` hữu hạn, không `NaN`) |
| Full Node test suite (standalone) | `node --test --test-concurrency=1` | **721 tests**: **720 PASS**, **1 FAIL** pre-existing untouched (`sourcePaperAssets.test.js:14` `brass-paperclip-3d.svg` Windows CRLF `893 !== 881`), `0` skipped |
| Production Vite build (standalone) | `node node_modules/vite/bin/vite.js build` | **PASS** (`2114 modules transformed`, `15.30s`) |
| Parity 5 binary trong `dist/assets/` | Hash SHA-256 trên `motion-Dis8Kkp9.mp4`, `pose-0000-DOSMKZRB.webp`, `pose-0239-DZDq-v0s.webp`, `s04-incoming-algebra-paper-Boz31Qnq.png`, `s04-roller-fanning-paper-D5eUJbDF.png` | **5 / 5 `SHA256_OK`** khớp `feat/ui-walkthrough_v2@a2b72ad` |
| Vệ sinh diff / không `U+00B7` / không `framer-motion` | `git diff --check`, scan `U+00B7` trên 13 file S04, kiểm `package.json` & `src/` | `0` lỗi diff; `U00B7_HITS=0`; `0` reference `framer-motion`; `package.json`/`package-lock.json` và `W4-MVP-09.md`/`W4-MVP-10.md` giữ nguyên trạng |

### Điểm còn mở / Giới hạn nghiệm thu

- **Chưa chạy live browser/API visual QA:** `playwright` chưa được cài trong `frontend/` (`PW_MISSING`), nên chưa render trực tiếp trên Chromium thật tại `1440×915`, `1366×650`, `1920×1080` kèm Auth/backend API và decode video `<video>` thực tế (trong `AppConfigRoute.test.js`, đường đi fallback instant + nhánh nhận `Outlet` `configArrival`/`settleConfigMotion` đều đã kiểm bằng Node DOM harness).
- **Trạng thái Git:** mới chỉ tạo merge commit đồng bộ nhánh `cf670dc`; toàn bộ thay đổi trong `frontend/`, `docs/tasks/` và `context/HANDOFF.md` giữ ở working tree theo nguyên tắc chờ user kiểm tra / chỉ thị commit.

## 6. Plan sửa độ rõ motion S03→S04 - 02/12/2026

**Trạng thái:** FIX-01..05 đã triển khai; FIX-06 có tests/lint/build/Docker và native smoke S04,
native playback/performance còn pending. Kết quả chi tiết tại mục7; nội dung dưới là plan ban đầu.
Role FE Developer, author; dùng planning-and-task-breakdown/M2 của workflow v0.1 proposed + INPUT-20261109.
Task/checklist chỉ quản lý tại mục6 này, không tạo tracker hoặc plan cạnh tranh.
Không gán reviewer/ETA hoặc mở PR/agent/chat từ yêu cầu lập plan.

### 6.1. Checkpoint và vấn đề cần sửa

- Branch `feat/integrate-ui-walkthrough-v2-stage1`, HEAD `cf670dc`;39path modified/untracked có sẵn trước lượt plan.
  Giữ mọi WIP, hai task W4,5binary runtime và tài liệu implementation trước đó.
- [Chẩn đoán và log](../../scratch/motion-diagnosis-20261202/README.md):4file container khớp host;
 21/21 regression đạt. Đây là bằng chứng code/DOM harness, chưa có native trace đúng lần user thấy.
- Máy có áp lực RAM (snapshot còn0,56–0,60GiB trên5,94GiB); chưa chứng minh OOM hoặc nguyên nhân chính.
- Lỗi A: `transition.instant` của lần vàoS03 truyền sang ConfigMotionLayer, ngăn preload cho lần pointer S03→S04 sau.
- Lỗi B: `isVideoReady() === false` tại click bị gộp vào `instant` vĩnh viễn; media sẵn sàng muộn không được tham gia.
- Readiness chưa đủ còn có thể đến từ cửa sổ preload ngắn: chỉ blueprinted + source settled mới tải.
  Đổi gate nghiệp vụ hoặc tải video trong mọi phiên draft không phải cách sửa mặc định.

### 6.2. Kết quả mong muốn và giới hạn

1. VàoS03 bằng keyboard/direct/instant của bước trước vẫn warmup được cho một lần pointer tiếp theo.
   Reduced-motion hiện tại tiếp tục tắt warmup video/motion.
2. Click pointer đủ điều kiện điều hướng ngay tới S04. Form/keyboard/modal không chờ media.
   Video sẵn sàng muộn trong cửa sổ cho phép nối vào clock hiện tại, không bắt đầu lại10giây.
3. Fallback có lý do kiểm được; không quay ngược từ endpoint về pose đầu/giữa, không canvas đen/nháy.
   Modal settle hoặc route/account exit không thể bị media callback đến muộn bật lại.
4. Giữ MP4 H2641440×810/10s hiện hành,2poster/cachecap2, hình thức Paper Atelier và gate Auth/API.
   Không đổi duration/CRF/asset, S05, backend, parser, export PDF, dependency hoặc prototype.
5. Giữ direct/F5/POP/keyboard/reduced là static cho **lần S03→S04 đó**, không áp quyền static sang hành động pointer kế tiếp.
   S02→S03 còn chạy hoặc geometry không hợp lệ vẫn có quyền fallback; không cưỡng ép nối hai clip
   khi chưa có endpoint bảo đảm. Native check phải ghi riêng ca bấm nhanh này, không đánh tráo thành lỗi video.

### 6.3. Chính sách preload và navigation

**Tách hai quyết định:**

- `allowConfigPreload`: auth đúng tài khoản + đangS03 + blueprinted + artwork S03 đã settled + không reduced.
  Không phụ thuộc `instant` của transition cũ. Báo quyền này ngay khi dữ liệu blueprinted và source settled;
  tách trạng thái poster/video ready khỏi quyền bắt đầu nạp.
- `allowConfigArrival`: pointer hiện tại + đúng route/account + source geometry hữu hạn + source settled +
  không reduced. Media readiness không được biến intent đủ điều kiện thành một intent instant vĩnh viễn.
  Intent chứa key/epoch/geometry cần thiết; không chứa token/PII hay quyền mở gate nghiệp vụ.

Giữ kiểm source/business guard hiện có và không delay `navigate()`. Không cài thêm timer/chờ video trong
`sourceIngestion` hoặc controller API. Khi rờiS03 sangS04, giữ cùng instance media/cache nếu lifecycle hợp lệ;
không reload video chỉ vì mode đổi. Khi rời cả cặp màn, abort queue và release media.

**Khởi động sớm trong gate đã có:** preload bắt đầu ngay lần render đủ blueprinted/settled; không đợi hover/click.
Không preload ởS02 hoặc phiên draft. Nếu native cho thấy đây vẫn là bottleneck chính, ghi số đo trước khi
đề xuất mở gate sang một thời điểm sớm hơn; không phá invariant AppSourceArrival chỉ để test xanh.

### 6.4. Trạng thái playback và chống hiện ngược cảnh

Đề xuất giới hạn chờ readiness **1250ms từ navigation epoch**, cùng mốc camera settle đang có.
Đây là tham số UI đề xuất để triển khai/kiểm, không phải số đo mạng hoặc thay duration clip.
Deadline toàn cảnh vẫn `startedAt + 10000`; thời gian chờ không được cộng thêm vào clip.

| Tình huống | Hành vi |
| --- | --- |
| Pointer hợp lệ, poster đầu và video sẵn sàng | Phát ngay; camera/video cùng epoch; paint đầu hữu hạn trước khi ẩn fallback |
| Pointer hợp lệ, poster đầu sẵn sàng, video hoặc poster cuối chưa ready | Vào waiting-media, giữ pose đầu bằng canvas; form hiện ngay; giữ cả2poster trong queue |
| Video/poster cuối sẵn sàng trước hạn1250ms | `tryStart` một lần; seek theo elapsed hiện tại; không replay từ0 hoặc tạo epoch mới |
| Poster đầu chưa có khi commit S04 | Chọn static terminal cho route này; không hiện endpoint rồi quay ngược khi tải xong |
| Hết cửa sổ chờ, lỗi decode/play hoặc quá deadline | Settle endpoint nếu có, không thì PNG fallback; không retry/replay nền |
| Mở modal trong waiting/playing | Settle ngay; đánh dấu terminal; callback media sau đó không được restart |
| Rời route/tài khoản, chuyểnS05 | Dispose/abort; không paint hoặc set state từ callback cũ |
| Tab ẩn/trở lại | Không paint khi ẩn; khi hiện kiểm grace/deadline hiện tại, không gia hạn hoặc phát lại |
| Resize | Refit hình học hữu hạn, không đổi epoch/restart; giữ đường fallback đã quyết định |

Không ẩn PNG fallback bằng `preparing` khi chưa có một frame hợp lệ đã paint.
Không vẽ frame0 ở elapsed0 khi join muộn: camera và media phải dùng cùng elapsed.
Đối với waiting có poster0, cập nhật placement theo camera epoch hiện hành; khi video sẵn sàng
seek đúng mốc đó rồi paint sau sự kiện có frame tại vị trí seek, tránh ló frame0 ở camera đã kết thúc.
Nếu seek không hoàn tất trước grace/deadline, chuyển terminal static thay vì giữ cảnh chờ vô hạn.

Readiness lấy từ cache callback + sự kiện media (`loadeddata/canplay/seeked/error`), không chỉ đọc
readyState trong một layout effect. Một driver sở hữu lifecycle theo route/account/generation;
`tryStart` idempotent, mọi callback kiểm ownership và phase. Không dùng render lại toàn shell
như tín hiệu media, không gọi `load()` lặp trên mỗi readiness event.

`readyState>=2` chỉ là có frame hiện tại, không bảo đảm toàn clip đã buffer.
Theo dõi waiting/stalled/currentTime khi phát để phân biệt nguồn tải chậm với frame bị drop;
giữ deadline10s, không tự tăng preload capacity hoặc kéo dài scene vì stall.

### 6.5. Dữ liệu chẩn đoán và bộ nhớ

- Chỉ ghi metadata kỹ thuật vào dataset/test callbacks: phase, reason, elapsed, video time/readyState,
  cache live/peak, total/dropped video frames khi API có. Không thêm technical note lên UI.
- Phân biệt eligibility và playback phase; không gọi `data-config-reveal=true` là bằng chứng video đã chạy.
- Reason đề xuất: `keyboard`, `direct`, `reduced`, `source_not_settled`, `invalid_geometry`,
  `start_poster_missing`, `media_wait_timeout`, `decode_error`, `play_rejected`,
  `modal_settled`, `route_cancelled`, `deadline`.
- Giữ tối đa2poster; kết thúc còn1endpoint; rời cặp màn còn0/video bỏ src và load để release.
  Có thể release video ngay terminal, kể cả khi async import vừa resolve; dùng generation guard.
- Không decode300WebP hoặc mở nhiều video để bù chậm. Browser tự quản decoder buffers;
  cachecap2 không được trình bày thành một phép đo peak RAM.

### 6.6. Tasks và checkpoints

Mỗi task dưới đây có code/test đi cùng; trạng thái đều **chưa triển khai**.

#### FIX-01 - Khóa baseline và tái hiện hai lỗi

- [x] Lưu fingerprint candidate/WIP và5asset; thêm ca đỏ cho keyboard/instant vàoS03 rồi pointer sangS04,
  và click khi video chưa ready nhưng poster đã decode.
- [x] Ca control: direct/F5/keyboard/reduced vẫn static; lỗi NaN cũ không tái xuất.
- Files: `AppConfigRoute.test.js`, `configArrivalIntent.test.js`; scope M, không sửa source để test tự xanh.
- Verification: quan sát ca mới fail đúng nguyên nhân trên code hiện tại; giữ21ca hồi quy hiện có.
- Dependency: không. Không sửa/skip Windows CRLF baseline để đạt số pass đẹp.

#### FIX-02 - Tách preload permission khỏi instant cũ

- [x] Shell truyền quyền preload riêng theo gate mục6.3; ConfigMotionLayer không dùng instant cũ của lần vàoS03.
- [x] Poster/video nạp một lần khi đủ gate; không nạp draft, reduced hoặc trênS02.
- Files: `PublicEntryShell.jsx`, `ConfigMotionLayer.jsx`, `AppConfigRoute.test.js`, `AppSourceArrival.test.js`; scope M.
- Verification: ca đỏ về instant cũ xanh; spy load/decode chứng minh không có request sớm ngoài gate.
- Dependency: FIX-01.

**Checkpoint A**
- [x] Warmup hoạt động sau keyboard/instant ở bước trước và không mở rộng sang draft/S02.
- [x] Geometry/asset hash/source guards và Auth/controller giữ nguyên.

#### FIX-03 - Intent phân biệt eligibility với media readiness

- [x] Không đóng băng `instant` vì video chưa ready; intent vẫn có epoch và điều kiện static của chính lần click.
- [x] Route/account/key không khớp, source chưa settled hoặc geometry lỗi phải static/cancel có reason.
- Files: `configArrivalIntent.js`, test tương ứng, `PublicEntryShell.jsx`, `AppConfigRoute.test.js`; scope M.
- Verification: cùng thao tác pointer có thể pending khi cold và playing khi warm; không delay điều hướng/form.
- Dependency: FIX-02.

#### FIX-04 - Driver readiness đến muộn, grace và terminal

- [x] Cache/media events kích hoạt driver một lần; ready trong grace seek/join elapsed; hết grace chọn terminal.
- [x] Có frame hợp lệ mới ẩn fallback; poster đầu missing chọn static không quay ngược cảnh.
- [x] Modal/hidden/resize/route/account cancellation và StrictMode cleanup không restart/leak callback.
- Files: `ConfigMotionLayer.jsx`, `configVideoPlayback.js`, `configVideoPlayback.test.js`,
  `AppConfigRoute.test.js`; chỉ chỉnh `configMotionPlayback.js` nếu cần hook readiness/ownership; scope M.
- Verification: clock/cache/video mô phỏng, seek pending/completed/error/play reject; kiểm finite draw trước resize.
- Dependency: FIX-03. Giữ sửa NaN và CSS visibility hiện có.

**Checkpoint B**
- [x] Cold/warm/late/timeout không replay hoặc endpoint→mid-frame; form/modal vẫn thao tác được.
- [x] Cache peak<=2, cuối1, exit0; mỗi navigation tối đa một controller/video play lifecycle.

#### FIX-05 - Diagnostics và ma trận regression

- [x] Reason/phase/cache/media counters đủ phân biệt bỏ motion với decode chậm; không PII hoặc log spam.
- [x] Tests sau grace/deadline, hidden rồi return, modal settle rồi media-ready, route/account switch,
  interrupted source, resize, rapid click, StrictMode và missing start/end/video.
- Files: `ConfigMotionLayer.jsx`, `configVideoPlayback.js`, tests tương ứng, `AppConfigRoute.test.js`; scope M.
- Verification: selected motion/entry tests + lint; không đưa dữ liệu kỹ thuật ra màn chức năng.
- Dependency: FIX-04.

#### FIX-06 - Build, native và bàn giao đúng head

- [ ] Full tests/lint/build phù hợp; đối chiếu5asset output giữ SHA256 và source/container candidate đúng bản.
- [ ] Native ma trận mục6.7; ghi riêng logic pass, playback pass, visual acceptance và phần chưa đo.
- [ ] Cập nhật phụ lục implementation/mục tiến độ/HANDOFF và evidence; không tự commit/push.
- Files docs/evidence; scope S cho docs, native không sửa API/DB hoặc gọi generation thật.
- Dependency: FIX-05. Khi được giao code, chỉ cập nhật local Docker bằng quy trình dev hiện có nếu cần;
  không thực hiện rebuild/restart container ở lượt plan.

**Checkpoint C**
- [ ] Hai nguyên nhân code có regression xanh; các static branch có reason đúng và không mất controls.
- [ ] Native trace cho thấy elapsed/currentTime tiến lên trên ca warm/cold hợp lệ, không chỉ phase DOM.
- [ ] Nếu connector/browser chưa dùng được, native vẫn pending; không ghi “đã sửa quan sát của user”
  hoặc “do RAM” từ tests mô phỏng.

### 6.7. Lệnh và ma trận kiểm

Chạy trong `frontend/` khi thực hiện code, theo thứ tự tập trung rồi rộng:

```powershell
node --test --test-concurrency=1 src/features/paper-motion/configMotionLayout.test.js src/features/paper-motion/configVideoPlayback.test.js src/features/entry/configArrivalIntent.test.js src/features/entry/AppConfigRoute.test.js src/AppSourceArrival.test.js src/features/paper-motion/configPaperAssets.test.js
npm.cmd run lint
node --test --test-concurrency=1
npm.cmd run build
```

- Baseline chẩn đoán hiện có:21/21selected tests. Full suite721/720pass/1CRLFfail, lint/build ở mục5
  là kết quả lượt trước, phải ghi candidate mới nếu chạy. Không nhận baseline toàn suite xanh hoặc skip lỗi cũ.
- Sau build xong mới kiểm asset output/hash; giữ5binary, không cần build/verify prototype vì không sửa prototype.
- Desktop1440×915/1366×650/1920×1080: pointer sau directS03; pointer sau keyboard/instant vàoS03;
  click ngay sau blueprinted hoặc sau khi chờ; cold/warm cache; form chọnN khi waiting/playing;
  modal settle/cancel không replay; Direct/F5/POP/keyboard/reduced vẫn static.
- Ca tách riêng: bấm sangS04 khiS02→S03 chưa hết; xác minh reason `source_not_settled`.
  Không kết luận tải/decode chậm từ ca chủ đích không phát này.
- Đo cùng clock click: readiness từng poster/video, thời gian tới first paint,
  media time ít nhất ba mốc trong cảnh, waiting/stalled, total/dropped frames và RAM hệ thống/browser khi có.
  Không dùng tổng số frame/ảnh/decoded estimate thay FPS hoặc peak RAM đo thật.
- Kiểm tải chậm bằng cơ chế kiểm browser được phép; không sửa asset/backend, không tắt bảo vệ hoặc thêm thư viện.
  Không cần đóng ứng dụng khác hay đổi cấu hình RAM của user để baseline đẹp.
- CUA/connector là đường kiểm native ưu tiên; lần trước connector Chrome bị ngắt. Khi chưa phục hồi,
  ghi blocker/pending. Không cài Playwright, mở CDP hoặc gọi browser script bên ngoài để thay đường đang bị chặn.
  Không host prototype hoặc dùng surface khác để đi vòng file URL policy.

### 6.8. Đầu vào còn mở và tiêu chí xong

| Input | Đã có / còn thiếu | Tác động |
| --- | --- | --- |
| Asset/timing | Có MP4,2poster và clock10s; hash/camera đã có regression | Không cần render lại asset |
| Grace1250ms | Đề xuất kỹ thuật dựa mốc camera settle hiện có, chưa đo native | Dùng hằng số rõ ràng; kiểm cold/warm trước khi gọi là đủ phù hợp |
| Native connector | Lượt chẩn đoán unavailable, chưa trace lần user thấy | Chặn xác nhận native, không chặn code/tests |
| RAM | Chỉ snapshot thấp, chưa peak/OOM/media decode trace | Chưa khuyên nâng RAM hoặc quy nguyên nhân phần cứng |

Plan hoàn thành khi task/dependency/verification được ghi rõ; lượt này không triển khai hoặc chạy lại checks.
Implementation hoàn thành khi FIX-01..06 có bằng chứng đúng candidate và phần native còn mở được ghi chính xác.
User/Designer nghiệm thu motion là trạng thái riêng; không tự đồng nhất với tests/build hoặc đóng checklist.

## 7. Kết quả sửa preload và late readiness - 02/12/2026

**Đã triển khai theo mục6**, working tree trên `feat/integrate-ui-walkthrough-v2-stage1` / base `cf670dc`;
chưa stage/commit/push. Mục1–5 giữ checkpoint implementation trước, mục6 giữ nội dung thiết kế sửa.
[Bằng chứng/log/fingerprint](../../scratch/s04-motion-fix-20261202/README.md).

- Shell truyền `allowPreload` theo auth/source settled/blueprinted/reduced hiện tại; không dùng instant cũ để
  cấm warmup. Bỏ `isVideoReady()` khỏi quyết định instant của pointer; intent giữ epoch/geometry/reason,
  direct/keyboard/reduced/source_not_settled vẫn static theo thiết kế. Account key remount media owner.
- Thêm `configArrivalPlayback.js`: một driver/route, cache và media events notify idempotent.
  Poster đầu có sẵn thì waiting-media tối đa1250ms từ epoch; media ready thì seek/join elapsed, không restart.
  Thiếu poster đầu/hết hạn chọn terminal static; không endpoint->mid-scene. Modal/route/account hủy
  không thể bị callback muộn bật lại. Canvas chỉ ẩn PNG sau một paint hợp lệ.
- `configVideoPlayback.js` chờ seek/frame đầu trong grace, giữ deadline10s, pause/resume theo visibility;
  ghi buffering khi waiting/stalled, phân biệt play_rejected/decode_error/timeout. RAF đã dừng không reschedule.
- `configMotionPlayback.js` còn hủy ngay pending poster không cần, giảm bộ đếm một lần và kiểm entry ownership;
  bitmap đến sau abort/dispose chỉ close, không xóa/ghi đè entry mới. Cachecap2, cuối1endpoint, exit0.
- Metadata phase/reason/cache/video counters phục vụ kiểm; không technical note lên UI hoặc PII.
  Không thay5asset, duration10s, backend/controller/Auth/S05/dependency, prototype hoặc hai task W4.

| Check cuối | Kết quả |
| --- | --- |
| Red tests trước sửa | Hai nhánh preload/late readiness fail đúng nguyên nhân; pending eviction fail2!=1 trước sửa |
| Nhóm tập trung |39/39 trước ca pending eviction; nhóm playback/cleanup cuối18/18 |
| Full suite cuối |**739tests:738pass/1fail**,0skip/cancel; chỉ `sourcePaperAssets.test.js` CRLF `893 !== 881` baseline |
| Tests thêm mới |18tests, đều đạt, gồm shell/router StrictMode keyboard->pointer + video đến muộn |
| Lint |0errors/warnings, kể cả fixture mới |
| Production build cuối |**2115modules/26,53s**; chunk-size warning còn |
|5binary source/output |5/5 SHA256 khớp baseline |
| Docker local |dev.ps1 up -NoWatch; health/frontend/proxy challenge pass;6runtime files khớp host |

**Native đã kiểm:** Chrome tab mới787237856 trên Docker3000, cached account thật; directS04
`phase=still/reason=direct/cache=1`, video source được giải phóng; chọnN4, mở modal, xem screenshot,
Escape đóng/restore focus về Tạo4, console error rỗng. Không bấm sinh đề hoặc mutate backend.

Phiên hiện có tự điều hướng S03->S04 theo recovery ready, nên chưa dùng được để đo pointer playback.
Thêm fixture riêng [frontend/tests/browser/config](../../frontend/tests/browser/config/README.md), App/SDK stub/
axios GET-only, media thật, không thuộc production entry/build. Vite3018 đã khởi động; lần mở qua CUA
timeout/expired continuation, **chưa kiểm playback fixture**, đã dừng server. Không gọi CDP/Playwright
bên ngoài hoặc đổi surface để đi vòng. Không nhận native cold/warm/seek/FPS/drop/RAM hoặc toàn3viewport đã pass.

FIX-01..05 có code và checks. FIX-06 đã tests/lint/build/assets/Docker và native smokeS04;
native playback/performance/user nghiệm thu vẫn mở. Không quy vấn đề còn lại cho RAM hoặc nhận đã
xác nhận đúng lần user quan sát từ DOM/clock mô phỏng.

## 8. Plan giữ MP4 và sửa luồng tải/phát sau xác nhận nguồn - 02/12/2026

**Nguồn giao việc:** user chọn xử lý MP4 trước, chưa chuyển sang frame, giao lập plan.
**Trạng thái:** Đã hoàn tất triển khai **MP4-01..06**, các kiểm tra tự động/Docker và kiểm **MP4 thật trên browser** (`http://127.0.0.1:3018`); xem kết quả chi tiết tại **Mục 9** và [`scratch/s04-mp4-ready-20261202/README.md`](../../scratch/s04-mp4-ready-20261202/README.md). Còn chờ nghiệm thu trực quan cuối của user/Designer (và chưa commit/push).
Role FE Developer/author, dùng planning-and-task-breakdown và mẫu M2 của workflow v0.1 proposed + INPUT-20261109.
Plan/checklist duy nhất cho lượt này là mục8; không tạo tasks/plan.md, tracker hoặc PR song song.
Owner theo công việc user giao: Trung Anh/philip-kkk; reviewer và ETA chưa chốt, không tự phân công/hẹn hạn.

### 8.1. Căn cứ, phạm vi và đầu vào

- Checkout kiểm lại: `feat/integrate-ui-walkthrough-v2-stage1`/`cf670dc`,37dòng Git status trước lượt plan
  (có untracked directory gộp). Bảo toàn mọi WIP, hai task W4 và asset hiện hành; số dòng không phải số file vật lý.
- [Chẩn đoán mới](../../scratch/s04-draft-preload-diagnosis-20261202/README.md): đã tái hiện ở mức export/controller
  parent draft/child blueprinted/preloadfalse; driver với video.readyState4 vẫn terminal start_poster_missing khi cache trống.
  Đây chưa phải regression mounted-route đầy đủ hoặc trace native đúng lần user quan sát.
- Lượt sửa mục7 đã xử lý instant cũ, late video/seek và cleanup; chưa phủ draft→confirm→pointer.
  Test StrictMode/fixture hiện có khởi đầu từ blueprinted, không dùng làm bằng chứng đã phủ nhánh draft.
- Giữ MP4 hiện hành H264/yuv420p1440×810/30fps encode/10s/4.490.397bytes, SHA256
  `ba0bcb05ef88239f89c46920c24ef7507515b62cd6867cae3159c618d895ead1`,2poster và PNG fallback.
  Không encode lại, đổi codec/duration/chất lượng hoặc thêm ảnh trung gian/thư viện.
- Ưu tiên sửa frontend sản phẩm. `docs/ui-walkthrough_v2` là nguồn asset/visual đối chiếu;
  không port gate `navigation.configReady` của prototype sang sản phẩm và không sửa runtime prototype trong lượt này.
  Vấn đề readiness của prototype được ghi riêng, không nhận prototype đã có fix frontend.
- Không đổi backend/API/Auth/RLS/DB/source confirmation controller hoặc gate nghiệp vụ/S05.
  Phạm vi thay đổi dự kiến ở presentation callback, shell, driver/player/cache, tests và fixture local.
  Không commit/push/merge, xóa phiên hoặc gọi API sinh đề từ việc lập/triển khai plan này.

| Input | Mức đã có | Phần còn thiếu / cách xử lý |
| --- | --- | --- |
| MP4 +2poster/camera và sửa NaN cũ | Source/asset hiện có, hash/checks mục7 | Giữ nguyên và kiểm lại đúng candidate sau code |
| Nhánh draft→confirm và poster cold | Đã đọc wiring và chạy reproduction controller/driver | MP4-01 phải tái hiện bằng route thật + API giả |
| Chrome playback/render trên máy hiện tại | Native smoke S04 tĩnh trước đây | MP4-05 đo mới; browser timeout không phải lỗi RAM/site |
| Môi trường backend cho kiểm UI | Docker local có từ lượt trước | Không tự tạo/confirm/xóa phiên thật; fixture giả nghiệp vụ để kiểm media thật |

### 8.2. Quyết định triển khai

**A. Nguồn tín hiệu preload đúng instance**

`Stage1SourcePanel` báo snapshot presentation từ chính state controller đang render,
qua callback ổn định tới `Stage1Route`/shell. Snapshot tối thiểu chứa sessionId, sourceRevision và trạng thái đã xác nhận;
không gửi toàn bộ câu hỏi/token. Không cố sửa parent detail nghiệp vụ để kích hoạt media.

- Cho phép nạp khi child đã có xác nhận thành công/blueprinted, S03 đã settled, đúng route/account/revision và không reduced.
  Có thể nạp trong lúc canonical đang chuẩn bị sau xác nhận; quyền bấm tiếp tục vẫn do controller cũ quyết định.
- Draft chưa xác nhận, confirm thất bại, S02 và reduced-motion không nạp MP4/poster của config.
- Parent đã blueprinted khi mở lại vẫn seed được presentation đúng scope; callback child không bị parent draft ghi đè.
- Cleanup mang ownership token; event/cleanup của route hoặc account cũ không được xóa readiness của instance mới.
  Rời cặp S03/S04 hoặc thay source revision phải thu hồi media cũ.

**B. Cold poster là trạng thái chờ, không mặc định kết thúc motion**

Giữ điều hướng/form S04 xuất hiện ngay. Grace dùng chung cho poster/video/seek là1250ms tính từ navigation epoch;
deadline vẫn startedAt+10000ms, không tạo epoch mới hoặc cộng thêm thời gian chờ vào clip.
Đây là cấu hình giữ từ lượt trước để kiểm, không phải bảo đảm tốc độ mạng.

- Trước route commit, giữ bản vẽ artwork S03 đã hiển thị cùng geometry trên lớp bridge/canvas hiện có.
  Có thể copy từ ảnh/canvas đang decode sẵn; không fetch thêm frame, screenshot màn hình hoặc chụp UI chứa nội dung đề.
  Bridge chỉ chứa artwork trang trí, theo route/account và được release khi paint video/terminal/cancel.
- Khi poster0 chưa decode, giữ bridge S03 trong waiting-assets; không vẽ endpoint/PNG S04 rồi quay ngược vào đầu/giữa clip.
  Nếu không có cả bridge hợp lệ lẫn media có thể paint ngay, chọn fallback terminal có reason, không chờ trên endpoint rồi replay.
- Poster0 ready có thể thay bridge bằng pose đầu với placement theo elapsed; video ready và seek hoàn tất thì paint video
  theo cùng elapsed. Không bắt buộc poster0 phải tồn tại để paint video đã sẵn sàng hợp lệ.
- Poster cuối nạp song song nhưng không khóa lần paint video đầu; khi settle, dùng endpoint nếu có, nếu chưa thì PNG fallback.
- Cache/media callbacks thử start idempotent; frame hợp lệ paint xong mới đổi quyền hiển thị artwork.
  Missing poster tại commit không còn là terminal tự động nếu có bridge. Hết grace mới settle, callback sau không restart.

| Tình huống | Kết quả cần kiểm |
| --- | --- |
| Warm video/frame đầu sẵn sàng | Phát ngay, không load lại chỉ vì source→config |
| Cold poster/video, có bridge S03 | Form dùng ngay, waiting-assets giữ pose S03, ready trong grace thì join elapsed |
| Video ready trước poster0 | Paint video sau seek đúng clock, không bị poster0 giữ gate |
| Poster cuối chậm | Không chặn playback; endpoint hoặc PNG khi settle |
| Grace hết / lỗi request / decode / play reject | Static terminal có reason, không cảnh đen hoặc late replay |
| Source chưa settled / geometry lỗi / không có bridge và frame đầu | Static có reason đúng, không ép chạy hai motion chồng nhau |
| Direct/F5/POP/keyboard/reduced | Giữ static của hành động này; không chặn warmup cho pointer tiếp theo ở S03 |
| Modal / account change / route exit / S05 | Terminal/dispose, mọi event hoặc import đến muộn mất quyền paint |
| Hidden / resize | Không paint khi ẩn; trở lại theo epoch/grace cũ; resize chỉ refit, không restart |

**C. Đo được đường tải MP4**

- Giữ một video instance và một lần gắn src/load cho mỗi vòng sở hữu hợp lệ; không unload/reload ở mode switch thông thường.
- Inspect thực tế media request và response trước khi kết luận: resolved asset URL của candidate, HTTP200 hoặc206 phù hợp,
  Content-Type/video metadata và Range nếu player có gửi, media.error.code, networkState/readyState/seeking.
  Không đòi mọi server luôn trả206, không dùng canplaythrough hoặc buffer toàn10s làm gate bắt buộc.
- Dataset/trace kỹ thuật ghi thời điểm đủ preload gate, poster ready, media ready, seek xong, paint video đầu,
  elapsed/currentTime, cache live/peak, decoded/dropped video frames khi API hỗ trợ. Không log token/đề hoặc thêm note kỹ thuật lên UI.
- Phân biệt waiting-assets, waiting-media, playing, buffering, still/ended và cancelled.
  Reason phân biệt poster/bridge thiếu, media wait timeout, asset/decode/play lỗi và các nhánh static chủ đích.
- Giữ2poster tối đa/cuối1/exit0; bridge tối đa một surface và giải phóng sớm. Browser decoder buffer và bridge phải được
  tính riêng khi đo RAM; cachecap2 không chứng minh peak RAM thấp hoặc FPS30 thực tế.

### 8.3. Tasks theo thứ tự

#### MP4-01 — Regression bắt đầu từ draft thật trong route fixture

- [x] Dùng App/PublicEntryShell/Stage1Route/Stage1SourcePanel thật với API/Auth giả: load draft, confirm thành công,
  canonical pending→ready, click pointer tiếp tục. Spy asset load chứng minh gate chưa bật trên code baseline trước sửa.
- [x] Thêm ca confirm trả ready ngay và click ngay khi được phép; driver cold poster đã có ca test riêng.
- Files: `AppConfigRoute.test.js`, `configArrivalPlayback.test.js`; scope S, không API/DB thật.
- Verification: đã qua trong bộ 8 file (`50/50 PASS`) và full test suite.
- Dependency: không. Không giả parent thành blueprinted để làm test xanh.

#### MP4-02 — Nối child presentation readiness tới shell

- [x] Thêm callback scoped/stable từ panel con, relay tại route; shell dùng snapshot đúng session/account/revision.
- [x] Parent draft không ghi đè child confirmed; callback/cleanup cũ và StrictMode không ảnh hưởng instance mới.
- Files: `Stage1SourcePanel.jsx`, `Stage1Route.jsx`, `PublicEntryShell.jsx`, `AppConfigRoute.test.js`; scope M.
- Verification: MP4-01 preload gate xanh; confirm fail/draft chưa confirm/S02/reduced không phát sinh config media request.
- Dependency: MP4-01. Không sửa `sourceIngestion.js`, service hoặc API để phục vụ artwork.

**Checkpoint A (Đạt):** gate phản ánh đúng nguồn đã xác nhận, preload trước click khi đủ điều kiện; không mở rộng tải cho draft chưa confirm (xác nhận lại trên browser thực ở `MP4-05`: tại `draft`, `preload="false"`, `requested="false"`, `<video>.src=null`; tại `pending` ngay sau confirm, `phase="preloading"`, `preload="true"`, `cache="2"`, `readyState="4"`).

#### MP4-03 — Chờ cold asset với bridge và clock duy nhất

- [x] Driver nhận poster/bridge/video arrival thay vì bỏ motion ngay khi thiếu poster0; grace `CONFIG_MEDIA_WAIT_MS = 1250` và terminal theo mục 8.2B.
- [x] Capture/giữ artwork S03 trước navigate trên lớp được sở hữu xuyên commit (`configSourceBridge.js`); không endpoint→mid-scene hoặc bridge chứa DOM đề.
- [x] Video-first/end-poster-late, seek pending và hết grace có kết quả rõ; paint hữu hạn mới ẩn fallback.
- Files: `configArrivalPlayback.js`, `configSourceBridge.js`, `ConfigMotionLayer.jsx`, `configArrivalPlayback.test.js`,
  `configSourceBridge.test.js`, `PublicEntryShell.jsx`, `AppConfigRoute.test.js`; scope M.
- Verification: clock/cache tests và route test click ngay (`50/50 PASS`); không kéo dài 10s, modal/cancel ngăn callback muộn.
- Dependency: MP4-02. Giữ camera, asset và sửa NaN/visibility cũ.

#### MP4-04 — Media lifecycle và dữ liệu chẩn đoán

- [x] Giữ src/decoder giữa S03→S04; lỗi import/network/decode/play/seek có reason; release bridge/video/poster đúng phase.
- [x] Kiểm StrictMode, route/account/revision switch, resize, hidden-tab, modal và late events; không double play/reload.
- Files: `ConfigMotionLayer.jsx`, `configVideoPlayback.js`, `configVideoPlayback.test.js`, `AppConfigRoute.test.js`;
  không chạm `configMotionPlayback.js` và giữ nguyên 5 binary assets.
- Verification: metadata `data-config-*` đủ xác định paint video thật; `cache="2"` khi playing → `cache="1"` khi modal settle (`modal_settled`) và bridge release.
- Dependency: MP4-03.

**Checkpoint B (Đạt):** draft→confirm→pointer cùng warm/cold poster/video đã qua tests; fallback có lý do, UI không phụ thuộc playback.

#### MP4-05 — Kiểm MP4 thật trên browser trước khi nhận đã sửa

- [x] Mở rộng fixture product `frontend/tests/browser/config/` bắt đầu draft, có confirm và canonical pending→ready giả tại adapter local.
  Mọi mutation xử lý trong bộ nhớ, dùng binary/video/renderer thật tại `http://127.0.0.1:3018`.
- [x] Kiểm qua browser subagent (`5183d1a7-a109-4d74-add4-473b8495cb1d`): warm (`draft → confirm pending → ready → pointer`), cold chậm 900ms (`?ready=instant&media=late`), modal sớm + `Escape`, keyboard `/dashboard` → S03 → S04, viewports `1440×915`, `1366×650`, `1920×1080`.
- [x] Ghi nhận rõ giới hạn công cụ/fixture (không skip ngầm): `supabase.stub.js` chỉ pre-auth `/dashboard` & `/session/:id/stage1` (direct `/stage2` đã xác minh ở Mục 7 trên Docker `http://127.0.0.1:3000`); `webview_browser` không có `page.emulateMedia()`/`page.evaluate()` (reduced-motion phủ bằng Node test; visual/pixel verify qua screenshot + DOM telemetry `data-config-*`).
- Verification: `motion.mp4` (`206 Partial Content`, `4,490,397 B`), `pose-0000.webp` (`200 OK`, `27,412 B`), `pose-0239.webp` (`200 OK`, `41,998 B`); warm đạt `firstVideoPaintElapsed="135"` (`"350"` ở lượt screenshot), `slot` tăng qua nhiều mốc (`17→33→78` / `19→28→73→92`), `video-dropped="0"`, `0` console/page errors.
- Dependency: MP4-04.

#### MP4-06 — Checks cuối, Docker và bàn giao

- [x] Chạy nhóm regression 8 file (`50/50 PASS`), `npm.cmd run lint` (`0` errors/warnings), `npm.cmd test -- --test-concurrency=1` (`749` tests: `748` pass, `1` pre-existing CRLF fail `sourcePaperAssets.test.js:14:1` `brass-paperclip-3d.svg`, `0` skipped) và `npm.cmd run build` (`2116` modules, `33.57s`).
- [x] Đối chiếu 5 binary assets (`asset-parity.json`) & 12 source/test (`source-final.json` `12/12`, container `frontend-1` `9/9`); chạy `scripts/dev.ps1 up -NoWatch` rebuild image frontend và kiểm health (`PASS: backend health, frontend HTTP, and frontend API proxy auth challenge.` tại `http://127.0.0.1:3000`).
- [x] Cập nhật Mục 9 bên dưới, [`UI_WALKTHROUGH_V2_INTEGRATION.md`](UI_WALKTHROUGH_V2_INTEGRATION.md), [`context/HANDOFF.md`](../../../../context/HANDOFF.md) và [`scratch/s04-mp4-ready-20261202/README.md`](../../scratch/s04-mp4-ready-20261202/README.md). Chưa `git add`/`commit`/`push`.
- Dependency: MP4-05. Không sửa source prototype.

**Checkpoint C (Đạt về kỹ thuật; chờ user/Designer nghiệm thu trực quan):** request MP4→decode/seek→canvas paint đã quan sát trên browser đúng candidate, form/modal/focus dùng được; static/fallback/cancellation giữ đúng, asset hash không đổi, hạn chế kiểm được ghi rõ.

### 8.4. Thứ tự thực hiện và điều kiện kết thúc

MP4-01→02→Checkpoint A→03→04→Checkpoint B→05→06→Checkpoint C đã hoàn tất ở mức kỹ thuật.
Còn chờ nghiệm thu trực quan cuối của user/Designer trên máy thật (và lệnh commit/push nếu cần).

---

## 9. Kết quả triển khai Mục 8 & Kiểm MP4 thật trên browser — 02/12/2026

> **Phân biệt trạng thái:** (1) Code & Node tests **PASS** (`50/50` motion/route; `748/749` full suite với `1` CRLF baseline có sẵn từ trước); (2) Native fixture browser QA trên `http://127.0.0.1:3018` **PASS** trong phạm vi hỗ trợ của `webview_browser` + `supabase.stub.js`; (3) Docker parity & healthcheck tại `http://127.0.0.1:3000` **PASS**; (4) **Chưa có nghiệm thu trực quan cuối từ user/Designer** và **chưa commit/push**.

### 9.1. Tổng hợp thay đổi đã triển khai & parity

- **Mã nguồn & test mới/cập nhật (`source-final.json`, 12/12 khớp hash host; `9/9` khớp Docker container `isomorphic-exam-synthesizer-frontend-1`):**
  - `Stage1SourcePanel.jsx` → `Stage1Route.jsx` → `PublicEntryShell.jsx`: truyền snapshot xác nhận có scope từ panel con lên shell để bật preload đúng lúc (`pending`/`ready` sau xác nhận), không preload khi `draft`, `S02` hay `prefers-reduced-motion`.
  - `configSourceBridge.js` (+ `.test.js`): giữ bản vẽ artwork S03 qua nhịp chuyển route khi poster/video chưa sẵn sàng (`phase="buffering"`, `bridge="true"`).
  - `configArrivalPlayback.js` (+ `.test.js`) & `ConfigMotionLayer.jsx`: quản lý một `<video>` instance duy nhất với grace `1250ms` / tổng `10000ms` và ghi đầy đủ telemetry `data-config-*` (`phase`, `reason`, `firstVideoPaintElapsed`, `slot`, `bridge`, `cache`, `cachePeak`, `videoFrames`, `videoDropped`, `videoTime`, `readyState`, `networkState`, `seeking`, `errorCode`).
  - Các bản sửa `NaN` layout/visibility trước đó (`configMotionLayout.js`, `configArrivalIntent.js`, `styles/config.css`) và 5 binary assets (`motion.mp4` `4,490,397 B`, `pose-0000.webp`, `pose-0239.webp`, `s04-incoming-algebra-paper.png`, `s04-roller-fanning-paper.png`) giữ nguyên parity SHA-256 (`asset-parity.json`).

### 9.2. Kết quả kiểm tự động & Docker

- **Motion/route 8 file (`node --test --test-concurrency=1`):** **50 / 50 PASS**.
- **Lint (`eslint . --max-warnings 0`):** **0 errors, 0 warnings** ([`lint-final.txt`](../../scratch/s04-mp4-ready-20261202/lint-final.txt)).
- **Full tests (`frontend`):** **749 tests — 748 pass, 1 fail, 0 skipped** (`138463.8209`ms, [`full-tests-final.txt`](../../scratch/s04-mp4-ready-20261202/full-tests-final.txt)). Ca fail duy nhất là baseline CRLF từ trước tại `sourcePaperAssets.test.js:14:1` (`brass-paperclip-3d.svg`: `893 !== 881`).
- **Build & Docker:** `vite build` **2116 modules, 33.57s** ([`build-final.txt`](../../scratch/s04-mp4-ready-20261202/build-final.txt)); `scripts/dev.ps1 up -NoWatch` dựng lại frontend và báo `PASS: backend health, frontend HTTP, and frontend API proxy auth challenge.` (`Frontend: http://127.0.0.1:3000`, `API docs: http://127.0.0.1:8000/docs`, [`docker-up-final.txt`](../../scratch/s04-mp4-ready-20261202/docker-up-final.txt)).

### 9.3. Kết quả kiểm MP4 thật trên browser (`http://127.0.0.1:3018`)

- **Network & Console:** `0` console/page errors; `motion.mp4` trả `206 Partial Content` (`video/mp4`, `4,490,397 B` / `bytes 0-4490396/4490397` và `304`), `pose-0000.webp` trả `200 OK` (`27,412 B`), `pose-0239.webp` trả `200 OK` (`41,998 B`).
- **Warm (`draft → confirm pending → ready → pointer`, `1440×915`):** `draft` giữ `phase="idle"`, `preload="false"`, `requested="false"`, `<video>.src=null`; ngay khi xác nhận (`pending`) chuyển `phase="preloading"`, `preload="true"`, `readyState="4"`, `cache="2"`, `cachePeak="2"`, `mediaEvent="canplay"`, `errorCode="0"`; sang `/stage2` phát video (`phase="playing"`, `firstVideoPaintElapsed="135"` / `"350"` ở lượt screenshot, `slot="17→33→78"` / `"19→28→73→92"`, `videoDropped="0"`). Mở `.flow-modal` lúc `4433ms` settle gọn `phase="ended"`, `reason="modal_settled"`, `slot="299"`, `cache="1"`, `videoFrames="121"`, `videoTime="3.759619"`; `Escape` đóng modal không phát lại.
- **Cold (`?ready=instant&media=late`, trễ 900ms, `1440×915`):** Click `"Tiếp tục cấu hình"` tại `36ms` → `715ms` giữ cầu nối `phase="buffering"`, `bridge="true"`, `reason="media_stalled"`, radio `3 mã đề` tương tác ngay (không black flash) → `~1956ms` nối mượt vào MP4 (`phase="playing"`, `bridge="false"`, `firstVideoPaintElapsed="1026"`, `readyState="4"`, `seeking="false"`, `slot="47→48"`, `videoFrames="29"`, `videoDropped="0"`).
- **Keyboard & Viewports:** `/dashboard` (`7x Tab` + `Enter`) → S03 → confirm → pointer S04 đạt `phase="playing"`, `firstVideoPaintElapsed="96"`, `slot="21→55"`, `videoFrames="11"`; tại `1366×650` đạt `slot="82"`, CTA `Tạo 2 mã đề` có `bottom=528.2 < 650`; tại `1920×1080` đạt `slot="247"`, đầy đủ stepper, nền giấy ấm và artwork.
- **Giới hạn đã ghi nhận:** Direct `/stage2` trên fixture `3018` redirect `/login` do `supabase.stub.js` chỉ pre-auth `/dashboard` & `/session/:id/stage1` (đã xác nhận direct `/stage2` static `phase="still"`, `reason="direct"`, `cache="1"` trên Docker `http://127.0.0.1:3000` ở Mục 7); `webview_browser` không hỗ trợ `page.emulateMedia()`/`page.evaluate()` nên `prefers-reduced-motion` được phủ bởi Node test và pixel canvas được xác minh qua screenshot + DOM telemetry.
