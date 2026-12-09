# S01 và chuyển cảnh S00–S01 — plan implementation

Ngày **30/11/2026, UTC+7**. Trạng thái: **S01/transition và fit hiện đáy đã implementation local ở sản phẩm và prototype; kết quả mới nhất mục13, chưa nghiệm thu**. Đây là phần chi tiết tiếp theo của [M2 UI v2](UI_WALKTHROUGH_V2_INTEGRATION.md), thực hiện mốc B trong [plan S00](UI_WALKTHROUGH_V2_S00_PLAN.md); không tạo tracker cạnh tranh hoặc phân công thành viên mới. Các mục 1–12 giữ căn cứ/checkpoint tương ứng; kết quả implementation và packet ghi riêng.

## 1. Baseline và phạm vi

- Branch thực tế: `feat/integrate-ui-walkthrough-v2-stage1`, HEAD `7c1007f`. S00 mốc A đang là code local chưa commit; phải giữ nguyên và phát triển tiếp trên code này, không reset theo HEAD rồi làm lại S00.
- Source product đã đọc: App/SessionRoutes, LoginPage, ProtectedRoute, Auth store/profile, S00Hero/LandingRoute, entry geometry/assets/CSS và AppEntry tests. Source thiết kế đã đọc: S01Login, AtelierStage, FlowPaperLayer, paperPlayback, paperTiming, motionTokens của walkthrough v2. Chưa kiểm native S01 mới trong lượt lập plan.
- Mốc A trước có [649 tests/lint/build và native guest checks](evidence/ui-v2-s00-20261130/README.md); đây là evidence của S00 trước, **không phải kết quả S01**. Docker ở `/login` vẫn hiện UI cũ là đúng trạng thái source hiện tại.
- Role FE Developer, dùng góc nhìn Designer và skill `planning-and-task-breakdown`; format theo M2/workflow v0.1 proposed + INPUT-20261109. Reviewer/ETA chưa được giao. Lượt này chỉ sửa tài liệu và HANDOFF, không stage/commit/push/merge hoặc chạy lại product checks.

Đầu ra implementation cần có: **Login Paper Atelier thật tại `/login`**, dùng Google/Auth/profile/retry/sign-out hiện hành; chuyển từ S00 bằng **cùng ảnh giấy và logo**, timeline giấy780ms. Root entry `/` và hành vi guest/verified user của mốc A giữ nguyên.

Ngoài phạm vi: S01→S02 folding33frame/1100ms, artwork S02→S03, Dashboard mới, PDF/backend/DB, guest Library hoặc demo account, thay callback/provider/return-to OAuth, thêm thư viện, sửa prototype/PREVIEW và mobile layout. Không kéo các nhánh Draft EXT/PDF vào chỉ để port Login.

## 2. Quyết định presentation và chức năng

| Căn cứ | Cách đưa vào sản phẩm |
| --- | --- |
| Prototype là mock: Google click dùng timer650ms rồi gọi success | Không copy handler/timer. Button thật gọi `signInWithOAuth({provider:'google', options:{redirectTo: origin + '/login'}})` hiện có; không navigate Dashboard từ animation |
| Prototype có “Mở thư viện đề để xem thử” | Chưa có public Library contract. Đề xuất dùng link **Trung tâm trợ giúp** tới `/help` hiện có trong vị trí phụ của card; không tạo lối vượt ProtectedRoute |
| Login cũ có profile error/retry, reauth và sign-out | Giữ đủ action, disabled state và thông báo; đưa vào card mới, không chỉ dựng default/error mẫu |
| Logo cũ là crop `/brand-logo.png`, artwork là `/login-artwork.webp` | Public entry dùng asset logo và canonical paper của S00 đã copy; bỏ consumer cũ khỏi Login mới, không xóa asset/component dùng ở các màn khác |
| Prototype có chữ nhóm/mã màn trong tooling, Login cũ có footer nội bộ và U+00B7 | Login mới không hiển thị footer ghi chú nội bộ, screen code hoặc U+00B7. Nội dung lỗi/trạng thái thật vẫn hiển thị |
| S00 và S01 có italic ở copy thương hiệu | Giữ Newsreader italic theo source; quy tắc màn chức năng S03–S08 không bị mở rộng hoặc thay đổi |
| Product frontend không khai báo Framer Motion | CSS/WAAPI và React hiện có; không thêm/import lách dependency từ prototype |

Các adaptation mock→product ở bảng trên là đề xuất FE để giữ chức năng sản phẩm. Chưa là user/Designer nghiệm thu visual; nếu user muốn Library xem thử thì cần scope riêng, không đưa vào lát này.

## 3. S01 cần trông và hoạt động thế nào

