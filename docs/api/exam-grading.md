# Exam Grading · Hợp đồng giai đoạn 1

PR #123 triển khai chấm JSON và pilot PDF cho lượt legacy đã backfill. PR #144 nối lượt EXT vào cùng bộ đọc snapshot theo thứ tự in của Export. Pilot PDF tắt mặc định và cần bật cờ Vite. Nghiệm thu phiếu in/scan vật lý được thực hiện riêng.

## Mở trang Chấm bài

Bật `VITE_PDF_GRADING_PILOT=true` lúc build frontend hoặc khởi động Vite dev. Mục **Chấm bài** mở `/grading`. Danh sách gọi `GET /api/sessions/workspace-list?view=grading&page=1`, có thể kèm tìm kiếm `q` và bộ lọc `status=approved|exported`. Máy chủ áp dụng bộ lọc trước phân trang và ưu tiên lượt đã xuất.

Từ danh sách hoặc từ từng lượt trong `/bank/{bank_item_id}`, **Chấm bài** mở `/session/{session_id}/grading`. Lượt đã phê duyệt có thể chấm ngay. CSV kết quả chứa SBD và số câu đúng. Khi tải CSV, màn hình đọc lại revision và yêu cầu chấm lại nếu revision đã đổi. Phiếu và kết quả chỉ giữ trong bộ nhớ của trang, được giải phóng khi đổi lượt hoặc tài khoản.

## API

Hai endpoint dùng Bearer token theo cơ chế session hiện hành. Snapshot chỉ đọc với quyền của người dùng cho lượt `approved` hoặc `exported`. Nếu cấu hình service role, bộ đọc Export có thể dùng quyền đó để tra bằng chứng sinh câu thuộc chính lượt đã kiểm quyền. Phản hồi thành công có `Cache-Control: no-store`.

### GET /api/sessions/{session_id}/grading

```json
{
  "title": "Đề thử chấm",
  "revision": "revision-from-export-snapshot",
  "versions": [
    {"code": "101", "question_count": 4},
    {"code": "102", "question_count": 4}
  ]
}
```

### POST /api/sessions/{session_id}/grading

Gửi `revision` lấy từ GET và toàn bộ `template_version`, `pages` như trong [fixture JSON](../../backend/tests/exporter/fixtures/grading-batch.json). Backend chấm lại toàn đợt theo snapshot của lượt. Request tối đa 256 KiB, 1–100 trang mỗi đợt và tối đa 20 câu mỗi trang. Đây là giới hạn cho JSON giai đoạn đầu. `template_version` là nhãn nguồn dài 1–64 ký tự. Quy tắc tương thích phiên bản mẫu sẽ được chốt cùng PDF EXT-03.

- `page` là số nguyên từ 1–100, duy nhất trong đợt. `student_id` và `exam_code` là chuỗi tối đa 32 ký tự hoặc `null`. SBD hợp lệ gồm chữ số ASCII. Mã đề so khớp nguyên chuỗi với snapshot.
- `answers` chứa `question_no` theo vị trí in và `status`. `SINGLE_MARK` yêu cầu `choice` từ A–D. Bốn trạng thái còn lại dùng `choice: null` hoặc để trống trường này. `BLANK` và `MULTIPLE_MARKS` được 0 điểm. `AMBIGUOUS` và `INVALID` cần xử lý trước khi xuất.
- Backend chỉ nhận các trường đã nêu. Đáp án chính thức và số câu đúng do backend xác định. Đợt chấm tồn tại trong phiên làm việc của trình duyệt.

HTTP 200 có thể gồm phiếu cần xem lại. Ví dụ sau áp dụng cho fixture ở lượt có đáp án in A–C–D–B (101) và B–D–A–C (102).

```json
{
  "revision": "revision-from-export-snapshot",
  "can_export": true,
  "pages": [
    {"page": 1, "correct_count": 2, "issues": []},
    {"page": 2, "correct_count": 0, "issues": []}
  ]
}
```

