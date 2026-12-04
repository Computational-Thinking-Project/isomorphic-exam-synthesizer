# UI v2 — Plan chi tiết nối S00 vào frontend sản phẩm

Ngày 30/11/2026, UTC+7. Đây là **phụ lục S00** của [M2 tích hợp](UI_WALKTHROUGH_V2_INTEGRATION.md), không tạo backlog hoặc phân công nhóm mới. Sau lượt lập plan, user đã giao **bắt đầu code**: mốc A đã triển khai local và kiểm theo [packet kết quả](evidence/ui-v2-s00-20261130/README.md). Mốc B chưa triển khai. Role FE Developer, giữ thiết kế Paper Atelier đã có.

**User đã giao lập plan mốc B:** xem [S01 và transition S00–S01](UI_WALKTHROUGH_V2_S01_PLAN.md). Đây là phần chi tiết hiện hành cho S00-05..07; các placeholder tương ứng bên dưới giữ để đối chiếu, không lập task list triển khai cạnh tranh. Chưa có implementation S01 mới từ việc thêm plan.

- Checkout đã kiểm: `feat/integrate-ui-walkthrough-v2-stage1`, HEAD `7c1007f`. Hai tài liệu snapshot/M2 trước vẫn untracked và được giữ nguyên; lượt này không stage/commit/push/merge.
- Căn cứ đọc: `frontend/src/App.jsx`, `main.jsx`, Auth store/profile/ProtectedRoute/Login, `AppHelp.test.js`, test loader; prototype `S00Hero.jsx`, `S01Login.jsx`, `AtelierStage.jsx`, `FlowPaperLayer.jsx`, `paperPlayback.js`, `paperTiming.js`, motion/type/font config và ba asset nguồn. Chỉ kiểm source/file/hash, chưa xem native S00 hoặc đo DOM trong lượt này.
- Tiếp tục dùng `planning-and-task-breakdown`, ghi task/file/acceptance trong nguồn M2 của repo. Reviewer/ETA triển khai chưa được giao.

## 1. Phạm vi và hai mốc bàn giao

**Mốc A — S00 có route thật:** mở trang giới thiệu đúng artwork/type/copy, CTA đi `/login` thật; người đã xác thực được điều hướng đúng và không qua intro bắt buộc. Login hiện có vẫn xử lý Google/Auth/profile/errors. Mốc này chưa nhận transition S00→S01 đã khớp source nếu đích vẫn là layout Login cũ.

**Mốc B — Shared paper S00→S01:** sau khi S01 có layout/anchor phù hợp, giữ một artwork/logo trong public entry shell, chuyển pose và typography sang login bằng browser motion trong stack hiện có. Logic đăng nhập và trạng thái Auth giữ nguyên. Đây là lát presentation phụ thuộc S01, không lén copy mock login650ms của prototype.

S00 không chờ PDF #121, canonical Blueprint, EXT-02/04 hoặc các màn Stage2/3. Cần kiểm baseline mới và chỗ sửa `App.jsx` trước implementation; chưa tự merge dev hoặc các nhánh Draft. Không sửa parser/DB/API, wildcard, ProtectedRoute hoặc hành vi sau OAuth để hoàn thiện việc ngoài S00.

## 2. Quyết định entry đang đề xuất

**D-S00-01 — Phương án chính của bản plan: `/` là S00**, CTA tới `/login`. `/login` vẫn mở trực tiếp được, không phải qua S00; `/help` và các URL session giữ cách mở hiện hành. Không dùng localStorage/sessionStorage/cookie “đã xem intro”; chưa có yêu cầu first-visit hoặc once-per-session. Mở lại `/` khi chưa đăng nhập hiển thị lại S00.

Ở lượt lập plan đã hỏi user lựa chọn `/` hoặc chỉ `/welcome`; “continue” không được coi là chọn route. Sau lệnh **bắt đầu code**, FE đã thông báo và dùng phương án chính `/` để triển khai mốc A; chưa thêm alias `/welcome`. Việc triển khai theo phương án này không phải user/Designer nghiệm thu giao diện. Nếu user đổi sang `/welcome`, chỉ cần đổi entry route và các link tương ứng, giữ Auth/lifecycle.