| Vùng | Đặc tả theo source hiện hành |
| --- | --- |
| Shell | Nền giấy ấm, ambient hiện có; nội dung max1440px, typography1:1. Giữ full desktop frame và scroll có kiểm soát khi trạng thái lỗi dài/zoom; không scale toàn trang |
| Logo dùng chung | Box gốc320×132, transform-origin top-left; S00 x48/y8/scale1 → S01 x56/y16/scale196÷320. Không thêm logo thứ hai vào Login card |
| Layout chính | Grid12 cột, trái7/phải5. Padding ngang clamp36px/5.5vw/84px, top clamp76px/11vh/108px, bottom clamp24px/4vh/44px; gap clamp24px/3.5vw/52px |
| Copy trái | Max540px, gap clamp14px/2.2vh/22px. “Thêm nhiều mã đề” / “từ một đề gốc.”. Plus Jakarta Sans700, clamp36px/3.4vw/48px; cụm italic clamp38px/3.6vw/52px, ochre `#AA6627` |
| Mô tả | “Tải đề gốc một lần, sinh nhiều mã đề đồng cấu và xuất bộ PDF sẵn sàng in cho lớp học.” Font16px/1.6, `#48443B`, max470px |
| Anchor giấy | Sau copy, gap clamp45px/5.5vh/60px trong cột trái; phần còn lại minmax0/1fr. Mặt giấy không che chữ hoặc controls |
| Card phải | Max460px, radius24px, mặt `#FBF7EE`; padding ngang clamp26px/2.8vw/38px, dọc clamp26px/3.6vh/36px; gap clamp16px/2.6vh/24px. Hai lớp giấy sau: biscuit dịch2px/18px xoay2.4°, lớp nhạt dịch−5px/−4px xoay−1.9°; shadow theo source |
| Heading/card copy | h2 “Đăng nhập”, clamp24px/1.9vw/28px700. Mô tả15px/1.55: “Dùng tài khoản Google để quản lý thư viện đề gốc và lưu tiến độ sinh mã đề.” |
| Google action | Pill cobalt, width100%, cao tối thiểu52px, Google icon trong vòng giấy26px. Đề xuất giữ accessible/visible label **“Đăng nhập bằng Google”** của sản phẩm để không đổi contract hành vi; khi gửi vẫn “Đang chuyển đến Google…” |
| Link phụ | Back link trên phải “Quay lại trang giới thiệu” tới `/`; dưới card là “Trung tâm trợ giúp” tới `/help`. Dùng link chuẩn, giữ modified-click/tab mới |
| Semantic | Một main do shell sở hữu, một h1 cho copy thương hiệu, h2 của form; vùng feedback status/alert có live-region đúng vai trò. Artwork và paper layers trang trí aria-hidden, không focus/pointer |

Không giữ viền/palette trắng–zinc/navy cũ trong Login rồi nhận đã port Paper Atelier. CSS mới tiếp tục scope `.exam-entry`; không thay tokens toàn app hoặc redesign Help/Dashboard. Font stylesheet chuyển lên shell để direct `/login` cũng tải font và entry↔login không thêm link stylesheet mỗi view.

## 4. Router, shell và ownership của state

Đề xuất một layout route public **bên trong `SessionRoutes`** cho exact `/` và `/login`:

```text
AppRoutes
  /help -> HelpPage                         (giữ ngoài Auth bootstrap)
  * -> SessionRoutes                       (một Auth/profile owner)
       public layout -> PublicEntryShell
         / -> LandingRoute -> S00Hero view
         /login -> LoginPage -> Login view
       ProtectedRoute -> Dashboard / Stage1 / Stage2 / Stage3 / Export
       * -> /login                          (giữ wildcard)
```

- `PublicEntryShell` sở hữu main/frame, ambient, font link, một logo, một `EntryPaperLayer`, geometry refs và state motion thoáng qua. Có thể truyền API nhỏ qua `Outlet context`; chưa cần một global store/context thứ hai.
- `S00Hero` bỏ ownership logo/paper/font/ResizeObserver đã có, chỉ còn copy/CTA/loading view. Shell thay đúng trách nhiệm đó, không chồng thêm artwork lên S00 mốc A. Giữ class/semantic cần cho các tests hiện có hoặc cập nhật test theo hành vi mới.
- `LoginPage` giữ hooks/handlers/state Auth thật; tách view chỉ nếu cần để file gọn. View nhận props/callbacks, không đọc session từ fixture, không thêm service/provider mới. Giữ `profileState` từ parent.
- Frame flex cao theo viewport áp cho cả root và Login. Auth banner vẫn do SessionRoutes sở hữu và nằm trên public shell; phần còn lại của frame là host để đo tọa độ. Không gắn100dvh thứ hai dưới banner.
- Public shell không key theo pathname/location.key, nên img/logo không bị unmount khi đổi `/`↔`/login`. Location key chỉ nhận diện epoch motion. Khi rời sang Help/Dashboard, shell cleanup; Auth bootstrap giữ vòng đời hiện có, Help vẫn không khởi động Auth riêng.
- Artwork state không giữ token, profile, error API hoặc quyết định navigation. Auth redirect thành công vẫn do Login/guard hiện có; shell không tự gọi navigate Dashboard lúc animation kết thúc.

## 5. State và navigation contract

