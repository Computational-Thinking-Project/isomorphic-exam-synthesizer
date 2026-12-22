# Exam Grading · Hợp đồng giai đoạn 1

PR #123 triển khai chấm JSON và pilot PDF cho lượt legacy đã backfill. PR #144 nối lượt EXT vào cùng bộ đọc snapshot theo thứ tự in của Export. Màn hình chấm PDF mở khi cờ Vite được bật, như cấu hình Docker mặc định. Nghiệm thu phiếu in/scan vật lý được thực hiện riêng.

## Mở trang Chấm bài

Bật `VITE_PDF_GRADING_PILOT=true` lúc build frontend hoặc khởi động Vite dev. Mục **Chấm bài** mở `/grading`. Danh sách gọi `GET /api/sessions/workspace-list?view=grading&page=1`, có thể kèm tìm kiếm `q` và bộ lọc `status=approved|exported`. Máy chủ áp dụng bộ lọc trước phân trang và ưu tiên lượt đã xuất.

Từ danh sách hoặc từ từng lượt trong `/bank/{bank_item_id}`, **Chấm bài** mở `/session/{session_id}/grading`. Lượt đã phê duyệt có thể chấm ngay. Sau khi đọc hết PDF, giao diện tự gửi chấm một lần và báo tổng số phiếu, số thành công và các trang lỗi. CSV giữ header student_id,correct_count và chỉ chứa các phiếu chấm thành công. Khi tải CSV, màn hình đọc lại revision và yêu cầu chấm lại nếu revision đã đổi. Phiếu và kết quả chỉ giữ trong bộ nhớ của trang, được giải phóng khi đổi lượt hoặc tài khoản.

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

Gửi `revision` lấy từ GET và toàn bộ `template_version`, `pages` như trong [fixture JSON](../../backend/tests/exporter/fixtures/grading-batch.json). Backend chấm lại toàn đợt theo snapshot của lượt. Request tối đa 256 KiB, 1–100 trang mỗi đợt và tối đa 20 câu mỗi trang. Đây là giới hạn cho JSON giai đoạn đầu. `template_version` là nhãn nguồn dài 1–64 ký tự. Frontend PDF gửi ext03-omr-a4-v2.

- `page` là số nguyên từ 1–100, duy nhất trong đợt. `student_id` và `exam_code` là chuỗi tối đa 32 ký tự hoặc `null`. SBD hợp lệ gồm chữ số ASCII. Với mẫu ext03-omr-a4-v2, SBD phải có đúng sáu chữ số. Mã đề so khớp nguyên chuỗi với snapshot.
- `answers` chứa `question_no` theo vị trí in và `status`. `SINGLE_MARK` yêu cầu `choice` từ A–D. Bốn trạng thái còn lại dùng `choice: null` hoặc để trống trường này. `BLANK` và `MULTIPLE_MARKS` được 0 điểm. `AMBIGUOUS` và `INVALID` làm cho cả phiếu bị loại khỏi CSV.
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

can_export là true khi ít nhất một phiếu có điểm, kể cả 0. Các phiếu được chấm độc lập. Phiếu có lỗi trả `correct_count: null`. `issues` chứa các mục `{code, question_no}`, với `question_no: null` nếu lỗi ở cấp trang. Mã lỗi phiếu gồm `INVALID_STUDENT_ID`, `DUPLICATE_STUDENT_ID`, `UNKNOWN_EXAM_CODE`, `INVALID_QUESTION_NUMBERS` và `UNRESOLVED_MARK`. Tất cả trang trùng SBD cùng nhận lỗi.

| HTTP | Điều kiện |
| --- | --- |
| 400 / 401 / 403 / 404 | ID phiên sai, phiên đăng nhập thiếu/hết hạn, sai quyền hoặc lượt không thấy qua RLS. |
| 409 | Lượt chưa duyệt, snapshot lỗi hoặc `ERR_GRADING_REVISION_CHANGED`. Khi revision đổi, tải lại thông tin rồi nạp lại PDF theo lượt. |
| 413 | `ERR_GRADING_BODY_TOO_LARGE`. |
| 422 | `ERR_GRADING_BATCH_INVALID` cho JSON sai cấu trúc, số trang lặp hoặc trường ngoài hợp đồng. |
| 503 | Backend tạm thời không đọc được snapshot, hoặc dịch vụ xác thực không khả dụng. |

## Pilot PDF theo mẫu EXT-03 v2

Màn chấm PDF nhận một phiếu mỗi trang và dựa trên geometry `ext03-omr-a4-v2` sinh từ #135 tại `64d3e3a`. Pilot chỉ hỗ trợ lượt có chung số câu từ 1 đến 20 và mã đề 3 chữ số trong khoảng `101–999` (thống nhất với luồng cấp mã đề và Export OMR). Mã đề in trên đề thi, mã tô trên phiếu OMR và mã dùng để truy xuất bộ đáp án là một; không hỗ trợ mã đề chứa chữ hoặc mã ngoài miền `101–999`. Giáo viên dựa vào tên lượt, mã đề và số câu trên màn hình để chọn tập phiếu. Mẫu phiếu dùng chung không mang định danh lượt. Nếu revision thay đổi, nạp lại PDF sau khi đối chiếu lượt.

