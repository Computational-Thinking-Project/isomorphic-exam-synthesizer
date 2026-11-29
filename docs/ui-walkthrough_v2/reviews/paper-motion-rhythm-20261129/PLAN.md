# Nhịp giấy S00/S01/S02 - bước 1-3, 29/11/2026

Được user giao triển khai bước 1-3 sau phân tích clip quả chuối. Chỉ prototype,
không commit/push, không Blender, không thêm thư viện hoặc sửa ảnh/matte.

1. Ghi bounds alpha>=160 và điểm hội tụ/bóng ở pose chính. Giữ anchor cuối,
   bố cục chữ/form, cùng artwork S00/S01; không suy điểm tựa từ tâm canvas trống.
2. S00/S01 780 ms: mốc 0/120/420/660/780 ms tương ứng tiến độ
   0/0.05/0.70/0.96/1. Nội suy liên tục vận tốc, không overshoot hoặc crossfade.
3. S01/S02 giữ 1100 ms, 33 pose phát đều/không retime (bước 4 chưa giao).
   Placement có nhịp khởi động/gập chính/hãm/settle tại 0/150/650/950/1100 ms,
   cùng epoch từ layout commit với controller. Decode trễ nối theo epoch,
   không kéo dài deadline. Target cuối và UI có thể dùng ngay giữ nguyên.

Tái sử dụng FLIP/transform, reduced motion/keyboard/direct static, cleanup,
interrupt snapshot, resize và hidden-tab deadline. Chỉ ra giới hạn crop,
33 pose rời rạc và browser chưa kiểm. Không bù silhouette mỗi frame trong lượt này:
crop và sự mở quạt là biến dạng thật của ảnh nguồn, không phải toàn bộ là zoom.

Kiểm: tests có ý nghĩa về nhịp/vận tốc, epoch trễ, deadline, target và interrupt;
npm.cmd run test:paper-motion; npm.cmd run build; npm.cmd run verify.
Lưu baseline/source trước sửa và hash toàn bộ alpha, cập nhật README/HANDOFF.
Không dùng server/CDP để vượt chặn Chrome file. Duyệt native/user còn pending.