| Trigger / trạng thái | Presentation và chuyển cảnh | Invariant Auth/history |
| --- | --- | --- |
| Guest click CTA S00 bằng pointer | URL đổi `/login` ngay; shared paper tiến tới Login trong780ms, card/copy vào theo timeline | Không chờ780ms mới navigate; không OAuth hoặc POST từ CTA intro |
| Enter trên CTA | Login/giấy/logo vào pose cuối, focus đúng; không ép xem motion | Giữ semantics Link, không thêm handler Space giả hoặc simulate click Google |
| Direct `/login`, F5, OAuth callback, mở tab mới | S01 mới ở pose tĩnh; không flash S00 hoặc ảnh ở pose hero | Giữ URL/query/hash callback; SDK xử lý như hiện tại |
| Browser Back/Forward (POP) | Chọn ngay pose đúng của URL | Không replay timeline hoặc sửa history để giả flow prototype |
| Back link/logo ở S01, guest chủ động click pointer | Đề xuất reverse placement780ms từ pose đang thấy về S00; keyboard/reduced dùng tĩnh | Link `/` bình thường; khi ở S00 click logo cùng URL không tạo history trùng/replay |
| Ctrl/Cmd/middle-click | Không tạo intent trên tab nguồn; tab mới mở direct pose | Không preventDefault hoặc mutate trạng thái tab nguồn |
| Auth checking | Login hiện khôi phục phiên và khóa Google theo state; S00 giữ behavior mốc A | Không coi unknown là guest hoặc start bootstrap thứ hai |
| profile_pending / profile error | Loading/error/retry/sign-out trong card mới; giấy ở Login endpoint nếu tới bằng redirect | Raw SDK session chưa được đi Dashboard; retry là callback hiện có |
| verified authenticated | Tới Dashboard bằng replace như hiện tại; public shell hủy motion | Không đợi artwork; không thay return-to sau login trong lát này |
| reauth_required | Google vẫn bị khóa, có thông báo và sign-out local thật | Không dùng session cũ mở Library hoặc cho demo account |
| OAuth đang gửi / thất bại | Button/loading và lỗi thật trong card; nếu lỗi vẫn giữ Login | Không timer success650ms, không retry OAuth tự động từ decode/resize/history |
| Sign-out fail / SDK event đổi account | Feedback và state theo handlers/store; shell chỉ chọn pose URL hiện tại | Late effect/motion không đưa account cũ trở lại hoặc tự mở CTA đã bị business gate khóa |

Giữ `redirectTo: origin + '/login'` và `signOut({scope:'local'})`. Khi viết regression cho duplicate click, nếu phát hiện race thật ở gate local thì tái hiện và sửa tối thiểu trong Login; không lén thay giao thức/provider/Auth store để hợp animation. Native/fixture OAuth luôn ghi tách.

## 6. Timeline và geometry của shared paper

T0 là epoch của **intent điều hướng hợp lệ** được commit, lấy từ monotonic clock. Nhớ route nguồn và pose đang hiển thị trước commit; chỉ nhận intent nếu URL đích là cặp entry↔login và navigation không phải POP/redirect ngoài ý định. Không dùng một timer để trì hoãn route rồi một timer khác chạy artwork.

| Lớp | Thông số nguồn | Cách đưa vào CSS/WAAPI |
| --- | --- | --- |
| Giấy |780ms; progress `(0,0)`, `(120,.05)`, `(420,.7)`, `(660,.96)`, `(780,1)` | Giữ monotone Hermite/easing segments của PAPER_HERO_MOTION; không giãn đều hoặc thêm frame ảnh |
| Logo |450ms, ease(.22,1,.36,1); x/y/scale từ bảng visual | Transform cùng một link/logo, không animate kích thước layout mỗi frame |
| Copy | Reveal480ms; source sheetLeft x26, exit320ms | Xác định rõ tầng sở hữu transform; không áp biến thể source hai lần do vừa copy wrapper vừa copy child |
| Card Login |520ms từ y22/scale.975/opacity0 tới pose chuẩn | Card/form thật mount ngay, không disabled vì giấy đang chạy; action chỉ khóa theo Auth |
| CTA | Source dùng spring stiffness300, damping31, mass.9 | Lát cuối làm visual bridge không tương tác nếu tái hiện shared CTA; không tự thêm Framer hoặc gọi cubic-bezier là spring tương đương |

Geometry giữ cùng ảnh alpha1440×810/coordinate960×540 từ packet S00:

- Hero dùng `fitEntryHeroPaper()` hiện có. Login tách pure `fitEntryLoginPaper()` từ nguồn `fitLoginPaperRect`, đo anchor thật sau copy và host thật đã trừ banner.
- Login: `leftBleed=min(32,x,width×.05)`; `top=max(anchorY, hostHeight×474/915)`; `maxHeight=max(0,hostHeight+min(120,hostHeight×.13)-top)`; `scale=min(720/705,(anchorWidth+leftBleed)/705,maxHeight/535)`; rectangle x=`anchorX-leftBleed-255×scale`, y=`top-5×scale`, width=`960×scale`, height=`540×scale`.
- x/y của anchor tính theo layout không transform. Chốt target dimensions một lần rồi FLIP translate/scale từ source rect; không đo transformed target mỗi paint. Kết thúc giữ style endpoint, không snap về rect cũ khi hủy WAAPI.
- Decode/effect trễ nối elapsed theo T0. Quá780ms hoặc không còn route intent thì đặt endpoint, không replay. Nếu img chưa load, nội dung/form vẫn dùng được; fallback/hide theo packet S00. Không tạo ảnh thứ hai để che decode.
- Resize/height thay đổi do Auth notice: hủy phần chuyển còn lại và chốt rect mới phù hợp controls, không restart timeline. Rời tab tạm dừng paint nếu có loop; quay lại đọc deadline, quá hạn chọn endpoint. Reduced-motion đổi trong lúc chạy thì cancel và snap tới target.
- Rapid forward/reverse: intent mới chụp pose đang thấy trong cùng host trước khi cancel và dùng làm source mới; kết quả của animation/effect cũ không được ghi đè epoch mới. Browser POP vẫn chọn endpoint tĩnh.

