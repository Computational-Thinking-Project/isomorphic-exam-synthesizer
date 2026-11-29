# S01 → S02: tích hợp UI từ Flow v002

> Lịch sử bản 8 giây. Đã thay bằng ui-v003 / 33 frame / 1,1 giây theo
> [bàn giao mới](../paper-transition-short-20261129/README.md). Checklist pause/resume
> bên dưới chỉ áp dụng trong khoảng chuyển màn; quá hạn giữ poster cuối.

Mở `../../PREVIEW.html`. Từ S00 tới S01 rồi nhấp chuột **Mở thư viện đề để xem thử**.
Nút Google vẫn là mô phỏng cũ. Chỉ sửa prototype `ui-walkthrough_v2`, không nối Auth/backend.

## Đã tích hợp

- Native MP4 8 giây, 211 frame 0000–0210 từ `frames-clean-v002`, 960×540, không âm thanh.
- Poster S01 là frame đầu, S02 là frame cuối. Layer artwork dùng chung để chuyển giữa hai anchor trong 1,1 giây; không phủ chữ/nút bằng video toàn màn hình.
- Video, hai poster tổng 1.687.377 byte, được nhúng vào PREVIEW. Không tải/decode toàn bộ 211 WebP lossless trong UI.
- Nội dung thư viện hoạt động độc lập với video. Direct S02, quay lại từ màn khác, bàn phím hoặc reduced motion dùng poster cuối.
- Đổi tab tạm dừng và tiếp tục đúng thời điểm. Rời màn hủy timer/listener/phát. Lỗi media, autoplay hoặc stall chuyển poster cuối.
- Nền đục được giữ trong khung artwork bo góc. Không nhận đã tách alpha hoặc sửa crop nguồn. S00 giữ artwork và chuyển cảnh cũ.

## Kiểm đã chạy

- `node --test scripts/test-paper-playback.mjs`: 12/12 đạt, mô phỏng media/clock/visibility/ResizeObserver, 16 kích thước anchor.
- `npm run build`: PREVIEW portable, 12 PNG gốc, 2 poster WebP và MP4 tự nhúng.
- `npm run verify`: kiểm runtime media đúng hash/nguồn/timeline và giới hạn 4 MB; không model/runtime Blender; JS inline hợp lệ; không URL Figma tạm hoặc dấu phân cách bị cấm.
- `scripts/prepare-paper-ui.mjs` kiểm SHA256 211 frame đầu theo manifest v002 trước encode. FFprobe: 960×540, 211 frame, 8,000s. Nguồn frame không bị ghi đè.
- `verification.json` ghi số byte/hash PREVIEW và giới hạn kiểm. Không có browser screenshot hoặc kiểm FPS/native codec/layout thực.

## Cần kiểm thủ công trên Chrome

1. S00 → S01 → nhấp mở thư viện: không có hai artwork chồng lâu, clip phát một lần, kết thúc giữ hình quạt.
2. Tìm kiếm/tạo bộ đề trong lúc clip chạy: UI đáp ứng ngay, rời S02 không còn clip/timer cũ. Lặp lại S01 → S02 và replay ở DevJumpBar.
3. Mở trực tiếp S02 và quay lại từ S03: thấy poster cuối, không tự phát clip.
4. Dùng Tab/Enter và bật reduced motion, kể cả bật giữa clip: chuyển ảnh tĩnh, không khung video đen.
5. Đổi tab rồi quay lại: thời điểm clip giữ nguyên khi ẩn. Resize trong lúc artwork di chuyển: không chồng chữ/nút.
6. Kiểm 1366×650, 1440×900, 1920×1080 và zoom 200%. Bộ preview vẫn dành cho desktop, chưa nhận đạt mobile.
7. Kiểm vùng dấu ở 0120–0170 và 0176–0189: còn có thể mềm/khuyết cạnh hoặc chênh sắc nhỏ.

Đây là bản tích hợp để user duyệt, chưa nghiệm thu hình ảnh/motion cuối. Không commit/push.