PDF.js và worker OpenCV đọc từng trang trên thiết bị. Chỉ gửi JSON theo cấu trúc POST phía trên, với `template_version=ext03-omr-a4-v2`. Mã và SBD vẫn là chuỗi. Preview là ảnh render lại tại chỗ. Trang không định vị được, thiếu hàng hoặc có hàng dư hiện trong danh sách trang lỗi để xử lý riêng. Chỉ có thể gửi chấm sau khi đã xử lý toàn bộ trang. Pilot giới hạn PDF 32 MiB, 100 trang, ảnh raster 8,8 triệu pixel/trang và độ phân giải danh nghĩa 200 ppi. Các thao tác tải tài liệu/tải trang, dựng ảnh và đọc bằng worker có giới hạn 30 giây mỗi thao tác. Đợt đọc có thể hủy. Các ngưỡng sẽ được đối chiếu trên bản in thật trước phát hành.

Khi bật `EXT04_REHEARSAL_ENABLED`, Export và Grading dùng chung bộ đọc sau migration 030/031. Lượt legacy dùng dữ liệu đã khóa theo luồng cũ. Lượt EXT dùng mã đề công khai và đáp án từ `approved_exam_snapshots`. Liên kết Bank hoặc snapshot thiếu hay không hợp lệ trả 409. Khi tắt cờ backend, Grading vẫn dùng chế độ chỉ hỗ trợ lượt legacy. Để mở pilot PDF, đặt `VITE_PDF_GRADING_PILOT=true` khi khởi động Vite dev hoặc khi build frontend.

## Kiểm tra hợp đồng chấm

Fixture JSON dùng cho kiểm tra API. Trên giao diện, chọn lượt đã phê duyệt, nhập PDF phiếu OMR của lượt đó và đối chiếu thống kê, trang lỗi và CSV với bảng kỳ vọng. Hai lượt có thể dùng cùng mã nên giáo viên cần đối chiếu thông tin lượt với tập phiếu. Revision xác nhận tính nhất quán của đáp án tại thời điểm chấm.


### Nghiệm thu F144-17

- Kiểm CSV với 100 phiếu hợp lệ, 98 hợp lệ và 2 lỗi, cùng đợt toàn lỗi. Đối chiếu số dòng dữ liệu, SBD giữ số 0 đầu, điểm 0 của phiếu hợp lệ và lý do theo số trang. Kiểm đổi lượt, đổi tài khoản, revision thay đổi và hai lượt có cùng mã với đáp án khác nhau.
- Dùng lượt thử đã phê duyệt và phiếu OMR xuất từ chính lượt đó cho nghiệm thu Supabase. Nhóm in A4 ở 100%, tô bằng SBD tổng hợp và scan theo thứ tự đã ghi. Bảng kỳ vọng ghi số trang, mã đề, kết quả từng phiếu và lý do loại nếu có. Chọn mẫu có phiếu bỏ trống, tô nhiều rõ ràng, SBD trùng và trang không đọc được.
- Bàn giao PDF scan và bảng kỳ vọng qua kênh nội bộ. So sánh với CSV tải thực tế trên HEAD kiểm tra. Ghi SHA, thiết bị scan, tổng số trang và kết quả so sánh trong PR. Giữ bản scan, CSV, SBD thật và thông tin xác thực ngoài repo.

## Đề ba phần (mẫu `ext03-omr-a4-v3`)

Áp dụng khi lượt có câu đúng/sai hoặc trả lời ngắn. Đề chỉ có trắc nghiệm giữ nguyên mẫu v2, request và phản hồi như trên.

- **GET** thêm `parts` cho mỗi mã đề: `{"single_choice": 12, "true_false": 4, "short_answer": 6}`. Phiếu có chỗ cho tối đa 24, 8 và 6 câu.
- **POST** dùng `question_no` liên tục qua cả ba phần (câu 13 là phần II, câu 1 của đề 12/4/6). `SINGLE_MARK` cần đúng một trong ba trường:
  - `choice`: A–D cho phần I;
  - `statements`: bốn ký tự cho ý a) đến d) của phần II, gồm `T`, `F`, `-` (không tô), `*` (tô cả hai);
  - `value`: đáp số phần III, ví dụ `-1,5`.
- Ý không tô hoặc tô cả hai tính là sai ý đó. Đáp số so theo giá trị nên `0,50` bằng `0,5`. Các ký tự không ghép thành số (có ô trống ở giữa, thiếu chữ số) gửi `INVALID` để giáo viên xem.
- **Điểm:** phần I 0,25 mỗi câu; phần II 0,1/0,25/0,5/1 khi đúng 1/2/3/4 ý; phần III 0,5 mỗi câu. Đề 12/4/6 được tối đa 10; đề có cấu trúc khác được chấm cùng mức điểm mỗi câu.
- **Phản hồi** của phiếu chấm được có thêm `part_scores` (ba phần), `score`, `max_score`. `correct_count` là số câu được điểm tối đa.
- **CSV** giữ `student_id,correct_count` và thêm ở cuối `part1_score,part2_score,part3_score,score,max_score`.

Mẫu v3 mới được kiểm bằng phiếu dựng từ Typst rồi làm nghiêng, nhiễu, mờ và xoay 180°. Chưa kiểm bằng bản in, tô chì và scan thật.