Không nạp pack33/93 cho cặp S00/S01. Chưa thêm preload S01→S02 vì chưa có consumer Dashboard mới ở scope này. Giữ nguyên byte/hash asset packet S00.

## 7. Accessibility, outgoing content và CTA bridge

- Có một main, một h1 tương tác/đọc được và một Google button thật. Giấy/ambient/bridge không bao giờ nhận click hoặc focus. Không giữ view Login cũ với handlers còn sống chỉ để chạy exit.
- Nếu cần exit320ms cho copy cũ, chỉ giữ một visual-only snapshot của copy tĩnh: dùng div/span, `aria-hidden`, inert và pointer-events none; không clone Auth state, control, landmark hoặc h1. Xóa theo epoch/lifecycle, không có focus target ngoài màn.
- Khi CTA intro đổi sang Login, focus h2 “Đăng nhập” có tabIndex−1 ngay sau commit nếu focus vẫn thuộc view cũ/body. Nếu user đã focus control của Login thì giữ nguyên; không refocus sau decode, animation finish, poll hoặc profile error. Khi chủ động về S00 thì áp logic tương tự với heading Hero; direct load không tự giật focus.
- Google button giữ pending/disabled/retry state từ Auth. Nếu làm CTA bridge, bridge là layer trang trí giữa hai rect, không phải button/link thứ hai; không đưa source CTA handler lên bridge và không phát OAuth do double click vào vùng nút intro cũ.
- Lát CTA bridge cần kiểm riêng radius, label/icon chuyển, và tránh hai nút cobalt chồng nhau. Có thể sinh WAAPI keyframes từ spring300/31/.9 với finite deadline và endpoint chuẩn, nhưng cần đối chiếu native trước nhận cùng cảm giác source. Nếu chưa đạt thì ghi finding CTA pending; không tự hạ tiêu chí hoặc thêm dependency.
- Text alert và action retry/sign-out dài làm card tăng chiều cao phải còn cuộn tới được; không cắt thông báo để giữ screenshot default đẹp. Desktop-only không miễn kiểm zoom hoặc focus ring.

## 8. Task list triển khai theo lát

Đường dẫn file dưới đây tính từ `frontend/`, trừ docs được ghi riêng. Tất cả là dự kiến; chưa tạo trong lượt plan. Phần chi tiết này thay các placeholder S00-05..07 và phần Login trong UI2-07; không giao thêm Dashboard.

| Lát | File dự kiến | Acceptance và cách kiểm | Phụ thuộc |
| --- | --- | --- | --- |
| S01-00 — Baseline/Auth characterization | `src/features/auth/LoginPage.test.js`, `src/AppEntry.test.js`, `src/AppHelp.test.js` nếu cần; plan này | Ghi baseline OAuth args, pending/error, profile retry, sign-out scope/error, direct/callback và Help invariant; tests quan sát behavior, không khẳng định native Auth thật | Code S00 local hiện tại; kiểm lại head/diff provider trước code, không đợi PDF |
| S01-01 — Persistent public layout | `src/components/atelier/PublicEntryShell.jsx`, `src/App.jsx`, `src/features/entry/S00Hero.jsx`, `src/styles/entry.css`, shell test | Chuyển ownership logo/ảnh/font lên shell; static S00 không đổi; entry↔login không remount img/bootstrap; Help/protected/wildcard không bị bọc nhầm | S01-00; focused App tests, img node identity/subscription cleanup |
| S01-02 — Login presentation thật | `src/features/auth/LoginPage.jsx`, `LoginView.jsx` nếu cần, view test, `src/styles/login.css`, style import | Layout7/5/card/button/help/back/feedback theo bảng visual; bỏ consumer artwork/logo/footer cũ khỏi Login; handlers/guards thật giữ nguyên | S01-01; characterization tests, native static `/login` và mọi error/pending state |
| **Checkpoint L** | Packet đúng candidate head | S00 và direct S01 đều đúng visual source, đủ action Auth, chưa gọi full motion pass | Focused + lint/build; native desktop static; chưa cần live OAuth để nhận fixture behavior |
| S01-03 — Pure placement và timeline | `src/features/entry/entryPaperGeometry.js`, `entryPaperTiming.js`, geometry/timing tests | Thêm Login fit, Hero geometry không đổi, profile780 và logo450/card520 rõ; helper không import pack33/93/prototype | S01-01/02; test source landmarks, no NaN/invalid rect, timestamp/endpoint/elapsed trễ |
| S01-04 — Navigation intent/lifecycle | `PublicEntryShell.jsx`, `EntryPaperLayer.jsx`, `entryPaperPlacement.js`, placement test, `S00Hero.jsx` | Link ghi intent hợp lệ, cùng img, single epoch, cancellation/resize/hidden/reduced/direct/POP; không delay navigation hoặc ảnh hưởng Auth pending | S01-03; fakeclock/WAAPI + browser click/Back/F5; nếu vượt5file thì tách binding Back link vào lát tiếp |
| S01-05 — Copy/logo/card/focus | `PublicEntryShell.jsx`, `LoginView.jsx` hoặc LoginPage, `src/styles/entry.css`, `src/styles/login.css`, shell/view test | Reveal/exit/FLIP không duplicate landmark/control; logo một node; focus một lần và tôn trọng early input; form không chờ780ms | S01-04; Tab/Enter/ShiftTab, reduced/direct/history và rapid navigation, source/body height errors |
| S01-06 — Shared CTA fidelity | `EntryCtaBridge.jsx`, `entryCtaMotion.js`, motion test, shell, bridge CSS | Visual-only bridge; spring/geometry có kiểm, không intercept Google/Link; không duplicate actionable button hoặc OAuth | S01-05; native so source CTA, double click/early Google/resize/reduced/cancel; không đạt thì giữ finding, không nhận hoàn tất full transition |
| **Checkpoint M** | M2/phụ lục/HANDOFF và packet mới | S01 + transition của scope đã đạt trên đúng candidate, phần thiếu ghi riêng | Full frontend tests/lint/build, clone/build dependency check, native matrix bên dưới và Designer/user review |

