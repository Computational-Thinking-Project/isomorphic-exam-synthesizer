# Vector migration — điểm vào review kỹ thuật

Ngày: 05/12/2026. Trạng thái: **brief đã soạn, chưa có phản hồi review**. Người cung cấp thiết kế: Trung Anh / Philip (`philip-kkk`). Người nhận review dự kiến: Bội Anh (`htbaax`) và AI của Bội Anh; chưa ghi nhận đã nhận việc hoặc Accepted.

## Phạm vi lượt này

User giao Bội Anh **review kỹ thuật trước**, chưa giao triển khai prototype hoặc frontend. Gói này bổ sung đầu vào cho review, không đổi phân công sản phẩm, API hoặc quy trình nhóm.

Đích migration đã chọn: giữ Paper Atelier, thay toàn bộ raster/video/chuỗi frame **trang trí giao diện** bằng SVG, CSS/DOM và Canvas có vẽ lại theo kích thước. PDF, ảnh người dùng tải lên và screenshot bằng chứng không thuộc yêu cầu loại bỏ raster. Chưa có artwork hoặc renderer mới từ gói tài liệu này.

## Baseline phải phân biệt

| Nguồn | Trạng thái / cách dùng |
|---|---|
| Nhánh `feat/frontend-vector-migration`, code baseline `b7f9278` | Đã chứa PR144 qua merge `b9aef39`; PR head trước merge là `c0a16d0`. Dùng source thực trên nhánh làm căn cứ hành vi |
| Dependency commit `521d3c2` | Thêm GSAP3.15.1 và @gsap/react2.1.2; chưa có motion SVG/Canvas mới |
| Docs baseline `c801abc` | Đưa RULES/DESIGN lịch sử tháng10 vào Git. Không suy thời điểm commit là thời điểm mọi thông số đã được chọn lại |
| Prototype `docs/ui-walkthrough_v2/` | Local-only/ignored. Clone repo không cung cấp thư mục này; không yêu cầu reviewer phải có ổ đĩa hoặc context của Philip |
| Figma và artwork cũ | Tham khảo có phiên bản, không phải code đã tích hợp hoặc nghiệm thu tính khả thi |
| Lượt flat integration đã bỏ | Không coi kết quả test/registration của lượt cũ là bằng chứng cho baseline hiện tại |

Khi bắt đầu review, ghi HEAD thực tế; các SHA trên là checkpoint, không thay yêu cầu kiểm working tree hiện tại. Không tự merge, đổi nhánh hoặc khôi phục lượt integration cũ để khớp tài liệu.

## Quyết định thiết kế hiện hành cho migration

- Phong cách warm editorial/tactile paper: kem ấm, giấy ngà lì, bạc ấm, nâu; cobalt có chủ đích. Giữ nhận diện Exam Mirror.
- UI/controls dùng Plus Jakarta Sans. Accent Newsreader đã có ở hero là ngoại lệ hiện hữu, không mở rộng chữ nghiêng vào màn đọc/duyệt đề. Font công thức/đầu ra in không bị thay bởi gói này.
- Desktop chuẩn1440×915; kiểm thêm1366×650 và1920×1080. Không mở thiết kế mobile.
- Không dùng dấu chấm giữa U+00B7 làm separator UI.
- S06 theo hướng mới kết thúc với hai thẻ phẳng. Đây là đích migration; reviewer phải ghi pose thực trong baseline, không nhận code hiện tại đã phẳng chỉ từ brief.
- Chấp nhận minh họa2.5D có cấu trúc để giữ tinh thần giấy–gương; không yêu cầu tái tạo từng pixel/nếp giấy của ảnh render.
- Không tự đổi gate duyệt, readiness, auto-next hoặc progress. Giữ phạm vi Đại số không cần hình vẽ; fixture không phải contract nghiệp vụ.
- Chưa ép đồng bộ style toàn bộ màn trong lượt review kỹ thuật này.

## Nguồn màu để review

