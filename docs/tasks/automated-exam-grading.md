# Automated Exam Grading — Kế hoạch M2

- Nguồn yêu cầu là đặc tả Automated Exam Grading do người yêu cầu cung cấp. Phân công EXT v3.1 mô tả phần phụ thuộc EXT-03 và tiêu chí A18. [Phân công EXT v3.1](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/8fb21e6/Ke-hoach-phan-cong-EXT-v3.1-final.md)
- Workflow v0.1 proposed. Nhánh codex/omr-grading-plan vào dev. Owner, reviewer và ETA triển khai chưa chốt.

## Phạm vi và thứ tự triển khai

1. Thêm module Exam Grading độc lập để chọn đúng lượt Final Approval. Backend kiểm quyền và dùng đáp án cuối theo thứ tự in sau đảo câu và đảo phương án. Nhận JSON gồm phiên bản mẫu, SBD dạng chuỗi, mã đề và trạng thái/phương án từng câu. Phát hiện SBD trùng trong đợt, mã đề lạ và độ dài bài không khớp. Có thể kiểm bước này bằng fixture nhiều mã trước khi nhận mẫu. [Bộ đọc snapshot tại PR #118](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/3791f7f/backend/app/services/exporter/bank_snapshot.py)
2. Khi EXT-03 giao PDF thật, dùng chính mẫu đó cho Export và cấu hình nhận diện theo phiên bản. Chốt khổ giấy, tỷ lệ in, điểm định vị, vùng SBD, mã đề, thứ tự ô và các tổ hợp mã/số câu đã đối soát. V1 nhận một phiếu mỗi trang scan.
3. Dùng PDF.js render từng trang và OpenCV.js/WASM tự phục vụ, tải khi cần và chạy nhận diện trong Web Worker. Hiệu chỉnh hướng và phối cảnh, đọc ô tô, cảnh báo trang/vùng thiếu căn cứ. Hiển thị tiến độ và cho phép hủy. Giải phóng bộ nhớ sau mỗi trang và chọn giới hạn đầu vào sau benchmark. PDF và ảnh ở trên thiết bị, backend chỉ nhận JSON.
4. Cho giảng viên mở lại ảnh trang và sửa nhận diện rồi chấm lại. Ô trống ghi là không tô, được 0. Tô nhiều ô rõ ràng ghi sai, được 0. Ô mờ hoặc vết tẩy gây nhập nhằng cần duyệt. Chặn xuất khi còn phiếu lỗi. CSV gồm đúng hai cột student_id,correct_count, sắp theo SBD và giữ số 0 đầu. Đợt chấm chỉ giữ trong phiên làm việc.

## Đầu vào và bàn giao

| Đầu vào | Trạng thái | Điều kiện đủ dùng |
| --- | --- | --- |
| I-EXT-04 từ EXT-03 | Chờ PDF mẫu và đối soát bản in. ETA TBD. #113 ghi TNMaker, A4 in 100%. #116 giữ omr_bubbles khóa. #117 có written_boxes. | Giao PDF đúng phiên bản, thông số vùng tô, phạm vi quyền sử dụng và kết quả in/tô/chấm nhiều mã. Chờ đầu vào này trước khi cố định tọa độ hoặc mở nhận diện. |
| Snapshot lượt đã duyệt | #118 là tham chiếu triển khai. Kiểm tích hợp còn chờ. | Xác minh dùng cùng đáp án theo lượt và mã công khai với Export trên dữ liệu thật. |

- [Thảo luận mẫu tại #113](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/113#issuecomment-7238428506) · [Plan UI #116](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/86fb8db/docs/tasks/EXT-03-UI.md) · [Bố cục #117](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/117)
- TNMaker có nhiều bố cục, gồm cả hai phiếu mỗi tờ A4. Dùng danh mục để tham khảo, lấy hình học từ artifact EXT-03. [Danh mục phiếu](https://tnmaker.net/phieu-trac-nghiem/) · [Mẫu hai phiếu trên A4](https://tnmaker.net/huong-dan/phieuchamtracnghiemngangtnmaker/)

## Tự kiểm và nghiệm thu

- So kết quả với chấm tay trên ít nhất hai mã sau cả hai kiểu đảo. Thử lượt chưa duyệt, sai chủ sở hữu, thiếu snapshot, mã lạ, SBD trùng và số câu không khớp.
- In mẫu thật, tô chì và scan bằng điện thoại lẫn máy scan. Thử SBD có số 0 đầu, phiếu xoay/nghiêng/cắt, tô mờ, tẩy, bỏ trống và tô nhiều. Đo độ chính xác, tỷ lệ sai không cảnh báo, tỷ lệ duyệt tay, thời gian mỗi trang và RAM đỉnh.
- Kiểm PDF nhiều trang, thao tác hủy, sửa rồi chấm lại, CSV và đợt thứ hai trên cùng bộ đề. Xác nhận PDF và ảnh không xuất hiện trong lưu lượng mạng.
- Draft này ghi kế hoạch và nguồn tham chiếu. Bằng chứng chạy sản phẩm và nghiệm thu bổ sung sau triển khai.
