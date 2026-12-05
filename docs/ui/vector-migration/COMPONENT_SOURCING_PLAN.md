# Plan quy trình tìm kiếm, thẩm định và ghép component vector cho `frontend/`

- **Ngày:** 05/12/2026 | **Trạng thái:** proposed — plan quy trình tìm kiếm & ghép component, chưa triển khai code
- **Baseline:** nhánh `feat/frontend-vector-migration`, PR `#147` (head `0919130`, base `dev`), refs Issue `#146`
- **Phạm vi pilot:** **S00 — Giới thiệu** và **S01 — Đăng nhập** (chạm ranh giới handoff `S01→S02`; mở rộng `S02–S06` chỉ thực hiện sau khi chốt pilot)

## 1. Hợp đồng đọc cho Multi-Agent (Protocol & Boundaries)

Tài liệu này được thiết kế để nhiều agent (Designer AI, Reviewer AI, FE Developer AI) đọc trực tiếp trên nhánh `feat/frontend-vector-migration` mà không cần ngữ cảnh hội thoại cũ hay truy cập thư mục local-only.

### 1.1 Điểm vào bắt buộc theo vai trò

- **Điểm vào tổng & quyết định hiện hành:** [README vector-migration](README.md)
- **Mapping vùng code & câu hỏi kỹ thuật:** [TECHNICAL_REVIEW.md](TECHNICAL_REVIEW.md)
- **Danh mục thư viện, nguồn & license:** [LIBRARIES.md](LIBRARIES.md)
- **Hướng dẫn & giới hạn cho reviewer:** [agents/htbaax/README.md](../../../agents/htbaax/README.md)
- **Template ghi finding:** [M4/M5 review templates](../../review/TEMPLATES.md#m4) và [WORKFLOW.md](../../review/WORKFLOW.md)
- **Quy tắc chung repo:** [AGENTS.md](../../../AGENTS.md) và [CONTRIBUTING.md](../../../CONTRIBUTING.md)

### 1.2 Thang trạng thái & Quy ước mã định danh

Mỗi agent khi tạo output phải gắn đúng **1 trạng thái** và **mã định danh ổn định** xuyên suốt các vòng:

| Thuật ngữ trạng thái | Ý nghĩa bắt buộc | Không được suy diễn thành |
|---|---|---|
| `proposed` | Ý tưởng, tiêu chí hoặc hướng cấu trúc đang đề xuất | Đã được người dùng hoặc hai bên chốt |
| `shortlisted` | Candidate đã lập phiếu đầy đủ và qua vòng lọc sơ bộ | Đã đạt review kỹ thuật hoặc đã tích hợp |
| `prototyped` | Đã dựng thử trong nhánh/adapter tách biệt để đo hình thức và motion | Đã kiểm browser đủ hoặc đã nghiệm thu |
| `verified` | Đã có bằng chứng kiểm thực tế (`lint`, `test`, `build`, browser + viewport) | GitHub Approve hoặc quyền merge |
| `accepted` | Hai chủ thể (`philip-kkk` và `htbaax` hoặc user) xác nhận chốt | Tự động mở rộng sang S02–S06 |

- **Mã candidate component:** `VM-C01`, `VM-C02`, ... (mỗi slot/ứng viên một ID duy nhất).
- **Mã finding review kỹ thuật:** `VM-F01`, `VM-F02`, ... theo mẫu M4/M5 tại [TEMPLATES.md](../../review/TEMPLATES.md#m4).

### 1.3 Ranh giới cứng (Hard Boundaries)

- **Không** sửa logic API, auth, redirect, khôi phục phiên, readiness hoặc approval gates (giữ hành vi `PR #144`).
- **Không** sửa `backend/`, phạm vi Toán Đại số không cần hình vẽ, hoặc tự ý redesign `S02–S06` trong pilot S00–S01.
- **Không** chạy `npm install` để thêm thư viện mới khi chưa qua Khâu 3 (thẩm định kỹ thuật + license) và chưa được chốt ở Khâu 4.
- **Không** phụ thuộc vào đường dẫn ổ đĩa local hoặc prototype `ui-walkthrough_v2` (đã bị ignore trong Git); nếu cần đối chiếu pixel/nhịp, phải yêu cầu snapshot/pack có version.
- **Không** dùng bộ màu vàng–zinc (`#FAFAFA` / `#304C70` / `#F5CE58`) hoặc font body Inter trong tài liệu lịch sử [agents/philip_kkk/DESIGN.md](../../../agents/philip_kkk/DESIGN.md) làm theme mới.

---

## 2. Hiện trạng `frontend/` & Bản đồ Slot S00–S01

### 2.1 Stack thực tế đang chạy trong `frontend/`

Đối chiếu từ [frontend/package.json](../../../frontend/package.json):

| Hạng mục | Version / Thực tế | Ghi chú tương thích cho agent |
|---|---|---|
| Framework UI | `react` `^18.3.1`, `react-dom` `^18.3.1` | Dùng **React JSX thuần**, không dùng TypeScript (`.tsx`/`.ts`) |
| Build tool | `vite` `^5.4.2`, `@vitejs/plugin-react` `^4.3.1` | Hỗ trợ CSS module/import CSS chuẩn và SVG component/static asset |
| Styling | `tailwindcss` `^3.4.11`, `postcss`, `autoprefixer` + CSS thuần theo route | S00/S01 đang dùng stylesheet riêng [entry.css](../../../frontend/src/styles/entry.css) và [login.css](../../../frontend/src/styles/login.css) |
| Animation runtime | `gsap` `3.15.1`, `@gsap/react` `2.1.2` + Web Animations API (WAAPI) | **Không** có `framer-motion`; giữ GSAP + CSS/WAAPI làm chuẩn |
| Icons | `lucide-react` `^0.441.0` | Bộ icon mặc định đang dùng xuyên suốt S00/S01 và các màn |
| Routing & State | `react-router-dom` `^6.26.2`, `zustand` `^4.5.5` | `PublicEntryShell` quản lý `Outlet` context và intent chuyển màn |
| Kiểm thử | `node --test`, `eslint` (`--max-warnings 0`) | Có unit test cho geometry, placement, timing, arrival |

### 2.2 Bản đồ Slot hiện tại của S00–S01 (và ranh giới S01→S02)

| Slot | File nguồn hiện tại | Cơ chế hiện có | Quyết định migration |
|---|---|---|---|
| **Logo dùng chung** | [BrandLogo.jsx](../../../frontend/src/components/BrandLogo.jsx), [entryAssets.js](../../../frontend/src/features/entry/entryAssets.js), `/brand-logo.png`, `logo-exam-mirror.png` | Ảnh raster cắt box `594×128` hoặc PNG riêng trong entry | **Thay** bằng SVG vector thật, dùng chung cho entry và product shell |
| **Cụm giấy minh họa S00/S01** | [entryAssets.js](../../../frontend/src/features/entry/entryAssets.js) (`frame-0000.webp`, `s00-paper-spiral.png`), [PublicEntryShell.jsx](../../../frontend/src/features/entry/PublicEntryShell.jsx) (`paperRef`), [entryPaperPlacement.js](../../../frontend/src/features/entry/entryPaperPlacement.js), [entryPaperGeometry.js](../../../frontend/src/features/entry/entryPaperGeometry.js) | `<img>` định vị tuyệt đối bằng `mountEntryPaper`, animate bằng WAAPI `780ms` giữa S00 và S01 | **Thay** ảnh raster bằng **SVG đa lớp** hoặc **Canvas2D redraw theo DPR** (có SVG tĩnh fallback), giữ nguyên `paperRef` & geometry |
| **Nội dung Hero & Typography** | [S00Hero.jsx](../../../frontend/src/features/entry/S00Hero.jsx), [EntryStory.jsx](../../../frontend/src/features/entry/EntryStory.jsx) | DOM thật (`h1[data-entry-story]`, `Plus Jakarta Sans`, `Newsreader` italic chỉ ở `<em>` hero) | **Giữ** DOM thật; tinh chỉnh spacing/token nếu cần, giữ nguyên ngữ nghĩa |
| **Nút CTA & Cầu nối chuyển cảnh** | [S00Hero.jsx](../../../frontend/src/features/entry/S00Hero.jsx), [LoginView.jsx](../../../frontend/src/features/auth/LoginView.jsx), [EntryCtaBridge.jsx](../../../frontend/src/features/entry/EntryCtaBridge.jsx), [entryPaperTiming.js](../../../frontend/src/features/entry/entryPaperTiming.js) | Button/Link `[data-entry-cta]`, cầu nối bay `520ms` (`entryCtaKeyframes`) | **Giữ** hợp đồng DOM & `finishCtaBridge()`; có thể nâng cấp micro-hover bằng CSS |
| **Bề mặt form đăng nhập S01** | [LoginView.jsx](../../../frontend/src/features/auth/LoginView.jsx), [GoogleMark.jsx](../../../frontend/src/features/auth/GoogleMark.jsx), [login.css](../../../frontend/src/styles/login.css) | `.login-card-stack` gồm `.login-card-sheet--back`, `--front`, `.login-card` + các state `checking`, `submitting`, `profile_pending`, `reauth_required`, `error`, `signOutError` | **Giữ** 100% DOM, state auth & accessibility; chỉ **Sửa** lớp trang trí/vật liệu bề mặt bằng CSS/DOM |
| **Ranh giới handoff S01→S02** | [PublicEntryShell.jsx](../../../frontend/src/features/entry/PublicEntryShell.jsx) (`prepareLibraryArrival`), [LibraryPaperLayer.jsx](../../../frontend/src/features/paper-motion/LibraryPaperLayer.jsx) | Đọc `visibleEntryRect(paperRef.current, host)` làm tọa độ xuất phát sang S02 | **Giữ nguyên hợp đồng**; mọi artwork thay thế ở `paperRef` phải trả `getBoundingClientRect()` chính xác |

---

## 3. Quy trình 6 khâu & Chuẩn bị ở mỗi khâu

Mỗi agent chỉ được bước vào khâu kế tiếp khi **Gate chuyển khâu** trước đó đã có đầu ra bằng chứng rõ ràng.

```text
Khâu 0 (Brief & Token) ──▶ Khâu 1 (Audit Slot FE) ──▶ Khâu 2 (Sourcing VM-Cxx)
                                                               │
Khâu 5 (Adapter + QA) ◀── Khâu 4 (Layout & Chốt) ◀── Khâu 3 (Review Kỹ thuật & Motion)
```

### Khâu 0 — Khóa Baseline & Design Brief (`I-146-01`)

- **Mục tiêu:** Chốt bộ thông số thị giác làm chuẩn đối chiếu trước khi đi tìm bất kỳ component nào.
- **Owner chính:** Designer (`philip-kkk` / Designer AI).
- **Cần chuẩn bị (Inputs):**
  1. Bảng màu Paper Atelier đối chiếu từ [config.css](../../../frontend/src/styles/config.css), [entry.css](../../../frontend/src/styles/entry.css) và quyết định hiện hành:
     - Canvas kem ấm `#f7f3e8`, mặt giấy ngà `#fbf7ee`, mực chính `#1d1813`, chữ phụ `#48443b`, muted `#6f685b`
     - Nhấn Cobalt `#304c9d` / hover `#263f86`, nhấn ấm nâu/ochre `#8c5828` / `#9a5b13`, bạc ấm cho phần gương
  2. Quy chuẩn typography: `Plus Jakarta Sans` cho UI/controls; `Newsreader` italic chỉ giữ tại `<em>` hero S00/S01; tuyệt đối không dùng `U+00B7` làm separator và không thêm chữ nghiêng vào màn đọc/duyệt đề.
  3. 3 độ phân giải desktop chuẩn cần soi: `1440×915` (chuẩn), `1366×650` (thấp dọc), `1920×1080` (rộng).
  4. Danh sách đủ các state thật của `LoginView`: `idle`, `checking/restoring`, `submitting`, `isSigningOut`, `profile_pending`, `reauth_required`, `profileState.error`, `signOutError`, `Help`.
  5. Node/version Figma [Exam Mirror](https://www.figma.com/design/nHswO8ZzqeHIOOucNBY3OO/) thực sự được mở (nếu dùng Figma làm reference).
- **Hành động cụ thể:** Viết brief ngắn gọn cho từng slot S00/S01 nêu rõ phần nào giữ nguyên cảm giác vật liệu, phần nào được phép đơn giản hóa `2.5D` có cấu trúc thay vì bám pixel ảnh render.
- **Đầu ra bắt buộc:** Brief `I-146-01` (vật liệu, token, pose đầu/cuối S00–S01, screenshot baseline).
- **Gate chuyển khâu:** Không còn dùng màu vàng–zinc hoặc font Inter của preview cũ trong brief.

### Khâu 1 — Audit Slot & Hợp đồng DOM/Motion trên `frontend/`

- **Mục tiêu:** Đảm bảo agent tìm component hiểu đúng ràng buộc code thực tế trước khi tìm mẫu bên ngoài.
- **Owner chính:** FE Developer / Reviewer (`htbaax` / FE AI).
- **Cần chuẩn bị (Inputs):**
  1. Ghi chính xác git `HEAD`, tên nhánh và trạng thái working tree trong `project/isomorphic-exam-synthesizer`.
  2. Kiểm tra đầy đủ import/consumer của `BrandLogo`, `entryAssets`, `PublicEntryShell`, `entryPaperPlacement`, `entryPaperGeometry`, `entryPaperTiming`, `EntryCtaBridge`, `LoginView`.
- **Hành động cụ thể:**
  1. Truy vết tất cả nơi dùng `logo-exam-mirror.png`, `/brand-logo.png`, `frame-0000.webp`, `s00-paper-spiral.png`.
  2. Lập bảng ranh giới DOM selector & ref không được phép phá vỡ:
     - `paperRef` truyền cho `mountEntryPaper` và `visibleEntryRect`
     - `[data-entry-story]`, `[data-login-paper-anchor]`, `[data-entry-cta]`
     - `useOutletContext()` (`prepareNavigation`, `finishCtaBridge`, `beginOAuth`, `cancelOAuth`, `prepareLibraryArrival`)
- **Đầu ra bắt buộc:** Bảng `Giữ / Sửa / Thay` cho S00/S01 và danh sách contract DOM/ref bất biến.
- **Gate chuyển khâu:** Xác nhận 100% consumer của 2 asset raster entry và `BrandLogo` đã được liệt kê.

### Khâu 2 — Tìm kiếm & Sàng lọc Candidate theo Kho (`VM-C01...`)

- **Mục tiêu:** Tìm được tối thiểu 1–2 ứng viên hợp lý cho mỗi slot cần thay/nâng cấp theo đúng thứ tự ưu tiên kho (Mục 5).
- **Owner chính:** Designer + FE Developer.
- **Cần chuẩn bị (Inputs):** Brief từ Khâu 0 + Bảng contract từ Khâu 1 + Danh sách kho & điều kiện license tại [LIBRARIES.md](LIBRARIES.md).
- **Hành động cụ thể:**
  1. Duyệt theo từng slot:
     - **Slot Logo (`BrandLogo`):** ưu tiên xuất SVG vector thuần từ file thiết kế gốc (Tầng 1).
     - **Slot Cụm giấy S00/S01 (`EntryPaperArtwork`):** ưu tiên SVG đa lớp tự dựng kết hợp GSAP (Tầng 1); nếu cần hiệu ứng phản xạ/vân ánh sáng nhẹ trên bề mặt giấy/gương, tham khảo có chọn lọc snippet CSS/SVG từ Tầng 2.
     - **Slot Bề mặt Card/CTA (`LoginView`, `S00Hero`):** ưu tiên CSS thuần theo token Paper Atelier (Tầng 1); chỉ lấy micro-interaction (vd: spotlight/glare nhẹ) từ Tầng 2 nếu không làm mờ chữ hay cản thao tác.
  2. Với mỗi ứng viên tìm được, điền đầy đủ **Phiếu Candidate `VM-Cxx`** (mẫu ở Mục 8) — tuyệt đối không chỉ gửi link demo hoặc ảnh chụp.
- **Đầu ra bắt buộc:** Danh sách `VM-C01...` ở trạng thái `shortlisted`, mỗi phiếu có đủ renderer, source/revision, license, dependencies, tác động DOM/animation.
- **Gate chuyển khâu:** Không có ứng viên nào dùng bitmap nhúng SVG, auto-trace thô, thư viện UI cồng kềnh hoặc license xung đột (như copy code `GPL-3.0`).

### Khâu 3 — Thẩm định Kỹ thuật, Animation & Vòng đời (`I-146-02`)

- **Mục tiêu:** Lọc rủi ro vỡ layout, mờ nét khi zoom, rò rỉ animation hoặc đứt gãy handoff trước khi đưa lên bố cục.
- **Owner chính:** Reviewer Kỹ thuật (`htbaax` + AI theo [TECHNICAL_REVIEW.md](TECHNICAL_REVIEW.md)).
- **Cần chuẩn bị (Inputs):** Toàn bộ phiếu `VM-Cxx` từ Khâu 2 + source upstream thực tế của ứng viên (không review qua video/ảnh quảng cáo).
- **Hành động cụ thể:**
  1. Kiểm từng ứng viên theo 6 tiêu chí:
     - **Renderer & Độ nét:** SVG có `viewBox`/layer tách riêng không? Nếu dùng Canvas2D thì có công thức redraw theo `devicePixelRatio` và `ResizeObserver` không? Có SVG fallback khi mất context không?
     - **Tách quyền animation:** Có tranh chấp `transform`/`opacity` với `mountEntryPaper` (`780ms` Hermite) trên `paperRef` không?
     - **Vòng đời:** Có xử lý `prefers-reduced-motion: reduce`, `visibilitychange` (`document.hidden`), cancel khi chuyển route nhanh, cleanup khi unmount không?
     - **Dependency & Bundle:** Có phát sinh package ngoài `gsap@3.15.1`, `@gsap/react@2.1.2`, `lucide-react@0.441.0` không? Nếu có, phải chứng minh vì sao bộ nền không làm được.
     - **A11y & Text:** Text/công thức/button giữ DOM thật chứ không nhét vào SVG/Canvas gây mất screen reader hoặc copy-paste.
  2. Ghi finding `VM-F01...` theo chuẩn M4/M5 cho mọi rủi ro hoặc input còn thiếu.
- **Đầu ra bắt buộc:** Báo cáo review `I-146-02` với kết luận cho từng `VM-Cxx` (`đạt điều kiện pilot` / `cần chỉnh adapter` / `loại`).
- **Gate chuyển khâu:** Không còn blocker Mức P0/P1 chưa có phương án xử lý ở Khâu 4–5.

### Khâu 4 — Đặt vào Bố cục S00/S01 & Chốt Phương án (`I-146-03`)

- **Mục tiêu:** Kiểm chứng trực quan trong **cả hai bố cục S00 và S01** (kèm baseline) để chốt đúng 1 phương án triển khai.
- **Owner chính:** Designer (`philip-kkk`) + Reviewer (`htbaax`) cùng xác nhận trên Issue `#146` / PR `#147`.
- **Cần chuẩn bị (Inputs):** Candidate đã qua Khâu 3 + ảnh/layout so sánh cùng viewport (`1440×915`, `1366×650`, `1920×1080`).
- **Hành động cụ thể:**
  1. Đặt candidate cạnh baseline ở cả S00 và S01, chú thích rõ giữ/sửa/thay từng element.
  2. So sánh các state tương tác của S01 (hover/focus nút Google, thông báo lỗi dài, nút đăng xuất phụ) đảm bảo artwork không che hoặc làm rối chữ.
  3. Xử lý tradeoff (ví dụ SVG đa lớp vs Canvas2D cho bề mặt giấy–gương) và ghi rõ quyết định cuối cùng + danh sách file được phép chạm ở bước code.
- **Đầu ra bắt buộc:** Spec chốt `I-146-03` được cả hai phía xác nhận (`accepted`).
- **Gate chuyển khâu:** User / `philip-kkk` + `htbaax` chốt phương án cuối; chính thức cấp quyền triển khai code pilot.

### Khâu 5 — Ghép mới (Pilot Adapter Integration) & Kiểm chứng QA

- **Mục tiêu:** Tích hợp an toàn vào `frontend/` theo Adapter Pattern mà không làm gãy flow auth hay motion chuyển trang sẵn có.
- **Owner chính:** FE Developer (chỉ bắt đầu khi được giao triển khai sau Khâu 4).
- **Cần chuẩn bị (Inputs):** Spec `I-146-03` đã chốt + bản source đã chuyển sang JSX/CSS thuần và ghi attribution.
- **Hành động cụ thể:** Thực hiện tuần tự 5 bước ghép ở Mục 7 và chạy bộ kiểm chứng ở Mục 6.4 & 7.3.
- **Đầu ra bắt buộc:** Code pilot + test unit/browser trên 3 viewport desktop, zoom `100%/200%/400%`, DPR `1/2/3`, `reduced-motion`, log Network sạch raster trang trí.
- **Gate chuyển khâu:** Toàn bộ `npm.cmd run lint`, `npm.cmd test`, `npm.cmd run build` và checklist browser đạt PASS trước khi mở review PR.

---

## 4. Tiêu chí thay thế (Replacement Criteria — Pass/Fail)

Một component hoặc snippet bên ngoài **chỉ được chọn (`shortlisted` → `accepted`)** khi **PASS cả 5 nhóm tiêu chí** dưới đây:

| Nhóm tiêu chí | Điều kiện ĐẠT (PASS) | Điều kiện LOẠI NGAY (FAIL) |
|---|---|---|
| **1. Thẩm mỹ & Paper Atelier** | Bám palette kem `#f7f3e8`, giấy `#fbf7ee`, mực `#1d1813`, nâu `#8c5828`/`#9a5b13`, cobalt `#304c9d`, bạc ấm; dùng `Plus Jakarta Sans` hỗ trợ đầy đủ dấu tiếng Việt; giữ tinh thần giấy–gương có cấu trúc `2.5D` | Mang màu trắng–zinc/vàng `#F5CE58` hoặc font Inter của preview03 lịch sử; có chữ nghiêng ngoài `<em>` hero S00/S01; dùng ký tự `U+00B7`; lạm dụng neon/glassmorphism che nội dung |
| **2. Renderer & Độ nét Vector** | SVG có `viewBox`, `<path>`/`<linearGradient>` sạch và animatable qua DOM; hoặc DOM/CSS cho bề mặt card; hoặc Canvas2D có vẽ lại theo kích thước và `devicePixelRatio`; giữ nét tại zoom `200%`/`400%` và DPR `1/2/3` | Nhúng ảnh bitmap/PNG/WebP hoặc `data:image/...` vào bên trong SVG; dùng tool auto-trace bitmap phức tạp tạo hàng nghìn node rác; Canvas stretch buffer cố định gây mờ khi zoom/resize |
| **3. Stack & Dependencies** | Viết hoặc chuyển gọn về **React 18 JSX + CSS/Tailwind 3**; dùng đúng bộ nền `gsap@3.15.1`, `@gsap/react@2.1.2`, `lucide-react@0.441.0`; kích thước gọn, cây DOM/SVG dễ đọc | Yêu cầu `framer-motion`, TypeScript bắt buộc không bóc tách được, hoặc đòi cài cả UI library/design system mới; trộn bộ icon khác với Lucide khi chưa thống nhất |
| **4. License & Nguồn gốc** | Nguồn có revision/commit cụ thể; MIT/ISC lưu đủ notice; nếu lấy từ React Bits (`MIT + Commons Clause`) phải pin đúng revision và ghi file attribution; nếu học ý tưởng từ nguồn `GPL-3.0` phải tự viết lại hoàn toàn sạch sẽ | Không rõ tác giả/license; copy trực tiếp mã nguồn `GPL-3.0` (như Pokémon Cards CSS) vào repo; lấy nguyên template trả phí chưa mua quyền sử dụng |
| **5. Hành vi, A11y & Nghiệp vụ** | Chữ, công thức (nếu có) và mọi control giữ DOM thật; giữ nguyên luồng Google OAuth, `role="alert"`/`status"`, `aria-live`, focus/keyboard, nút `Trợ giúp`; đồ họa trang trí có `aria-hidden="true"` | Vẽ chữ/button quan trọng bằng Canvas/SVG khiến mất focus hoặc screen reader; tự khóa/mở gate navigation dựa vào animation kết thúc thay vì auth/readiness thật |

---

## 5. Bản đồ Kho tìm kiếm (Tiered Component Sourcing Matrix)

Các agent phải tìm theo đúng **thứ tự Tầng 1 → Tầng 2 → Tầng 3**, không nhảy thẳng đi cài thư viện bên ngoài khi bộ nền đã giải quyết tốt.

| Tầng | Kho / Nguồn | Vai trò cho phép | Ràng buộc bắt buộc & Cách lấy |
|---|---|---|---|
| **Tầng 1 (Mặc định)** | **Tự dựng với bộ nền có sẵn**: SVG inline/component + CSS/DOM + `gsap@3.15.1` + `@gsap/react@2.1.2` + `lucide-react@0.441.0` + Canvas2D thuần | **Ưu tiên số 1** cho logo (`BrandLogo`), cụm giấy–gương S00/S01, các đường nếp gấp/đổ bóng đặc thù Paper Atelier | Không phát sinh dependency; kiểm soát 100% geometry, token màu và `paperRef` |
| **Tầng 2A (Copy-paste có kiểm duyệt)** | [React Bits](https://github.com/DavidHDev/react-bits) (biến thể **JS-CSS** hoặc **JS-TW**, ví dụ [SpotlightCard](https://github.com/DavidHDev/react-bits/tree/main/src/content/Components/SpotlightCard)) | Tham khảo/lấy lẻ micro-effect ánh sáng, hover nghiêng nhẹ hoặc glare cho card/bề mặt nếu Designer cần hiệu ứng xúc giác | **Cấm** `npm install react-bits`; chỉ lấy biến thể JS-CSS/GSAP (bỏ variant Framer Motion nếu có); **license `MIT + Commons Clause`** nên bắt buộc pin commit hash và lưu notice |
| **Tầng 2B (SVG phụ trợ)** | [Hero Patterns](https://heropatterns.com/) / [Haikei](https://haikei.app/) | Chỉ dùng cho SVG pattern giấy rất nhạt hoặc hình khối phụ trợ nền nếu cần | Kiểm tra file SVG xuất ra thuần `<path>`, không rác hoặc bitmap; map màu sang token `#f7f3e8`/`#dbcdb6` |
| **Tầng 2C (Icon)** | `lucide-react@0.441.0` (đã cài) / [Heroicons](https://github.com/tailwindlabs/heroicons) (MIT, chưa cài) | Giữ `lucide-react` làm bộ icon chính | Không tự ý cài/trộn Heroicons với Lucide trong một màn nếu chưa có quyết định đổi đồng bộ |
| **Tầng 3 (Chỉ học kỹ thuật & ý tưởng — CẤM copy code)** | • [Pokémon Cards CSS](https://github.com/simeydotme/pokemon-cards-css) (`GPL-3.0`)<br>• [Glisse](https://github.com/0kzh/glisse)<br>• [Inspora](https://www.inspora.design/websites), [Oversight](https://www.madebyoversight.com/), [Devault](https://devault.design/), [Design Spells](https://designspells.com/), [Mobbin](https://mobbin.com/), [Scrolltide](https://www.scrolltide.co/faq), [Contra](https://contra.com/) | • Học công thức CSS gradient/glare/holographic (`Pokémon Cards CSS`) rồi **viết lại sạch** bằng CSS Paper Atelier<br>• Học phản xạ quang học (`Glisse`), bố cục/typography (`Inspora`, `Oversight`), nhịp tương tác (`Design Spells`), states form (`Mobbin`) | **Tuyệt đối không** copy nguyên runtime, không coi template Framer/Webflow hay PNG reference là component React sẵn chạy; kiểm tra quyền/license nếu dùng bất kỳ mẫu có phí nào từ `Scrolltide`/`Contra` |

### 5.1 Quy tắc phân vai Renderer 3 tầng (SVG / Canvas 2D / DOM + CSS 3D)

Tham khảo kiến trúc tách renderer từ [25c11-ct-team08-public-speaking-assistant](https://github.com/cbaolee/25c11-ct-team08-public-speaking-assistant) (`hero_mic.js`, `charts.js`, `screens/landing.js`, `base.css`, `screens.css`), pipeline phân công rõ công nghệ theo đúng sở trường để tránh ép SVG 2D gánh hình khối cong phức tạp:

| Công nghệ | Áp dụng cho phần nào | Nguyên tắc triển khai bắt buộc |
|---|---|---|
| **SVG thuần** | Logo phẳng (`BrandLogoSvg`), icon (`lucide-react`), tick nét mảnh (`stroke-dashoffset`), biểu đồ phẳng (`charts`) | Giữ `<svg viewBox>`, dùng token màu CSS, kèm `aria-label` / `<title>` (hoặc bảng phụ cho chart). **Không** ép SVG 2D vẽ cánh quạt nhiều lá xếp chồng kèm chữ uốn cong phối cảnh. |
| **Canvas 2D** | Cụm giấy–gương 2.5D có độ cong & chữ uốn theo bề mặt (`EntryPaperArtwork` S00/S01, vòng lặp S05) | Hệ tọa độ logic cố định (`960×540`), nhân `devicePixelRatio` tối đa `3` qua `ctx.setTransform(w / 960, 0, 0, h / 540, 0, 0)` khi resize/zoom; đặt **1 hướng nguồn sáng cố định** để bóng/rim nhất quán; dùng **offscreen sheet slicing** cho chữ phép toán uốn theo đường cong; dừng vòng lặp khi `document.hidden` hoặc khuất viewport (`IntersectionObserver`), chỉ vẽ **1 frame tĩnh** khi `prefers-reduced-motion: reduce`, kèm `<EntryPaperSvg />` fallback. |
| **DOM + CSS 3D + CSS Variables** | Cụm thẻ giấy phẳng xếp lớp (`.login-card-stack` S01, thẻ phẳng S06) và bề mặt controls | Dựng lớp giấy bằng DOM/CSS thay vì ảnh; JS chỉ tính giá trị motion và đẩy xuống biến CSS (`--tilt`, `--glint-x`), luôn kèm `@media (prefers-reduced-motion: reduce)` ngay dưới khối CSS animation. |

---

## 6. Đảm bảo Animation khi lấy Component mới

### 6.1 Vì sao component tìm được bên ngoài KHÔNG tự đảm bảo animation?

Trong `frontend/` hiện tại, cụm giấy S00/S01 không đứng yên một chỗ mà nằm trong một đường ống chuyển cảnh liên tục (`S00 ↔ S01 → S02`). Nếu gắn trực tiếp một component mẫu từ bên ngoài vào, animation gần như chắc chắn gặp ít nhất 1 trong 5 lỗi sau:

1. **Xung đột Engine:** Nhiều component trên web dùng `framer-motion` hoặc `@react-spring/web`, trong khi repo dùng `gsap@3.15.1` + `@gsap/react@2.1.2` + WAAPI (`element.animate`).
2. **Đụng độ chủ sở hữu `transform`/`opacity`:** [entryPaperPlacement.js](../../../frontend/src/features/entry/entryPaperPlacement.js) gọi `image.animate(entryPaperKeyframes(...))` trực tiếp lên `paperRef` trong `780ms`. Nếu component mới cũng tự gắn `transform` lên node gốc `paperRef` (vd: hiệu ứng tilt/float), hai animation sẽ ghi đè lẫn nhau gây giật khung hình hoặc lệch tọa độ.
3. **Đứt gãy handoff `S01 → S02`:** `PublicEntryShell.jsx` chụp `visibleEntryRect(paperRef.current, host)` ngay khi đăng nhập xong để chuyển sang `LibraryPaperLayer`. Nếu `paperRef` gắn nhầm vào phần tử không có kích thước hộp thật (vd: `<g>` trong SVG không đo đúng bounding box) hoặc bị `scale(0)` tạm thời, màn S02 sẽ bay sai vị trí.
4. **Thiếu vòng đời trình duyệt:** Component mẫu thường bỏ qua `prefers-reduced-motion: reduce`, không tạm dừng khi `document.hidden === true`, hoặc rò rỉ `requestAnimationFrame` / `ResizeObserver` khi điều hướng nhanh S00 → S01 → S00.
5. **Mờ hoặc nặng GPU khi phóng to:** Filter SVG nặng (`feGaussianBlur`, `feTurbulence` kích thước lớn) hoặc Canvas không vẽ lại theo `devicePixelRatio` sẽ lag hoặc vỡ nét ở zoom `200%`/`400%`.

### 6.2 Quy tắc 4 lớp để BẢO ĐẢM Animation chạy mượt

Mọi component có chuyển động khi đưa vào `frontend/` bắt buộc tuân thủ 4 quy tắc sau:

1. **Tách 2 tầng sở hữu (Two-Layer Ownership):**
   - **Tầng vỏ ngoài (`paperRef` — Shell Container):** Giữ nguyên kiểu `<div ref={paperRef} className="entry-paper" aria-hidden="true">`. Chỉ duy nhất [entryPaperPlacement.js](../../../frontend/src/features/entry/entryPaperPlacement.js) được quyền điều khiển `left`, `top`, `width`, `height` và `transform` chuyển cảnh `S00 ↔ S01` (`780ms` Hermite) trên node này.
   - **Tầng lõi bên trong (Inner Artwork Layers):** Component vector mới nằm bên trong vỏ bọc đó; mọi GSAP tween hay CSS hover/idle chỉ được tác động lên các **node con nội bộ** (như `<g data-layer="sheet-back">`, ánh sáng lướt, đường kẻ công thức).
2. **Chuẩn hóa duy nhất 1 Motion Runtime:**
   - Chuyển đổi trạng thái đơn giản (hover/focus/glare CSS): dùng CSS `transition` / custom properties (`--pointer-x`, `--pointer-y`).
   - Chuỗi timeline SVG đa lớp hoặc vẽ Canvas theo nhịp: dùng **GSAP `3.15.1`** thông qua hook **`useGSAP({ scope, dependencies })`** của `@gsap/react@2.1.2` để tự động revert/cleanup khi unmount.
3. **Hợp đồng Props Vòng đời Bắt buộc (Lifecycle Contract):**
   Component artwork mới phải nhận tối thiểu bộ props chuẩn:
   ```jsx
   // Ví dụ hợp đồng props tối thiểu cho artwork S00/S01
   <EntryPaperArtwork
     ref={paperRef}          // Gắn vào vỏ ngoài DOM để đo visibleEntryRect & mountEntryPaper
     mode={mode}             // 'hero' | 'login' | ...
     reducedMotion={reduced} // Nhận từ useEntryReducedMotion()
     paused={isTabHidden}    // Dừng loop/timeline khi document.hidden
     className="entry-paper"
   />
   ```
   - Khi `reducedMotion === true`: tắt mọi vòng lặp vô hạn/tilt/parallax, nhảy thẳng về pose tĩnh chuẩn của `mode`.
   - Khi `document.hidden === true`: pause GSAP timeline / RAF loop; resume đồng bộ thời gian khi tab quay lại.
   - Nếu là Canvas2D: lắng nghe `ResizeObserver` và `window.devicePixelRatio` thay đổi để vẽ lại buffer sắc nét, kèm `<svg>` fallback nếu `getContext('2d')` trả về `null`.
4. **Checklist 7 ca kiểm chứng Animation bắt buộc (PASS mới được nhận):**
   - [ ] Chuyển S00 → S01 bằng click CTA: cụm giấy bay đúng cung Hermite `780ms`, không giật, không nháy lại frame đầu.
   - [ ] Chuyển S01 → S00 ngược lại hoặc click liên tục khi motion chưa xong: cancel sạch timeline cũ, không double-callback.
   - [ ] Resize cửa sổ giữa lúc chuyển cảnh (1440×915 ↔ 1366×650): vị trí đích cập nhật theo [entryPaperGeometry.js](../../../frontend/src/features/entry/entryPaperGeometry.js), không kẹt tọa độ cũ.
   - [ ] Chuyển S01 → S02 sau đăng nhập: `visibleEntryRect(paperRef.current, host)` khớp hình học chuyển tiếp với `LibraryPaperLayer`.
   - [ ] Bật `prefers-reduced-motion: reduce`: chuyển tức thì, không còn chuyển động trang trí liên tục.
   - [ ] Ẩn tab (`visibilitychange`) giữa animation rồi quay lại: không nhảy cóc sai pha, không chạy ngầm RAF khi tab ẩn.
   - [ ] Kiểm tra DevTools Performance + Memory khi mở/thoát S00–S01 lặp lại 10 lần: không tăng listener/RAF bị rò.

---

## 7. Cách ghép mới vào `frontend/` (Safe Adapter Grafting Guide)

Khi Khâu 4 đã chốt phương án, FE Developer ghép component mới theo hướng **Adapter Pattern** và **cuốn chiếu từng slot**, tuyệt đối không xóa asset/logic cũ ngay ở bước đầu.

### 7.1 Cấu trúc thư mục đích đề xuất trong `frontend/src/`

```text
frontend/src/
├── components/
│   ├── BrandLogo.jsx                  # Giữ nguyên API (props: size, className), đổi ruột sang BrandLogoSvg
│   └── vector/
│       └── BrandLogoSvg.jsx           # Logo Exam Mirror SVG thuần (viewBox chuẩn 594×128)
└── features/entry/
    ├── artwork/
    │   ├── EntryPaperArtwork.jsx      # Adapter forwardRef(paperRef) bọc SVG/Canvas theo contract Mục 6.2
    │   ├── EntryPaperSvg.jsx          # SVG đa lớp sạch (cũng đóng vai trò fallback tĩnh cho Canvas)
    │   └── ATTRIBUTION.md             # (Chỉ tạo nếu có snippet vendored từ Tầng 2: ghi URL, commit, license)
    ├── entryAssets.js                 # Giữ tạm cho tới bước cắt raster; không export raster làm mặc định mới
    └── PublicEntryShell.jsx           # Thay <img ref={paperRef}> bằng <EntryPaperArtwork ref={paperRef} ... />
```

### 7.2 Quy trình ghép 5 bước an toàn (Zero-Regression)

1. **Bước 1 — Chuẩn hóa mã nguồn trước khi đưa vào `frontend/`:**
   - Bóc bỏ toàn bộ type annotations TS (nếu source mẫu là `.tsx`), chuyển thành `.jsx` hợp chuẩn ESLint của project (`eslint.config.js`).
   - Xóa `framer-motion` / thư viện ngoài; thay phần animation bằng `gsap`/`@gsap/react` hoặc CSS keyframes/transitions.
   - Map toàn bộ màu cứng trong SVG/CSS về CSS custom properties của Paper Atelier (`--entry-ink`, `--entry-paper`, `--entry-cobalt`, `--entry-ochre`, nền `#f7f3e8`, bạc ấm).
   - Nếu có code lấy từ kho ngoài (Tầng 2), ghi header comment ở đầu file và cập nhật `ATTRIBUTION.md` (tên component, URL gốc, commit/revision, license).
2. **Bước 2 — Bọc qua Adapter giữ nguyên DOM & Ref Contract:**
   - `EntryPaperArtwork` bắt buộc dùng `forwardRef` và đặt `ref` lên thẻ bao ngoài có `box-sizing`/`aspect-ratio: 16 / 9` khớp kích thước mà `mountEntryPaper` tính toán.
   - Bảo toàn 100% các selector neo của hệ thống: `data-entry-story`, `data-login-paper-anchor`, `data-entry-cta`.
   - Với `BrandLogo.jsx`, giữ nguyên props `{ size = 'md', className = '' }` và fallback chữ `"Exam Mirror"` để mọi màn khác gọi `<BrandLogo />` không bị vỡ.
3. **Bước 3 — Ghép cuốn chiếu từng slot (mỗi slot một đợt kiểm độc lập):**
   - **Đợt A (Logo):** Thay ruột `BrandLogo.jsx` và logo góc trái trên của `PublicEntryShell.jsx` bằng SVG vector → kiểm ngay độ nét tại zoom `400%` và mọi route dùng `BrandLogo`.
   - **Đợt B (Cụm giấy S00/S01):** Thay thẻ `<img ref={paperRef}>` trong `PublicEntryShell.jsx` bằng `<EntryPaperArtwork ref={paperRef} mode={mode} reducedMotion={reduced} />` → chạy đủ 7 ca animation ở Mục 6.2.
   - **Đợt C (Bề mặt Login & CTA):** Cập nhật lớp giấy chồng `.login-card-stack` / `.login-card-sheet` và `.entry-cta` trong [login.css](../../../frontend/src/styles/login.css) / [entry.css](../../../frontend/src/styles/entry.css) → không đụng JSX logic của [LoginView.jsx](../../../frontend/src/features/auth/LoginView.jsx) trừ khi thêm lớp trang trí `aria-hidden="true"`.
4. **Bước 4 — Cắt phụ thuộc raster & giữ fallback an toàn:**
   - Chỉ gỡ import `logo-exam-mirror.png`, `frame-0000.webp`, `s00-paper-spiral.png` tại S00/S01 **sau khi** Đợt A–C đều đạt QA.
   - Nếu các màn sau (`S02–S06` hoặc `paper-motion`) vẫn còn dùng asset trong `assets/exam-mirror/entry/`, **không xóa file ảnh vật lý trong đợt pilot S00–S01** để tránh làm gãy route chưa migrate.
5. **Bước 5 — Cổng kiểm chứng bắt buộc (Verification Gate):**
   - Chạy tại `project/isomorphic-exam-synthesizer/frontend`:
     - `npm.cmd run lint` (0 errors, 0 warnings vì có `--max-warnings 0`)
     - `npm.cmd test` (toàn bộ unit test hiện có của `entry`, `auth`, `paper-motion` phải PASS)
     - `npm.cmd run build` (build production sạch không lỗi)
   - Kiểm chứng trên browser thật (Chrome/Chromium):
     - Tab Network tại S00 và S01: không còn request tải ảnh raster trang trí (`frame-0000.webp`, `s00-paper-spiral.png`, `logo-exam-mirror.png`).
     - 3 viewport `1440×915`, `1366×650`, `1920×1080` + zoom `200%` và `400%`: không tràn dọc/ngang, không vỡ nét, nút CTA và link `Trợ giúp` luôn bấm được.
     - Các state `LoginView` (`idle`, `submitting`, `error`, `reauth_required`, `profile_pending`): hiển thị đầy đủ, đọc rõ chữ, focus ring rõ ràng.

---

## 8. Mẫu Phiếu Candidate chuẩn cho Multi-Agent (`VM-Cxx`)

Khi tìm được một ứng viên ở Khâu 2, mọi agent phải xuất phiếu theo đúng mẫu dưới đây để Reviewer AI thẩm định ở Khâu 3:

```markdown
### VM-Cxx — <Tên component / artwork>
- **Trạng thái:** proposed | shortlisted
- **Slot mục tiêu:** BrandLogo | EntryPaperArtwork (S00/S01) | LoginCardSurface (S01) | CTA
- **Kho nguồn & Revision:** <Tầng 1 / React Bits / Heroicons / ...> — <URL + commit hash hoặc ngày kiểm>
- **License & Notice bắt buộc:** <MIT / ISC / MIT+Commons Clause / Tự viết sạch từ ý tưởng GPL-3.0>
- **Renderer:** Inline SVG đa lớp | DOM + CSS | Canvas2D + SVG fallback
- **Dependencies phát sinh:** Không (chỉ dùng GSAP 3.15.1 / @gsap/react / Lucide) | Có: <tên package + lý do>
- **Kế hoạch tương thích Animation (Mục 6.2):**
  - Vỏ `paperRef` do `mountEntryPaper` giữ; motion mới chạy ở node con: <Có / Chi tiết>
  - Hỗ trợ `reducedMotion` & `document.hidden`: <Có / Cách làm>
- **Phần cần chuyển đổi khi ghép vào `frontend/`:** <vd: đổi TS→JSX, thay Framer Motion bằng GSAP, map màu token>
- **Rủi ro / Điểm cần `htbaax` review:** <liệt kê trung thực hoặc "Không">
```
