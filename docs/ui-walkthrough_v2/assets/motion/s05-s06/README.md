# S05 — source, master clean và runtime loop

## Runtime hiện hành - 02/12/2026

Theo plan user đã chốt, đã nối `ui-video-v001/motion.mp4` vào S05:
H2641280×720/24fps/190frame/7,916667s, video-only,2.084.357bytes.
`poster-start.webp` lấy frame0; `poster-still.webp` lấy frame96 cho reduced motion,
media/autoplay lỗi và error screen. Hai poster cùng16:9/camera/nền với video.
[Manifest](ui-video-v001/manifest.json) giữ SHA nguồn/output và phương pháp.

Derivative chuẩn hóa nền về#F7F3E8 bằng background plate, bảo vệ gương và phần
giấy/mực rõ, hiệu chỉnh nền lẫn ở rìa giấy mờ liên tục và giữ độ tối bóng tương đối.
Không crop, retime hoặc thay pose. Một số rìa giấy trong nguồn vốn rất mờ;
không có bảo đảm foreground toàn bộ bit-exact trên derivative nén H264.
Kiểm band nền trống phía trên: p95 sai số tối đa3trước encode,4sau encode
(mục tiêu ban đầu3sau encode chưa đạt ở mọi frame). Runtime feather10–12CSSpx;
đã xem trên canvas thật và hơn10vòng browser. Chưa user nghiệm thu derivative mới.
[Bàn giao](../../../reviews/s05-loop-background-layout-20261202/README.md).

## Lịch sử xử lý watermark

02/12/2026: user đã duyệt clip trong `source/` và giao xóa watermark góc phải dưới.
Tên thư mục `s05-s06` giữ như user cung cấp; lượt xử lý watermark chỉ xử lý media, không nối
chuyển màn hoặc sửa UI/runtime/Figma.

| File | Vai trò |
| --- | --- |
| [source/frames-v001.mp4](source/frames-v001.mp4) | Nguồn đã được user duyệt, giữ nguyên byte |
| [MP4 đã xử lý](video-clean-v001/s05-s06-clean-v001.mp4) | Bản xem H2641920×1080/24fps/190frame, giữ AAC gốc |
| [Master lossless](video-clean-v001/s05-s06-clean-v001-master.mkv) | FFV1RGB/video-only cho bước tách frame sau này |
| [Manifest](video-clean-v001/manifest.json) | Source/output SHA256, phương pháp, vùng sửa và kết quả kiểm |

Video190frame/24fps =7.916667s; MP4 có audio nên container dài7.930s như nguồn.
Không thêm/bớt frame hoặc thay motion. Nền đục giữ nguyên. Watermark được thay
bằng nền nội suy từ hai dải sạch cùng hàng của chính frame hiện tại, với mask mềm
trong vùng x1690/y850/w100/h100. Ngoài vùng này, RGB decoded của master khớp nguồn
trên toàn bộ190frame. MP4 là bản nén mất dữ liệu, không có bảo đảm bit-exact như master.

Đã xem contact sheets và frame native của MP4, kiểm riêng đoạn cuối giấy/bóng đi
sát vùng sửa. User đã duyệt source; bản clean chưa có xác nhận nghiệm thu riêng.
[Báo cáo/evidence](../../../reviews/s05-s06-watermark-20261202/README.md).
Chưa tích hợp runtime hoặc commit/push từ lượt xử lý này.
