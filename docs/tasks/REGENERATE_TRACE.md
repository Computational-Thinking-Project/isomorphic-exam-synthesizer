# Kế hoạch truy vết lỗi sinh lại câu ở màn duyệt đề

Người dùng yêu cầu ngày 12/12/2026. Backend Developer soạn theo M2, workflow v0.1 proposed. Đối chiếu `36d7c567` trên `chore/openai-api-key-config`. Triển khai riêng tại `fix/trace-review-regeneration` từ dev `56611306`. Chưa tạo PR, chốt reviewer hay hạn giao.

## Mình cần làm gì?

Theo log Docker đã kiểm ngày 12/12, cùng một câu có bốn lần POST reject trả 502 lúc 22:22:15, 22:22:49, 22:23:11 và 22:24:26 giờ Việt Nam. Backend ghi `TargetedGenerationError / VALIDATION_FAILED`. Mỗi lần đều có 409 sau đó. Thiếu tên kiểm tra thất bại, mã nghiệp vụ của 409 và bằng chứng hai request dùng cùng thao tác. Không thể khôi phục các trường chưa ghi từ log cũ.

Mục tiêu là từ một lần bấm xác định được các request, số lần thử sinh, kiểm tra nào loại kết quả, quyết định thử lại, kết quả lưu hoặc hoàn tác và mã trả về. Giữ nguyên API, quota, timeout, retry, prompt, model, quy tắc duyệt và hành vi giao diện.

## File và thứ tự triển khai

Trước khi sửa, kiểm tra mức log, handler và propagation của logger generation trong container bằng ca giả lập. Đối chiếu stdout/stderr với Docker Compose. Ghi lại phiên bản code và cấu hình log hiệu lực. Chỉ chỉnh logger cần thiết nếu thiếu sự kiện.

| Lượt commit dự kiến | File chính | Đầu ra và cách kiểm |
|---|---|---|
| 1. `fix(review): trace regeneration requests and outcomes` | `backend/app/services/review/service.py`, điểm xử lý lỗi HTTP của reject, `backend/tests/services/test_review_flow.py` | Tạo request ID riêng cho mỗi HTTP request. Dùng mã băm rút gọn của operation UUID để nối các request vì action_key có thể chính là Idempotency-Key. Thay log UUID thô trên đường lỗi. Ghi thao tác mới hay phát lại, trạng thái đã lưu, kết quả complete/settle, HTTP status thực tế và mã lỗi trả ra. Kiểm tra cả replay sớm và trường hợp settle tìm thấy kết quả đã commit. |
| 2. `fix(generation): record validation outcomes for each regeneration attempt` | `backend/app/services/generation/targeted_service.py`, `backend/app/services/generation/service.py`, `backend/tests/ai/test_targeted_regeneration.py` | Truyền mã liên kết tới vòng sinh. Ghi số thứ tự lần thử, kiểu sinh mới/sửa, thời lượng, tên và trạng thái kiểm tra lỗi, cờ trùng, quyết định tiếp theo và mã kết thúc. Ghi trước nhánh break khi hết lượt kiểm toán học. Phân biệt số lượt sinh với budget.used và retry lưu DB. Kiểm tra cả thành công sau sửa. |
| 3. `test(review): verify regeneration traces and replay safety` | `backend/tests/api/test_ext01_reject_api.py`, `backend/tests/ai/test_generation_pipeline.py`, tài liệu này | Chạy các ca dưới đây bằng dữ liệu giả lập, kiểm log thực sự xuất hiện trong Docker và không lặp dòng. Ghi bằng chứng đã lọc, kết luận, phần chưa rõ. |

Chỉ ghi trường được phép với mã trạng thái chuẩn. Không ghi key, header, UUID gốc, prompt, đề, đáp án, lý do giáo viên, nội dung AI, check.detail hoặc thông báo ngoại lệ thô. Không bật DEBUG toàn ứng dụng. Lỗi cuối cần có bản tóm tắt ở mức WARNING hoặc ERROR kể cả khi INFO bị lọc.

## Đầu vào và tiêu chí nghiệm thu