Các lựa chọn đề xuất tiếp theo, chưa phải quyết định mới của user:

- D-S00-02: người đã `authenticated` và có profile hợp lệ mở entry thì `Navigate('/dashboard', replace)`; không redirect chỉ vì có raw SDK session.
- D-S00-03: CTA dùng liên kết điều hướng nội bộ có hình thức nút, giữ đúng câu “Bắt đầu ‘mirroring’ nào!”. Không gọi OAuth, POST hoặc create session từ S00.
- D-S00-04: `/login` tiếp tục là OAuth redirect URL. Không đổi cấu hình provider, callback, hoặc nơi đến sau login trong lát S00.

## 3. Router/Auth: nối ở đâu và vì sao

Hiện `AppRoutes` đặt `/help` ngoài `SessionRoutes`. `SessionRoutes` chứa một bootstrap SDK session, một `useAuthProfile()` và các Routes cho Login/protected pages. `/` hiện rơi vào wildcard rồi redirect `/login`.

**Đề xuất thay đổi tối thiểu:** thêm route entry cụ thể trong `SessionRoutes`, cùng một bootstrap đang có. Entry route đọc status từ store, nhận `profileState` và trạng thái lỗi bootstrap khi cần. Không đặt thêm `getSession`/`onAuthStateChange`/`useAuthProfile` trong Hero hoặc shell; không nâng bootstrap lên `AppRoutes` vì sẽ đổi hành vi `/help`.

MốcA có thể dùng một `LandingRoute` bọc Hero. MốcB đặt entry và `/login` dưới một layout route public cùng `PublicEntryShell`/`Outlet`; shell tồn tại qua chuyển entry↔login. Protected routes và `/help` tiếp tục ngoài shell này. Không để key theo pathname làm remount shell hoặc bootstrap.

“Một bootstrap” nghĩa là một nơi sở hữu vòng đời Auth và tối đa một subscription đang hoạt động. React StrictMode có thể chạy setup → cleanup → setup trong development; không viết assertion buộc tổng số lần `getSession()` luôn là1. Cần kiểm cleanup và việc kết quả của effect đã hủy không ghi đè state mới.

| URL và điều kiện | Hành vi cần đạt | Điều không suy diễn |
| --- | --- | --- |
| `/`, Auth đang checking bình thường | Shell/brand và trạng thái khôi phục phiên hiện thật; chưa hiện Hero hoàn chỉnh trước khi biết có phải user đã đăng nhập | Không tự coi timeout/unknown là guest; không tạo timer rồi đăng nhập giả |
| `/`, bootstrap lỗi temporary/unknown | Có thể hiện nội dung S00 công khai và CTA `/login`, đồng thời giữ thông báo/retry Auth hiện có | Public Hero không có quyền vào Dashboard; store/status và khóa Login vẫn do bootstrap quyết định |
| `/`, guest/expired đã xác định | Hiện S00; CTA mở `/login` | Không API session, không nguồn mẫu |
| `/`, profile_pending | Chuyển `/login` bằng replace để dùng UI loading/retry/sign-out đang có; profile hợp lệ xong mới Dashboard | Raw SDK session chưa phải profile đã xác thực |
| `/`, authenticated và profile hợp lệ | Replace về `/dashboard`; không render Hero đầy đủ rồi chờ artwork | Không coi nội dung S00 là gate đăng nhập |
| `/`, reauth_required | Hero public được phép hiện, CTA tới `/login` phục hồi/đăng xuất theo cơ chế hiện hành | Không chuyển Dashboard bằng session cũ |
| `/login` direct/F5/OAuth callback | Login thật hiện ngay theo Auth state, không redirect về S00 và không replay chuyển cảnh từ intro | Callback/query/hash SDK tiếp tục được xử lý ở URL hiện có |
| `/dashboard`, `/session/:id/...` direct | Giữ ProtectedRoute và bootstrap/profile recovery; guest tới `/login` như hiện tại | Không ép đi qua S00 hoặc thay `state.from` từ protected redirect |
| `/help` | Giữ public route, không subscribe Auth hoặc đọc profile vì thay S00 | Đây là invariant được `AppHelp.test.js` kiểm |
| URL không khớp | Giữ wildcard về `/login` | Không tự đổi thành Hero hoặc thêm404 mới |