Các giá trị dưới đây chép từ [config.css](../../../frontend/src/styles/config.css), chỉ làm mốc đối chiếu vật liệu, không phải lệnh grade lại toàn ứng dụng:

| Vai trò | Mốc |
|---|---|
| Canvas | `#f7f3e8` |
| Cobalt | `#304c9d` |
| Cobalt hover | `#263f86` |

Nâu/giấy/bạc phải đối chiếu token và CSS đúng vùng trong source. Không dùng palette trắng–zinc/vàng hoặc Inter body của preview03 tháng10 để ghi đè hướng trên. Trước triển khai, Designer cần giao gallery vật liệu đã chọn và token đầy đủ; thiếu đầu vào thì ghi rõ, không tự sáng tác contract.

## Quy luật nút CTA chính (chuẩn từ S00)

Áp dụng thống nhất mẫu nút CTA chính của màn S00 (`.entry-cta` trong [S00Hero.jsx](../../../frontend/src/features/entry/S00Hero.jsx) và [entry.css](../../../frontend/src/styles/entry.css)) cho các nút hành động chính, chuyển bước hoặc khởi tạo tác vụ ở các màn hình tiếp theo trên nền sáng Paper Atelier (`#f7f3e8` / `#fbf7ee`). Mỗi vùng tác vụ chỉ có một CTA chính nổi bật theo quy chuẩn dưới đây:

- **Phạm vi và ngoại lệ:** Dùng cho CTA chính trên nền sáng; không áp dụng cho nút phụ dạng viền/giấy, nút cảnh báo hoặc thử lại màu đỏ (`#b43c2e`), và CTA đặt trên nền tối Walnut (`#3d291a`, vốn dùng nền sáng `#fbf7ee` chữ `#1d1813` như `.s00-final-cta-btn`).
- **Hình khối, kích thước và chữ:** Bo tròn dạng pill (`border-radius: 999px`), chiều cao chạm tối thiểu `48px` cho CTA nổi bật (hoặc tối thiểu `40–44px` với biến thể gọn trong card/form), `padding: clamp(12px, 1.8vh, 15px) 26px`, bố cục `inline-flex; align-items: center; gap: 12px`. Font `Plus Jakarta Sans`, `font-weight: 600`, `line-height: 1.3`, giữ sentence case tự nhiên (không viết in hoa toàn bộ).
- **Màu sắc và chiều sâu:** Nền Cobalt `#304c9d`, chữ ngà `#fbf7ee`, đổ bóng hai lớp `0 3px 8px #1d181324, 0 10px 22px #304c9d47`.
- **Tương tác và chuyển động:**
  - Transition: `transform 200ms cubic-bezier(.2, .8, .2, 1)` trên nút và `transform 200ms ease` trên icon `<svg>`.
  - Hover: nền chuyển `#263f86`, nút nhấc nhẹ `translateY(-1px)`; với icon mũi tên đi tiếp (`ArrowRight` đặt sau nhãn), icon trượt sang phải `translateX(4px)`.
  - Active: nén nhẹ `translateY(0) scale(.985)`.
  - Focus: `outline: 2px solid #304c9d; outline-offset: 5px` trên `:focus-visible`.
  - Disabled: giảm độ mờ (`opacity: 0.45–0.5`), tắt nhấc/trượt icon và không cho nhấn.
  - Reduced motion (`@media (prefers-reduced-motion: reduce)`): tắt `transition` và `transform` trên cả nút lẫn `<svg>`.
- **Điều hướng theo trạng thái đăng nhập (CTA mở đầu luồng):** Khi CTA đưa người dùng từ vùng công khai vào không gian làm việc, đích phải gắn động theo phiên (`authenticated ? '/dashboard' : '/login'`), không đưa người dùng đã đăng nhập quay lại qua màn Login.

## Quy luật thông báo pop-up góc phải trên (Toast chuẩn từ S00–S04)

