# Truy nguyên lỗi tổng hợp khi sinh lại câu

Backend Developer, kế hoạch M2 ngày 12/12/2026 theo trace người dùng sau khi chạy lại dev. Nhánh `fix/validator-aggregate-reasons` từ `3725ce37` trên `fix/validator-timeout`. Chưa tạo PR hay chốt reviewer. Xem [đợt đo timeout](VALIDATOR_TIMEOUT.md).

## Kết quả phân tích

| Lượt | Nhận và chuẩn hóa câu (ms) | Worker (ms) | Logic (ms) | Kết quả |
|---|---:|---:|---:|---|
| 1 | 2683 | 9942 | 5205 | Thử lại |
| 2 | 2497 | 53 | 49 | Thử lại |
| 3 | 2077 | 56 | 51 | Thử lại |
| 4 | 2229 | 126 | 116 | Dừng |

Cả bốn lượt đều có `timed_out=0`, `last_stage=done`, `format_failures=0` và `validation_aggregate:failed`. Worker mới tốn 4501 ms từ dispatch tới khi vào hàm. Worker cũ xử lý nhanh vẫn bị loại. Bốn permit, hoàn tác thành công, HTTP 502 sau 26.283 ms. Cùng thao tác phát lại nhận 409 sau 1.582 ms, không sinh thêm. Không gộp với 504 trước đó.

### Cơ chế cần kiểm chứng

1. `backend/app/services/generation/service.py` kiểm tra danh tính cả câu với tập loại trừ. `duplicate=0` không chứng minh bốn phương án trong câu khác nhau.
2. `validator/logic_checker.py` so sánh sáu cặp phương án. Khi không kết luận được một cặp và không phát hiện cặp trùng, check `no_duplicates` có thể trả `inconclusive` kèm errors. `one_correct` ít khả nghi hơn vì CandidatePayload truyền khóa A–D.
3. `validator/aggregator.py` gom errors và có thể đặt passed=False. `validator/pipeline.py` thêm `validation_aggregate` khi tổng thể bị loại nhưng chưa có check chặn trực tiếp. `models/generation.py` bỏ qua unknown, unsupported, inconclusive và timeout khi liệt kê failures. Tên check gốc vì vậy có thể biến mất khỏi log.
4. Service hiện đã đưa detail của lỗi tổng hợp vào feedback, tối đa ba thông báo gốc cắt ở 500 ký tự tại pipeline. Chưa biết các lượt gặp cùng cặp hay cùng dạng biểu thức. Không suy ra SymPy hỏng từ `answer_ms=0` vì thời gian làm tròn theo ms.

## Thứ tự triển khai

Các đường dẫn dịch vụ bên dưới tính từ `backend/app/services/`.

### 1. feat(validator): trace blocking aggregate reasons

- Tại `validator/aggregator.py`, ghi nguồn khi thêm lỗi vào errors. Tách mã gây loại khỏi các cảnh báo cùng xuất hiện. Không trích nguyên văn errors, không suy đoán từ chuỗi detail. Có mã dự phòng nếu nguồn chưa rõ.
- Tại `validator/logic_checker.py`, đếm số cặp không kết luận được và phân loại nhánh trả về None bằng mã cố định. Không ghi biểu thức, giá trị, nhãn đáp án, prompt hoặc UUID gốc.
- Truyền thông tin chẩn đoán nội bộ qua worker về `validator/pipeline.py`. Ghi một dòng theo request và lượt trước khi chuyển sang ValidationReport của generation. Giữ nguyên schema công khai, log thông thường và hành vi duyệt. Không gửi dữ liệu chẩn đoán mới vào prompt ở bước này.
- Kiểm bằng fixture lỗi kết hợp cảnh báo CAS với lỗi không xác minh được tính duy nhất. Đảm bảo log chỉ đúng nguồn chặn, không lộ chuỗi đánh dấu giả. Xác minh Docker ghi được mã ở cả bốn lượt.

### 2. test(validator): reproduce ambiguous option comparisons end to end

- Mở rộng `backend/tests/ai/test_generation_pipeline.py::test_validation_aggregate_includes_underlying_error_detail`. Test hiện giả lập báo cáo worker. Bổ sung ca đi qua worker thật, không gọi model hay DB thật.
- Dùng bốn phương án đúng cấu trúc, có một cặp chưa thể so sánh. Đối chứng với cặp thật sự trùng, bốn phương án khác nhau, biểu thức lỗi, câu sai đáp án và CAS không hỗ trợ nhưng không có lỗi chặn. Kiểm cả trường hợp cảnh báo hợp lệ.
- Kiểm chuỗi từ check gốc qua aggregate, failures, feedback lần kế và kết quả cuối. Giả lập bốn lần bị loại và trường hợp lần sau sửa đúng. Kiểm số permit, hoàn tác, replay một khóa không gọi AI lại.
- Đối chiếu trace mới với ca mô phỏng. Nếu lý do khác, bổ sung fixture tối giản theo mã quan sát. Không dùng đề thật trong repo.

### 3. fix(validator): address confirmed aggregate rejection

| Bằng chứng | Hành động | Điều kiện đạt |
|---|---|---|
| Biểu thức hợp lệ bị so sánh sai | Sửa riêng nhánh chuẩn hóa hoặc so sánh đã tái hiện | Xác minh độc lập tính tương đương, giữ chặn cặp trùng và biểu thức sai |
| AI sinh định dạng lỗi hoặc chưa hỗ trợ | Bổ sung hướng sửa cụ thể theo mã trong feedback của lần thử kế, kiểm phiên bản prompt | Giữ ngữ nghĩa câu, giữ phản hồi giáo viên và giới hạn bốn lượt |
| Cảnh báo bị tính nhầm thành lỗi | Sửa nguồn tổng hợp sau khi kiểm hợp đồng và test đối chứng | Không xóa chặn toàn cục, không tự coi inconclusive là hợp lệ |
| Chưa đủ bằng chứng | Giữ đo và test, lấy trace đã lọc tiếp theo | Không sửa logic theo phỏng đoán |

## Nghiệm thu và bàn giao

Chạy pytest validation, generation pipeline, targeted regeneration, review flow và reject API, Ruff file sửa, mypy theo CI. Đối chiếu trước và sau trên cùng fixture, kiểm kết quả đúng/sai từng loại, thời gian và số permit. Không đổi timeout, model, quota, rollback, replay hay frontend trong đợt này. Tối ưu khởi động worker và UX 409 là đầu việc riêng.

Lượt 1 đã thêm `event=aggregate_rejected` tại generation sau khi nhận report để gắn đúng attempt. Worker chuyển nguồn lỗi và nhóm so sánh qua thuộc tính riêng của check. Test giả lập bốn lượt đã qua. Chưa xác nhận tên check gốc trên đề thực tế.
