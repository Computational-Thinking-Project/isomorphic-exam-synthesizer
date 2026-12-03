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

Đề xuất cho Dashboard là tải lại một lần ở trang cuối hợp lệ khi trang hiện tại vượt phạm vi. Nếu `total=0`, UI hiển thị trạng thái rỗng. Hành vi UI chờ Hùng xác nhận tại [Q-BANK-01 trên #124](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/124#issuecomment-7319223416). [F133-01](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/133#discussion_r4778132515)

## Đổi tên và đọc lại

Gửi riêng trường đổi tên bằng `PATCH /api/sessions/{session_id}/metadata`.

```json
{"new_display_name": "Đề ôn tập tháng 12"}
```

API trim tên và chuẩn hóa NFC. Tên trùng được phép, UI định danh từng lượt theo `session_id`. Gửi `{"new_display_name": null}` xóa tên riêng. Sau PATCH, Dashboard đọc lại danh sách để nhận `display_name` mới hoặc fallback `title`. Tiêu đề in và metadata vẫn giữ giá trị cũ. Với append hợp lệ, lượt giữ đích append và bộ nguồn giữ tên đã lưu.

Đường PATCH giữ lỗi hiện có. Phiên sai owner hoặc không tồn tại trả `404 ERR_SESSION_NOT_FOUND`. Phiên đã duyệt, đã xuất hoặc có `approved_at` trả `423 ERR_SESSION_LOCKED`. Tên không hợp lệ trả `422`. Kiểm trên môi trường đích theo Q05.
