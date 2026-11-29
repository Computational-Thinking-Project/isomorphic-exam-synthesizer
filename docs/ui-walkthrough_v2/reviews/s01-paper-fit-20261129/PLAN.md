# Phóng giấy S01 theo vùng user khoanh - 29/11/2026

User giao tăng size giấy đầu S01 để vừa vùng artwork cột trái trong ảnh.
Giữ heading/form, S00, S02 và nhịp 780/1100 ms; không sửa ảnh/33 pose/matte.

- Cho hàng artwork dùng chiều rộng cột trái đã có; chuyển max-width 540px sang
  riêng khối chữ để giữ ngắt dòng. Giảm gap chữ/artwork từ 24-40 xuống 16-24px.
- Fit riêng S01 theo visible bounds alpha>=160 [255,5,960,540] trên canvas960x540:
  contain vùng giấy trong anchor trống, căn giữa, uniform scale và bù padding alpha.
  Không scale mù có thể đè chữ hoặc form trên desktop thấp. Không crop thêm.
- Shared layer tiếp tục từ hero tới target S01 mới và từ đó gập về S02 cũ.
  Direct/keyboard/reduced tĩnh dùng cùng target. Không đổi timer hoặc UI logic.
- Kiểm geometry desktop cao/thấp, target/FLIP, chữ/form/asset hash; motion tests,
  build rồi verify; cập nhật HANDOFF. Không commit/push; native Chrome còn pending.
