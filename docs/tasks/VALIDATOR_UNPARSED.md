# Truy vết đáp án chưa phân tích được

M2 ngày 13/12/2026, Backend Developer, nhánh `fix/validator-unparsed-options` từ `983bd7df`. Chưa mở PR.

Log lần sinh lại cho thấy một trường sai định dạng, sau đó ba cặp đáp án có trạng thái `unparsed`. Lần thứ ba hết quota review. Chưa có dữ liệu để xác định dạng công thức thực tế.

1. Ghi nhãn trường và loại lỗi ở `precheck`, ghi cặp A–D tại `aggregate_rejected`. Không ghi công thức, nội dung câu hỏi hoặc thông báo lỗi thô.
2. Tái hiện bằng dữ liệu giả và chỉ chuẩn hóa các số có cách hiểu rõ ràng khi so sánh. Giữ nguyên dữ liệu hiển thị, quota, timeout và điều kiện cảnh báo cho bất phương trình.
3. Kiểm tra trường hợp khác nhau, trùng giá trị, sai định dạng, biểu thức chưa hỗ trợ và log qua worker. Đối chiếu log lần chạy thật tiếp theo trước khi kết luận về nguyên nhân của mẫu người dùng.

## Đọc log và kiểm chứng

- `issues=option_D:unclosed` cho biết đáp án D thiếu dấu đóng. Các mã khác gồm `bare_math`, `invalid_or_nested`, `control_character`, `ambiguous_escape`.
- `unparsed_pairs=AD,BD,CD` cho thấy cả ba cặp đều liên quan đến D. Chỉ từ các nhãn này chưa thể biết D chứa ký hiệu nào.
- Trước khi sửa, với A, B, C lần lượt là 1, 3, 4, mỗi mẫu D sau đều cho ba cặp chưa phân tích được. Các mẫu gồm `−\frac{1}{2}`, `1{,}5`, `\,2`. So sánh mới dùng phân số chính xác khi cả hai vế đều là số được hỗ trợ. Dấu phẩy thường và biểu thức có thêm biến không được chuyển thành số thập phân theo quy tắc này.
- Kịch bản worker dùng `2\%` để kiểm tra trường hợp chưa hỗ trợ vẫn bị chặn. Không tự sửa delimiter sai hoặc hoàn lại lượt đã cấp.