**Giới hạn đã đọc trong source:** ProtectedRoute ghi `state.from`, nhưng Login hiện redirect user authenticated về `/dashboard`, OAuth `redirectTo` là `/login`. Không nhận S00 sẽ giải quyết return-to sau OAuth hoặc mọi deep link chưa có; chỉ bảo toàn các URL và hành vi hiện tại, tránh làm mất thêm state/query/hash. Sửa return-to nếu cần là việc riêng có scope/tests.

Error banner hiện ở ngoài inner Routes có thể chiếm chiều cao. Khi ghép shell phải tính phần này trong bố cục, không đặt thêm100dvh dưới banner khiến mất CTA hoặc tăng cuộn ngoài. Không ẩn lỗi để ảnh chụp giống source.

## 4. Đặc tả S00 theo source thực tế

| Thành phần | Thông số nguồn / cách triển khai |
| --- | --- |
| Khung desktop | Full viewport, vùng nội dung max1440px căn giữa; typography1:1, không transform-scale toàn app. Desktop thường cao≥620px; khi zoom/viewport thấp ưu tiên đọc và dùng CTA, không clip nội dung để giữ một khung cứng |
| Nền | `#F7F3E8`, ánh sáng ambient radial nhẹ của shell. Không thêm hairline củaS04/S05 vàoS00 |
| Logo | Dùng `logo-exam-mirror.png` mới. Trong `AtelierStage` S00 hiện là box320×132 tại x48/y8 trong stage max1440; không lấy logo crop666×375 của `BrandLogo.jsx` hoặc mô tả logo giữa ở context cũ thay source hiện hành |
| Copy | Hai dòng: “Thêm nhiều mã đề” / “từ một đề gốc”. Mô tả: “AI hỗ trợ tạo các mã đề Đại số. Thầy cô đối chiếu, kiểm tra và duyệt trước khi xuất đề.” |
| Heading | Plus Jakarta Sans800, clamp46px/4.3vw/64px, line-height1.14, tracking−.025em; cụm “nhiều mã đề” dùng Newsreader italic700, `#9A5B13`. Quy tắc không italic ởS03–S08 không cấm phần brandingS00 này |
| Vùng chữ | Max650px, gap clamp20px/3.2vh/32px; padding ngang clamp36px/5vw/72px; top clamp84px/13vh/124px; bottom clamp24px/4vh/48px; giữa theo chiều dọc nhưsource |
| Mô tả | Plus Jakarta Sans400, clamp16px/1.25vw/19px, line-height1.58, max460px, `#1D1813` |
| CTA | Cobalt `#304C9D`, hover theo source, pill, padding ngang26px/dọc clamp12px/1.8vh/15px; label clamp16px/1.15vw/18px600 và iconArrowRight20px. Focus ring rõ, không U+00B7, không thay chữ bằng nhãn spec |
| Giấy hero | Chính full-res `frames-alpha-v001/frame-0000.webp`, không ảnh PNG cũ làm canonical. Anchor nguồn right−4%, bottom−6%, width min82vw/1260px, height min92vh/860px; fit theo visible bounds của `fitHeroPaperRect`, không object-fit làm đổi silhouette tùy ý |
| Z-order | Ambient dưới; artwork không nhận tương tác; copy và CTA ở trên, logo vẫn có tên truy cập. Không canvas/video/animation loop trong trạng thái S00 đứng yên |

Fonts hiện được prototype lấy từ Google Fonts: Plus Jakarta Sans400/500/600/700/800 và Newsreader italic700. Frontend sản phẩm chưa nạp hai font này theo sourceS00. Lát font đề xuất dùng cùng nguồn font đã khai báo trong `app.html`, scope font-family của entry; không thêm package. Nếu fonts không tải được dùng fallback hệ thống/Georgia và ghi giới hạn visual, không nhận layout font thật đã đạt. Chưa tự tải font hoặc cam kết offline typography.

Logo là home link có tên “Trang giới thiệu Exam Mirror”; ởS00 click về cùng entry không reset Auth, replay intro hoặc tạo history trùng vô nghĩa. Link ởS01 đưa về entry khi guest; nếu Auth đã thay đổi thì gate entry quyết định. Không dùng artwork làm text hoặc control.

