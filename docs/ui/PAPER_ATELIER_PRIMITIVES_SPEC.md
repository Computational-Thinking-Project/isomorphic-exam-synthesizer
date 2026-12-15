# Đặc tả Bộ Paper Atelier Primitives & Tích hợp Chức năng (V2)

| Thông tin | Giá trị |
|---|---|
| Trạng thái | **Đặc tả thiết kế (chờ FE Developer triển khai Wave 1–3)** — lập ngày **14/12/2026** |
| Baseline kiểm kê | Nhánh `feat/element-addition` @ `ff03dbe` (chưa sửa source code `frontend/` hay `backend/`) |
| Đối tượng nhận bàn giao | FE Developer (hệ CSS / React primitives); Reviewer chấm theo [UI_COHESION_RUBRIC.md](../review/UI_COHESION_RUBRIC.md) |
| Giới hạn phạm vi | **Desktop-only** (`1440×915`, `1366×768`, `1280×720`); giữ nguyên backend/API, hợp đồng dữ liệu và gate duyệt |

---

## 1. Phạm vi, căn cứ & kiểm kê baseline (`ff03dbe`)

Kết quả rà soát tĩnh toàn bộ `frontend/src/styles/` và `frontend/src/features/` cho thấy hệ thống hiện có sẵn vật liệu Paper Atelier đẹp nhưng bị **phân mảnh thành nhiều hệ song song**:

| Nhóm đứt gãy | Hiện trạng đo được trên `ff03dbe` | Hậu quả UX / Bảo trì |
|---|---|---|
| **3 hệ token + raw hex** | `index.css` giữ bảng xám kẽm lạnh (`#fafafa`, `#304c70`); `warm-editorial-tokens.css` chỉ phủ `.exam-entry`, `.bank-route`, `.grading-route`, 3 modal; `workspace-atelier.css` định nghĩa `--ws-*` ở `:root`. Kèm raw hex rời: `library.css` (`148`), `stage3Review.css` (`95`, `0` token `--ws-`/`--color-`), `entry-extended.css` (`95`), `stage3Preview.css` (`86`, `0` token), `SessionExportPage.jsx` (`21` Tailwind hex), `SettingsPage.jsx` (`26`), `HelpPage.jsx` (`17`), `StatisticsPage.jsx` (`16`). | Đổi sắc độ/viền phải sửa tay nhiều file; `S05–S08` tách rời với `S00–S04`. |
| **Lạm phát thẻ & bo góc** | Riêng `workspace-atelier.css` có `22` giá trị `border-radius`; mỗi màn lại tạo họ thẻ riêng (`.bank-paper-*`, `.grading-ticket`, `.library-folio`, `.s03-paper-sheet`, `.s04-folio-sheet`, `.stage3-paper-card`, `.s07-paper-sheet`), nhiều nơi bọc thêm `bg-white` (`dashboard` `6`, `settings` `5`, `statistics` `3`, `bank` `1`, `help` `1`). | Cảm giác "hộp chồng hộp", mỗi màn một dáng thẻ khác nhau. |
| **11 class Atelier bị bỏ trống** | Có tới `11` selector `.ws-*` định nghĩa trong `workspace-atelier.css` nhưng `0` chỗ dùng trong JSX thực tế: `.ws-arch-window`, `.ws-arch-top`, `.ws-pedestal-arch`, `.ws-hero-monolith`, `.ws-dossier-row`, `.ws-ledger-row`, `.ws-omr-ticket`, `.ws-filter-capsule`, `.ws-search-console`, `.ws-search-input`, `.ws-pill-btn--cobalt`. | Nỗ lực tạo bộ Atelier không đi vào thanh lọc, tìm kiếm, hàng danh sách và nút chức năng. |
| **Primary CTA tranh vai** | `10` định nghĩa nút chính viết rời nhau; `SettingsPage`, `StatisticsPage`, `Stage2ConfigPage` dùng nút chính **Walnut** (`#3d291a`), còn `S02–S07`, `Bank`, `Grading`, `SessionExportPage` dùng **Cobalt** (`#304c9d`). | Người dùng sang màn khác không nhận ra ngay nút hành động chính. |