Các tests thuần style lặp lại implementation không phải yêu cầu. Các lát lớn cần chia nhỏ tiếp theo trách nhiệm; không đổi Auth/store/client hoặc CSS toàn app “tiện thể”. Không commit theo gợi ý skill khi user chưa giao Git; user đang giao **plan**.

## 9. Matrix kiểm trước Ready

| Nhóm | Ca kiểm | Bằng chứng/điều kiện đạt |
| --- | --- | --- |
| Auth fixture | checking, profile_pending/loading/error/retry, reauth_required, OAuth pending/error, local sign-out error/success, SDK event và late result | Giữ args/guards/redirect/feedback hiện có; zero automatic OAuth từ shell/motion; một bootstrap owner, tối đa một subscription đang sống, StrictMode cleanup đúng |
| Navigation | pointer CTA, keyboard Enter, root/home/back link, POP/forward, direct Login/F5, modified click/tab mới, callback query/hash, wildcard, Help | Exact URL/history không bị timeline viết lại; Help không Auth calls; không Hero flash trên direct Login/profile redirect; không mất context callback |
| Geometry/motion | T0/120/420/660/780, logo450/card520, late effect/decode, rapid reverse, rời route sang Help/Dashboard, resize/notice height, tab hidden/overdue | Ảnh nguồn và node identity giữ nguyên; không stale epoch hoặc animation/image/listener còn sống sau cleanup; source geometry tests tách DOM/runtime measurement |
| Visual desktop |1366×650,1440×900/915,1920×1080; default/loading/error/profile fail/reauth; font ready/fallback | Copy/card/giấy/logo đúng source; không overlap controls; default không cuộn ngoài, trạng thái dài/zoom còn cuộn tới và dùng được retry/sign-out/Google |
| Keyboard/a11y | Tab/ShiftTab/Enter/Space theo native control, focus landing, early focus/click Google, reduced-motion đang bật/đổi giữa chừng | Một interactive view; focus rõ, không bị artwork hoặc animation-finish kéo lại; reduced/direct/POP không forced motion; không fake link Space semantics |
| Asset/build | Hash packet3asset; build dependency graph, fonts/resource load | Không ảnh clone/PNG cũ canonical, không PREVIEW/rawframes/pack33/93/local ignored tooling, không Framer/package thay đổi |
| Native Auth | Nếu có môi trường/account đã được user giao: Google redirect/callback/profile failure/retry và sign-out | Ghi riêng live với fixture; không nhận Node mock hoặc ảnh Login là OAuth/DB pass; không tự thao tác account/cloud để lấy evidence |

Trong `frontend/`, chạy focused tests theo lát, rồi `npm.cmd test`, `npm.cmd run lint`, `npm.cmd run build` trên code cuối; build hoàn tất mới kiểm asset output. Không chạy lại checks chỉ vì lưu Markdown plan. Native dùng product route/Docker được phép; không host prototype hoặc dùng surface khác vượt hạn chế file URL. Khi không kiểm được browser zoom/reduced, ghi pending đúng như packet S00 trước; viewport stress không thay native zoom200.

## 10. Điểm còn mở và bước tiếp

