# S02 Library và motion S01→S02 — plan tích hợp frontend

Ngày **30/11/2026, UTC+7**. Trạng thái: **S02 và motion S01→S02 đã commit local;687tests/lint/build và native một phần đã kiểm, chưa nghiệm thu**. Kết quả implementation tại mục11, đóng gói Git tại mục12. Vai trò chính FE Developer, dùng góc nhìn Designer để giữ Paper Atelier. Nguồn giao việc: user yêu cầu lập plan, code rồi commit sau lượt S00/S01.

Đây là phụ lục của [M2 UI v2](UI_WALKTHROUGH_V2_INTEGRATION.md), chi tiết phần Dashboard của UI2-07 và phần S01→S02 của UI2-06. Checklist tại mục8 là nơi theo dõi các lát này theo quy ước file task/M2 của repo; không tạo tracker hoặc `tasks/plan.md`/`tasks/todo.md` cạnh tranh. Dùng skill `planning-and-task-breakdown`, [workflow v0.1 proposed + INPUT-20261109](../review/WORKFLOW.md) và [mẫu M2](../review/TEMPLATES.md#m2). Chưa có reviewer/ETA mới được giao.

## 1. Baseline và quyền của lượt này

- Repo: `project/isomorphic-exam-synthesizer`; nhánh `feat/integrate-ui-walkthrough-v2-stage1`; HEAD đã kiểm **`e1f2534`**. Product S00/S01 ở `383b941`, prototype full-bottom ở `b78773d`, docs/evidence ở `e1f2534`. Tracked tree/index sạch trước lập plan; giữ untracked `docs/tasks/evidence/s01-focused-latest.txt` và toàn bộ ignored local.
- Đã đọc workspace/repo AGENTS, context/FE role, mốc FE mới nhất và mốc commit30/11, RULES/DESIGN, CONTRIBUTING/WORKFLOW/M2; code nguồn product/prototype liệt kê ở mục10. Không fetch hoặc audit lại PR/remote trong lượt này; snapshot25branch/14PR trong M2 mẹ vẫn là lịch sử, không nhận đó là trạng thái remote hiện tại.
- [Evidence S01 cuối](evidence/ui-v2-s01-bottom-20261130/README.md):660product tests/lint/build,64prototype tests/build/verify142assets là kết quả candidate S01 đã có. **Không phải kết quả S02.** S01-EDGE-01/crop sẵn của dải giấy, native prototype/live Auth/zoom/reduced và Designer/user acceptance còn mở.
- Phạm vi lượt plan ban đầu: chỉ tài liệu/HANDOFF. User sau đó giao code frontend theo plan; kết quả/quyền implementation ở mục11. Vẫn không tạo agent/chat, gửi tin, commit/push/merge/PR hoặc thao tác cloud; prototype/PREVIEW và package giữ nguyên.

## 2. Kết quả cần đạt và ranh giới

**Đích:** `/dashboard` trở thành S02 Paper Atelier trên dữ liệu phiên thật; đăng nhập Google thành công và hồ sơ được xác minh mới đi vào Library. Motion33pose/1100ms chỉ là lớp trang trí, không điều khiển Auth, list/create/clone/open hoặc thời điểm người dùng được thao tác.

Giữ desktop-only, typography1:1, cột5/7, nền giấy ấm, hàng phiên dạng folio, Cobalt/ochre và artwork hiện hành. Tái dùng React/Vite/Router/Zustand/Lucide/CSS/WAAPI, không thêm Framer Motion hay dependency. Không dùng U+00B7; không thêm note kỹ thuật lên màn. Không scale toàn trang hoặc đổi style các màn ngoài phạm vi.

Trong scope implementation dự kiến:

- S02 header/menu/account thật, heading/CTA, search/filter/count/list/pagination, trạng thái loading/error/empty và create/clone modals hiện có cùng palette.
- Poster S02 canonical và placement theo controls/list thật; shared paper/logo qua `/`, `/login`, `/dashboard`.
- Motion S01→S02, intent qua lần đi Google, bounded decode, cleanup/fallback/history/focus; test và evidence sản phẩm được tracked.

Ngoài scope: S02→S03 bộ93pose/7s, redesign S03, Stage2–S08, Bank/reuse consumer EXT-04, PDF/parser/backend/schema/RLS, Google callback/provider/return-to mới, guest Library, demo account, tạo artwork hoặc phục dựng crop S01. Tạo/mở phiên từ S02 vẫn đi route sản phẩm hiện hành, dù màn đích còn UI cũ. Không ghép dev/nhánh Draft hoặc bật feature flag EXT chỉ vì thay view.

## 3. Delta từ prototype sang sản phẩm

| Vùng | Source walkthrough v2 | Frontend tại `e1f2534` và cách ghép đề xuất |
| --- | --- | --- |
| Đăng nhập | Timer650ms và link xem thử gọi `onLoginSuccess` | Giữ OAuth thật, callback `/login`, profile gate. Chỉ Auth verified mới cho redirect; không port timer/link guest |
| Shell | `AtelierStage`, screen state, persistent paper/logo | Mở rộng `PublicEntryShell` hiện có thành3mode hero/login/library, giữ Router/URL và một Auth owner |
| Account | Tên Minh Anh/avatar MA cố định | Dùng user/profile/metadata và `UserAvatar` hiện tại; giữ fallback, key theo account/sessionVersion và URL HTTPS |
| List | `LIBRARY_EXAMS`, duplicate local bằng Date.now | Giữ `DashboardRoute`/`DashboardPage`, `listSessions`, create/clone controller/service thật; chỉ thay presentation |
| Mở phiên | Mock `onOpenExam` đi S03 | Luôn `createSessionOpener`→GET detail mới→`sessionDestination`; không route từ badge/list status hoặc coi approved là trang S03 |
| Status | Chỉ draft/approved/exported | Giữ đủ10status hiện tại và fallback unknown; Tất cả chứa mọi status server trả, không ép generating/failed thành draft |
| Menu | Toggle thư viện trống, khôi phục mẫu, logout chuyển màn | Bỏ demo actions; menu thật gồm Library, tạo phiên, Thống kê, Cài đặt, Trợ giúp, local sign-out hiện có |
| Search/filter | Lọc toàn mảng fixture | API đã có exact `status`; client hiện chưa truyền. Chưa có `q/search` server. Áp phương án giới hạn rõ ở mục4 |
| Empty | Một thông điệp dùng cho mọi kết quả rỗng | Phân biệt chưa có phiên, bộ lọc rỗng và tìm tên không khớp trong trang; không khuyên nhập câu mẫu vì product chưa có đường đó trong Library |
| Tooling/motion | Framer, scripts/reviews ignored, PREVIEW nhúng ảnh | CSS/WAAPI/canvas và tests/manifest frontend tracked; runtime không import docs, PREVIEW hoặc file ignored |

## 4. Hợp đồng dữ liệu và hành vi S02

**List hiện có:** `GET /api/sessions?page=1&page_size=20`, backend lọc theo current user, sort `created_at DESC`, trả `items,total,page,page_size`. Backend `sessions.py::list_sessions` có tùy chọn query `status` exact. Đã đọc code local, chưa kiểm live endpoint trong lượt plan.

Đề xuất bổ sung tùy chọn `status` vào `frontend/src/services/sessions.js::listSessions`, giữ mặc định request cũ và validation/AbortSignal/API client. UI chỉ gửi `draft`, `approved`, `exported` cho3tab tương ứng; Tất cả bỏ param. Đây là phần frontend dùng contract đã có, không cần backend mới.

**Ý nghĩa tab:** “Đang chuẩn bị” ở lượt này là exact `draft`, giống source. Các bước blueprinted/configured/generating/partial_generated/generated/reviewed/failed vẫn hiện trong Tất cả với nhãn riêng. Không gọi3tab này là phân nhóm đầy đủ toàn workflow hoặc Bank. Khi ghép EXT-04 phải đối chiếu consumer/contract mới riêng; không tự đổi approved/exported thành Bank records.

**Search mặc định cho lát này:** tìm tên không phân biệt hoa/thường trên tối đa20items của **trang đang xem**, placeholder/accessible label “Tìm trong trang này…”. Không thêm search toàn thư viện giả, không tải tất cả các trang để ghép trong browser. Nếu cần search toàn thư viện sẽ cần owner cung cấp contract riêng; phần đó không chặn việc port S02 hiện tại.

| Tác vụ/state | Hành vi bắt buộc |
| --- | --- |
| Đổi tab | Hủy open đang pending; page về1, xóa search, abort list cũ. Result identity gồm accountKey + status + page + refreshKey; response cũ không ghi đè filter mới |
| Đổi trang | Hủy open, xóa search; giữ server total/last-page correction và pageSize20. Không ẩn pagination khi search không khớp trang hiện tại |
| Count | Không tìm: tổng của bộ lọc server, kèm trang hiện tại khi cần. Có tìm: “x / y phiên trên trang”, tổng server trình bày riêng; không lấy visible count làm tổng thư viện |
| Loading/error/retry | List thật, aria-busy/status/alert; lỗi403/429/network theo client hiện có. Retry chủ động, không tạo vòng retry hoặc biến lỗi thành empty |
| Empty toàn thư viện | Tất cả, total0, query rỗng: CTA tạo bộ đề. Không render nút khôi phục dữ liệu mẫu |
| Filter/search rỗng | Copy rõ “Chưa có bộ đề ở trạng thái này” hoặc “Không có kết quả trên trang này”; action bỏ lọc/xóa tìm. CTA tạo ở cột trái vẫn có, không biến search miss thành chưa có dữ liệu |
| Tạo mới | Mở `CreateSessionModal`, metadata thật; một submit→create→`stage1Path(newId)`. Không auto-create khi mount/F5, không đổi sang mock callback đi S03 |
| Tạo chưa rõ kết quả | Giữ controller/outcome-unknown, đường kiểm danh sách; không tự POST lại. Kiểm danh sách reset tab All/page1/search rồi refresh đúng account |
| Clone | Giữ `CloneSessionModal` + `cloneSessionForDashboard`; success đóng modal, reset All/page1/search/refresh/notice. Không thêm row giả hoặc tự mở bản sao |
| Mở phiên | GET detail mới; giữ pending duplicate guard, cancel, retry,403/404/unknown notice. Tên/action cùng callback này; không phát create/clone từ motion |
| Account/logout | Remount content theo `${user.id}:${sessionVersion}`, abort/ignore list/detail/clone/create cũ, reset search/filter/drawer/page. Logout vẫn SDK scope local và lỗi thật |

`DashboardRoute` tiếp tục giữ pagination/opener/account và modals. `DashboardPage` giữ list lifecycle như hiện tại; bổ sung filter/query qua props có identity rõ, không tạo store fetching thứ hai. `DashboardSessionCard` giữ status/action/ID. Không thay fields API thiếu bằng câu hỏi, số mã hoặc dữ liệu fixture.

## 5. Layout, shell và artwork tĩnh

### 5.1 Route ownership

Đề xuất cấu trúc trong `SessionRoutes`, không di chuyển Auth bootstrap/profile hook:

```text
PublicEntryShell (mở rộng hero/login/library, giữ tên để giảm churn)
  /                    LandingRoute
  /login               LoginPage
  ProtectedRoute       chỉ /dashboard trong nhóm shared này
    /dashboard         DashboardRoute
ProtectedRoute         nhóm protected khác giữ nguyên
  /statistics, /settings, Stage1/2/3, Preview, Export
/help                  vẫn ở AppRoutes, ngoài SessionRoutes/bootstrap
```

Shell giữ một main, một logo, ambient/font và lớp paper; `DashboardPage` chuyển main thành section/view để không lồng main. Shared shell tồn tại khi `/login`→`/dashboard`; list/controllers chỉ mount bên trong ProtectedRoute sau verified. Khi dashboard đang checking/profile_pending/reauth hoặc đổi account, shell không render dữ liệu/header account cũ hay artwork transition cũ. Direct `/dashboard` vẫn giữ URL lúc profile pending theo guard hiện có.

`SessionRoutes.isEntry`/wrapper cần nhận cả `/dashboard` để đo host còn thấy sau Auth banner. Help/protected destinations khác và wildcard không đổi hành vi. `DashboardRoute` bỏ header/logo/artwork cũ trong view thuộc scope; không sửa `BrandLogo` toàn app hoặc xóa `/library-artwork.webp` đang có chỉ từ lượt tích hợp này.

### 5.2 Bố cục đã chọn từ source

| Vùng | Đặc tả triển khai |
| --- | --- |
| Stage | Rộng viewport, content max1440px, typography1:1, visible host sau banner; desktop3viewport mục9. Không import tokens.css reset `:root/body` của prototype |
| Header | Hamburger trái clamp28..52px/top30px; logo S02 tại x96/y16,156×64 trong centered stage. Account thật ở phải; menu drawer rộng300px từ source, đủ navigation đang có |
| Content | Grid12track, trái5/phải7; padding ngang clamp28px/5vw/72px, top clamp92px/13.5vh/128px, gap clamp24px/3.5vw/48px, bottom clamp18px/3vh/32px |
| Trái | Heading32..42px, line1.12 và CTA cobalt pill48px; artwork phía dưới co theo heading/controls. CTA luôn tồn tại, không biến mất do search miss/loading |
| Phải | Search + tabs + count, vùng folio cuộn cục bộ, pagination giữ trong vùng phải và không nằm ngoài viewport. Tên18px, metadata13..14px, actions rõ/accessible name riêng từng phiên |
| Màu/font | Kế thừa Paper Atelier source: canvas#f7f3e8, paper#fbf7ee, ink#1d1813, secondary#48443b, muted#6f685b, cobalt#304c9d, ochre#aa6627. Scope `.exam-entry.entry-mode-library` + lớp `.atelier-library`, font Plus Jakarta Sans. Không kéo palette preview cũ trở lại |
| Dialog/menu | HTML thật, focus trap/Escape/restore opener, scroll lock trong scope khi cần. Giữ form/errors/pending/outcome-unknown; warm surfaces, controls cobalt, không biến card 3D thành hình raster chứa chữ |

Drawer khi đóng không có controls trong tab order. Modal tạo/clone luôn cao hơn drawer/artwork; đóng drawer trước mở modal. Tôn trọng Escape lúc request có điều kiện khóa sẵn; kiểm focus trả về trigger còn sống, nếu row đã bị refresh/xóa thì về heading/CTA phù hợp.

### 5.3 Poster và geometry

- S02 canonical: `s02-s03/ui-alpha-v004/frame-0000.webp`, RGBA1440×350,96.098byte; **chỉ một poster**, không import bộ93frame. SHA256 `9306c37ddeb9e3be163426338060e17e4cd3a41de6e8866a08c93978736beb6e` đã đọc tại lượt này.
- Tái dùng thuật toán `fitLibraryPaperRect`/`fitEntryLandingRect` trong sourcePaperLayout, port vào helper frontend độc lập, không import runtime từ docs. Đo columnLeft/columnWidth/listLeft và controlsBottom bằng layout offsets không transform. Stage width khác content max1440px; chuyển toạ độ về cùng host.
- Bề mặt giấy source đo `[110,60,652,294]`; giữ bleed trái tối đa24px, ít nhất16px trước list, khoảng24px sau controls và bottom14..24px theo source. Không fit bbox từng pose. Desktop thấp/banner/zoom: dùng **visible host height**, giảm scale; không đủ room thì ẩn artwork trang trí, không clamp scale dương ép overlap.
- Landing33frame dùng cùng layout với poster: old alpha `[0,16,960,507]` đăng ký mép trái và chân với fan mới. Hai silhouette khác nhau; giữ handoff cứng có đăng ký, không nhận morph khớp pixel hoặc crossfade các pose.
- Resize/copy/font/banner đổi kích thước: đo lại poster/landing cùng target, snap không replay. Không sửa geometry full-bottom của Login; từ rect thực đang thấy của S01 sang landing mới.

## 6. Motion và OAuth thật

### 6.1 Điều kiện phát

Google rời document nên không thể giữ một animation DOM chạy xuyên provider. Đề xuất phát **arrival S01→S02 sau khi quay lại và xác minh hồ sơ**, dùng Login đang mount và pose hiện tại làm điểm đi. Không quay chậm Auth hoặc giữ người dùng ở Login thêm1100ms. Đây là adaptation sản phẩm mới của plan; rule callback tĩnh ở plan S01 trước vẫn áp dụng cho callback không có lượt đăng nhập chủ động hợp lệ.

Để không mất input modality qua reload do OAuth, thêm một ticket trình bày nhỏ trong `sessionStorage` trước lời gọi OAuth thật: `{version:1, issuedAt, input:'pointer'|'keyboard'}`; TTL đề xuất10phút. Không lưu token, user/email/profile, ảnh, DOM, geometry hoặc cờ được quyền vào Library. Storage không dùng được/JSON sai/quá hạn/đồng hồ lùi thì static. Không sửa SDK OAuth state, hash/query callback hoặc `redirectTo`.

Ticket chỉ gợi ý visual: lỗi SDK/provider, hủy/đổi route khỏi Login trước verified, logout/reauth, F5 hoặc back_forward/BFCache thì xóa; double click không mint thêm. Khi quay lại `/login` qua navigation mới, có ticket fresh và Auth/profile verified, consume một lần **trước** redirect. Keyboard ticket luôn instant. Direct authenticated Login/root, refresh/POP hoặc callback thiếu ticket đều static. Không xác minh được loại navigation thì static; không suy SIGNED_IN/token refresh bất kỳ là intent của người dùng.

Login verified redirect cần một bridge nhỏ thay chỗ Navigate tức thì hiện có: vẫn render Login tới layout pass có snapshot paper/logo hợp lệ, chuẩn bị intent rồi navigate `/dashboard` **replace ngay**, không chờ decode/network/timer. Shell là nơi duy nhất sở hữu snapshot/epoch; không side effect storage/navigation trong render, không trùng effect ở StrictMode. Nếu không có snapshot ổn định, chọn poster. Ticket chỉ được mint trước OAuth; phép đo geometry lấy ở document hiện tại, không tái dùng rect trước khi đi Google.

| Đường đi | Hình thức |
| --- | --- |
| Pointer login chủ động→OAuth→verified→Dashboard, ticket/snapshot hợp lệ | Chạy33pose + placement1100ms sau commit route được guard cho phép |
| Keyboard Google, prefers-reduced-motion hoặc preference đổi giữa chừng | Poster S02 ngay; không decode pack33 cho nhánh instant |
| Direct/F5/POP Dashboard; verified root bypass; callback không ticket | Poster S02 ngay, không giả lập một lượt Login |
| Profile loading/error/retry, OAuth error/reauth | Ở state Auth thật; không mở Library/list. Motion không mở gate hoặc báo success |
| Hidden tab, late decode/effect, asset/canvas/WAAPI unavailable | Theo deadline hoặc static/fallback; không replay khi quay lại |
| Rời Dashboard→create/open/settings/help/logout/account đổi | Hủy epoch và giải phóng pack. Không tự phát S02→S03 hoặc reverse folding |

### 6.2 Timeline của một arrival hợp lệ

Một `startedAt=performance.now()` tại committed `/dashboard` được xác thực; không dùng timestamp click Google cho deadline. Cả playback, placement và reveal nối cùng epoch. Auth/list API chạy theo lifecycle của chúng, không chờ artwork.

| Mốc | Hành vi theo source |
| --- | --- |
| 0 | URL/protected Library mount, controls HTML thật; paper từ S01 rect, logo tới S02 bằng450ms. Login exit tối đa220ms chỉ visual/inert, không giữ form/Auth handlers |
| 0..1100ms | Canvas960×540,33WebP RGBA, frameIndex=min32,floor(elapsed×30/1000). Không đổi mapping source0000..0210 hoặc duration |
| Placement | Hermite stops `[0,0],[150,.05],[650,.7],[950,.97],[1100,1]`, transform outer wrapper; không per-frame recenter |
| 360/480ms | Heading/toolbar reveal500ms, ease `.22,1,.36,1` |
| 640ms | Rows đã có bắt đầu reveal500ms; stagger100ms giới hạn3hàng đầu. Visual tail tối đa1340ms, **không đổi clip1100ms**; dữ liệu về sau arrival hiện tĩnh |
| 1100ms/skip/error | Chốt endpoint và handoff poster S02 đã decode. Release toàn pack33; poster chậm có thể giữ canvas đã paint, không giữ33decodedimages |

UI cần hiển thị/dùng được trong lúc chạy. Focus hoặc pointer vào control đang reveal phải hoàn tất phần reveal tương ứng ngay, tránh control vô hình có tab stop; không disable CTA/search/pagination theo artwork. Không dựng shared interactive CTA Google→Tạo phiên qua provider; hai handler thuộc tác vụ khác nhau. Nếu giữ hình exit card thì chỉ bề mặt decorative, không duplicate text input/button, profile hoặc ARIA live region.

### 6.3 Loading, memory và fallback

- Pack `s01-s02/ui-alpha-v001`:33ảnh960×540,8.351.014byte; decoded estimate68.428.800byte/~65,3MiB. **Concurrency3 là số decode đồng thời, không phải giới hạn3ảnh resident**; tới33ảnh có thể resident cho playback. Các số này không phải peak memory/FPS đo thật.
- Product copy runtime cần thiết vào `frontend/src/assets/exam-mirror/library/` (poster/fallback/manifest) và `.../s01-s02/` (33frame/manifest). Thêm PNG fallback fan665.744byte; tổng packet mới33frame+poster+fallback9.112.856byte, chưa tính manifest, không gồm assets entry đã có. Không copy nguồn300frame hoặc93pose.
- Motion URLs/manifest ở module lazy; direct S00/S02 và instant path chỉ dùng ảnh tĩnh, không request/decode pack33. Chỉ preload có giới hạn khi có ticket pointer hợp lệ trên Login; callback phải tạo loader mới vì images trước provider không sống xuyên document. Không serialize ảnh/cache vào storage.
- Loader dispose queue, image refs, handlers/promises; account/route/epoch check trước mọi async callback. Paint phải clearRect trước draw để lỗ alpha không giữ pose cũ. Late decode nối frame ở thời gian hiện tại; quá1100ms dùng endpoint, không restart.
- Handoff: canonical poster ready thì thay canvas; nếu poster lỗi dùng fallback PNG. Nếu cả hai lỗi thì giữ final canvas nếu đã có, hoặc ẩn artwork; Library vẫn hoạt động. Không để một promise treo giữ canvas/queue vô hạn: đề xuất deadline tổng3s từ commit để chốt fallback/hide và cleanup mọi listener/timer. Không nhận PNG fallback khớp pixel canonical.
- Hidden-tab dừng paint; trở lại trước deadline nối elapsed, quá hạn chốt tĩnh. Resize đổi target không replay; media-query reduced bật giữa clip chốt poster và dispose. Cleanup idempotent khi StrictMode/unmount/account switch, không frame cũ flash vào Login/tài khoản mới.

## 7. File ownership và contract thay đổi dự kiến

| File/nhóm | Trách nhiệm |
| --- | --- |
| `frontend/src/App.jsx`, `features/entry/PublicEntryShell.jsx` | Mở nhóm shared sang Dashboard, giữ protected gates và một Auth owner/main/logo; không đổi các đích protected khác |
| `features/auth/LoginPage.jsx`, `features/entry/libraryArrivalIntent.js` mới | Ticket presentation + redirect bridge verified; không đổi callback/provider, authStore/useAuthProfile hoặc guard policy |
| `features/dashboard/DashboardRoute.jsx` | Header/menu actions thật, tab/page/query identity, notices và modals/accountKey hiện có |
| `features/dashboard/DashboardPage.jsx`, `DashboardSessionCard.jsx`, `styles/library.css` mới | Presentation5/7, state/list/scroll/rows/actions; đổi main→section; scope tokens, bỏ UI middle dots trong các view được port |
| `features/dashboard/CreateSessionModal.jsx`, `CloneSessionModal.jsx` | Restyle trong scope và focus fallback khi cần, giữ validation/controller/outcome-unknown |
| `services/sessions.js` | Optional exact status query; không thêm q/search, endpoint, mutation hoặc network retry |
| `features/paper-motion/` mới | Asset URL adapter lazy, geometry/placement, timing/playback/decode và React paper layer; tách mỗi helper có trách nhiệm và kiểm lifecycle |
| `src/assets/exam-mirror/{library,s01-s02}/` mới | Byte hiện hành + manifest/hash/provenance tracked, không phụ thuộc ignored scripts/reviews hoặc docs khi runtime/build |
| Tests/README/evidence/changelog/HANDOFF | Regression phù hợp, nguồn visual/head, kết quả thật và pending. Tên file mới dưới đây là dự kiến, chưa tồn tại |

`entryNavigation` hiện chỉ nhận PUSH `/`↔`/login`; không nới thành “mọi REPLACE đều animate”. Thêm loại intent verified-login riêng, đã consume và bound với accountKey/locationKey trong memory. Không persist user identity hoặc mở đường route khác từ ticket.

## 8. Task list triển khai theo lát

Các dòng dưới đây là breakdown khi lập plan; kết quả implementation và các giới hạn nghiệm thu cập nhật ở mục11, không suy một task code có nghĩa mọi native/live check đã đạt. Số file là dự kiến; đã tách header và dùng lại suites hiện có thay vì tạo test chỉ lặp style. Asset packet thêm theo allowlist, không tính là nhiều subsystem. Khi một lát vượt5sourcefile thì tách tiếp.

| ID / cỡ / phụ thuộc | File dự kiến (tối đa5sourcefile/lát) | Tiêu chí đạt | Kiểm |
| --- | --- | --- | --- |
| S02-01 / M / không | `AppEntry.test.js`, `DashboardRoutePagination.test.js`, `CreateSessionModal.test.js`, `CloneSessionModal.test.js`, test sessionDestination hiện có | [x] Ghim baseline và hành vi Auth trước sửa; [x] giữ create/clone/open/page và xử lý response cũ; [x] ghi riêng fixture/live, không tính660 tests cũ là run mới | Chạy suites liên quan trước sửa, lưu kết quả; đọc diff/owner |
| S02-02 / S /01 | `libraryAssets.js`, `library-assets.json`, `paperAssets.test.js` +2asset tĩnh | [x] Poster/fallback đúng byte/hash; [x] không import93pack/source300; [x] product tests/build không đọc folder ignored | Asset/hash test, build graph/static URL |
| S02-03 / M /01–02 | `App.jsx`, `PublicEntryShell.jsx`, `ProtectedRoute.jsx`, `AppEntry.test.js`, `DashboardPage.jsx` | [x] Shared shell sống qua Login→protected Dashboard và chỉ1main/logo; [x] pending/denied không lộ outlet/account; [x] S00/S01/Help/protecteddeep links giữ behavior | AppEntry/AppHelp/Auth suites; native directDashboard3viewport |
| S02-04 / M /03 | `DashboardRoute.jsx`, `DashboardPage.jsx`, `DashboardSessionCard.jsx`, `LibraryHeader.jsx`, `library.css` | [x] Folio5/7 + header/menu/account thật,10status; [x] loading/error/empty/pagination/longtitle đầy đủ; [x] không demo data/middle dots hoặc route từ badge | View/pagination/opener regression; native desktop và drawerkeyboard |
| S02-05 / M /04 | `sessions.js`, `sessions.test.js`, `DashboardRoute.jsx`, `DashboardPage.jsx`, `DashboardRoutePagination.test.js` | [x] Exact status server + reset All/page1 sau create/clone; [x] current-page search/counters/empty đúng nghĩa; [x] tab/page/account race bỏ response cũ và không kẹt pagination | Service params/defaultcontract, rapidtab/page/search/reset/lastpage tests |
| S02-06 / M /04–05 | `CreateSessionModal.jsx`, `CloneSessionModal.jsx`, `library.css`,2modaltests | [x] Modal cùng palette và giữ one-submit/outcome-unknown; [x] drawer đóng trước modal; [ ] Tab/Escape/restore focus khi row còn/mất đều đúng | Existingmodal/controller tests + native pending/error/uncertainfocus |
| S02-07 / M /03 | `libraryArrivalIntent.js`, test intent mới, `LoginPage.jsx`, `PublicEntryShell.jsx`, `AppEntry.test.js` | [x] Ticket có TTL/input/consume/fallback; [x] chỉ redirect khi verified, không trì hoãn navigation; [x] StrictMode/F5/POP/denied/storage error không phát lại hoặc đổi Auth | Fake clock/storage/route tests và native callback fixture; live Auth ghi riêng |
| S02-08a / S /02 | `paperAssets.js`, `s01-s02/manifest.json`, `paperAssets.test.js` +33frame | [x] Mapping33pose từ source0000..0210/hash/size khớp manifest; [x] lazy URL không fetch trên direct/instant; [x] không phụ thuộc runtime docs/ignored | Hash/mapping, build output và network sau wiring |
| S02-08b / M /08a | `paperTiming.js`, `paperPlayback.js`, `paperPlayback.test.js` | [x]1100ms và frame index/profile đúng source; [x] decode3 đồng thời, cancel/late/hidden/deadline/error có cleanup; [x] clear alpha và giải phóng33refs sau clip | Inject clock/Image/RAF/canvas, bắt ca lỗi thay vì test CSS |
| S02-09 / M /03–04 | `libraryPaperLayout.js`, `libraryPaperLayout.test.js`, `PublicEntryShell.jsx`, `DashboardPage.jsx` | [x] Poster/landing chung target theo visible host/controls/list; [x] giữ Login full-bottom và đăng ký mép trái/chân giấy; [x] resize/font/banner/invalid recovery không replay/overlap | Pure geometry và observer/cancel tests; native3desktop/zoom |
| S02-10 / M /06–09 | `LibraryPaperLayer.jsx`, `PublicEntryShell.jsx`, `library.css`, `AppEntry.test.js`, `libraryArrivalIntent.test.js` | [x] Một epoch cho paper/placement/reveal, late join và handoff; [x] controls/focus không bị khóa hoặc trùng; [x] rời route/account/reduced/fallback có cleanup, không phát S02→S03 | Route/motion integration, slow poster/decode fail/rapid navigation/keyboard |
| S02-11 / M /10 | Dashboard README, evidence packet mới, plan/M2/changelog và workspace HANDOFF | [x] Checks source cuối đạt, asset output khớp; [x] native/API/Docker/limits gắn head; [ ] review đúng screen/state, không nhận full flow/acceptance khi thiếu | Ma trận mục9; docs chia lượt nếu vượt5file, chỉ ghi kết quả thực sự chạy |

**Checkpoint A sau03:** static Dashboard nằm trong shell/gate đúng, S00/S01 không regression; chưa motion.

**Checkpoint B sau06:** S02 tĩnh có list/filter/paging/create/clone/open thật, keyboard/modal hoàn chỉnh và artwork đúng; pending Bank không chặn phần current contract. Chụp cùng viewport/state để review layout trước nối motion.

**Checkpoint C sau08b:** intent/OAuth adapter và playback độc lập có tests; ticket chỉ visual, không thay Auth contract. Nếu callback không có snapshot/ticket thì fallback tĩnh thay vì giữ navigation.

**Checkpoint D sau11:** complete trong phạm vi khi test/runtime/native đã có evidence, các finding cản tác vụ được sửa. Designer/user visual acceptance và GitHub review/Approve ghi riêng, không tự tick từ build hoặc từ yêu cầu bắt đầu code.


## 9. Kế hoạch kiểm và điều kiện hoàn tất

Khi được giao code, dùng tests frontend đã tracked. Focused suites theo từng lát; không viết test chỉ sao chép class/style. Ví dụ commands trên checkout hiện tại (thêm file test mới sau khi tạo):

```powershell
Set-Location E:\HCMUS\Tu_duy_tinh_toan\project\isomorphic-exam-synthesizer\frontend
node --test --test-concurrency=1 src/AppEntry.test.js src/AppHelp.test.js src/features/dashboard/DashboardRoutePagination.test.js src/features/dashboard/sessionDestination.test.js src/features/dashboard/CreateSessionModal.test.js src/features/dashboard/CloneSessionModal.test.js src/services/sessions.test.js
npm.cmd test -- --test-concurrency=1
npm.cmd run lint
npm.cmd run build
```

Chờ build kết thúc rồi kiểm asset output/hash/graph. Trong lượt plan này **chưa chạy các lệnh trên**. Nếu chỉ frontend đổi thì không rerun prototype/PREVIEW; nếu sau này user giao sửa source prototype, chạy tuần tự test:paper-motion→build→verify theo ràng buộc riêng, giữ scripts/reviews/plans local.

| Nhóm kiểm | Ca bắt buộc và evidence |
| --- | --- |
| Auth/router | Guest Dashboard redirect; checking/profile error/retry/reauth chặn data; một bootstrap/profile owner; verified root/direct Login tĩnh; callback pointer/keyboard/stale/SDK error/cancel/storage fail/F5/POP/BFCache/StrictMode; token refresh không tự tạo intent |
| List/filter |0/1/20/21 và nhiều trang;4tabs,10status/unknown; tìm tiếng Việt hoa/thường, tên255ký tự; count/empty đúng phạm vi; filter→page→refresh, response đảo thứ tự và trang cuối giảm;403/429/network, retry chủ động |
| Mutations/open | Create/clone một POST, pending/error/outcome-unknown/check Library; success reset All/page1/search; GET detail khác badge vẫn đi đúng destination; unknown/403/404/cancel; account A→B→A và logout lúc request/decode pending |
| Artwork | Direct/instant không request33ảnh; asset hashes; late/failed decode/canvas missing/poster late/cả hai ảnh lỗi; deadline1100ms/fallback3s; tối đa3workers, release33refs; S01 không bị crop đáy trở lại; landing→poster không trống/crossfade pose |
| Native desktop |1366×650,1440×915,1920×1080:5/7, controls/count/pager trong vùng đọc, poster không che list; banner/error/tên account dài/font late/resize. Zoom100/200 vẫn dùng được, cho cuộn khi cần, không scale hoặc thu font toàn trang |
| Native focus/motion | Tab/ShiftTab/Enter/Escape; drawer trap/return focus; modal/errors/uncertain; heading focus lúc route commit nếu chưa có control active, không lấy lại sau artwork/list. Reduced toggle/hidden return/rapid exit trong1100ms; console/network errors; đo cadence/decode/memory nếu nhận performance pass |
| Runtime/API | Dùng frontend product Vite/Docker được giao; rebuild bằng `./scripts/dev.ps1 up -NoWatch`, kiểm `/` `/login` `/dashboard` trên đúng source. Live OAuth/profile/list/create/clone/open theo môi trường/tài khoản được giao; fixture Node/HTTP không thay live API/DB evidence |

Packet dự kiến `docs/tasks/evidence/ui-v2-s02-<ngay-kiem>/`: source/head/hash manifest, commands/logs, viewport/state/screenshots khi công cụ cho lưu, finding→fix→recheck và pending rõ. Native prototype vẫn bị file URL hạn chế; không host server/CDP/surface khác để vượt chặn. Kiểm native **product route** không phải workaround cho prototype.

## 10. Nguồn đã khảo sát, rủi ro và phần mở

Nguồn product: `App.jsx`, LoginPage/ProtectedRoute/authStore, PublicEntryShell/LandingRoute/entryNavigation/geometry/timing/assets/CSS; DashboardRoute/DashboardPage/DashboardSessionCard, create/clone modals và clone adapter, sessionDestination; sessions service/tests, pagination/clone/create/opener tests. Backend chỉ đọc `app/api/routes/sessions.py::list_sessions`, không sửa.

Nguồn thiết kế: walkthrough README/ASSETS, S01Login/S02Library, AtelierStage, FlowPaperLayer, paperPlayback/paperAssets/paperTiming, sourcePaperLayout và motionTokens/tokens; manifest33frame và manifestv004/poster. Manifest33 SHA256 `d23aa5e1e8d84532c37e7ed33aa748066f52b46603db1ba848587e71363e95e4` đã đọc, chưa rerun toàn bộ hash33. Publication/reviews local không là runtime dependency hoặc evidence native mới. Draft Paper Atelier hiện có là căn cứ kế thừa; chưa có ảnh/bản dựng S02 sản phẩm được review trong lượt này.

| Rủi ro/input | Xử lý và phần có thể làm ngay |
| --- | --- |
| OAuth unload và rule callback cũ | Ticket visual/verified redirect ở mục6 là đề xuất mới để nối motion vào flow thật. Không bảo đảm liền mạch qua Google; thiếu ticket/snapshot vẫn tĩnh, Auth giữ nguyên |
| Search toàn thư viện chưa contract | Mặc định giới hạn rõ trong trang, server status đã có. Nếu user muốn tìm toàn bộ: owner API cung cấp query/paging/count contract trước mở phần đó; không sửa backend trong scope này |
| EXT-04 draft/Bank và remote có thể tiến thêm | I-UI2-BANK tại M2 mẹ giữ tracking. Trước implementation kiểm head/contract hiện có; nếu owner đã bàn giao consumer mới thì cập nhật delta, tách lát Bank, không kéo Draft PR chỉ để đổi CSS |
| Shared shell ảnh hưởng Auth/focus/scroll | Kiểm hành vi hiện có trước sửa; protected outlet/account reset độc lập với artwork; scope CSS; Checkpoint A trước port sâu |
|8,35MB motion/65,3MiB decoded | Lazy theo intent,3workers, release và deadline; native profiling là evidence mới cần lấy, không nhận FPS/peak memory từ số frame |
| Silhouette handoff/crop nguồn | Giữ đăng ký geometry và finding S01-EDGE-01; không vẽ thêm/đổi ảnh hoặc nhận morph khớp pixel/visual pass khi chưa xem native |
| Prototype tooling ignored | Tests/helpers/manifest product tracked và build độc lập. Không restore/force-add reviews/scripts/plans hoặc chạm Designer S06 |

**Bước tiếp khi user giao code:** thực hiện S02-01→03, đưa S02 tĩnh vào đúng protected shell trước, rồi hoàn thiện dữ liệu/modal và nối motion theo các checkpoint. Không cần đợi PDF hoặc Bank để làm phần đã đủ contract. Reviewer/ETA/live environment và visual acceptance vẫn cần ghi theo bằng chứng thực tế, không tự phân công hoặc chốt hạn.

**Completion:** đã có mapping route/data/view/asset/Auth lifecycle, task/acceptance và ma trận kiểm để triển khai; S02/motion chưa code/chưa test. **Creativity:** kế thừa artwork/Paper Atelier đã có, đề xuất adaptation OAuth và giới hạn search trung thực; chưa có bằng chứng mới về usability hoặc tính sáng tạo được GV/user đánh giá.

## 11. Implementation sau lệnh bắt đầu code

User giao code trong chat này. Giữ nhánh/HEAD `e1f2534`, mọi WIP/ignored local; không stage/commit/push. Dùng incremental-implementation + frontend-ui-engineering và kiểm browser qua CUA. Không sửa backend/Auth store/profile policy, package/lockfile, source/PREVIEW prototype, S03 hoặc Designer S06.

| Lát | Kết quả thực tế |
| --- | --- |
| S02-01 | Baseline96tests pass trước sửa; full candidate cuối687pass. Các regression create/clone/open/account giữ nguyên; thêm filter/page/search/race và Auth arrival checks |
| S02-02/08a |2poster/fallback +33runtime frames và manifest vào frontend;35binary9.112.856byte khớp hash/build. URL module lazy, không import93pack/source300 hoặc runtime docs/ignored |
| S02-03/04 | App mở rộng PublicEntryShell sang protected Dashboard, một main/logo/Auth owner. ProtectedRoute chỉ forward outlet context để chuyển reveal metadata, guard policy không đổi. Dashboard view thành section,5/7/folio/header/menu/account thật,10status và đủ states. Tách `LibraryHeader.jsx`; không tạo DashboardPage.test chỉ để kiểm CSS |
| S02-05 | Optional exact `status` query client, All không gửi param. Current-page search/counters, pagination và response cũ có tests. Create/clone/check-library reset All/page1/search; opener/detail/destination giữ behavior |
| S02-06 | Palette modal có scope trong library.css; controllers và uncertain-outcome giữ nguyên. Drawer đóng trước modal, focus có fallback heading khi trigger mất. Native mở/hủy form và Escape; pending/uncertain/native clone đầy đủ chưa được nhận pass từ Node suites |
| S02-07 | Ticket10phút/input, pure peek, effect/handler consume/clear; không lưu PII/token. Login verified dùng layout bridge rồi REPLACE ngay. StrictMode cleanup dùng generation và microtask để không xóa ticket của lượt remount; status profile_pending không làm mất intent. Callback thiếu ticket/F5/POP/keyboard/reduced dùng static |
| S02-08b/09/10 | Pure playback/timing và geometry frontend tracked;33pose/1100ms,3decode workers, alpha clear, deadline/late/hidden/cancel/reduced/resize/fallback. Warmup pending tối đa15s, clip release pack; poster chậm giữ canvas tối đa3s. Paper/logo/controls/rows chung epoch, focus/pointer kết thúc reveal để control không vô hình. Không dựng lại interactive Google/card exit hay phát S02→S03 |
| S02-11 | Automated checks/build/assets hoàn tất; native product/fixture và logs/README/M2/changelog/HANDOFF được cập nhật. **Nghiệm thu còn một phần**, gồm live Google/mutation mới, Docker, native zoom200/reduced/hidden/full focus/performance và Designer/user approval |

[Packet hiện hành](evidence/ui-v2-s02-20261130/README.md): **687tests pass**, lint0warning, build1996modules/16,46s và35asset output hash đạt. Initial JS1.176,04kB/gzip344,00kB, CSS105,04kB, motion URL chunk1,34kB; chunk-size warning còn giữ. Build xong mới kiểm output và lưu source hashes. Helper/tests/build sản phẩm không đọc các thư mục ignored; prototype không đổi nên không chạy lại3checks của walkthrough.

Native sản phẩm3014 đã thấy profile gate,8phiên thật và filter Đã chốt còn1phiên, form mở/hủy và focus; không gửi mutation mới. Fixture3016 dùng cùng App/controller với SDK/HTTP thay thế, cho thấy native canvas `playing`/opacity1 và tạo enabled; mở form được khi clip chạy, sau đó poster/0canvas. Keyboard/F5 tĩnh, empty/error/search/paging và3desktop1366×650/1440×915/1920×1080 có checks. Viewport683×325 kiểm containment/Tab tới tab cuối bằng scroll toolbar, không tương đương native Chrome zoom200 đã pass. Native active-phase DOM không thay visual approval mọi pose hoặc FPS/peak memory đo thật; screenshots đã xem trong tool, chưa lưu file ảnh.

Các finding đã xử lý trong lượt: Help/Statistics tests phải mở menu mới; harness cũ thiếu body/query cần guard; SDK fixture phải đổi session khi SIGNED_IN; cleanup StrictMode không được xóa intent còn dùng; peek trong render chỉ đọc storage; toolbar hẹp phải cuộn để tab cuối truy cập được. Log các lượt fail giữ riêng, full run cuối mới là evidence đạt. Crop-source S01-EDGE-01 tiếp tục pending, không thay byte artwork.

Preview sản phẩm thật `http://127.0.0.1:3014/dashboard`, tab cuối787237610 được giữ, viewport override reset. Private fixture server đã dừng và tab đóng; [cách chạy lại](../../frontend/tests/browser/library/README.md). Docker3000 chưa rebuild trong lượt này; khi manual check Docker dùng lệnh setup hiện có rồi xem đúng source mới. Không host/CDP/surface khác để vượt file URL restriction của prototype.

**Completion hiện tại:** code S02/S01→S02 và automated verification đã có, native đạt trong phạm vi packet; chưa nhận toàn Stage1/S00–S08 hoặc nghiệm thu cuối. **Creativity:** đưa thiết kế có sẵn vào Auth/data thật với adaptation được mô tả; chưa có đánh giá usability hoặc sáng tạo mới của GV/user. Bước tiếp là review candidate/kiểm các ca native-live còn mở hoặc user giao công việc tiếp; không tự mở rộng S03/Bank hay thao tác Git.

## 12. Đóng gói Git sau implementation

Theo lệnh user bắt đầu lượt commit, đã lưu3mốc source trên cùng nhánh: `fba0260` runtime motion/assets, `a992604` S02 và Login arrival, `a3d6da9` fixture native. Plan/M2/changelog/Dashboard README và packet evidence đóng gói riêng trong commit docs tiếp theo. Không push/merge/PR hoặc thay phạm vi nghiệm thu. Các HEAD/working-tree notes ở mục trước là checkpoint của từng lượt.

Đã kiểm45fingerprint và35asset/output hashes trước đóng gói. Chỉ chuẩn hóa EOF trống của2file playback cùng whitespace của6log, không đổi phần code thực thi, asset hoặc kết quả. Hash gốc khi kiểm và hash sau hygiene của2file được giữ trong packet; không nhận đã rerun687tests/lint/build trong lượt commit. Giữ prototype plans/reviews/scripts ignored, Designer S06 và log tạm s01-focused-latest ngoài commit; stage theo từng allowlist rõ ràng.