Áp dụng thống nhất hệ thống thông báo pop-up nổi góc phải trên qua component dùng chung [AtelierToast.jsx](../../../frontend/src/components/AtelierToast.jsx) (`AtelierToastStack` / `AtelierToast`) và [toast.css](../../../frontend/src/styles/toast.css) cho toàn bộ thông báo phản hồi/trạng thái ngắn từ S00–S04 và các màn hình sau, tuyệt đối không chèn thông báo inline làm xô đẩy hay nhảy bố cục trang:

- **Vị trí, kích thước và tầng hiển thị:** `.atelier-toast-stack` dùng `position: fixed; top: 88px; right: clamp(16px, 2.2vw, 32px); z-index: 90; width: min(380px, calc(100vw - 32px));` — nằm ngay dưới header Walnut (`76px`) và nằm dưới modal dialog (`z-index: 100+`). Container stack đặt `pointer-events: none`, từng thẻ `.atelier-toast` đặt `pointer-events: auto` để không cản click vào vùng làm việc xung quanh; đặt `<AtelierToastStack>` ở cấp ngoài cùng màn hình (ngoài các khối có `transform` hoặc `animation`) để `position: fixed` luôn căn theo viewport.
- **5 tone màu Paper Atelier:** Nền mặc định giấy ngà `#fbf7ee`, viền trái nhấn `3px`, font `Plus Jakarta Sans` (`13px`), bo góc `14px`, đổ bóng ấm Paper Atelier:
  - `loading` và `info`: viền trái và icon Cobalt `#304c9d`.
  - `success`: viền `#2a5e4b`, icon Forest `#2a5e4b`.
  - `warning`: nền `#fdf8ee`, viền Ochre `#aa6627`, chữ `#48443b`, icon `#aa6627`.
  - `error`: nền `#fdf2ef`, viền Crimson `#b43c2e`, chữ `#8f2e22`, icon `#b43c2e`.
- **Phân tách phạm vi Toast vs Inline:**
  - **Dùng toast pop-up:** thông báo tiến trình ngắn ("Đang chuyển đến Google…", "Đang khôi phục phiên đăng nhập…", "Đang mở phiên…", "Đang tải tệp lên…", "Đang lưu thông tin phiên…"), phản hồi kết quả thao tác ("Đã xóa đề nháp.", "Đã nạp … câu nguồn."), và lỗi thao tác/xác thực/đăng xuất kèm nút phục hồi gọn (`.atelier-toast-action` như `Hủy`, `Thử lại`, `Tải lại danh sách`, `Thử mở lại`, `Kiểm tra trạng thái`).
  - **Giữ inline trong nội dung:** cảnh báo ngữ cảnh gắn trực tiếp với dữ liệu/form hoặc gate chặn chuyển bước (`BlueprintStatusCard`, cảnh báo bản đọc chưa cập nhật `state.isInputDirty`, gate `!isBlueprintReady`, cảnh báo trùng mã đề `identicalVersionsWarning`, ghi chú `hadShuffleOptions`, trạng thái rỗng/lỗi toàn vùng danh sách và hộp thoại xác nhận).
- **Chuyển động và khả năng tiếp cận:** Trượt nhẹ vào từ bên phải (`atelierToastIn`, `220ms cubic-bezier(0.22, 1, 0.36, 1)`) và trượt ẩn (`atelierToastOut`, `180ms`) khi hết elapsed time; tắt animation khi `@media (prefers-reduced-motion: reduce)`. Không dùng nút đóng `×` bắt người dùng tự tắt. Timer chỉ kích hoạt trong môi trường trình duyệt, tự dọn khi unmount, và tự tạm dừng bộ đếm lẫn thanh tiến trình `2.5px` sát đáy khi rê chuột (`hover`) hoặc đặt focus (`focus-within`). Giữ `role="alert"` cho lỗi, `role="status"` và `aria-live="polite"` cho tiến trình/thông báo thường, giữ `id` liên kết `aria-describedby` khi lỗi gắn với trường nhập liệu.

### Phân loại thời gian tồn tại theo loại thông báo (`TOAST_DURATIONS_MS`)

