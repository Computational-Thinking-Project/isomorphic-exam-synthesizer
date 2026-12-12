# Cảnh báo khi chưa xác minh được tính duy nhất của phương án

M2 ngày 12/12/2026, Backend Developer, workflow v0.1 proposed. Nhánh `fix/validator-soft-fallback` từ `dfb102dc`. Theo [đợt truy vết trước](VALIDATOR_AGGREGATE.md), trace mới có bốn lượt cùng bị loại bởi `no_duplicates:inconclusive`, sáu cặp thuộc nhóm relation mỗi lượt. Tổng 22.909 giây, 502 và replay 409. Log không chứa biểu thức nên chưa biết cấu trúc thực tế.

1. Phân loại bằng bằng chứng worker và cú pháp giới hạn. Chỉ xét bốn bất đẳng thức cùng biến với một hoặc hai cận hữu tỉ hữu hạn, khác nhau sau chuẩn hóa chiều, dấu bằng và giá trị. Không lấy mã log làm điều kiện duy nhất.
2. Chỉ khi sinh lại từ snapshot duyệt, giữ check inconclusive, bỏ lỗi tổng hợp tương ứng và yêu cầu giáo viên kiểm tra. Hiện cảnh báo trên thẻ và hộp thoại. Không đổi schema, quota, timeout, sinh hàng loạt hoặc cơ chế duyệt.
3. Kiểm thử worker thật với gateway giả, phản hồi duyệt và các ca phải chặn. Đối chiếu trước/sau với cùng fixture. Không dùng đề thật hoặc API key trong test.