**Quy chuẩn tham chiếu:** [UI_COHESION_RUBRIC.md](../review/UI_COHESION_RUBRIC.md), [WORKFLOW.md §6.1–§6.2](../review/WORKFLOW.md#61-kiểm-tra-tầng-hiển-thị-frontend-layer--stacking-context), [vector-migration README](vector-migration/README.md), và phản hồi khảo sát `context/design/notes/SURVEY-UI-FEEDBACK-20261214.md`.

---

## 2. Lớp 1 — Unified Token Foundation (`atelier-tokens.css`)

Hợp nhất nguồn chân lý token về một file `frontend/src/styles/atelier-tokens.css` khai báo tại `:root` (import đầu tiên trước mọi stylesheet khác), giữ **lớp alias tương thích ngược** cho `--color-*`, `--ws-*`, và biến `--canvas` / `--surface` / `--highlight` để các đợt migration không làm gãy màn chưa chạm tới.

### 2.1. Bảng Surface 5 bậc (Material 3 Tonal Hierarchy)

| Token chuẩn | Giá trị | Vai trò & Quy tắc sử dụng |
|---|---|---|
| `--atelier-canvas` | `#f7f3e8` | Nền bàn kem ấm mặc định của toàn app (Level 0). Modifier `--sunlit` được giữ nhẹ từ chung gốc `#f7f3e8`, không tách sang màu lạnh. |
| `--atelier-canvas-band` | `#efe8d9` | Dải phân khu chức năng (`Linen Band`) chứa thanh tìm kiếm, bộ lọc, tóm tắt bước, và nền khối `Inset` phẳng. |
| `--atelier-paper` | `#fbf7ee` | Mặt giấy chuẩn (`AtelierSheet`, `AtelierRow`) cho nội dung đọc, câu hỏi, form chính. |
| `--atelier-paper-raised` | `#fffdf8` | Mặt giấy nổi bật hoặc thẻ đang được chọn, modal dialog, popover. |
| `--atelier-walnut-band` | `#3d291a` (gradient tới `#2a1c12`) | Dải nhấn tối (`Walnut Band`) chỉ dùng cho `ApplicationShell` header, đầu trang hồ sơ/trợ giúp, hoặc CTA banner đóng khung dứt khoát. |

### 2.2. Bảng chữ, tương tác & semantic (4 bậc chữ + 1 hệ màu hành động)

| Nhóm | Token chuẩn | Giá trị | Vai trò bắt buộc |
|---|---|---|---|
| **Chữ** | `--atelier-ink-strong` | `#1d1813` | Tiêu đề lớn, đề bài, đáp án chính |
| | `--atelier-ink` | `#251d16` | Văn bản đọc, nhãn điều khiển, nội dung câu |
| | `--atelier-ink-muted` | `#5b5145` | Metadata, gợi ý dưới hàng, placeholder |
| | `--atelier-ink-emphasis` | `#8c5828` | Nhãn chặng/eyebrow, nhấn số liệu ấm trên nền sáng |
| **Hành động** | `--atelier-action-primary` | `#304c9d` | **Duy nhất cho Primary CTA** trên toàn ứng dụng (Cobalt) |
| | `--atelier-action-primary-hover` | `#263f86` | Trạng thái hover của Primary CTA + Focus ring (`2px solid #304c9d`) |
| | `--atelier-structural` | `#3d291a` | Chỉ dùng cho **Structural / Active chrome** (viền pill đang chọn, dải header/nền tối, nút phụ cấp cấu trúc `--structural`), không thay thế Primary CTA |
| | `--atelier-selection-accent` | `#a66b32` | Thanh nhấn cạnh trái, trạng thái chọn trung tính (Caramel), tiến trình |
| | `--atelier-gold-on-dark` | `#e6ad5c` | **Chỉ dùng trên nền tối** (`#3d291a` / `#2a1c12`), tuyệt đối không làm chữ nhỏ trên giấy trắng/kem |
| **Semantic** | `--atelier-success` / `-bg` / `-border` | `#255c3b` / `#eaf5ed` / `#b7d8c1` | Đã duyệt, đáp án đúng (luôn đi kèm nhãn chữ/icon) |
| | `--atelier-warning` / `-bg` / `-border` | `#8c5828` / `#fbf3e4` / `rgba(140, 88, 40, 0.36)` | Cần rà lại, bản dự phòng gốc, cảnh báo nhẹ |
| | `--atelier-danger` / `-bg` / `-border` | `#af493a` / `#f8e5e0` / `rgba(175, 73, 58, 0.32)` | Lỗi, xóa, từ chối |

### 2.3. Viền, bóng & Đúng 4 bậc bo góc cố định

- **Viền & Bóng:**
  - `--atelier-seam`: `rgba(140, 88, 40, 0.22)` (ngăn vùng, viền tờ giấy nghỉ)
  - `--atelier-seam-strong`: `rgba(140, 88, 40, 0.38)` (viền input, đường ranh band, trạng thái hover)
  - `--atelier-shadow-sm`: `0 2px 6px rgba(42, 28, 18, 0.06)`
  - `--atelier-shadow-paper`: `0 2px 6px rgba(42, 28, 18, 0.04), 0 12px 26px rgba(42, 28, 18, 0.06)`
  - `--atelier-shadow-overlay`: `0 20px 48px rgba(42, 28, 18, 0.18)`
- **4 bậc bo góc (cấm thêm giá trị trung gian mới):**
  1. `--atelier-radius-control`: **`12px`** (input, textarea, khối `Inset`, nút điều hướng câu)
  2. `--atelier-radius-sheet`: **`18px`** (`AtelierSheet`, `AtelierRow`, toast, thẻ đáp án)
  3. `--atelier-radius-stage`: **`24px`** (modal dialog, gương S06, dải band bo vòm, bảng tóm tắt lớn)
  4. `--atelier-radius-pill`: **`999px`** (nút `AtelierButton`, chip/status pill, `AtelierSearchConsole`, slider tab)

### 2.4. Typography & Thang tầng (`z-index`)

- **Typography:** `'Plus Jakarta Sans', 'Segoe UI', system-ui, sans-serif`; số liệu/câu dùng `font-variant-numeric: tabular-nums`. Trên toàn bộ màn hình chức năng (`S05–S08`, `Bank`, `Grading`, `Statistics`, `Settings`), giữ **chữ thẳng 100%** (không italic trang trí), phân cấp bằng cỡ chữ và màu. **Cấm thêm bất kỳ dấu chấm giữa `·` (`U+00B7`) nào**; ngăn thông tin bằng `gap`, khoảng trắng và độ đậm nhạt.
- **Thang chữ 8 bậc gợi ý:** `12px` (micro/chip) / `13px` (meta/caption) / `14px` (control/body phụ) / `15px–16px` (nội dung đề & đọc chính) / `18px` (tiêu đề thẻ) / `22px` (tiêu đề vùng) / `28px` (tiêu đề trang workspace) / `36px–40px+` (display S00/Landing).
- **Thang `z-index` (khớp `WORKFLOW.md` §6.1):** Nền/Artwork (`0–10`) < Nội dung & Dropdown cục bộ (`10–30`) < Sticky Header (`40`) < Toast (`90`, `top >= 88px`) < Modal/Dialog (`100`) < Native `<dialog>` top layer. Tuyệt đối không đặt `transform` / `will-change` / `isolation` cố định lên container bọc `<Outlet />` ở trạng thái nghỉ.

---

## 3. Lớp 2 — 4 Surface Primitives Chuẩn (thay thế 15+ họ thẻ rời)

Mọi bề mặt chứa nội dung chỉ được dựng từ **4 primitive** dưới đây (CSS class `.atelier-*` kèm wrapper component nhẹ khi cần):

| Primitive | Class chuẩn & Modifier | Thay thế cho các họ cũ | Quy tắc Containment & Sử dụng |
|---|---|---|---|
| **1. AtelierCanvas** | `.atelier-canvas`, `.atelier-canvas--sunlit` | `.ws-canvas`, `.bank-route`, `.grading-route`, `.stage3-review-workspace`, `.stage3-preview-workspace` | Phủ trọn viewport vùng nội dung. **Đặt trực tiếp** tiêu đề trang, stepper, mô tả ngắn, và nút phụ lên mặt bàn kem mà không đóng khung thẻ trắng bọc quanh. |
| **2. AtelierBand** | `.atelier-band--linen`, `.atelier-band--walnut`, `.atelier-band--seam` | `.ws-band-linen`, `.ws-band-walnut`, `.ws-arch-band-linen`, `.ws-filter-capsule`, `.ws-dossier-bar` | Dải phân khu trải rộng hết vùng nội dung, ngăn bằng đường `1px solid var(--atelier-seam)`. Dùng làm bệ đỡ cho **thanh tìm kiếm, bộ lọc, dải KPI/chặng, hoặc action bar cuối bước**. Tùy chọn `.atelier-crop-marks` chỉ đặt ở đầu vùng tổng quan/chương lớn. |
| **3. AtelierSheet** | `.atelier-sheet`, `--raised`, `--mirror`, `--accent-left` | `.ws-paper-sheet`, `.bank-paper-sheet`, `.bank-paper-raised`, `.grading-paper-sheet`, `.grading-paper-raised`, `.s03-paper-sheet`, `.s04-folio-sheet`, `.stage3-paper-card`, `.s07-paper-sheet` | Mặt giấy chính (`radius 18px`, nền `--atelier-paper`, bóng `--atelier-shadow-paper`). **Cấm lồng `AtelierSheet` bên trong một `AtelierSheet` khác.** Biến thể `--mirror` giữ lớp vỏ gương bạc ấm riêng của S06. |
| **4. AtelierRow & AtelierInset** | `.atelier-row` (có thanh nhấn trái `3px`) và `.atelier-inset` (`--warning`, `--success`, `--danger`, `--neutral`) | `.ws-dossier-row`, `.ws-ledger-row`, `.ws-omr-ticket`, `.bank-ledger-row`, `.grading-ticket`, `.library-folio`, `.s07-solution-box`, `.stage3-dialog-callout` | **`.atelier-row`:** hàng danh sách trong S02, Bank, Grading, Statistics có hover nhích nhẹ (`2–3px`) khi là item bấm được; tắt nhích nếu chỉ là hàng đọc. **`.atelier-inset`:** hộp phẳng **không đổ bóng** (`radius 12px`, nền `--atelier-canvas-band` hoặc semantic tint) đặt **bên trong** `AtelierSheet` cho lời giải, ghi chú `ORIGINAL_CLONE`, hộp thông tin rỗng. |

---

## 4. Lớp 3 — Unified Control & Action Primitives

### 4.1. `AtelierButton` (`.atelier-btn` — thay thế 10 nút rời)

Hợp nhất `.entry-cta`, `.ws-pill-btn*`, `.bank-btn-*`, `.grading-btn-*`, `.source-cta-cobalt`, `.atelier-btn-cobalt`, `.library-primary`, `.s05-review-button`, `.s07-primary-pill`, `.stage3-dialog-primary`, và các nút inline ở `SessionExportPage.jsx`.

| Biến thể | Màu nền / viền / chữ | Vai trò bắt buộc |
|---|---|---|
| `.atelier-btn--primary` | Nền `#304c9d`, chữ `#fbf7ee`, bóng 2 lớp chuẩn S00 (hover `#263f86`, nhấc `-1px`, icon `ArrowRight` trượt `+4px`) | **Hành động chính tiếp bước / hoàn tất của vùng.** Tối đa `1` nút khả dụng mỗi vùng tác vụ. |
| `.atelier-btn--secondary` | Nền `#fbf7ee`, viền `--atelier-seam-strong`, chữ `#251d16` (hover `#efe8d9`) | Hành động phụ cùng cấp (Hủy, Đổi nguồn, Tải mẫu, Chỉnh sửa, Xuất tệp phụ). |
| `.atelier-btn--structural` | Nền `#3d291a`, chữ `#fbf7ee` (hover `#2a1c12`) | Tác vụ cấu trúc cấp tài liệu/phiên phụ (ví dụ `Xuất tài liệu` trong `Bank` khi nút chính khác đang giữ vai trò mở đề) để không cạnh tranh với Cobalt. |
| `.atelier-btn--ghost` | Nền trong suốt, chữ `#5b5145` (hover nền `#efe8d9`, chữ `#251d16`) | Đóng, Quay lại, Xem chi tiết phụ, Link hành động nhẹ. |
| `.atelier-btn--danger` | Nền `#af493a` (hoặc viền/tint đỏ cho bản phụ), chữ `#fffdf8` | Xóa đề, Hủy tác vụ nguy hiểm (luôn đi kèm xác nhận). |
| `.atelier-btn--on-dark` | Nền `#fbf7ee`, chữ `#1d1813` | Chỉ dùng khi đặt nút nổi bật trên nền `.atelier-band--walnut`. |

**Yêu cầu 6 trạng thái cho mọi `.atelier-btn`:**
1. `min-height: 44px` (`48px` cho Hero S00 / Finale CTA), `border-radius: 999px`, `font-weight: 600`, sentence case.
2. **Default / Hover / Active** (`scale(0.985)` trừ khi `disabled`) / **Focus-visible** (`outline: 2px solid #304c9d; outline-offset: 4px–5px`) / **Loading** (giữ nguyên độ rộng tương đối, disable click, spinner nhỏ trong nút cho mutation ghi DB) / **Disabled** (`opacity: 0.48`, `cursor: not-allowed`, tắt nhấc/trượt icon).
3. Tôn trọng `@media (prefers-reduced-motion: reduce)`: tắt `transition` và `transform`.

### 4.2. `AtelierInput`, `AtelierSearchConsole` & `AtelierChip`

- **`.atelier-input`:** hợp nhất `.ws-input`, `.bank-input`, `.grading-input`, `.create-modal-input` (`min-height: 44px`, `radius 12px`, nền `#fbf7ee`, viền `--atelier-seam-strong`, `:focus` viền Cobalt + halo `rgba(48, 76, 157, 0.14)`).
- **`.atelier-search-console`:** kích hoạt lại thiết kế thanh tìm kiếm pill `999px` (`.ws-search-console` + `.ws-search-input`) làm chuẩn chung cho **S02 Dashboard**, **Ngân hàng đề (`Bank`)**, và **Chấm bài (`Grading`)**, đặt trực tiếp trên `AtelierBand --linen` thay vì đóng trong một thẻ vuông rời.
- **`.atelier-chip`:** pill `999px` (`12px`, `font-weight: 600`) với 5 tone (`neutral`, `primary`, `success`, `warning`, `danger`), dùng khoảng trắng/`gap` tách mục, không dùng `U+00B7`.

---

## 5. Lớp 4 — 4 Mẫu tích hợp trực tiếp Element Atelier vào Nền & Chức năng

Mục tiêu cốt lõi là **xóa cảm giác "dán element đẹp lên một form bình thường"**:

### Pattern 1: Điều khiển mọc ra từ Dải nền (`Control-on-Band`), không đóng hộp phụ
- Các khối tìm kiếm, lọc trạng thái, chọn mã đề, thanh chuyển chặng, và thanh hành động chốt bước ngồi **trực tiếp trên `AtelierBand --linen`** (ngăn cách vùng đọc bằng `1px solid var(--atelier-seam)`), bỏ lớp thẻ nổi thứ hai bao quanh chúng.
- Ví dụ áp dụng trực tiếp: dải filter của `BankPage` và `GradingIndexPage`, thanh chọn chặng trong `StatisticsPage`, dải `Source` ↔ `Variant` bar và footer action của `Stage3ReviewPage` / `Stage3PreviewPage`.

### Pattern 2: Tín hiệu trạng thái gắn trực tiếp vào hình thái Tờ giấy (`State-in-Paper`)
- Dùng trực tiếp vật liệu Atelier để truyền đạt trạng thái nghiệp vụ mà không cần thêm nhiều pill/banner:
  - Thanh nhấn `3px` cạnh trái của `AtelierSheet` / `AtelierRow` đổi màu theo trạng thái (`--atelier-success` = đã duyệt/đáp án đúng, `--atelier-warning` = đang dùng bản gốc dự phòng hoặc chờ rà, `--atelier-selection-accent` = đang mở xem).
  - Số thứ tự lớn (`--atelier-ink-emphasis`, `tabular-nums`), `S07ApprovalSeal` và `ws-medallion` gắn vào điểm chuyển trạng thái thật (`Đã khóa bộ đề`, `Hoàn tất bước`), không đặt làm biểu tượng minh họa vô nghĩa.

### Pattern 3: Phân tách rạch ròi Interactive vs. Ambient Elements
- **Interactive Atelier Elements** (bấm được, có focus ring, phản hồi ngay): xấp giấy chọn số mã đề (`ws-paper-fan` ở Settings / `S04FolioDesk`), thẻ gương S06, dấu mộc duyệt S07, 4 thẻ chặng lọc ở `StatisticsVisuals`.
- **Ambient Atelier Elements** (nền bối cảnh): giá hồ sơ S02 (`lbs-binder-slot`), bàn tải đề S03 (`S03UploadDesk`). Bắt buộc đặt `pointer-events: none; cursor: default`, không hover nhấc lên giả bấm được, và ẩn khi tỷ lệ thu phóng `< 0.35` trên viewport hẹp (`1280×720` / `1366×768`).

### Pattern 4: Bảng xử lý dứt điểm 11 class `.ws-*` đang chết (`0` usage)

FE Developer xử lý toàn bộ 11 class không dùng trong `workspace-atelier.css` theo đúng bảng sau để chấm dứt CSS rác:

| Nhóm xử lý | Class hiện hành (`0` chỗ dùng) | Hành động bắt buộc |
|---|---|---|
| **Hợp nhất thành Primitive sống (6)** | `.ws-dossier-row`, `.ws-ledger-row`, `.ws-omr-ticket` | Gộp thành **`.atelier-row`** (dùng cho Bank, Grading, Statistics ledger, Dashboard row). |
| | `.ws-search-console`, `.ws-search-input` | Chuẩn hóa thành **`.atelier-search-console` / `.atelier-search-input`** (dùng cho S02, Bank, Grading). |
| | `.ws-pill-btn--cobalt` | Đưa vào **`.atelier-btn--primary`** (thay cho cả 10 class nút Cobalt tự chế). |
| **Xóa bỏ hoàn toàn (5)** | `.ws-arch-window`, `.ws-arch-top`, `.ws-pedestal-arch`, `.ws-hero-monolith`, `.ws-filter-capsule` | Xóa khỏi CSS và giữ comment chuyển hướng sang `AtelierBand` / `AtelierSheet` (tránh cám dỗ dùng lại các hình vòm trang trí không gắn tác vụ). |

---

## 6. Lộ trình triển khai 3 Wave (từng bước, không đập đi làm lại)

| Wave | Phạm vi | Việc cụ thể của FE Developer | Tiêu chí xong Wave |
|---|---|---|---|
| **Wave 1: Nền móng Token & Primitives** | `frontend/src/styles/atelier-tokens.css` (mới), `atelier-primitives.css` (mới), `index.css`, `warm-editorial-tokens.css`, `workspace-atelier.css` | Gom 3 nguồn token + giữ alias tương thích ngược; khai báo 4 Surface Primitives + `AtelierButton` + `AtelierInput` + `AtelierSearchConsole` + `AtelierChip`; dọn `5` dead class và hợp nhất `6` class theo Pattern 4. | Không vỡ bất kỳ màn cũ nào; `lint` + `test` + `build` xanh `100%`. |
| **Wave 2: Hợp nhất Secondary Workspace** | `Bank`, `Grading`, `S08 Export`, `Settings`, `Statistics`, `Help` | Thay toàn bộ `21` inline Tailwind hex ở `SessionExportPage.jsx` và raw hex ở `Settings`/`Statistics`/`Help` bằng primitive & token; chuyển Primary CTA của `SettingsPage` và `StatisticsPage` từ Walnut sang Cobalt (`.atelier-btn--primary`); chuyển `bank.css` và `grading.css` kế thừa `.atelier-sheet` / `.atelier-row` / `.atelier-search-console`. | VCI đạt `>= 90%` cho toàn bộ 6 màn phụ; xóa được phần CSS trùng lặp giữa `bank.css` và `grading.css`. |
| **Wave 3: Đồng bộ Core Flow** | `S02 Dashboard`, `S03 Source`, `S04 Config`, `S05 Progress`, `S06 Review`, `S07 Preview & Finalize` | Trỏ token cục bộ ở `library.css`, `source.css`, `config.css`, `stage3Review.css`, `stage3Preview.css` về `atelier-tokens.css` (loại bỏ `300+` raw hex lặp); đưa thanh thao tác/lọc lên `AtelierBand --linen`; loại bỏ hộp `bg-white` lồng nhau; chuyển Primary CTA ở `Stage2ConfigPage` sang Cobalt; **giữ nguyên hoàn toàn** geometry phẳng + motion `4.4s` của S06 và layout `S05` Mirroring. | Toàn bộ luồng `S00 → S08` đạt `VCI >= 90%`, `0` box-in-box, `0` nút Primary lệch màu. |

---

## 7. Ràng buộc Test Contract bất biến (FE Developer phải bảo toàn)

Khi migrate JSX/CSS ở Wave 1–3, **tuyệt đối không phá vỡ** các assertion test đang khóa hành vi nghiệp vụ và selector hiện có:

1. [SourceQuestionEditor.test.js](../../frontend/src/features/stage1-ingestion/SourceQuestionEditor.test.js): giữ đúng **5 `<textarea>`**, **4 `<input type="radio">`**, **`0` `.math-renderer`**, và **không thêm nút có nhãn `'Xem trước'`** bên trong component editor.
2. [AppEntry.test.js](../../frontend/src/AppEntry.test.js): giữ nhãn nút `'Vào Thư viện đề'` / `'Thư viện đề'` trên S00/Login và giữ logic khôi phục vị trí cuộn khi chuyển qua lại `login ↔ hero`.
3. [Stage3Review.test.js](../../frontend/src/features/stage3-review/Stage3Review.test.js): ở slot `ORIGINAL_CLONE`, **không render** `[data-review-regenerate]` hoặc `[data-review-card-regenerate]` và **không dùng chuỗi `'Chỉ đọc'`** (giữ thông báo `Đang dùng bản dự phòng từ đề gốc`).
4. [StatisticsPage.test.js](../../frontend/src/features/statistics/StatisticsPage.test.js): giữ đúng số lượng thẻ `<dt>` ban đầu khi `selectedPhase === 'all'` và giữ `<dt>` nằm liền kề trước `<dd>` (mọi chú giải `hint` phụ phải đặt **sau thẻ `</dd>`**).
5. [AppHelp.test.js](../../frontend/src/AppHelp.test.js): `section[aria-labelledby="bat-dau"]` giữ đúng **4 thẻ `<h3>`** bắt đầu bằng `'Bước 1'`..`'Bước 4'`.
6. **Chuỗi có dấu `·` đã khóa trong test cũ** ([BankPage.test.js](../../frontend/src/features/bank/BankPage.test.js), [GradingPage.test.js](../../frontend/src/features/grading/GradingPage.test.js), [ExtFinalizePage.test.js](../../frontend/src/features/stage3-preview/ExtFinalizePage.test.js)): không tùy tiện đổi các chuỗi mà unit test đang assert trừ khi test đó nằm trong scope cập nhật có chủ đích; **cấm tuyệt đối** thêm mới `U+00B7` ở mọi chuỗi mới.
7. **Tương thích `domHarness.js`:** tránh viết test mới dùng bộ chọn tổ hợp khoảng trắng (descendant combinator như `footer a`); ưu tiên `data-testid`, `getByRole`, hoặc `.querySelector(...).querySelectorAll(...)`.

---

## 8. Tiêu chí kiểm & nghiệm thu sau mỗi Wave

Sau mỗi Wave, FE Developer chạy đủ 4 cổng kiểm tra (chạy **tuần tự**, không chạy song song `vite build` và `node --test` trên Windows để tránh OOM):

1. **Kiểm tĩnh diff & token:**
   - `git diff --check` đạt `0` lỗi whitespace; `0` file `backend/` bị chạm.
   - Đếm raw hex mới thêm trong diff = `0`; đếm `U+00B7` mới thêm = `0`; mọi class `.atelier-btn--primary` trong cùng vùng chỉ bật tối đa 1 nút khả dụng.
2. **Suite kiểm tra tự động trong `frontend/`:**
   - `npm.cmd run lint` (`eslint . --max-warnings 0` đạt `0` lỗi/cảnh báo).
   - `npm.cmd test -- --test-concurrency=2` (toàn bộ suite PASS `0` fail, `0` skip).
   - `npm.cmd run build` (`vite build` thành công).
3. **Kiểm trực quan trên trình duyệt Desktop (`1440×915`, `1366×768`, `1280×720`):**
   - Chụp ảnh từng màn trong scope Wave ở trạng thái nghỉ, hover, focus bàn phím, loading skeleton và trạng thái rỗng/lỗi.
   - Kiểm đủ §6.1 Layer/Portal: mở `>= 1` modal/dialog, `1` toast (`top >= 88px`), `1` dropdown khi trang đã cuộn.
4. **Chấm VCI Rubric của Reviewer:**
   - Đối chiếu 12 tiêu chí tại [UI_COHESION_RUBRIC.md](../review/UI_COHESION_RUBRIC.md); Wave chỉ được coi là đạt khi **`VCI >= 90%` và `0` blocker `P0`**.
