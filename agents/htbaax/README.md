# Bội Anh / htbaax — đầu vào AI review frontend

Ngày05/12/2026. Phạm vi cụ thể của gói này: **review kỹ thuật vector migration trước khi giao triển khai**. Đây là hướng dẫn cho lượt được user giao, không phải phân công mới của nhóm hoặc quyền tự chạy agent khác. Chưa có phản hồi xác nhận của Bội Anh.

## Thứ tự đọc

1. [Repo AGENTS](../../AGENTS.md), [CONTRIBUTING](../../CONTRIBUTING.md), [WORKFLOW](../../docs/review/WORKFLOW.md), [M4/M5](../../docs/review/TEMPLATES.md#m4).
2. [Điểm vào vector migration](../../docs/ui/vector-migration/README.md): baseline, quyết định hiện hành, phần đã có và phần thiếu.
3. [Brief kỹ thuật](../../docs/ui/vector-migration/TECHNICAL_REVIEW.md): mapping source, chênh lệch runtime/đích thiết kế, câu hỏi và ca kiểm.
4. [Thư viện](../../docs/ui/vector-migration/LIBRARIES.md): version, license, nguồn ý tưởng và ứng viên chưa cài.

Không cần workspace/context riêng của Philip để đọc gói này. RULES/DESIGN trong agents/philip_kkk giữ preview03 lịch sử; token vàng–zinc/Inter ở đó không phải theme mới cho migration.

## Quyền và cách kiểm

- Ghi nhánh, HEAD, working tree và phạm vi đã đọc trước khi review. Nhánh dự kiến `feat/frontend-vector-migration`; nếu checkout khác thì báo khác biệt, không tự switch/reset hoặc làm sạch thay đổi của người dùng.
- Đọc source tracked, truy import/consumer và phân tích. Có thể chạy lint/build/tests phục vụ finding nếu môi trường sẵn; ghi cache/build output là artifact, không sửa source để làm kiểm pass.
- Nếu cần cài môi trường thì làm theo lockfile như LIBRARIES mô tả; không nâng version, cài thêm UI library hoặc tải cả kho mẫu. node_modules trên máy Philip không có nghĩa máy này đã cài.
- Không sửa UI/artwork/controller/API, không migrate prototype/product, tạo commit/push/PR, gửi tin hoặc đăng review GitHub trong phạm vi mặc định này. Nếu user giao thêm sau đó, dùng quyền và phạm vi mới đã giao; không coi file này là lệnh chặn vĩnh viễn.
- Không mở agent/chat khác. Chưa cần Figma connector để bắt đầu review source; nếu mở thì ghi node/version thực sự đã đọc và giới hạn truy cập.
- Prototype ui-walkthrough_v2 bị ignore. Không khẳng định đã xem video/prototype/gallery chỉ từ mô tả hoặc đường dẫn. Nếu cần ảnh/pack để kết luận, chỉ rõ input thiếu và tiếp tục các phần review độc lập.

## Đầu ra bắt buộc

Trả trong chat cho user, không tự tạo file review/đăng PR nếu chưa được giao:

1. Baseline/HEAD và phần thực sự đã kiểm: source, command, browser, Figma hay transcript; phần nào chưa kiểm.
2. Phần khả thi/tái sử dụng được, có dẫn file/hàm hoặc bằng chứng.
3. Findings `VM-F01...` theo M4: vị trí/head, vấn đề, tác động, ưu tiên, quan sát so với giả thuyết nguyên nhân, hướng xử lý và điều kiện kiểm lại. Giữ cùng ID cho vòng sau.
4. Input thiếu và ai cần quyết định theo brief; không tự nhận provider đã giao hoặc consumer đã Accepted.
5. Kết luận: có thể bắt đầu pilot / cần sửa spec trước / thiếu input. Nêu giới hạn, không suy thành approval GitHub hoặc nghiệm thu UI/backend.

Không cần tìm lỗi cho đủ số. Không đề xuất đổi stack, font hoặc thư viện chỉ để giống website tham khảo. Ưu tiên khả năng thực hiện, độ rõ nội dung, geometry, vòng đời animation và chi phí đồng bộ.

## Prompt khởi động để Bội Anh dùng

```text
Bạn hỗ trợ Bội Anh / htbaax review kỹ thuật frontend Exam Mirror.
Đọc agents/htbaax/README.md và theo thứ tự tài liệu được liên kết.
Xác nhận branch/HEAD/working tree; lấy docs/ui/vector-migration/README.md
làm điểm vào cho phạm vi và quyết định của lượt này.
Review tính khả thi chuyển artwork/media sang SVG, CSS/DOM và Canvas,
đối chiếu source PR144 và dependencies thực tế. Trả lời các câu hỏi trong
TECHNICAL_REVIEW.md, ghi bằng chứng và giới hạn; finding dùng VM-F01...
Bạn đang nhận review kỹ thuật trước, chưa nhận triển khai.
Không tự sửa source, cài thêm thư viện, tạo commit/push/PR, gửi tin hoặc
ghi Accepted/đã nghiệm thu thay người dùng. Trả kết quả trong chat này.
Nếu thiếu prototype/gallery/Figma, ghi chính xác input thiếu và tiếp tục
review phần source độc lập, không suy đã xem từ tên file hay mô tả.
```