## 5. Asset packet nhỏ dành riêng S00

Copy byte-for-byte vào `frontend/src/assets/exam-mirror/entry/` khi được giao code; không import từ docs hoặc folder ignored ở runtime. Tên đích có thể giữ tên nguồn để dễ provenance, không đổi pixel.

| Asset nguồn dưới docs/ui-walkthrough_v2 | Bytes | SHA256 |
| --- | ---: | --- |
| `assets/brand/logo-exam-mirror.png` | 64,687 | `2fb21ef3d00036d603664126e15cb63031299d3df5482a3d1025dc5b6d27dc9c` |
| `assets/motion/s01-s02/frames-alpha-v001/frame-0000.webp` | 317,974 | `15386f2b041f6cef2c2dcee1da6579a91eb64e9f99f1fdceadb8421ca47c15b4` |
| `assets/s00-s02/s00-paper-spiral.png` (fallback) | 1,022,690 | `9a8f287778b0c0221f7dede7e65180b3b9acb5bee82b94396b0f3362172ab9a9` |

Primary logo và paper là 382,661 byte. Nếu giữ PNG fallback, tổng packet là 1,405,351 byte, chưa gồm fonts/JS; fallback chỉ request khi ảnh canonical lỗi. Mỗi lần fallback tối đa một lần, không `onError` lặp. Logo lỗi thì text Exam Mirror giữ chỗ; paper/fallback đều lỗi thì bỏ artwork và giữ nội dung/CTA dùng được. Fallback PNG không được nhận khớp pixel với canonical.

S00 không nạp 33 frame S01→S02, 93 frame S02→S03 hoặc 600 frame nguồn. Không import nguyên `paperAssets.js` prototype vì eager glob kéo mapping 33 frame. Lát S00 chỉ cần một ảnh giấy và geometry phù hợp; source pure geometry/timing có thể tách nhỏ với test, tránh mang import chain `sourcePaperLayout`/S02/S03 vào public landing.

Vite build của sản phẩm xuất assetURL theo cấu hình sản phẩm. Không đưa `assetsInlineLimit:15000000` từ prototype hoặc PREVIEW33MB vào frontend. Cần kiểm bundle/network thật trước nhận đã lazy-load; chỉ chọn dynamic import chưa chứng minh network đã tách đúng.

## 6. Chuyển cảnh và hành vi navigation

### MốcA

CTA là `<Link to="/login">` dùng cùng hình thức nút. Route đổi ngay, không `setTimeout(navigate)` hoặc overlay giữ người dùng chờ780ms; không gọi Google OAuth cho tới khi người dùng bấm nút Google trên Login. Direct `/login`, middle/modified-click, mở tab mới và browser history giữ hành vi link chuẩn. Keyboard Enter kích hoạt link, Space không bị gắn handler giả cho link.

S00 text có thể reveal bằng transform/opacity theo nguồn0,48s; reduced-motion tĩnh. Không fake morph sang form Login cũ hoặc hiển thị hai logo để tạo cảm giác đã nốiS01. Đánh giá mốcA chỉ là Hero+entry/navigation thật.

### MốcB sau khi S01 có anchor thật

