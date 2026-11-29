> Update 2026-11-29: legacy motion assets were retired. Current UI uses ui-v002. Source frames remain; candidate selection metadata is stored with its curation review. The material below records the earlier checkpoint.

> Dọn asset 29/11: media/pilot dư và study cũ đã loại theo manifest ở
> `reviews/asset-prune-20261129`. Metadata/log dưới đây là lịch sử; xem
> [danh mục hiện hành](../../ASSETS.md) để xác định runtime và nguồn đang giữ.

# S01–S02: watermark retouch v001

300 frame mới ở frames-clean-v001; giữ nguyên 300 frame gốc. Vùng xử lý x1265 y635, 80×80 px. FFmpeg xuất lossless WebP. Kiểm SHA256 nguồn và RGB ngoài vùng vá đạt 300/300.

Mở REVIEW.html để so sánh và xem candidate-clean-v001.mp4: frame 0000–0210, 8 giây. Chưa duyệt motion; vùng vá có thể mềm/khác nếp giấy khi phóng lớn. Không sửa crop, chữ hay chuyển động từ video AI. Không tích hợp PREVIEW.html.

Pipeline dùng scripts/retouch-paper-watermark.mjs và direction-plan.json (hướng cạnh được ước lượng từ gradient ảnh, làm mượt theo thời gian). Chạy retouch trước, verify-paper-watermark.mjs sau; script từ chối ghi đè folder output. calibration/ và các script clean/probe/calibrate/derive là thử nghiệm bị loại, không dùng cho output này. Mask MIT trong calibration/ chỉ phục vụ thử nghiệm, license/provenance đi kèm; pipeline cuối không dùng mask bên ngoài.

PREVIEW SHA256 lúc kiểm: 507d408e0a6778bdf1d0eb6572586184d70621eab80d0dad246c2b95fa56cd88. Kiểm bằng metadata/hash và xem các ảnh mẫu; chưa chạy trang review trong browser.
