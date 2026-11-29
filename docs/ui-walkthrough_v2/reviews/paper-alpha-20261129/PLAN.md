# Đồng bộ matte 33 frame — user chọn mask/FFmpeg

- User đã chọn xử lý mask/FFmpeg; pilot imagegen giữ để tham khảo, không dùng trong chuỗi.
- Đích lượt này: 33 WebP RGBA + mask + manifest + review alpha; chưa thay runtime UI khi chưa duyệt cutout.
- Nguồn: 33 chỉ số chính xác của ui-v003, 1440×810 clean v002; baseline PREVIEW giữ `269dc7f0...8ce4a93`.
- Lưu contact sheet để đánh giá silhouette. Calibrate đầu/giữa/cuối, sau đó xử lý cùng quy tắc toàn chuỗi và kiểm từng frame qua review sheet.
- Mask dựa biên và vùng nền, có ràng buộc hình học tại vùng nền/giấy gần màu. RGB phần giấy đặc phải giữ nguyên; bóng ngoài vật thể có alpha riêng nếu đủ bằng chứng.
- Xuất sibling lossless RGBA; không ghi đè frames-v001/frames-clean-v002/ui-v003. Giữ cùng canvas, không tự dựng bù giấy đã crop.
- Kiểm hash nguồn, đủ 33 index, kích thước/alpha, RGB core, temporal mask và ảnh ghép nền kem/tối/checkerboard. Phân biệt kiểm số với user duyệt hình.
- Chạy build/verify nếu sửa code/script; PREVIEW runtime phải không đổi trong lượt asset này. Không commit/push.