- `PublicEntryShell` giữ cùng `<img>` giấy full-res và logo giữa entry/login. Hero→Login chỉ chuyển placement; không decode một ảnh khác hoặc crossfade hai ảnh cùng giấy. DOM form thật hiện sớm và dùng được, không đợi artwork.
- Giấy S00→S01 dùng780ms và profile nguồn tại0/120/420/660/780ms; logo transform450ms, text reveal/exit theo motionTokens0,48/0,32s. Profile là tham số nguồn, không phải FPS/native measured time.
- Endpoint giấy Login dùng `fitLoginPaperRect` và anchor thật dưới copyS01, visible width cap720px, crop đáy/left bleed theo helper. Không dựng endpoint giả trên layout Login cũ để nhận full transition.
- Trong shell, dùng CSS/WAAPI cho transform/opacity; không thêm Framer Motion. Source CTA dùng shared spring layoutId; không nhận CSS cubic-bezier là bản spring giống hệt. Nếu muốn tái hiện spring cần derive/test đường chuyển động bằng stack hiện có và review visual; giai đoạn đầu giữ CTA điều hướng rõ, không dựng button overlay có thể bắt click/focus.
- Mỗi chuyển tiếp có một navigation epoch trong ref/context thoáng qua; không lưu Auth hoặc quyết định redirect trong animation state. Delay decode/effect nối elapsed hiện tại, quá780ms chọn endpoint, không restart.
- Direct/F5/POP/back/forward, keyboard, reduced-motion, SDK redirect và navigation không phải cặp entry→login dùng pose tĩnh. User chủ động quay intro bằng link có thể animate đảo nếu được review, nhưng browser POP không tự replay; điều này là đề xuất giữ nhánh direct/back nhất quán.
- Rapid click/back/resize/hidden-tab/Auth đổi trong lúc chuyển phải cancel animation/observer/listener và chọn pose của route hiện tại. Resize co theo anchor/controls, không replay intro hoặc remount form/Auth provider. Khi tab trở lại quá deadline chọn endpoint, không kéo dài transition.
- Focus theo route: sau CTA focus headingLogin nếu focus cũ thuộc trang đã rời; nếu người dùng đã focus nút Google trước khi decode/motion xong thì không cướp lại. Exit panel không có link/tabbable nằm ngoài màn nhưng còn focusable. Landmark/h1 còn một bản tương tác.

## 7. File matrix và lát cắt thực hiện

Các đường dẫn sau tính từ `frontend/`, đều **dự kiến**, chưa tạo. Không sửa `docs/ui-walkthrough_v2` để làm landing sản phẩm.

| Lát | File dự kiến (mỗi lát khoảng2–5file) | Thay đổi và tiêu chí hoàn tất | Phụ thuộc / kiểm |
| --- | --- | --- | --- |
| S00-00: entry contract | Phụ lục này + M2 mẹ | Chốt D-S00-01 và bảng Auth/navigation; baseline/head rõ, chưa code | User chọn entry; không cần input PDF. Kiểm diff/route hiện tại trước code |
| S00-01: minimal packet | 3 binary và `entry-assets.json` trong `src/assets/exam-mirror/entry/` | Hash/bytes khớp; primary URL/fallback mapping rõ, không kéo pack 33/93 | Không phụ thuộc backend; Node hash checks và Vite asset graph khi build |
| S00-02: static Hero | `src/features/entry/S00Hero.jsx`, `src/features/entry/entryAssets.js`, `src/styles/entry.css`, `src/main.jsx`, `src/features/entry/S00Hero.test.js` | Copy/type/palette/art anchors đúng source; CTA/alt/fallback rõ; CSS scope `.exam-entry`, không đổi palette màn khác | S00-01; link/heading/fallback tests, native screenshot/layout. Test static asset import cần loader ở S00-03 |
| S00-03: font/test asset support | `index.html`, `src/test-loader.mjs`, `src/features/entry/entryAssets.test.js` | Font family/weight theo source; test loader có URL stub cho image static imports cần thiết, chỉ ở Node test, không sửa runtime resolution | Hiện test loader chỉ biết CSS/JSX. Kiểm tests không tạo network thật và asset tests đọc đúng binary; không import scripts ignored |
| S00-04: route/Auth gate | `src/App.jsx`, `src/features/entry/LandingRoute.jsx`, `src/AppEntry.test.js`, `src/AppHelp.test.js` nếu cần bổ sung | Exact entry route cạnh Login; một bootstrap owner; root guest/auth/profile/error đúng bảng; help/protected/wildcard giữ invariant | S00-00/02/03; deferred getSession, profile errors và SDK events với harness hiện có. Chưa sửa Login handlers |
| **Checkpoint A** | Packet evidence trong docs/task hiện có | Hero và CTA dùng route thật; account/route behavior kiểm được; chưa nhận morph hoặc Login visual mới | Focused Node tests, lint/build, native desktop; không cần cloud writes hoặc PDF |
| S00-05: public shared layout | `src/components/atelier/PublicEntryShell.jsx`, `src/App.jsx`, `src/features/auth/LoginPage.jsx`, `src/styles/entry.css`, `src/components/atelier/PublicEntryShell.test.js` | Shell giữ DOM artwork; Login presentation tách khỏi Auth handlers; có anchor S01 chuẩn và không trùng logo/header | Chỉ mở khi user giao phần S01 presentation; entry và Login dùng cùng layout; protected/help ngoài shell |
| S00-06: pure placement/timing | `src/features/entry/entryPaperGeometry.js`, `src/features/entry/entryPaperTiming.js`, `src/features/entry/entryPaperGeometry.test.js` | Helper fitHero/fitLogin và profile 780ms từ source, không kéo S02/S03/33 frame imports; tọa độ hợp lệ ở 5 viewport sample | S00-05; geometry/timing tests không thay DOM measurement hoặc visual pass |
| S00-07: motion lifecycle | `src/features/entry/EntryPaperLayer.jsx`, `src/features/entry/entryPaperPlacement.js`, `src/features/entry/entryPaperPlacement.test.js`, `src/components/atelier/PublicEntryShell.jsx`, shell test | Cùng image/source, một epoch; cancel/hidden/reduced/resize/decode-fail; route/form không chờ animation | S00-05/06; fake clock/WAAPI và native browser kiểm riêng |
| **Checkpoint B** | Cập nhật M2/HANDOFF và evidence head | S00→S01 cả static/direct/reduced và motion đủ bằng chứng, layout Login dùng Auth thật; chưa nhận S01→S02 được port | Full frontend checks, native visual/focus/network; Designer/user review đúng scope |