| Loại / Tone | Ngữ cảnh sử dụng | Thời gian tồn tại | Quy tắc thanh đếm ngược & tạm dừng |
|---|---|---|---|
| `loading` | Tiến trình đang chạy ("Đang chuyển…", "Đang mở phiên…", "Đang tải tệp lên…") | Không tự tắt (`null`) | Không hiện thanh đếm ngược; tự tắt khi tác vụ hoàn tất hoặc hủy |
| `success` | Xác nhận hoàn tất ngắn ("Đã xóa đề nháp.", "Đã nạp … câu nguồn.") | `3500 ms` | Thanh `#2a5e4b` sát đáy; tạm dừng khi `hover` / `focus-within` |
| `info` | Thông báo thông tin chung ("Phiên đăng nhập đã kết thúc…") | `4500 ms` | Thanh `#304c9d` sát đáy; tạm dừng khi `hover` / `focus-within` |
| `warning` | Cảnh báo nhẹ ("Đã dừng chờ khởi tạo phiên mới…") | `6000 ms` | Thanh `#aa6627` sát đáy; tạm dừng khi `hover` / `focus-within` |
| `error` | Lỗi thao tác / nhập liệu không kèm nút phục hồi | `7000 ms` | Thanh `#b43c2e` sát đáy; tạm dừng khi `hover` / `focus-within` |
| Toast có `actions` | Lỗi/cảnh báo kèm nút phục hồi (`Thử lại`, `Tải lại danh sách`, `Thử mở lại`, `Kiểm tra trạng thái`) | `10000 ms` | Thanh đếm ngược theo màu tone; tạm dừng khi `hover` / `focus-within` để không mất nút khi bấm |

### Checklist review PR (căn cứ ghi Finding M4)

Khi review các PR frontend mới hoặc mở rộng màn hình sau S04, FE developer / reviewer dùng các tiêu chí dưới đây để đối chiếu và lập finding theo mẫu M4 nếu phát hiện vi phạm:

1. **Hiển thị đúng vị trí, không xô đẩy bố cục:** Thông báo trạng thái ngắn hoặc lỗi thao tác phải dùng `AtelierToastStack` / `AtelierToast` nổi góc phải trên (`z-index: 90`, `pointer-events: none` trên stack), không chèn banner inline đẩy nội dung xuống dòng.
2. **Phân tách đúng Toast vs Inline:** Cảnh báo ngữ cảnh gắn dữ liệu/form hoặc gate chặn bước (`BlueprintStatusCard`, bản đọc chưa cập nhật, `!isBlueprintReady`, trạng thái rỗng/lỗi toàn danh sách, modal xác nhận) phải giữ inline.
3. **Đúng phân loại `elapsed time` và không đòi hỏi tự tắt:** Không gắn nút đóng `×` thủ công; tuân thủ bảng `TOAST_DURATIONS_MS` (`loading` không tự tắt, `success` `3500 ms`, `info` `4500 ms`, `warning` `6000 ms`, `error` `7000 ms`, có `actions` `10000 ms`), truyền `resetKey` nếu toast tái sử dụng cùng slot khi nội dung đổi.
4. **Tạm dừng, dọn timer và A11y:** Phải tạm dừng khi `hover` / `focus-within`, dọn timer khi unmount, giữ `role="alert"` / `role="status"`, `aria-describedby` và hỗ trợ `prefers-reduced-motion: reduce`.
5. **Nút CTA Cobalt chuẩn S00:** Dùng pill `999px`, `Plus Jakarta Sans` weight `600` (sentence case), màu `#304c9d` / hover `#263f86`, nhấc `-1px` + icon mũi tên đi tiếp trượt phải `4px`, focus ring `#304c9d` (`offset: 5px`), guard `:disabled` và `prefers-reduced-motion: reduce`.
6. **Skeleton Loader cho màn tải dữ liệu (không chặn bằng spinner toàn màn):** Màn hình đang tải dữ liệu lần đầu hoặc F5 phải dùng `AtelierSkeleton` (`SkeletonBlock` / `SkeletonText` / `SkeletonRegion`, nền giấy ấm `#ece4d3`, anti-flash `120ms`, `prefers-reduced-motion: reduce`, `aria-busy="true"` + `aria-hidden="true"` trên khối trang trí). Không thay spinner trong nút mutation hay tiến trình AI/upload (`S05`, `BlueprintStatusCard`); khi đụng vào màn thuộc Giai đoạn 2–3 thì phải rà và thay spinner toàn màn bằng skeleton khớp bố cục.

