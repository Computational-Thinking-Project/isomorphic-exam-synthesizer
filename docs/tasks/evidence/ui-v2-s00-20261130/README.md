# S00 product entry — mốc A, 30/11/2026

Branch `feat/integrate-ui-walkthrough-v2-stage1`, base HEAD `7c1007f`; source thay đổi còn local, chưa commit/push. Phạm vi là S00 Hero trên `/` và navigation/Auth gate thật. [Plan chi tiết](../../UI_WALKTHROUGH_V2_S00_PLAN.md).

## Đã triển khai

- Root entry có Paper Atelier Hero, logo/giấy nguồn, đúng copy và CTA tới `/login`. `/login`, Help, protected URLs, wildcard và OAuth handlers hiện có được giữ.
- Dùng Auth bootstrap/profile của `SessionRoutes`; checking không flash Hero đầy đủ, profile pending tới Login, verified user tới Dashboard. Bootstrap lỗi vẫn xem Hero công khai được và giữ retry; không mở quyền truy cập dữ liệu.
- CSS `.exam-entry` có scope riêng, một ảnh giấy alpha full-res, ResizeObserver và listener cleanup. Font stylesheet được render ở Hero, không nạp font qua wrapper Auth hoặc Help. Không thêm dependencies, sửa backend, prototype hoặc S01 presentation.
- Ba binary được copy nguyên byte và có manifest provenance/hash. Build phát hành đúng ba asset entry; không phát hành pack33/93. Điều này là kiểm output build, chưa là network trace đầy đủ.

## Checks thực tế

- Baseline trước sửa source: `npm.cmd test -- --test-concurrency=1`, **638 pass**, khoảng92giây. Baseline không được dùng làm kết quả candidate.
- Candidate: [tests.txt](tests.txt), **649 pass, 0 fail/skip**, khoảng112giây. Node harness giả lập DOM, Auth và HTTP; các ca mới kiểm entry/CTA, deferred bootstrap/profile, retry, stale sign-out, direct/callback/wildcard, fallback ảnh, StrictMode và asset/geometry.
- `npm.cmd run lint`: exit0, không warning.
- `npm.cmd run build`: exit0, **1940modules**. JS `1,155.10kB`, CSS `92.02kB`; Vite giữ cảnh báo chunk>500kB. Không nâng giới hạn cảnh báo để giấu kết quả.
- SHA256/bytes ba binary trong `frontend/dist/assets` khớp manifest nguồn; không có frame pack mới ngoài `frame-0000`.
- Diff whitespace và kiểm U+00B7 ở source entry/CSS đạt. Không chạy script prototype bị ignore hoặc tái sinh PREVIEW.

## Native Chrome đã quan sát

Kiểm qua Chrome extension/computer-use trên **product Vite** `http://127.0.0.1:3014/`, không host lại file prototype để vượt chặn file URL. Server sandbox ban đầu không phục vụ được Chrome; đã dừng server đó và chạy lại Vite ngoài sandbox bằng quyền được cấp, chỉ bind loopback. Native checks dưới đây chạy sau khi trang kết nối thành công.

| Viewport | Quan sát |
| --- | --- |
|1440×915|Không overflowX/Y, CTA trong màn; paper decoded1440×810, font status loaded, ảnh S00 được quan sát trực tiếp |
|1366×650|Không overflowX/Y, CTA trong màn; đã xem screenshot desktop thấp |
|1920×1080|Không overflowX/Y, CTA trong màn, ảnh giấy đã load; đã đo DOM, không lưu screenshot riêng |
| Khoảng742×367 (layout stress, không phải mobile design) | Trang cao620px, có thể scroll tới CTA và bấm sang Login; không gọi phép kiểm này là native zoom200 |

- `document.fonts.check` xác nhận Plus Jakarta Sans800 và Newsreader italic700; DOM có hai ảnh đã load là canonical paper và logo. Không thấy fallback đang hiển thị.
- Tab từ link logo tới CTA: focus href `/login`, outline solid. Enter đi `/login` và hiện nút Google thật; không bấm Google hoặc đăng nhập. Back về `/` hiển thị lại S00.
- Console error log trong lần kiểm product: rỗng. Đây là quan sát tại lượt kiểm, không phải toàn bộ matrix errors của browser.
- Viewport override đã reset; tab product giữ mở làm preview. Không sửa setting/profile Chrome hoặc dữ liệu cloud.

## Pending và giới hạn

- Mốc B shared-paper780ms sang **S01 mới** chưa triển khai; Login vẫn là UI sản phẩm trước đó. Không nhận navigation hiện tại là full transition S00→S01 theo source.
- Browser zoom shortcut không đổi được DPR/viewport qua công cụ hiện có; **native zoom200 chưa xác minh**. Reduced-motion toggle, screen reader, full network waterfall, native bootstrap/profile fail và account-switch chưa kiểm trực tiếp; các nhánh Auth được kiểm bằng fixture Node.
- Không có live OAuth/DB hoặc user/Designer visual acceptance. Screenshot được xem trong browser tool tại lượt kiểm, chưa được lưu thành file trong packet này.

Bước tiếp: user xem mốc A, sau đó nối S01 presentation/anchor và mốc B nếu được giao. Không tự commit/push hoặc bắt đầu port Dashboard/Stage1 controller từ việc hoàn thành Hero.