Không yêu cầu test CSS lặp lại implementation. Test mới tập trung route/Auth, accessibility semantics, fallback và lifecycle có lỗi thật cần bắt. Nếu task vượt khoảng 5 file vì lẫn file độc lập, tách lát tiếp theo, không gom luôn Dashboard/Stage1/Stage2 vào PR S00.

## 8. Ma trận kiểm cụ thể

| Nhóm | Ca phải kiểm | Đạt khi |
| --- | --- | --- |
| Guest entry | Direct `/`, reload, CTA Enter/click, double click, browser Back, tab mới/modified click | S00 có một CTA, route Login đúng, không OAuth/POST/create từ Hero, history không loop |
| Auth đang khôi phục | getSession chậm, session/profile chậm, profile fail/retry, sign-out/auth change giữa entry→login | Không Dashboard trước profile, không tự setSession guest do animation; một bootstrap owner, tối đa một subscription đang hoạt động; không lấy state cũ sau account change |
| Bootstrap failure | Temporary/unknown/expired và retry | Retry và thông báo hiện có còn dùng được; Hero công khai không bypass protected gate |
| Existing routes | `/help`, `/login`, protected deep link, wildcard, callback query/hash | Help không có Auth calls như test cũ; không đưa S00 vào redirect SDK/protected; không mất URL/state bởi transition |
| Hình thức | 1366×650, 1440×900/915, 1920×1080; font ready/fallback; zoom 100/200 | Headline đúng 2 dòng khi fonts/viewport chuẩn, không overlap CTA/ảnh; zoom không cắt control; spacing/tỷ lệ có ảnh cùng state |
| A11y | Tab/ShiftTab/Enter, focus ring, một h1/main, decorative alt, image fail | Link semantics đúng, giấy không nhận tab/pointer, đọc được copy; không chuyển focus muộn; screen reader chưa kiểm thì ghi pending |
| Motion B | 780ms, reduced toggle, direct/F5/POP, resize, hidden/quá deadline, image fail, cancel/unmount, StrictMode effect replay | Một ảnh giấy, cleanup đủ, không có hai subscription sống đồng thời; route/form không đợi animation, ảnh fail không lặp fallback |
| Tải trang | Network cold/cache, main bundle và asset request, font failure | S00 không request pack 33/93, chỉ primary assets ban đầu; không PREVIEW/raw frames, không URL tạm; ghi byte thực và phần chưa đo |
| Hồi quy | Login Google/error/sign-out/profile; Help; Dashboard/protected; Auth store | Giữ hành vi cũ, không gọi mock timer 650ms hoặc fixture vào runtime |

Khi được giao code, từ `frontend/` chạy focused tests trên các file mới sau khi chúng tồn tại, `node --test src/AppHelp.test.js src/features/auth/authStore.test.js`, rồi `npm.cmd test`, `npm.cmd run lint`, `npm.cmd run build` trên source cuối. Không báo các file dự kiến đã test khi chưa được tạo. Native kiểm trên product route được phép, không dùng server/CDP/surface khác vượt chặn file:// prototype.

