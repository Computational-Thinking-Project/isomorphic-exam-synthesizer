# API Settings metadata mặc định

`GET /api/users/me/settings` và `PATCH /api/users/me/settings` yêu cầu JWT của người dùng. Settings thuộc tài khoản đang đăng nhập. Cả hai endpoint trả trực tiếp tám trường nullable: `school`, `subject`, `exam_type`, `grade`, `semester`, `academic_year`, `exam_date` và `duration_minutes`. Nếu chưa lưu mặc định, GET trả `null` cho tất cả trường.

## Ngữ nghĩa PATCH

- Gửi các trường cần sửa. Bỏ một trường thì giữ giá trị hiện có. Gửi `null` thì xóa giá trị mặc định của trường đó. PATCH `{}` chỉ đọc cấu hình hiện tại.
- Nếu gửi `duration_minutes` khác `null`, giá trị phải là số nguyên JSON từ `1` đến `9007199254740991` (bao gồm hai biên).
- Giá trị thời lượng không hợp lệ trả HTTP `422`. Mục tương ứng trong `detail` có `loc` là `["body", "duration_minutes"]`. Validation diễn ra trước khi gọi RPC ghi.

## Đọc giá trị đã lưu

GET và response PATCH trả số nguyên đã lưu, kể cả thời lượng legacy vượt trần ghi. Ví dụ, PATCH `{"subject": "Vật lý"}` trên bản ghi có thời lượng `9007199254740993` chỉ cập nhật môn. Response vẫn trả thời lượng đó dưới dạng số nguyên JSON. Consumer JavaScript hiển thị cảnh báo riêng cho giá trị ngoài miền số nguyên an toàn và bỏ field khỏi PATCH cho đến khi người dùng chủ động sửa hoặc xóa.

Mức trần áp dụng tại API Settings PATCH. Quy tắc chuẩn hóa metadata dùng chung, schema lưu trữ, RPC và dữ liệu phiên hiện có giữ như trước.

[Quyết định F02](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/119#discussion_r4758130311).
