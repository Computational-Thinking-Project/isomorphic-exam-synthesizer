# S01 → S02: motion gói trong khoảng chuyển màn

> Dọn asset 29/11: media/pilot dư và study cũ đã loại theo manifest ở
> `reviews/asset-prune-20261129`. Metadata/log dưới đây là lịch sử; xem
> [danh mục hiện hành](../../ASSETS.md) để xác định runtime và nguồn đang giữ.

> Snapshot MP4 trước alpha. Runtime hiện dùng canvas 33 frame RGBA, vẫn 1,1 giây;
> xem [handoff mới](../paper-alpha-integration-20261129/README.md).

User yêu cầu motion chỉ diễn ra khi chuyển giữa hai màn. Bản cũ không chạy 300
frame trong UI: runtime dùng 211 frame / 8 giây, còn placement chỉ 1,1 giây.

## Đã đổi

- `assets/motion/s01-s02/ui-v003`: 33 frame / 30 fps / 1,100 giây, chọn đều từ
  clean v002 0000–0210, gồm chính xác hai đầu. Không nội suy hoặc thêm hình AI.
- MP4 431.511 byte; hai poster 85.546 byte, tổng 517.057 byte. Poster byte-identical
  bản trước. Bản 8 giây lưu tại `before-ui-v002`, không được UI import.
- `paperTiming.js` dùng chung thời lượng giữa encode, chuyển anchor và deadline.
- Preload clip từ S01. Khi điều hướng, deadline bắt đầu ngay; lỗi/tải trễ/buffering
  không làm motion kéo dài sau chuyển màn. Hết 1,1 giây giữ poster cuối.
- Tab ẩn tạm dừng media nhưng không gia hạn deadline; kiểm đồng hồ thực khi hiện
  lại để chống timer bị trình duyệt throttle. Rời màn vẫn cleanup; direct S02,
  bàn phím/reduced motion dùng ảnh tĩnh. Không thay focus hoặc khóa thao tác.
- S00, bố cục, palette và vùng nền đục của video giữ như bản trước.

## Kiểm và giới hạn

Xem `verification.json` và transcript trong folder này sau build/verify.
Đã chạy: 15/15 test logic PASS, build PASS (1.952 modules), verify PASS (17 asset,
12 PNG inline). PREVIEW 8.976.984 byte, SHA256
`269dc7f06c37a23fe31ea8ed7964020cbf68fe7fd8b0ddc599b81451e8ce4a93`.
FFprobe xác nhận 33 frame / 30 fps / 1,100 giây / 960×540. Đối chiếu SHA256 đủ
300 frame gốc và 300 frame clean với manifest trước đó: không đổi. Study độc lập
giữ nguyên hash `440635ea1b6886625265d7a8639b2a713468708218cf1517e7fd7f51243c4f80`.
Test chạy trong Node với media/clock/geometry giả lập. Metadata video kiểm bằng
FFprobe; hash nguồn/frame và endpoint được đối chiếu. Không thay browser QA.

Chưa kiểm playback thực, độ mượt/codec/layout trên Chrome; chưa user duyệt.
Việc lấy mẫu nhanh hơn có thể làm bước biến dạng trông gấp hơn; cần xem PREVIEW
để đánh giá nhịp mới. Chưa sửa crop, nền đục hoặc vùng vá của nguồn Flow.

Nhánh `feat/ui-walkthrough_v2`, HEAD `efed79b`, walkthrough vẫn untracked.
Không sửa frontend sản phẩm/backend; không commit/push.
