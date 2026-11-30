# S01 và chuyển cảnh S00–S01 trên sản phẩm

Ngày30/11/2026, UTC+7. Branch `feat/integrate-ui-walkthrough-v2-stage1`, HEAD `7c1007f`, **candidate là source local chưa commit**. Fingerprint file ở [source-sha256.json](source-sha256.json). Đây là kiểm implementation của FE, chưa là Designer/user acceptance hoặc GitHub approval.

## Kết quả

- `/login` dùng Login Paper Atelier: grid7/5, typography/giấy/logo/card theo walkthrough. Nút Google, profile/retry/reauth/local sign-out dùng handler sản phẩm hiện có. Help thay link demo Library; không có timer đăng nhập mock.
- `PublicEntryShell` là public layout chung cho exact `/` và `/login`, sở hữu một main, ảnh giấy, logo và font stylesheet. Node identity và một Auth owner được kiểm trong Node DOM fixture; Help giữ ngoài bootstrap. Không đổi backend, SDK callback, package/dependency hoặc source prototype.
- Chuyển route ngay khi click. Paper780ms dùng monotone Hermite theo mốc0/120/420/660/780, logo450ms, card520ms. CSS/WAAPI dùng epoch của navigation intent; late placement nối elapsed, resize chốt endpoint, hidden deadline/cancel/reduced có cleanup. Không đo FPS từ lịch keyframes.
- CTA bridge là visual-only, inert/aria-hidden/pointer-events none, spring lấy mẫu hữu hạn300/31/.9. Focus/pointer-down Google gỡ bridge. Không nhận spring này tương đương toàn bộ Framer runtime hoặc fidelity đã được duyệt.

## Automated checks trên source cuối

Trong `frontend/`:

| Lệnh | Kết quả | Log |
| --- | --- | --- |
| `npm.cmd test -- --test-concurrency=1` |659pass,0fail/cancel/skip/todo;2suites | [tests.txt](tests.txt) |
| `npm.cmd run lint` | Exit0, max-warnings0 | [lint.txt](lint.txt) |
| `npm.cmd run build` | Exit0;1950modules,42,57s | [build.txt](build.txt) |

Baseline trước S01:649pass. Mười test mới kiểm OAuth options/pending/feedback, profile retry/local sign-out error, entry intent/geometry/timing/lifecycle, persistent node/Auth identity và reduced toggle. Test identity đồng thời bắt duplicate React key của các lớp story/CTA. Fake DOM không là native layout/SDK/DB evidence.

Build xong mới đối chiếu output:3asset có SHA256 khớp manifest nguồn; logo64.687byte, paper317.974byte, fallback1.022.690byte, tổng1.405.351byte. Không thêm packet ảnh cho S01, pack33/93, rawframes hoặc prototype tooling. Kiểm import source không phụ thuộc walkthrough/Framer; package không đổi. Không có U+00B7 trong source entry/Login mới. `git diff --check` đạt; Git có nhắc LF→CRLF, không có lỗi whitespace.

Output: `index-8yuvFTyV.js`1.161,75kB (gzip338,61kB), `index-4l8DNr7Y.css`97,29kB (gzip22,31kB). Build vẫn có chunk-size warning; chưa tối ưu bundle trong scope này.

## Native Chrome đã kiểm

Kiểm **product Vite** tại `http://127.0.0.1:3014/` và `/login`, không host prototype hoặc vượt chặn file URL. Phiên guest, không gọi đăng nhập Google thật. Screenshot1440×915 và1366×650 đã xem trực tiếp trong tool, chưa lưu thành ảnh artifact.

| Viewport | Card Login (x/y/w/h, px làm tròn) | Kết quả |
| --- | --- | --- |
|1366×650 |831/220/460/260 | Card, Google, Help trong viewport; không overflow ngang |
|1440×915 |901/342/460/296 | Typography Login48px/body16px; giấy neo thấp/trái, không che controls |
|1920×1080 |1136/421/460/303 | Card trong viewport; title48px; không overflow ngang |

- Pointer Back link S01→S00 và CTA S00→S01 đổi URL đúng; quan sát transform giấy đang chạy sau commit, Login đã hiện. Đây là kiểm vận hành cơ bản, chưa là đo frame cadence/hiệu năng hoặc duyệt cảm giác motion.
- Keyboard Enter ở Back/CTA dùng pose tĩnh, focus vào heading đúng màn. Tab từ heading Login tới Google: focus-visible true, opacity1, bridge không còn. Không kích hoạt OAuth để lấy screenshot.
- Browser Back/forward và reload/direct Login dùng pose tĩnh; một h1, canonical paper/logo tải thành công.
- Native phát hiện CSS Hero ghi đè typography Login, đã sửa specificity và kiểm lại48/16. Native cũng phát hiện trùng key giữa outgoing story và CTA, đã namespace key, thêm regression; kiểm lại vòng pointer chuyển cảnh không còn console error mới (sau reload log0).
- Viewport override đã reset; giữ tab Login làm preview. Kết nối điều khiển Chrome có lúc báo timeout sau reload, nhưng đọc trạng thái mới xác nhận route đã đổi; không dùng surface khác để vượt lỗi.

## Phần còn mở

- Native OAuth redirect/callback/profile/retry/sign-out/account switch và DB: fixture chỉ kiểm logic, chưa có live acceptance.
- Native error/reauth/long notice layout, zoom200, reduced-motion toggle, hidden tab và rapid interruption; các ca lifecycle liên quan có automated coverage nhưng không gán thành native pass.
- So sánh cảm giác CTA/paper với source và Designer/user review; chưa Checkpoint M Ready. Không có số đo FPS, decode latency hoặc peak memory.
- Docker3000 chưa rebuild/kiểm ở mốc này. Preview3014 chạy source local; để manual check container, chạy từ repo root trong PowerShell: `./scripts/dev.ps1 up -NoWatch`, rồi mở `/` và `/login` trên cổng3000. Không coi container cũ là code mới đã chạy.
- S01→S02, Dashboard mới, S03 và các màn sau chưa port. Không commit/push/merge hoặc gửi tin.

**Completion:** implementation S01/transition có checks và native guest coverage ở trên, acceptance còn mở. **Creativity:** giữ thiết kế Paper Atelier đã chọn; chưa có bằng chứng hiệu quả sử dụng hoặc novelty mới.
