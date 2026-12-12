# Xử lý VALIDATION_TIMEOUT khi sinh lại câu ở màn duyệt đề

Kế hoạch Backend Developer theo M2, ngày 12/12/2026. Nguồn là trace người dùng cung cấp và [kế hoạch truy vết](REGENERATE_TRACE.md). Theo quyết định của người dùng, triển khai tiếp trên branch hiện tại `fix/trace-review-regeneration`, dùng lại ba commit truy vết đã có. Mốc bắt đầu phần Validator là `da658362`. Review riêng phần Validator bằng diff từ mốc này đến HEAD, review toàn nhánh bằng diff từ dev. Ba commit dự kiến bên dưới được thêm tiếp trên cùng branch. Chưa chốt reviewer, PR hoặc hạn giao.

## Mục tiêu và bằng chứng

Giảm số câu hợp lệ bị mất vì hết thời gian kiểm tra. Giữ khả năng phát hiện đáp án sai, nhiều đáp án đúng, phương án trùng và lời giải không khớp. Đo cả thời gian chờ của giáo viên.

- Trace thực tế có một lượt sinh, một permit, `VALIDATION_TIMEOUT`, rollback thành công rồi HTTP 504. Request sau phát lại cùng thao tác, nhận `ERR_OPERATION_FINISHED` 409. Không có lượt gọi AI thứ hai trong trace này.
- 14.281 ms là toàn bộ lượt sinh và kiểm tra. Request đầu mất 23.313 ms, chênh 9.032 ms ngoài lượt sinh. Request phát lại mất 2.565 ms. Chưa biết thời gian riêng của model, worker hay DB. Không cộng các số này thành thời gian hiển thị UI khi chưa đo trên trình duyệt.
- `pipeline.py` chờ semaphore trước khi chạy pool. Worker có tối đa min(10 giây, thời gian còn lại), gồm cả lấy slot trong pool. Hạn sinh lại mặc định 40 giây, review bọc lời gọi AI trong 45 giây. Không nhầm hai hạn này với thời gian toàn request.
- `worker.py` bật `validator_process_context`. Trong ngữ cảnh này, `sympy_evaluator.py` gọi trực tiếp hàm giải. Tham số 5 giây không cưỡng chế mỗi phép CAS dừng riêng. `aggregator.py` có thể kiểm thêm ba phương án sau khi xác minh đáp án. Chưa có bằng chứng tầng nào gây chậm.
- `checks=-` nghĩa là chưa có báo cáo hoàn chỉnh. Không kết luận đề đúng hoặc sai. Sự cố này khác các lần `VALIDATION_FAILED` trước.

## Thứ tự triển khai đề xuất

Đường dẫn dưới đây tính từ `backend/`. Mỗi commit có kiểm thử đi kèm.

### 1. Đo được nơi hết thời gian

`feat(validator): trace worker waits and validation stages`

- `app/services/generation/service.py` và `app/services/validator/pipeline.py` đo riêng thời gian nhận và chuẩn hóa câu, chờ semaphore, kiểm tra sơ bộ, chờ worker và tổng validation. Ghi thời gian còn lại trước khi gửi việc. Dùng đồng hồ đơn điệu. Gắn với request, operation và số lần thử đã có.
- `app/services/validator/process_runner.py` phân biệt hết hạn khi lấy slot, khi chờ kết quả và kết quả đến muộn. Ghi thời gian lấy slot, worker mới hay dùng lại, thời gian dọn tiến trình. Tách thời điểm tiến trình được tạo với lúc bắt đầu xử lý câu.
- `worker.py` và `aggregator.py` báo mốc bắt đầu và kết thúc cho cú pháp, logic, CAS đáp án, CAS từng phương án còn lại và kiểm tra quy tắc. Phân biệt tầng bị bỏ qua. Chỉ ghi số thứ tự lượt kiểm, không ghi vị trí đáp án đúng.
- Worker có thể bị dừng trước khi trả báo cáo. Chuyển mốc tiến độ về tiến trình cha trong lúc chạy bằng kênh giới hạn theo slot, gắn mã lượt nội bộ. Cha giữ mốc cuối, bỏ mốc cũ khi tái sử dụng slot và ghi tóm tắt kể cả khi timeout. Không dựa vào ContextVar tự truyền qua spawn. Không chặn tính toán khi mất mốc. Nếu thiếu bằng chứng, ghi `unknown`.
- Chỉ ghi mã trạng thái và thời lượng. Không ghi đề, biểu thức, đáp án, input/output AI, khóa, UUID gốc hay nội dung exception. Giữ nguyên mã HTTP và ngân sách hiện tại.

