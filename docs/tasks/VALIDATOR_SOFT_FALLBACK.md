# Cảnh báo khi chưa xác minh được tính duy nhất của phương án

M2 ngày 12/12/2026, Backend Developer, workflow v0.1 proposed. Nhánh `fix/validator-soft-fallback` từ `dfb102dc`. Theo [đợt truy vết trước](VALIDATOR_AGGREGATE.md), trace mới có bốn lượt cùng bị loại bởi `no_duplicates:inconclusive`, sáu cặp thuộc nhóm relation mỗi lượt. Tổng 22.909 giây, 502 và replay 409. Log không chứa biểu thức nên chưa biết cấu trúc thực tế.

1. Phân loại bằng bằng chứng worker và cú pháp giới hạn. Chỉ xét bốn bất đẳng thức cùng biến với một hoặc hai cận hữu tỉ hữu hạn, khác nhau sau chuẩn hóa chiều, dấu bằng và giá trị. Không lấy mã log làm điều kiện duy nhất.
2. Chỉ khi sinh lại từ snapshot duyệt, giữ check inconclusive, bỏ lỗi tổng hợp tương ứng và yêu cầu giáo viên kiểm tra. Hiện cảnh báo trên thẻ và hộp thoại. Không đổi schema, quota, timeout, sinh hàng loạt hoặc cơ chế duyệt.
3. Kiểm thử worker thật với gateway giả, phản hồi duyệt và các ca phải chặn. Đối chiếu trước/sau với cùng fixture. Không dùng đề thật hoặc API key trong test.

## Kết quả ngoại tuyến

- Worker thật, gateway giả, cùng fixture bốn phương án `x>1`, `x<1`, `x>2`, `x<2` không nêu miền. Trước sửa bị loại bốn lượt. Sau sửa trả câu chờ duyệt sau một permit, giữ `no_duplicates:inconclusive`, `math_verified=false` và `requires_teacher_review=true`. Cặp đảo vế tương đương vẫn bị chặn đủ bốn lượt. Sinh thường giữ lỗi tổng hợp.
- Khi thử lại bằng thao tác mới, tìm `event=validation_warning check=no_duplicates` theo request và đối chiếu số permit, kết quả settle, HTTP và cảnh báo màn duyệt. Nếu còn `aggregate_rejected`, đối chiếu cú pháp với phạm vi hỗ trợ. Cùng mã relation có thể bao gồm các biểu thức phức tạp chưa hỗ trợ.
- Docker ngoại tuyến chạy validation, generation pipeline, targeted regeneration, review flow và reject API. Lần đầu có một test cấp worker thay thế vượt giới hạn 10 giây (dispatch 9746 ms). Lần chạy lại sau khi bổ sung test, giữ nguyên giới hạn, 733 pass, 1 live skip, 1 cảnh báo Starlette. Ruff, mypy 149 file, Stage3Review.test.js và ESLint file sửa qua. Chưa chạy đề thực, chưa xác minh trên dịch vụ live.
