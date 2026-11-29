# S01 → S02: alpha đã nối vào UI

> Sau snapshot này, S00/S01 đã chuyển sang cùng ảnh alpha và một layer di chuyển,
> thay phần PNG/timer cũ. Xem [handoff mới](../paper-shared-hero-20261129/README.md).

User yêu cầu nối alpha mới. Chỉ prototype `docs/ui-walkthrough_v2`, nhánh
`feat/ui-walkthrough_v2`, HEAD `efed79b`, walkthrough vẫn untracked; không commit/push.
Việc cho nối không đồng nghĩa user đã duyệt matte cuối.

## Thay đổi

- Runtime `assets/motion/s01-s02/ui-alpha-v001`: 33 lossless WebP RGBA 960×540,
  đúng mapping của bộ matte 1440×810. Premultiplied Lanczos downsample bằng FFmpeg
  để tránh trộn màu nền vào viền khi thu nhỏ. Không sửa bộ source/matte trước.
- Tổng encode 8.351.014 byte. Ước tính RGBA khi đủ ảnh: 68.428.800 byte (65,3 MiB),
  chưa gồm cache/canvas/JS hoặc overhead trình duyệt và không phải profiling peak.
  Encode vượt guard dự kiến 8 MB; giữ lossless và đặt guard 9 MB. Finalize mode chỉ
  ghi manifest cho đúng 33 output chưa có manifest, không encode/ghi đè frame.
- `paperAssets.js` nhúng 33 URL vào portable. `FlowPaperLayer.jsx` dùng ảnh đầu/cuối
  cùng bộ alpha, canvas trong suốt, bỏ MP4/poster đục/nền và góc bo của artwork.
  Poster ẩn khi canvas hiện; clearRect trước mỗi draw để không chồng pose cũ.
- Nạp 3 ảnh đồng thời từ S01, giữ qua S02, rời cặp màn hủy queue và bỏ tham chiếu.
  Direct S02/keyboard/reduced motion dùng endpoint tĩnh, không khởi tạo toàn bộ pool.
- Controller dùng clock điều hướng 1100 ms chung với placement. Decode trễ trước
  deadline nối vào đúng frame hiện tại; sau deadline không được paint/phát muộn.
  Canvas hoặc decode lỗi về ảnh cuối, không khóa thao tác/focus. Không set React
  state theo từng frame; RAF chỉ chạy trong motion, dừng khi ẩn tab/đóng/rời màn.
  Quay lại tab sau deadline không restart, kể cả timer bị throttle.
- S00, logo, layout S01/S02 và workflow khác giữ nguyên. Không thêm dependency,
  không đưa Blender hoặc thư viện 3D trở lại.

## Bằng chứng và giới hạn

- 21/21 test controller/loader/painter/placement đã qua trong Node với clock,
  Image/DOM/canvas giả lập: thứ tự 33 frame, deadline/late decode, lỗi, dispose,
  hidden tab, queue concurrency/cancel, clear-before-draw, reduced motion và FLIP.
- `asset-verification.json`: đủ 33 RGBA/size/alpha/hash, source không đổi, so
  premultiplied resize với Pillow (ngưỡng mean alpha <1, RGB vùng opaque <2 trên
  thang 8-bit). Đây là guard resampling, không phải điểm chất lượng matte.
- Đã xem ba ảnh ghép source-resize/runtime ở 0000/0105/0210 trên nền kem và tối;
  không phải screenshot UI. Bản matte vẫn còn các hạn chế ở handoff asset trước.
- Build PASS 1.983 modules; verify PASS 47 asset/12 PNG/33 frame payload và hash,
  không MP4/poster đục trong bundle. PREVIEW 19.426.625 byte, SHA256
  `e2a4ba5524f3362105bfd67c1d1b156e0a77d59af33c2b80e9c909f2bcddd8bf`.
  Study giữ `440635ea1b6886625265d7a8639b2a713468708218cf1517e7fd7f51243c4f80`.
  Gói lớn hơn baseline 8.976.984 byte vì nhúng toàn bộ alpha. Bằng chứng tại
  `verification.json`, `tests.txt`, `build.txt`, `verify.txt`.

Chưa kiểm native Chrome: playback/paint/FPS, chuyển nhanh/đổi tab, focus/Tab,
reduced motion thực, geometry/overflow/zoom 200%, decode memory thực. Không dùng
server/CDP/surface khác để vượt chặn local-file đã có. Chưa user duyệt matte/motion.

Mở `../../PREVIEW.html`, S00 → S01 rồi nhấp chuột **Mở thư viện đề để xem thử**.
Kiểm không còn khung nền chữ nhật hoặc hai pose chồng nhau; hết 1,1 giây đứng ở
pose quạt. Direct S02 và dùng bàn phím/reduced motion phải tĩnh; rời sớm/quay lại
không còn frame/timer cũ. Thư viện và CTA luôn dùng được trong lúc motion chạy.