- **Đã đủ đầu vào để chuẩn bị implementation sau khi user giao code:** exact routes `/` và `/login`, packet assets S00, source layout/timing S01, Auth handlers và baseline tests. Không cần xin backend endpoint mới, guest Library hoặc PDF input.
- **Adaptation cần review khi xem bản dựng:** dùng Help thay demo Library; giữ label Google hiện tại trên style pill mới; card dài có thông báo thật; CTA bridge có đạt cảm giác spring source hay còn finding. Đây là review trên kết quả cụ thể, không phải thêm gate xin phép từng pixel.
- **Rủi ro cần kiểm sớm:** refactor shell làm remount Auth; vòng checking/profile redirect; double ownership paper/logo; CSS100dvh cộng banner; FLIP đo transformed target; CTA ghost kích hoạt OAuth; image decode trễ replay timeline; focus finish giật khỏi control user đang dùng.
- **Bước code đầu tiên đề xuất:** S01-00 characterization → S01-01 shell tĩnh → S01-02 Login thật → Checkpoint L. Sau đó placement/timeline/lifecycle và CTA fidelity → Checkpoint M. Chưa sửa source hoặc chạy demo S01 trong lượt này.

## 11. Kết quả implementation sau lệnh bắt đầu code

- **Refine tiếp theo theo user:** nâng artwork góc trái dưới sau phân tích khoảng hở native, tối đa48px/5%hostHeight và giới hạn theo copy anchor; giữ scale/x/timeline. Mức thực tế45,75px ở1440×915, khoảng20,73px ở1366×650. [Packet refine](evidence/ui-v2-s01-lift-20261130/README.md) là candidate mới hơn packet S01 đầu tiên; geometry source ở mục6 giữ làm baseline trước refine.
- S01-00..05 đã có source local và regression: `features/entry/PublicEntryShell.jsx` sở hữu một main/logo/ảnh/font cho hai route, `LoginPage.jsx` giữ handler thật và truyền state vào `LoginView.jsx`. Hero chuyển thành view; Help vẫn ngoài bootstrap. File thực tế nằm ở `features/entry/`, không tạo thêm namespace components/atelier hoặc layer ảnh thứ hai.
- Geometry/timing/lifecycle tách thành `entryPaperGeometry.js`, `entryPaperTiming.js`, `entryPaperPlacement.js`, `entryNavigation.js`. Paper780ms theo profile nguồn, logo450ms, card520ms; URL/form mount ngay. Tests kiểm late join, resize không replay, hidden deadline, cleanup, reduced toggle, node identity và một Auth owner. Direct/callback/POP/keyboard dùng pose tĩnh.
- S01-06 có `EntryCtaBridge.jsx` với spring lấy mẫu hữu hạn300/31/.9 và `EntryExitStory.jsx` visual-only, inert/aria-hidden, không handler Auth. Focus/pointer-down vào Google gỡ bridge; opacity override được release sau reveal để disabled state thắng. Đây chưa là chứng nhận tương đương Framer spring hoặc fidelity đã được Designer duyệt.
- Default native Chrome:1366×650,1440×915,1920×1080 không overflow ngang; card và Help trong viewport. Typography Login đã sửa specificity sau khi native phát hiện style Hero ghi đè. Pointer forward/reverse, keyboard Enter, Back/forward, reload/direct và focus Google đã kiểm. Native tìm được duplicate key giữa story/CTA; đã namespace key, thêm regression và kiểm lại không có console error mới.
- Full frontend tests/lint/build và asset output được ghi ở [packet S01](evidence/ui-v2-s01-20261130/README.md). Kết quả fixture không thay live OAuth/DB. Native reduced toggle/hidden/rapid interruption/zoom200 và error-state layout, source motion comparison/Designer/user acceptance còn pending, nên chưa đánh dấu Checkpoint M Ready hoặc toàn matrix đạt.
- Không đổi package/backend/prototype, không thêm dependency, không nạp pack33/93. Không stage/commit/push/merge. Bản Vite product tại `http://127.0.0.1:3014/login`; Docker3000 cần rebuild source local bằng `./scripts/dev.ps1 up -NoWatch` khi kiểm, chưa có Docker evidence ở mốc này.

**Completion:** S01 và shared-paper đã implementation, automated checks và native guest checks có phạm vi cụ thể; phần nghiệm thu/runtime còn mở ở packet. **Creativity:** tái sử dụng Paper Atelier với Auth thật, chưa tuyên bố thiết kế mới, native smoothness hoặc hiệu quả sử dụng đã đo.

## 12. Plan hiện phần đáy artwork theo ảnh user mới

### 12.1. Yêu cầu và bằng chứng

User gửi hai ảnh để chỉ rõ **phải thấy phần đáy của khối giấy**, rồi yêu cầu lập plan độ cao phù hợp. Ảnh1 thấy đường gấp dưới và bóng, ảnh2 phần dưới còn bị cắt. Đây là yêu cầu tiếp theo thay tiêu chí chỉ nhích lên ở refine trước; không nhận lần nâng46px đã hoàn thành yêu cầu mới.

Đã xem hai attachment `codex-clipboard-9376d6e1-b27e-4e68-9023-ff8d56edaafc.png` và `codex-clipboard-d4df2ea9-f824-47c5-a74c-c35328a2413a.png`, canonical `frame-0000.webp`, PNG fallback, source geometry/placement/CSS và [số đo native trước](evidence/ui-v2-s01-lift-20261130/README.md). Lượt lập plan này không mở thêm native QA hoặc sửa runtime.

