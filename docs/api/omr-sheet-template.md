# Phiếu trả lời trắc nghiệm cho chấm trên web (EXT-03 → #123)

Trạng thái: **đề xuất**, mẫu `ext03-omr-a4-v2`. Đây là đầu vào I-EXT-04 cho bộ đọc phiếu trên web ở [#123](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/123). Nhóm đã đổi từ TNMaker sang chấm trực tiếp trên web, nên phiếu do EXT-03 thiết kế và giao kèm thông số.

Trang này mô tả mẫu v2 cho đề chỉ có trắc nghiệm. Đề có phần II hoặc III dùng `ext03-omr-a4-v3`, xem [chấm bài](exam-grading.md).

Trên nhánh PR #144, cấu hình xuất `answer_sheet: "omr_bubbles"` tạo `omr_sheet.pdf` trong gói riêng. Dùng chính PDF tải từ gói xuất để nghiệm thu trên staging. Điều kiện phát hành production là hoàn thành lượt in A4 ở tỷ lệ 100%, tô, scan, đọc và đối chiếu với đáp án.

## Phiếu

- Phiếu là một tài liệu riêng (`omr_sheet.pdf`) đúng một trang A4, dùng chung cho mọi mã đề cùng số câu và cùng mẫu. PDF đề không chứa phiếu, chỉ có dòng nhắc thí sinh tô vào phiếu phát kèm. #123 v1 đọc mỗi trang scan là một phiếu.
- Phiếu không in sẵn mã đề. Thí sinh tô mã đề, nên một mẫu dùng chung cho mọi mã đề có cùng số câu.
- Thành phần:
  - 4 ô vuông đen 8 mm ở 4 góc để định vị;
  - 1 thanh đen 8 × 12 mm ngay dưới ô góc trên phải, cách 6 mm, để xác định chiều phiếu. Bốn ô vuông đối xứng nên tự chúng không phân biệt được phiếu bị xoay 180°;
  - số báo danh 6 chữ số: mỗi chữ số một cột, mỗi cột 10 ô `0`–`9`, phía trên có ô để viết số;
  - mã đề 3 chữ số, khớp miền `101`–`999`;
  - câu `01`–`10` ở cột trái, `11`–`20` ở cột phải, mỗi câu 4 ô `A B C D`. Chỉ in đúng số câu của đề.
- Ô trống in mờ chữ số hoặc chữ cái (luma 150) để thí sinh dễ tô. Bộ đọc so độ đậm trong ô, không đọc chữ.

## Thông số (`omr_template(question_count)`)

Code: [`backend/app/services/exporter/omr_sheet.py`](../../backend/app/services/exporter/omr_sheet.py). Trang in và JSON được sinh từ cùng một bộ số. Mọi thay đổi tọa độ phải tăng `template_version`.

- Đơn vị mm, gốc ở góc trên trái, trục y hướng xuống. Mỗi ô được cho bằng tọa độ tâm.
- `page_mm`: `[210, 297]`.
- `markers.centers_mm`: `top_left [14, 14]`, `top_right [196, 14]`, `bottom_left [14, 283]`, `bottom_right [196, 283]`; `markers.size_mm` = 8.
- `orientation_marker`: `center_mm [196, 30]`, `width_mm` 8, `height_mm` 12. Chỉ có ở góc trên phải; ba vị trí đối xứng của nó trên trang để trắng.
- `bubble_radius_mm`: 2.4.
- `student_id.columns` và `exam_code.columns`: danh sách cột đọc từ trái sang phải. Mỗi cột là 10 mục `{value: "0"…"9", center_mm}`, mỗi cột tô một ô.
- `answers`: `{question_no, bubbles: {A, B, C, D: center_mm}}` theo số câu in trên đề, đúng `question_no` mà API chấm của #123 nhận.

Ví dụ rút gọn (20 câu):

```json
{
  "template_version": "ext03-omr-a4-v2",
  "units": "mm",
  "origin": "top_left",
  "page_mm": [210.0, 297.0],
  "markers": {"size_mm": 8.0, "centers_mm": {"top_left": [14.0, 14.0], "top_right": [196.0, 14.0], "bottom_left": [14.0, 283.0], "bottom_right": [196.0, 283.0]}},
  "orientation_marker": {"center_mm": [196.0, 30.0], "width_mm": 8.0, "height_mm": 12.0},
  "bubble_radius_mm": 2.4,
  "question_count": 20,
  "student_id": {"digits": 6, "columns": [[{"value": "0", "center_mm": [32.0, 76.0]}, "…"], "…"]},
  "exam_code": {"digits": 3, "columns": [[{"value": "0", "center_mm": [104.0, 76.0]}, "…"], "…"]},
  "answers": [{"question_no": 1, "bubbles": {"A": [46.0, 160.0], "B": [54.0, 160.0], "C": [62.0, 160.0], "D": [70.0, 160.0]}}, "…"]
}
```

## Cách bộ đọc dùng (gợi ý cho #123)

1. Tìm 4 ô định vị trên ảnh trang, rồi tính phép biến đổi phối cảnh từ `markers.centers_mm` sang tọa độ ảnh.
   Thử 4 chiều 0/90/180/270° và chỉ nhận chiều đặt thanh định hướng đúng `orientation_marker` (vùng đậm) và ba vị trí đối xứng còn lại trắng. Không chiều nào hoặc nhiều hơn một chiều khớp thì không chấm trang đó và báo để giáo viên xử lý.
2. Với mỗi ô, đo độ đậm trong vòng tròn bán kính khoảng `bubble_radius_mm − 0.5` quanh tâm đã biến đổi.
3. Ánh xạ sang trạng thái của API chấm: một ô đậm rõ là `SINGLE_MARK`; không ô nào là `BLANK`; nhiều ô đậm là `MULTIPLE_MARKS`; ô ở mức lưng chừng (tô mờ, tẩy) là `AMBIGUOUS`. Với SBD và mã đề, cột thiếu hoặc thừa ô tô thì trả `null` để giáo viên sửa. Ngưỡng cụ thể chốt sau lượt scan thật.

## Đã kiểm

- `tests/exporter/test_omr_sheet.py`:
  - mỗi ô có một khóa duy nhất; các ô không chồng nhau và nằm trong vùng 4 ô định vị;
  - giới hạn số câu từ 1 đến 20; tiêu đề được in nguyên văn;
  - `omr_bubbles` vẫn bị chặn với request; PDF đề không chứa phiếu; tài liệu phiếu riêng có đúng một phiếu và không in mã đề.
- Test chạy Typst: render một phiếu tô sẵn ra PNG ở 100 ppi, đo pixel tại tọa độ trong JSON.
  - Ô định vị và ô đã tô phải đậm; ô trống phải nhạt.
  - Thanh định hướng đậm bên trong, có viền trắng quanh nó, và ba vị trí đối xứng của nó (lật ngang, lật dọc, xoay 180°) đều trắng.
  - Tâm mực của từng ô phải lệch dưới 0,3 mm so với JSON.
  - Đã thử dịch các ô trên trang in 0,4 mm thì test fail.

## Chưa kiểm

- In thật, tô bút chì, scan bằng điện thoại và máy scan; xoay, nghiêng; tô mờ, tẩy; tỷ lệ in khác 100%.
- Bộ đọc trên web: #123 chưa có phần này.
- Tổ hợp mã đề và số câu ghi vào I-EXT-04 sau lượt thử.
- Kích thước và vị trí thanh định hướng là đề xuất, chưa thử trên giấy thật.