## Quy luật Skeleton Loader chuẩn Paper Atelier (và Heads-up Giai đoạn 2–3)

Thay vì khóa cả màn hình bằng icon quay `Loader2` / `RefreshCw` giữa trang gây nhảy bố cục khi dữ liệu về, dùng thống nhất bộ primitive [AtelierSkeleton.jsx](../../../frontend/src/components/AtelierSkeleton.jsx), stylesheet [skeleton.css](../../../frontend/src/styles/skeleton.css) và test [AtelierSkeleton.test.js](../../../frontend/src/components/AtelierSkeleton.test.js):

- **Bề mặt và chuyển động giấy ấm:** Nền khối `#ece4d3`, dải shimmer `1.5s` theo tông `#fbf7ee`, kèm fade-in trễ `120ms` (`atelierSkeletonReveal`) để phản hồi dưới `120ms` không bị chớp tắt. Khi `@media (prefers-reduced-motion: reduce)`, tắt toàn bộ animation và giữ khối tĩnh dịu mắt.
- **Khớp hình học và khả năng tiếp cận:** Bo góc skeleton khớp với thẻ thật; mỗi cụm bọc bằng `<SkeletonRegion label="...">` (`role="status"`, `aria-busy="true"`, chữ trạng thái ẩn `.atelier-sr-only`) và gắn `aria-hidden="true"` cho mọi khối trang trí.
- **Phân tách phạm vi Skeleton vs Spinner:**
  - **Dùng Skeleton:** màn đọc dữ liệu (danh sách bộ đề, chi tiết phiên S03, ma trận cấu hình S04, đối chiếu S06, xem trước S07, xuất tệp, ngân hàng đề, thống kê, cài đặt, auth guard).
  - **Giữ Spinner / Progress / Motion:** nút đang ghi dữ liệu (`Tạo bộ đề`, `Lưu`, `Nhân bản`, `Xóa`, OAuth) để khóa double-submit; tiến trình AI S05 (`Stage2ProgressPage`), phân tích blueprint (`BlueprintStatusCard`) và tải tệp có `%` (`Stage1SourcePanel`).

### Lộ trình triển khai & Heads-up cho FE Dev

| Giai đoạn | Trạng thái | Màn hình / File đích | Yêu cầu bố cục skeleton (Heads-up) |
|---|---|---|---|
| **Giai đoạn 1** | Đã triển khai | Nền tảng ([AtelierSkeleton.jsx](../../../frontend/src/components/AtelierSkeleton.jsx)) + **S02** (`DashboardPage.jsx`), **S03** (`Stage1Route.jsx`), **S04** (`Stage2ConfigPage.jsx`) | 4 thẻ folio S02; tiêu đề + pill + panel tab/dropzone S03; double-bezel `.s04-tray` + 4 pill chọn mã đề S04 |
| **Giai đoạn 2** | **Chưa làm (Heads-up)** | **S06** ([Stage3ReviewPage.jsx](../../../frontend/src/features/stage3-review/Stage3ReviewPage.jsx)) | Mô phỏng thanh chọn mã đề, dải số câu hỏi và **hai mặt giấy đối chiếu song song**; giữ `aria-busy="true"` trong lúc chờ chi tiết câu |
| **Giai đoạn 2** | **Chưa làm (Heads-up)** | **S07** ([Stage3PreviewPage.jsx](../../../frontend/src/features/stage3-preview/Stage3PreviewPage.jsx)) | Mô phỏng thanh điều khiển phía trên và khung tờ đề A4 bên dưới thay cho spinner giữa màn |
| **Giai đoạn 2** | **Chưa làm (Heads-up)** | **Xuất PDF** ([SessionExportPage.jsx](../../../frontend/src/features/export/SessionExportPage.jsx), [ExportFiles.jsx](../../../frontend/src/features/export/ExportFiles.jsx)) | Mô phỏng thẻ tóm tắt phiên và 3–4 hàng tệp PDF tải xuống; giữ nguyên nút spin khi đang nhấn tải hoặc đóng gói |
| **Giai đoạn 3** | **Chưa làm (Heads-up)** | **Ngân hàng đề** ([BankPage.jsx](../../../frontend/src/features/bank/BankPage.jsx)), **Thống kê** ([StatisticsPage.jsx](../../../frontend/src/features/statistics/StatisticsPage.jsx)), **Cài đặt** (`ExamMetadataForm.jsx`), **Auth Guard** ([ProtectedRoute.jsx](../../../frontend/src/features/auth/ProtectedRoute.jsx)) | Grid/bảng ngân hàng đề + chi tiết đề gốc/biến thể ở Bank; các ô KPI + biểu đồ ở Thống kê; form 2 cột ở Cài đặt; khung app shell nhẹ khi `checking` phiên đăng nhập |