- Hiện1440×915: image bottom974,63, còn vượt viewport≈59,63px.1366×650: bottom713,76, vượt≈63,76px. Nâng thêm một hằng số không giải quyết đồng thời yêu cầu hiện đáy và khoảng hở với chữ trên màn thấp.
- Đọc alpha của canonical1440×810: bbox alpha>0 `[356,3,1440,810]`; threshold8 `[371,7,1440,810]`. Tọa độ logical960×540 có y trên≈2 và y dưới540. Dùng bounds này làm giới hạn bảo thủ để viewport không cắt thêm phần dưới ảnh, không chỉ đo đỉnh giấy theo mốc5 cũ.
- Ảnh nguồn có alpha đục ở cạnh phải/dưới do dải giấy kéo ra ngoài canvas. Mục tiêu visual là **đáy khối gấp chính và bóng dưới giống ảnh1**; không hứa khôi phục phần dải giấy ngoài asset. Khi native kiểm phải phát hiện đường cắt cạnh asset nếu lộ sau fit; không nghiệm thu chỉ vì rectangle đã vào màn. Không đổi asset hoặc vẽ bổ sung trong plan này.

### 12.2. Vùng đặt và thuật toán đề xuất

Chọn khoảng hở đề xuất **32px dưới copy** và **24px trên đáy vùng hiển thị**. Giữ bố cục7/5, logo, card và typography. Ưu tiên scale hiện tại; chỉ giảm khi vùng giữa hai giới hạn không đủ. Không tăng ảnh trên màn cao hoặc ép tất cả viewport cùng mức dịch chuyển.

1. Đo đáy `EntryStory` thật bằng layout không transform, sau khi font/layout sẵn sàng. `copyBottom = storyRect.top + storyRect.height`. Không suy copyBottom từ anchor-gap45px như patch trước.
2. Tính `H` là chiều cao phần host thực sự nhìn thấy sau banner; không dùng toàn window khi Auth banner chiếm chỗ. Nếu host vượt viewport do min-height/scroll, cắt theo phần viewport đang thấy. Mọi rect đổi về cùng hệ tọa độ host.
3. `T = copyBottom + 32`, `B = H - 24`. Với alpha logical y trong `[2,540]`, chiều cao nội dung ảnh là `538 × s`. Chọn `s = min(preferredScale, widthCap, (B-T)/538)` khi vùng hợp lệ. `preferredScale` là scale trước refine full-bottom, không lấy từ bounding rect đang animate và không nhân lặp scale qua mỗi resize.
4. Clamp đỉnh alpha vào `[T, B - 538×s]`, dùng vị trí preferred hiện tại nếu còn nằm trong khoảng. Image top = alphaTop−2×s, image size960×s /540×s. Đây thay công thức `hostHeight + bleed` và lift5%/48px trong nhánh Login; không chồng thêm một translateY CSS sau WAAPI.
5. Giữ registration trái `imageLeft = anchorLeft - leftBleed - 255×s` để khi giảm scale khối giấy vẫn neo cùng vùng trái. Kiểm cạnh phải không vào card. Geometry Hero không thay đổi.
6. Resize/copy hoặc banner đổi chiều cao: đo lại, hủy phần motion còn lại và chốt target mới theo lifecycle hiện hành, không replay780ms. Direct/back/keyboard/reduced vẫn dùng target mới tĩnh. Invalid/zero layout không tạo NaN hoặc giữ animation cũ; đo lại khi layout hợp lệ.

Không giảm font/gap của copy hoặc đẩy Login card để lấy chỗ cho artwork. Khi màn thấp, giảm chiều cao artwork thay vì đưa nó lên sát chữ. Đây là adaptation geometry được đề xuất theo yêu cầu thấy đáy, chưa là source đã code hoặc user chốt pixel cuối.

### 12.3. Kích thước dự kiến để review

Ước tính từ số đo native đã lưu, không phải đo bản implementation mới. Gap32/24px là proposal. Y tính từ đầu host không có banner; font/notice thực tế có thể làm target đổi.

| Viewport | Image top dự kiến | Cao ảnh dự kiến | Đáy ảnh | Giảm scale so hiện tại |
| --- | --- | --- | --- | --- |
|1440×915 |≈359px |≈532px |891px |≈3,5% |
|1366×650 |≈314px |≈312px |626px |≈22,3% |
|1920×1080 |≈505px |≈551px |1056px |0%, dịch lên thêm≈2px |

Ở1440, việc nâng ảnh kết hợp giảm nhẹ chiều cao cho phép giữ32px giữa chữ và alpha,24px dưới toàn frame. Ở1366, chỉ nâng thêm sẽ vi phạm khoảng hở; giảm chiều cao là điều kiện cần của phương án. Giữ artwork làm nền hỗ trợ, card đăng nhập tiếp tục là tác vụ chính.

### 12.4. Task list và acceptance