**Đạt khi** test ép timeout trước và sau dispatch cho kết quả phân biệt được, kể cả khi worker bị dừng giữa một tầng. Hai request đồng thời và hai lượt dùng lại cùng slot không lẫn mốc. Kiểm tra log Docker với dữ liệu giả.

### 2. Tái hiện và đo mốc ban đầu

`test(validator): reproduce timeouts and benchmark worker latency`

- Dùng fixture đại số tổng hợp trong `tests/validation/`, `tests/ai/test_generation_pipeline.py` và `tests/ai/test_targeted_regeneration.py`. Tách test giả lập độ trễ có kiểm soát khỏi benchmark chạy worker thật. Không gọi AI hoặc DB thật.
- So sánh câu tuyến tính, phương trình có điều kiện, biểu thức tương đương, nhiều đáp án đúng, sai đáp án, lời giải sai và dạng CAS chưa hỗ trợ. Yêu cầu kết quả kỳ vọng độc lập cho từng mẫu. Kiểm cả khi phải xét đủ ba phương án còn lại.
- Chạy cùng cấu hình Docker, ghi CPU/RAM được cấp, phiên bản code và số mẫu. Tách lần khởi động mới khỏi worker dùng lại. Thử 1, 3 và 4 yêu cầu đồng thời với pool 3 slot. Đo ít nhất 30 lượt mỗi cấu hình để khảo sát, báo số mẫu, trung vị, p95 và số timeout. Tách mẫu bị ngắt khỏi thời gian xử lý thành công. Không đặt ngưỡng tốc độ phụ thuộc máy vào CI.
- Kiểm tra log lần lỗi tiếp theo nếu có. Nếu test chỉ tái hiện được timeout giả lập, ghi rõ chưa xác định nguyên nhân thực tế. Dùng trace để chọn nhóm câu tổng hợp gần nhất.

**Đạt khi** có bảng trước sửa theo nhóm câu, tải và trạng thái worker. Phân biệt được nghẽn hàng chờ, khởi động và xử lý chậm. Nếu chưa có nút thắt tái hiện được, dừng ở bước đo và giữ nguyên hành vi.

### 3. Sửa theo bằng chứng và kiểm hồi quy

`fix(validator): reduce measured validation bottleneck` là tên dự kiến, thay bằng nguyên nhân cụ thể sau bước 2.

| Bằng chứng | Hướng sửa cần thử | Điều kiện giữ lại |
|---|---|---|
| Chậm ở lần khởi động mới | Giảm import hoặc khởi động sẵn có giới hạn trong vòng đời runtime | Đo thêm thời gian khởi động app, bộ nhớ và shutdown |
| Chậm khi chờ slot | Kiểm tra giải phóng slot, hủy tác vụ và tranh chấp giữa sinh lô với review | Không tăng worker tùy tiện hoặc làm sinh lô bị kẹt |
| Chậm khi kiểm nhiều phương án | Tái sử dụng kết quả phân tích phương trình trong cùng câu nếu tương đương về ngữ nghĩa | Vẫn kiểm mọi phương án cần thiết, giữ điều kiện xác định và phát hiện nhiều đáp án |
| Chậm ở logic hoặc kiểm quy tắc | Tối ưu đúng hàm đã đo, thêm mẫu hồi quy tối giản | Giữ kết quả kiểm và cảnh báo trên bộ đối chứng |
| Chỉ còn thiếu thời gian cho câu hợp lệ | Thử nghiệm riêng 10, 15 và 20 giây khi còn đủ thời gian tổng | Chỉ đề xuất đổi mặc định nếu giảm timeout và chi phí chờ chấp nhận được |

**Nghiệm thu** chạy lại cùng bộ đo, so sánh số timeout, p50/p95, thời gian request và độ chính xác. Không biến timeout thành đạt, không bỏ kiểm tra, không tăng số permit hoặc tự gọi lại AI. Kiểm tra hủy, thu hồi worker, chạy tiếp sau timeout, rollback và replay. Chạy pytest nhóm validation, generation, targeted và review, Ruff file thay đổi và mypy theo CI. Nếu kết quả kém đi, bỏ thay đổi tối ưu và giữ công cụ đo.

## Phạm vi và bàn giao

Chưa đổi model, prompt, mã lỗi API, frontend hay cơ chế replay. Tách việc hiển thị thông báo 504 và tránh replay sau rollback đã xác nhận thành đầu việc riêng. Nếu 9.032 ms ngoài lượt sinh lặp lại, đo riêng các bước chuẩn bị, đặt chỗ và hoàn tác trước khi quy cho DB.