> **Lưu ý cho FE dev khi mở rộng Giai đoạn 2–3:** Kiểm tra trước toàn bộ unit test hiện hành tìm chữ `Đang tải…` / `role="status"` / `aria-busy` ở file đích (như `Stage3Review.test.js`, `Stage3PreviewPage.test.js`, `SessionExportPage.test.js`) trước khi thay spinner, bảo toàn label ẩn qua `<SkeletonRegion label="...">` và tránh dùng `.className` trong test chạy trên `domHarness.js`.

## Cách bắt đầu

1. Đọc [AGENTS](../../../AGENTS.md), [CONTRIBUTING](../../../CONTRIBUTING.md), [WORKFLOW](../../review/WORKFLOW.md) và [M4/M5](../../review/TEMPLATES.md#m4). Workflow hiện giữ trạng thái proposed/pilot như nguồn, không tự nâng thành policy mới.
2. Đọc baseline và quyết định trong file này.
3. Đọc [technical review packet](TECHNICAL_REVIEW.md) và [danh mục thư viện](LIBRARIES.md).
4. Review độc lập; phân biệt quan sát source, quan sát browser, đề xuất và phần chưa kiểm. Kết luận review không phải GitHub Approve hoặc user nghiệm thu.

[Hướng dẫn và prompt khởi động cho AI của Bội Anh](../../../agents/htbaax/README.md). Kết quả trả theo mục đầu ra của technical review packet; hiện chưa có phản hồi, chưa ghi Accepted hoặc giao code.

## Những gì đã có / còn thiếu

- Đã có dependency nền và code PR144 để review. Clone khác cài theo lockfile bằng `npm ci` trong frontend; node_modules không được chia sẻ qua Git.
- Chưa có source React Bits/SpotlightCard hoặc Heroicons trong repo; chưa cần chúng để review khả thi SVG/CSS/Canvas.
- Chưa có gallery vector, renderer mới, benchmark mới hoặc review từ Bội Anh.
- Reviewer có thể bắt đầu từ source tracked. Nếu cần so pixel/nhịp prototype, yêu cầu snapshot có version hoặc pack chia sẻ; ghi phần đó là thiếu input thay vì đoán hoặc mở nhầm walkthrough lịch sử.

Figma tham khảo: [file Exam Mirror](https://www.figma.com/design/nHswO8ZzqeHIOOucNBY3OO/). Node Inward Depth187:1331 là checkpoint nghiêng cũ; không dùng làm bằng chứng endpoint phẳng mới. Ghi node/version thực sự đã mở nếu có quyền truy cập.

## Thứ tự sau review — chưa giao triển khai

Designer xử lý input/finding → duyệt gallery vật liệu và pose → FE pilot trên prototype → kiểm trên desktop → bàn giao pack có version để tích hợp frontend. Việc chọn người triển khai và bắt đầu code cần giao việc tiếp theo; Bội Anh hiện nhận phạm vi review kỹ thuật.
