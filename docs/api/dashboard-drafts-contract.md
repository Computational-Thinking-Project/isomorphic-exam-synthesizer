# Q-BANK-01 — Nháp trên Dashboard

Dashboard dùng danh sách nháp và đổi tên theo `session_id`. Contract dành cho Quỳnh (backend) và Hùng (Dashboard). [Quyết định Q-BANK-01 trên #124](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/124#issuecomment-7319223416)

## Đọc danh sách

`GET /api/sessions?bucket=drafts&page=1&page_size=20` đọc các lượt của owner đăng nhập. Lượt có trạng thái `approved`, `exported` hoặc đã có `approved_at` nằm ngoài kết quả. Nếu gửi `status`, API lấy giao của trạng thái đó với tập nháp. Ví dụ `bucket=drafts&status=reviewed` trả lượt `reviewed` còn chưa duyệt.

API tính `total` sau khi áp các bộ lọc và trước phân trang. Thứ tự là `created_at DESC, id DESC`. Response giữ envelope `items`, `total`, `page`, `page_size` và các trường session hiện có. Mỗi item có thêm `display_name` từ `new_display_name`, mặc định là `title` khi tên riêng là `null` hoặc chưa có bản ghi draft.

| Ví dụ rút gọn | `title` | `new_display_name` đã lưu | `display_name` trả về |
|---|---|---|---|
| Lượt đã đặt tên nháp | Toán 12 | Đề ôn tập tháng 12 | Đề ôn tập tháng 12 |
| Lượt nháp cũ | Vật lý 10 | Chưa có bản ghi | Vật lý 10 |

Bỏ `bucket` giữ bộ lọc, thứ tự và response của list hiện tại. `bucket` sai trả `422`. Khi `EXT04_REHEARSAL_ENABLED` tắt, bucket nháp trả `404 ERR_EXT04_UNAVAILABLE`. Khi dữ liệu đếm chính xác không có, bucket nháp trả `503 ERR_EXT04_UNAVAILABLE`. Response thành công của bucket nháp dùng `Cache-Control: private, no-store`.

### Khi trang nháp vượt phạm vi

Nếu PostgREST trả `416 PGRST103`, API đếm lại với cùng owner và bộ lọc, rồi trả `200` với `items: []`, tổng mới và số trang ban đầu. Ví dụ giáo viên đang ở trang 2 của 21 lượt, mỗi trang 20 lượt, rồi xóa hoặc duyệt lượt duy nhất ở trang 2. Khi tải lại trang 2, API trả `{"items":[],"total":20,"page":2,"page_size":20}`.

Dashboard đọc lại một lần ở trang cuối hợp lệ khi trang hiện tại vượt phạm vi và vẫn còn dữ liệu. Khi đối soát sau xóa cho thấy `total=0`, Dashboard về trang 1 nếu cần và hiển thị trạng thái rỗng. [F133-01](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/133#discussion_r4778132515)

## Xóa phiên nháp

`DELETE /api/sessions/{session_id}` trả `204 No Content` khi xóa thành công. Dashboard yêu cầu xác nhận tên phiên trước khi gửi. Khi bật EXT04, backend kiểm tra owner, trạng thái khóa, job sinh đề và thao tác duyệt đang hoạt động trong RPC `delete_draft_session`.

| HTTP | Xử lý trên Dashboard |
| --- | --- |
| `404 ERR_SESSION_NOT_FOUND` | Đọc lại danh sách và báo phiên không còn khả dụng. |
| `423 ERR_SESSION_LOCKED` | Báo phiên đã khóa và đọc lại danh sách. |
| `409 ERR_SESSION_BUSY_GENERATING` hoặc `ERR_REVIEW_OPERATION_ACTIVE` | Báo thao tác đang diễn ra và đọc lại trạng thái. |
| `401` hoặc `403` | Báo vấn đề xác thực hoặc quyền truy cập. |

Khi mất phản hồi, Dashboard đối soát bằng `GET /api/sessions/{session_id}` và đọc lại danh sách. Kết quả đọc danh sách chỉ dùng để cập nhật trang. Nếu lượt vẫn đọc được hoặc lần đọc chi tiết cũng lỗi, UI giữ trạng thái chưa xác nhận và cho phép kiểm tra lại bằng GET. Yêu cầu DELETE không được tự động gửi lại.

## Vòng đời đề đã phê duyệt

Khi bật Bank, Dashboard ở `/dashboard` hiển thị **Đề nháp**. Màn hình sau phê duyệt đọc receipt của lượt và cung cấp liên kết tới `/bank?bank_item_id=<id>` và `/session/<session_id>/export`. Các URL Bank cũ trên Dashboard chuyển tới `/bank` và giữ `bank_item_id`.

Bank hiển thị các lượt theo `versions[].session_id` cùng mã đề công khai của từng lượt. Export và [Chấm bài](exam-grading.md) dùng ID của lượt đang chọn. Reuse tạo một lượt nháp mới, tách khỏi bộ đề nguồn trong Bank.

## Đổi tên và đọc lại

Gửi riêng trường đổi tên bằng `PATCH /api/sessions/{session_id}/metadata`.

```json
{"new_display_name": "Đề ôn tập tháng 12"}
```

API trim tên và chuẩn hóa NFC. Tên trùng được phép, UI định danh từng lượt theo `session_id`. Gửi `{"new_display_name": null}` xóa tên riêng. Sau PATCH, Dashboard đọc lại danh sách để nhận `display_name` mới hoặc fallback `title`. Tiêu đề in và metadata vẫn giữ giá trị cũ. Với append hợp lệ, lượt giữ đích append và bộ nguồn giữ tên đã lưu.

Đường PATCH giữ lỗi hiện có. Phiên sai owner hoặc không tồn tại trả `404 ERR_SESSION_NOT_FOUND`. Phiên đã duyệt, đã xuất hoặc có `approved_at` trả `423 ERR_SESSION_LOCKED`. Tên không hợp lệ trả `422`. Kiểm trên môi trường đích theo Q05.