Phiếu có lỗi trả `correct_count: null`. `issues` chứa các mục `{code, question_no}`, với `question_no: null` nếu lỗi ở cấp trang. Mã lỗi phiếu gồm `INVALID_STUDENT_ID`, `DUPLICATE_STUDENT_ID`, `UNKNOWN_EXAM_CODE`, `INVALID_QUESTION_NUMBERS` và `UNRESOLVED_MARK`. Tất cả trang trùng SBD cùng nhận lỗi.

| HTTP | Điều kiện |
| --- | --- |
| 400 / 401 / 403 / 404 | ID phiên sai, phiên đăng nhập thiếu/hết hạn, sai quyền hoặc lượt không thấy qua RLS. |
| 409 | Lượt chưa duyệt, snapshot lỗi hoặc `ERR_GRADING_REVISION_CHANGED`. Khi revision đổi, tải lại GET rồi gửi lại đợt. |
| 413 | `ERR_GRADING_BODY_TOO_LARGE`. |
| 422 | `ERR_GRADING_BATCH_INVALID` cho JSON sai cấu trúc, số trang lặp hoặc trường ngoài hợp đồng. |
| 503 | Backend tạm thời không đọc được snapshot, hoặc dịch vụ xác thực không khả dụng. |

## Pilot PDF theo mẫu EXT-03 v2

Màn chấm PDF nhận một phiếu mỗi trang và dựa trên geometry `ext03-omr-a4-v2` sinh từ #135 tại `64d3e3a`. Pilot hỗ trợ lượt có chung số câu từ 1 đến 20 và ô mã tô gồm ba chữ số ASCII. Mã đề ba chữ số, kể cả mã legacy như `007`, được tô trực tiếp. Với mã legacy như `A01`, phiếu in bảng đối chiếu mã tô riêng của lượt. GET trả thêm `omr_code` cho mã cần đối chiếu. Trình đọc chuyển mã tô về `code` trước khi đối chiếu đáp án và gửi chấm. Mã công khai của lượt EXT mới tiếp tục được cấp trong khoảng 101–999. Trước khi chấm, người dùng xác nhận tập phiếu thuộc lượt và đúng version/số câu. Nếu revision thay đổi, nạp lại PDF sau khi đối chiếu lượt.

PDF.js và worker OpenCV đọc từng trang trên thiết bị. Chỉ gửi JSON theo cấu trúc POST phía trên, với `template_version=ext03-omr-a4-v2`. Mã và SBD vẫn là chuỗi. Preview là ảnh render lại tại chỗ. Trang không định vị được, thiếu hàng hoặc có hàng dư hiện ở trạng thái cần sửa hoặc scan lại. Chỉ có thể gửi chấm sau khi đã xử lý toàn bộ trang. Pilot giới hạn PDF 32 MiB, 100 trang, ảnh raster 8,8 triệu pixel/trang và độ phân giải danh nghĩa 200 ppi. Các thao tác tải tài liệu/tải trang, dựng ảnh và đọc bằng worker có giới hạn 30 giây mỗi thao tác. Đợt đọc có thể hủy. Các ngưỡng sẽ được đối chiếu trên bản in thật trước phát hành.

Khi bật `EXT04_REHEARSAL_ENABLED`, Export và Grading dùng chung bộ đọc sau migration 030/031. Lượt legacy dùng dữ liệu đã khóa theo luồng cũ. Lượt EXT dùng mã đề công khai và đáp án từ `approved_exam_snapshots`. Liên kết Bank hoặc snapshot thiếu hay không hợp lệ trả 409. Khi tắt cờ backend, Grading vẫn dùng chế độ chỉ hỗ trợ lượt legacy. Để mở pilot PDF, đặt `VITE_PDF_GRADING_PILOT=true` khi khởi động Vite dev hoặc khi build frontend.

## Kiểm tra hợp đồng chấm

Fixture JSON dùng cho kiểm tra API. Trên giao diện, chọn lượt đã phê duyệt, nhập PDF phiếu OMR của lượt đó và đối chiếu SBD, mã đề, số câu trước khi xác nhận. Hai lượt có thể dùng cùng mã nên giáo viên cần đối chiếu thông tin lượt với tập phiếu. Revision xác nhận tính nhất quán của đáp án tại thời điểm chấm.