### Đọc trace trên nhánh fix/validator-timeout

Commit `61cb5b6f` đo thời gian. Sau khi chạy backend bản mới, dùng `docker compose logs --since 15m backend | Select-String 'regenerate request='` tại thư mục repo. Gom theo request, đối chiếu từ `candidate_ready` đến `attempt` cùng lượt.

- `candidate_ready` đo từ đầu lượt tới khi chuẩn hóa xong. `validation_start` ghi thời gian chờ semaphore và ngân sách còn lại. `precheck` đo bước kiểm sơ bộ.
- `worker` ghi thời gian lấy slot, trạng thái mới hoặc dùng lại, thời gian từ dispatch đến khi worker vào hàm, các tầng đã chạy và thời gian dọn worker. Mốc được lưu vào vùng nhớ cố định của từng slot. Mỗi lượt xóa mốc cũ trước khi gửi và đọc trước khi nhả slot.
- Khi `timed_out=1`, xem `last_stage`. Giá trị `slot_wait` là hết hạn trước khi được cấp slot, `dispatch` là chưa ghi nhận đã vào hàm. Các mốc `logic`, `answer`, `alternative_N`, `rules` là bước cuối quan sát được. N đếm lượt kiểm phương án khác. Thời lượng bước đang dang dở chỉ đo tới khi cha ngừng chờ. `late_result` cho biết kết quả đến sau hạn.
- `validation_end` đo tổng thời gian kiểm tra, đã bao gồm thời gian chờ. Không cộng dồn với thời gian lượt sinh. Lỗi do hết hạn toàn job, hủy hoặc trượt sơ bộ có thể không có dòng worker.

### Phép đo offline

Commit `f9692503` thêm `python -m scripts.benchmark_validator` chạy từ backend. Sáu fixture tiếng Việt gồm phương trình tuyến tính, phân số, phương án tương đương, nhiều đáp án đúng, đáp án sai và phương trình có mẫu. Mỗi cấu hình 30 lượt, pool tối đa 3 slot. Nhóm mới tạo lại pool sau mỗi đợt, nên khi gửi 4 yêu cầu thì lượt thứ tư có thể dùng lại slot. Nhóm dùng lại chạy khởi động trước bằng câu tuyến tính. Đo từ lúc yêu cầu lấy slot đến khi worker trả kết quả, không gồm semaphore của API, AI, DB hay frontend.

Tối ưu thử nghiệm dùng số hữu tỉ chính xác cho phân số đơn giản có tử và mẫu nguyên tối đa 18 chữ số, mẫu dương. Dạng khác giữ parser cũ. Các tầng validation và giới hạn thời gian giữ nguyên.

Docker cô lập mạng, môi trường báo 8 CPU và khoảng 2,8 GiB RAM. Bản trước dùng code validator ở `61cb5b6f` và cùng sáu mẫu tiếng Việt với script đã lưu. Thời lượng dưới đây tính theo ms, mỗi cặp là trước → sau.

| Pool | Đồng thời | p50 | p95 | Logic trung bình |
|---|---:|---:|---:|---:|
| Dùng lại | 1 | 22 → 7,5 | 163 → 297 | 42 → 0 |
| Dùng lại | 3 | 17 → 12,5 | 601 → 699 | 62 → 0 |
| Dùng lại | 4 | 16,5 → 10 | 728 → 588 | 69 → 0 |
| Mới | 1 | 1813,5 → 1646,5 | 2985 → 3229 | 421 → 2 |
| Mới | 3 | 2135 → 2643 | 4873 → 4179 | 532 → 3 |
| Mới | 4 | 3752,5 → 2421 | 5384 → 3007 | 758 → 3 |

Cả hai đợt đều 0/180 timeout và giữ kết quả mong đợi của sáu mẫu. Số 0 ở bước logic là kết quả làm tròn. Giữ tối ưu vì giảm thời gian kiểm logic trên cả sáu cấu hình. P95 tổng tăng ở ba cấu hình. Mỗi cấu hình chỉ đo một đợt và có lúc chạy đồng thời với test khác, nên chưa thể quy thay đổi thời gian tổng cho tối ưu này. Không suy ra lỗi 504 thực tế đã hết.

Pytest cuối gồm validation, generation pipeline, targeted regeneration, review flow và reject API. 708 đạt, bỏ qua một ca Gemini thật, một cảnh báo Starlette TestClient. Ruff đạt trên các file Python thay đổi. Mypy theo CI đạt 148 file. Chưa thay container dev. Cần lấy dòng worker của lần lỗi thực tế tiếp theo để quyết định bước sửa tiếp.