| Task | File/phạm vi | Acceptance | Kiểm và phụ thuộc |
| --- | --- | --- | --- |
| [x] S01-BOTTOM-01: fit trong vùng hữu hạn | `entryPaperGeometry.js`, regression hiện có trong `entryMotion.test.js` | Bounds alpha không vượt B; copy gap≥32px theo layout; ưu tiên giữ scale nhưng giảm đủ trên màn thấp; Hero bất biến | Đã kiểm containment/invalid/3viewport;36ca parity prototype. Phụ thuộc plan này |
| [x] S01-BOTTOM-02: nối phép đo và lifecycle | `entryPaperPlacement.js`, lifecycle test sẵn có | Đo story/bounds host không transform; observer theo copy và host; resize không replay, một img và epoch | Fixture reflow/banner/invalid/recovery/cleanup đạt; native product transition/resize đạt. Prototype cùng fit, marker và observer; xem mục13 |
| [ ] S01-BOTTOM-03: kiểm native và chốt evidence | Packet mới dưới `docs/tasks/evidence/`, mục12 này và HANDOFF | Thấy đáy khối gấp + bóng như ảnh1, khoảng dưới24px; không lộ đường cắt asset xấu/overlap/card drift; endpoint static và transition khớp | Chrome1366×650/1440×915/1920×1080, pointer/direct/reduced/resize và lỗi/banner dài. Phụ thuộc02 |

**Checkpoint trước nhận hoàn tất:** khi được giao implementation, trong `frontend/` chạy focused tests và full tests/lint/build, build xong kiểm asset output. Nếu lỗi nạp dependency cũ tái hiện, giữ log và xác minh, không suy full pass từ packet cũ. Sau đó chụp so cùng viewport/state trước/sau, native kiểm đáy chính chứ không chỉ img box. Giữ pending live Auth/zoom hoặc native matrix chưa thực sự kiểm; Designer/user review trên bản cụ thể, không nhận plan là visual pass.

**Phạm vi của lượt plan:** geometry/placement/test và docs bàn giao liên quan, chưa sửa source khi lập mục12. User sau đó giao code **cả prototype**; cập nhật phạm vi implementation ở mục13. Giữ WIP và untracked; không commit/push/merge, Auth/backend/package, S00 hoặc tạo artwork mới.

**Completion:** có bounds/tính toán/task/acceptance cụ thể để làm hiện đáy, chưa implementation. **Creativity:** điều chỉnh cách fit thiết kế hiện có theo vùng nhìn thấy, không là artwork hay thiết kế mới đã nghiệm thu.

## 13. Implementation hiện đáy trên cả hai bản

Theo lệnh user bắt đầu sửa code và sửa cả `ui-walkthrough_v2`, đã triển khai fit mục12 trên sản phẩm và prototype. Runtime product đổi geometry/placement, prototype đổi `paperPlayback.js`/marker copy trong `S01Login.jsx`; không đổi ảnh, dependency hoặc timeline. Build tạo PREVIEW mới, không sửa bundle tay. Scripts local cần cho checks được khôi phục từ commit trước khi untrack, vẫn ignored; không tự đưa lại vào Git.

[Packet hiện hành](evidence/ui-v2-s01-bottom-20261130/README.md):660tests sản phẩm/lint/build đạt;64tests prototype/build/verify142assets đạt;36ca geometry hai bản khớp. Native product1440×915 image cao531,96px,1366×650 cao312,15px,1920×1080 cao551,49px, đều chừa≈24px dưới frame. Đáy khối gấp/bóng thấy đủ; transition endpoint/focus/console đã kiểm. Khoảng với copy≈32px, có sai số offset layout dưới1px khi đo native.

S01-BOTTOM-03 đã có automated checks và native product; giữ chưa tick vì native prototype file URL bị chặn, native error/reduced/zoom chưa đủ và finding **S01-EDGE-01** còn mở: dải giấy bên phải lộ cạnh crop sẵn trong nguồn khi hiện toàn frame. Không tự tái tạo ảnh hoặc nhận Designer/user acceptance. Checkpoint chưa là full visual approval dù yêu cầu hiện đáy khối chính đã có trên native sản phẩm. Handoff/README/ASSETS đã cập nhật, chưa commit/push.

## 14. Đóng gói commit theo lệnh user

30/11/2026: user giao bắt đầu lượt commit. Product runtime/tests/assets đã commit `383b941`; prototype source/README/ASSETS/PREVIEW đã commit `b78773d`. Tài liệu kế hoạch, snapshot nhánh, changelog và các packet checks được đóng gói riêng trong commit docs tiếp theo. Các ghi nhận “chưa commit” ở mục trước mô tả checkpoint lịch sử; source candidate đã kiểm không đổi khi đóng gói.

Giữ prototype `plans/`, `reviews/`, `scripts/` ignored/local, không force-add hoặc đưa lại các export cũ. Log tạm không được dẫn ở `docs/tasks/evidence/s01-focused-latest.txt` giữ local ngoài commit; các packet có link trong plan được lưu cùng tài liệu để giữ bằng chứng trước/sau. Chưa push/merge/PR hoặc nâng trạng thái nghiệm thu.
