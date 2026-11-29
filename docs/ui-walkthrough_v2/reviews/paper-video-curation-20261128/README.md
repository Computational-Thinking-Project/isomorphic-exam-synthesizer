> Update 2026-11-29: legacy motion assets were retired. Current UI uses ui-v002. Source frames remain; candidate selection metadata is stored with its curation review. The material below records the earlier checkpoint.

# Chắt lọc motion giấy S01–S02 — v001, 28/11/2026

**Kết luận: pending. Chưa đủ điều kiện duyệt asset cuối để tích hợp website.**

User giao bắt đầu chọn và chỉnh bộ 300 frame đã tách từ video Flow. Nguồn là
`assets/motion/s01-s02/frames-v001/frame-0000.webp` đến `frame-0299.webp`,
1440x810, 30 frame/giây, tổng 16.781.724 byte. Không chỉnh hoặc ghi đè nguồn.

## Bản để duyệt

- Mở [REVIEW.html](REVIEW.html): video gốc/ứng viên, kéo từng frame, bước trước/sau,
  mốc lỗi và ảnh artwork gốc. Trang có JS/CSS inline, không fetch JSON hay cần server.
- [candidate-v001.mp4](candidate-v001.mp4): 211 frame liên tiếp `0000..0210`,
  thời lượng 8 giây, 211/8 = 26,375 frame/giây. Giãn thời gian không tạo thêm
  thông tin chuyển động hoặc sửa hình khối. MP4 là bản mã hóa lại để xem thử.
- [source-review.mp4](source-review.mp4): mã hóa lại đủ 300 frame, 10 giây.
- [Manifest](../../assets/motion/s01-s02/candidate-v001/manifest.json): tham chiếu
  từng file nguồn và SHA256, `approved=false`. Không nhân bản 211 ảnh sang folder mới.
- [audit.json](audit.json): phép đo toàn bộ 300 frame, hash nguồn và các mốc số.
- [verification.json](verification.json): kiểm tính toàn vẹn, mapping và MP4.

## Đã quan sát và xử lý

Đã xem bảng 30 frame lấy mỗi 10 frame, keyframe lớn tại 0000/0100/0219/0235 và
12 frame liên tiếp theo bước 3 tại 0126..0159. Chưa nhận đã xem từng frame full-size
hoặc phát thử native Chrome. Phép đo khác biệt RGB ở 96x54 chạy trên cả 300 ảnh;
đây là chỉ báo để tìm điểm cần xem, không phải thước đo chất lượng hình khối.

| ID | Bằng chứng | Kết luận / xử lý |
| --- | --- | --- |
| F01 | Frame 0223, 7,433s: mean absolute difference 43,860; frame 0224 có hơn 20% pixel đen | Cú đổi nền lớn nhất. Loại `0223..0299`; chừa vùng đệm `0211..0222`. |
| F02 | Nguồn 0000 cắt dải đuôi ở mép phải; từ 0100 quạt trải tới mép trái; 0219 không có lề hai bên | Thiếu hình ngoài biên. Crop/scale/padding không phục hồi được chi tiết đã mất. Chưa sửa pixel. |
| F03 | 0126..0159: dải cuộn thu hẹp và đi ra mép phải, phần quạt hiện riêng; mực xuất hiện trên các mặt quạt | Chưa chứng minh cùng một dải giấy mở ra thành quạt. Giữ nguyên chuỗi giữa để duyệt; không loại lẻ frame nhằm che lỗi. |
| F04 | Trước 0223 vẫn có nền kem/mặt sàn đục; cuối nguồn có viền cắt dưới giấy | Không phải alpha. Bản chọn chỉ tránh cú đổi nền, chưa tạo asset tách nền. |
| F05 | Các frame đầu biến đổi ít | V001 giữ dáng đầu để duyệt; có thể rút đầu sau khi chốt cơ chế chuyển động. |

Chỉnh sửa đợt này là **cắt đoạn thời gian và giãn nhịp thành 8 giây**, không chỉnh
bitmap hoặc nội suy. Trạng thái nguồn và ứng viên được giữ tách biệt. Chưa thay
PREVIEW, chưa xóa thêm 3D, chưa đổi flow ứng dụng thành scroll, chưa commit/push.

## Tiêu chí cần chốt tiếp

1. Chấp nhận hay sửa cơ chế dải cuộn đi ra mép phải ở F03.
2. Dáng đầu/cuối có thể nối với artwork S01/S02 mà không nhảy hình hay không.
3. Nếu giữ nguồn này, cần xử lý nền và phần thiếu ngoài biên nhất quán cả chuỗi.
   Sửa AI từng frame riêng chưa phải phương án bảo đảm tính liên tục.
4. Chỉ đánh dấu approved sau khi user duyệt đúng candidate/range và các lỗi nền,
   cắt mép, hình khối đã được xử lý hoặc được user chấp nhận rõ trong phạm vi dùng.

## Tái tạo

Từ `docs/ui-walkthrough_v2`, dùng Node có sẵn và FFmpeg user cung cấp:

```powershell
node scripts/audit-paper-video.mjs "D:\ffmpeg-8.0.1-essentials_build\bin\ffmpeg.exe"
node scripts/prepare-paper-review.mjs "D:\ffmpeg-8.0.1-essentials_build\bin\ffmpeg.exe" --html-only
node scripts/verify-paper-review.mjs "D:\ffmpeg-8.0.1-essentials_build\bin\ffprobe.exe"
```

Bỏ `--html-only` chỉ khi hai MP4 đầu ra chưa tồn tại; script từ chối ghi đè video.
Ảnh contact sheet chỉ là bằng chứng xem nhiều frame cùng lúc, không phải frame
đã chỉnh để dùng trong sản phẩm. Chưa kiểm phát video/seek thực tế trên Chrome.