1. Dùng fixture đại số giả, cố định seed trong test và mô phỏng phản hồi AI. Thử kết quả hợp lệ ngay, sai rồi sửa thành công, sai liên tiếp, trùng câu, hết lượt kiểm đáp án, lỗi nhà cung cấp và timeout. Phân biệt timeout kiểm tra với giới hạn 45 giây của review. Kiểm tra hai thao tác chạy đồng thời không lẫn log.
2. Mô phỏng 502 đã hoàn tác rồi gửi lại cùng khóa. Chỉ kết luận replay khi cùng mã thao tác, khác request ID, đi qua nhánh replay và có mã `ERR_OPERATION_FINISHED`. Xác minh không gọi AI lần hai. Đối chứng bằng khóa mới, 409 do nguyên nhân khác và trường hợp mất phản hồi sau khi lưu thành công.
3. Đối chiếu `frontend/src/features/stage3-review/Stage3ReviewPage.jsx` với Network trong môi trường thử. Phân biệt trình duyệt tự gửi lại với người dùng bấm lần nữa. Chỉ lưu thời điểm, mã lỗi và mã liên kết đã lọc.
4. Kiểm tra log bằng chuỗi đánh dấu giả đặt trong dữ liệu nhạy cảm. Test phải thất bại nếu chuỗi xuất hiện. Chạy pytest các file liên quan, Ruff, mypy và kiểm đầu ra Docker bằng cùng cấu hình khởi động backend.
5. Khi có lần lỗi thực tế tiếp theo, dựng bảng thời gian theo thao tác. Nếu đã biết tên kiểm tra, tạo ví dụ đại số tối giản và đối chiếu với lời giải độc lập để phân biệt câu sinh sai với bộ kiểm tra báo sai. Nếu thiếu dữ liệu tái hiện, ghi rõ chưa kết luận. Chỉ lập bản sửa hành vi khi có ca tái hiện.

## Bàn giao

Đã triển khai truy vết request và kết quả tại `4fdd1d73`, từng lượt sinh tại `873e307d`. Lượt cuối kiểm thử replay, tách hai request đồng thời và bỏ UUID gốc trong hai log lỗi cấp phép, hoàn tác ở repository.

### Đọc log sau khi backend chạy bản mới

Trong PowerShell tại thư mục repo, lọc các dòng truy vết riêng bằng lệnh sau.

```powershell
docker compose logs --since 15m --timestamps backend | Select-String 'regenerate request='
```

Chọn dòng `event=response` có status cần tra. Gom các dòng có cùng `request` để xem một lần gọi HTTP. Dùng `operation` để tìm lần gửi lại cùng khóa. Giá trị `-` nghĩa là chưa gắn mã thao tác, không dùng để nối request. Trình tự cần xem gồm các bước sau.

1. Xem `reserved` hay `replay`. Nếu replay, đọc `receipt` và mã trả về trước khi kết luận có gọi AI.
2. Đọc `attempt` theo số thứ tự. `checks` chỉ liệt kê kiểm tra chặn kết quả, `duplicate` báo trùng, `decision` cho biết thử lại, sửa lời giải, dừng hay chấp nhận. Đối chiếu với `budget` để biết số lượt cấp phép và `complete_failed` để nhận biết lần thử lưu.
3. Kiểm tra `settle` trước khi kết luận đã hoàn tác. `uncertain` nghĩa là chưa xác nhận được. Đọc `response` để đối chiếu mã HTTP và lỗi nghiệp vụ. Thời gian tính bằng mili giây.

### Bằng chứng ngày 12/12/2026

- Docker cô lập mạng với mã backend gắn chỉ đọc. Cấu hình mặc định của Uvicorn cho logger generation có mức hiệu lực WARNING. Thử logger mới với cấu hình này ghi đủ ba sự kiện mẫu start, attempt, failure mỗi sự kiện một lần.
- Pytest nhóm targeted regeneration, review flow, reject API, receipts và review API đạt 180 ca, bỏ qua một ca Gemini thật. Có cảnh báo Starlette về TestClient. Bộ generation pipeline riêng đạt 102 ca. Ruff đạt trên 9 file Python đã sửa. Mypy đạt 146 file theo CI với `--ignore-missing-imports`. Khi bỏ cờ này, image thiếu khai báo kiểu của jsonschema ở hai file blueprint.
- Test HTTP dùng ASGI với AI và repository mô phỏng. Đã tái hiện 502 rồi 409 cùng thao tác, hai request khác nhau, một lần gọi bộ sinh. Đã kiểm tra 409 khác nguyên nhân và hai thao tác đồng thời. Chưa triển khai lên backend đang chạy, chưa kiểm Network trình duyệt hay DB thật. Cần trace thực tế trước khi kết luận về bốn lỗi cũ.