## 9. Input còn mở, rủi ro và bước đầu tiên

- **Entry route hiện dùng:** D-S00-01 được triển khai theo phương án chính `/` sau khi user giao code; chưa có alias `/welcome`. Nếu user đổi lựa chọn sẽ sửa route/link đúng phạm vi, không thiết kế landing mới.
- **Cần chốt trước nhận motion B đạt:** scope minimal S01 presentation; ảnh/runtime endpoint S01 đúng source, không dùng Login legacy làm endpoint giả; chi tiết CTA spring cần review nếu muốn giữ cảm giác chuyển động của source.
- **Nguồn visual:** source `7c1007f` là căn cứ đã đọc, không phải native acceptance. Asset/hash đã đo; fonts Google cần mạng/cache. Các ref review/script ignored không là dependency để build/CI.
- **Rủi ro Auth thật:** `SessionRoutes` lỗi bootstrap có thể giữ checking; Hero phải có nhánh public error với retry hiện có, không loader vô hạn che lỗi. `profile_pending` đã có UI trong Login/ProtectedRoute, tái dùng thay vì duy trì Auth provider thứ hai.
- **Rủi ro style:** `BrandLogo.jsx` cũ là crop ảnh khác; không sửa toàn cục làm đổi logo Dashboard/Export. Entry dùng asset mới với scope riêng; sau rollout mới tính hợp nhất component nếu được giao.
- **Bước triển khai đề xuất:** chốt entry → S00-01/02/03 → route gate S00-04 → Checkpoint A; sau đó nối S01 presentation và mốc motion B. Không đợi PDF hoặc port 33/93 frame để hoàn thành landing.

## 10. Kết quả implementation mốc A

- Đã có `frontend/src/features/entry/{S00Hero,LandingRoute}.jsx`, asset module/geometry và tests, CSS `styles/entry.css`, packet ba ảnh và manifest. `App.jsx` thêm exact root route trong bootstrap hiện có; test loader nhận URL ảnh cho Node tests. Không sửa source prototype, backend, Login handlers hoặc package/dependencies.
- S00-01..04 đã có phần implementation/automated checks và native guest entry/navigation. File chia thực tế gọn hơn dự kiến: font link và CSS import nằm trong Hero để scope theo entry; không sửa `index.html`/`main.jsx`. Không nhận toàn bộ matrix acceptance đã đạt, xem pending trong packet.
- Candidate649tests/lint/build pass; native desktop3viewport, font/image load, Tab/Enter/Back và short-viewport CTA đã kiểm. Native zoom200/reduced toggle/live OAuth và Designer/user acceptance còn pending. S00-05..07/mốcB chưa code.
- [Bằng chứng và giới hạn](evidence/ui-v2-s00-20261130/README.md). Diff/source còn local, chưa stage/commit/push. Không tự sửa các ô “dự kiến” thành cam kết cho những lát chưa triển khai.

## 11. Cập nhật mốc B sau implementation S01

S01 mới và shared-paper780ms đã có code local theo [plan S01 mục 11](UI_WALKTHROUGH_V2_S01_PLAN.md#11-kết-quả-implementation-sau-lệnh-bắt-đầu-code). Ownership ảnh/logo/font đã chuyển từ Hero lên `PublicEntryShell.jsx`; cùng node qua hai route, không đổi packet ảnh. Login dùng Auth thật, Help thay demo Library, không mang timer650ms vào runtime. Các ghi nhận mốc A ở mục 10 là lịch sử, không mô tả ownership hiện tại.

[Packet S01](evidence/ui-v2-s01-20261130/README.md) ghi checks mới, native desktop/keyboard/history, lỗi CSS/key đã sửa và phần native/acceptance còn pending. Không coi mốc B hoặc toàn bộ S00–S08 đã nghiệm thu, chưa commit/push.

**Completion:** mốc A và B đã có implementation; phạm vi kiểm và phần còn mở được ghi riêng. **Creativity:** bám source Paper Atelier đã chọn, không tuyên bố thiết kế mới hoặc hiệu quả sử dụng đã đo.
