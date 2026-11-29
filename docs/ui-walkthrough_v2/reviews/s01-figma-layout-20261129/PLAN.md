# S01 theo ý đồ kích thước/vùng giấy Figma - 29/11/2026

User giao chỉnh sau đối chiếu Figma S01 11:62. Giữ chữ/form/logic, S00, targetS02,
780/1100ms và 33 pose/alpha; chưa commit/push. Source contain trước chưa đóng gói
vì thiếu bộ nhớ, PREVIEW baseline vẫn 3477f2b7. Không đưa Blender trở lại.

- Visible width tối đa720px trên desktop1440; đưa visible left về x~48 bằng
  lấn trái tối đa32px so anchor. Chừa bên phải trong cột, không vào vùng form.
- Top giấy >= đáy copy + clamp(45px,5.5vh,60px), đồng thời đặt thấp theo tỷ lệ
  Figma474/915. Cho tràn đáy tối đa min(120px,13vh), crop tại stage; desktop thấp
  co uniform để giữ khoảng đọc. Không crop ảnh nguồn hoặc scale lệch tỷ lệ.
- Đo ở geometry tổng hợp và so chuẩn1440x915, guard ranh trái/phải/crop/target.
  Không coi model DOM giả là nghiệm thu Chrome. Giữ opacity/màu vì sourceFlow
  khác PNG Figma; chưa sao chép opacity0.78 một cách máy móc.
- Test motion, build, verify và hash nguồn/study. Nếu minify inline payload tiếp
  thiếu bộ nhớ, chỉ tối ưu bước đóng gói cần thiết, không sửa bundle/dist tay,
  không giảm frame/chất lượng hoặc thêm dependency để lấp lỗi build.
- Cập nhật README/HANDOFF, báo rõ Chrome chưa kiểm và build thực tế.
