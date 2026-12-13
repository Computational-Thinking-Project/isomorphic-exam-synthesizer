# M2 — OpenAI cho sinh đề và cải thiện kiểm định

Ngày 13/12/2026 · Backend Developer · author · workflow v0.1 proposed. Triển khai local trên `feat/openai-generation-review`. Chưa có mã task hay reviewer.

## Kết quả kiểm tra local

- Docker không có mạng, gateway giả và worker thật. Nhóm tests/validation, tests/ai, test_review_flow, test_ext01_reject_api và test_ingest đạt 1123 passed, 1 live skipped, 7 cảnh báo Starlette. Test bộ tổng hợp log chạy riêng đạt 1 passed. Stage3Review.test.js và ESLint hai file đã sửa đều qua.
- Dùng httpx đã có trong requirements.lock, không thêm SDK. PDF và CLI riêng vẫn dùng Gemini. Bộ đếm runtime mang tên Gemini chỉ quan sát Gemini. OpenAI ghi sự kiện riêng. Callback cấp phép và cột quota DB hiện tại dùng chung, không cần migration.
- Sau khi chạy `.\scripts\dev.ps1 up`, kiểm tra `event=provider provider=openai model=gpt-6-luna` khi regenerate. Nếu có `event=provider_fallback`, kiểm tra lý do và provider tiếp theo. Lỗi xác thực, billing và refusal không tự chuyển provider. Nếu đổi cấu hình provider giữa chừng, fingerprint có thể không khớp với các slot đã lưu. Đánh giá trên session mới với fixture giả.
- Cảnh báo bổ sung cho dạng khoảng trộn bất phương trình chỉ bật bằng `AI_REVIEW_INTERVAL_WARNINGS=true`. Mặc định giữ chính sách cũ. Không tự chấp nhận mọi lỗi unparsed.
- Để so sánh từng cấu hình, chạy riêng từng lượt đo và chỉ lấy log của khoảng thời gian đó. Ví dụ từ gốc repo trong PowerShell, dùng `docker compose logs --since 10m --no-color backend | docker compose exec -T backend python scripts/summarize_regeneration.py`. Công cụ chỉ đếm request có reserved, budget và response. Chỉ số một permit không tính soft fallback, không chứng minh độ chính xác toán học. Không gửi log ra ngoài.
- Chưa chạy API có phí. Chưa có kết quả so sánh chất lượng toán, tài khoản được cấp quyền model, chi phí hoặc p50/p95 live.

## Điểm xuất phát trước triển khai

- HEAD local `fix/validator-unparsed-options@979cf92a` từ `chore/openai-api-key-config@983bd7df`. Đề xuất tách `feat/openai-generation-review` từ HEAD để giữ ba commit truy vết gần nhất. Khi tích hợp về chore, kiểm tra ancestry để không áp dụng hai lần. Chưa push, merge hay sửa cấu hình local.
- Compose backend dùng env_file. Settings chỉ khai báo OPENAI_API_KEY trong bốn biến mới. AIRuntime tạo GeminiGateway dùng chung cho blueprint và generation. Cả hai service đang truyền kiểu Google SDK. Các route review và source_artifacts còn kiểm key Gemini. CLI blueprint riêng nằm ngoài phạm vi web đợt này.
- Generation đã gửi previous, feedback và lý do giáo viên. Chi tiết lỗi tổng hợp chưa chuyển thành hướng sửa cụ thể. Xem [truy vết](VALIDATOR_UNPARSED.md) và [fallback hiện tại](VALIDATOR_SOFT_FALLBACK.md).
- Mẫu logarit có ba khoảng và một hiệu tập hợp tái hiện AD, BD, CD. Không biết nội dung bốn candidate thực tế đã rollback. Lỗi 409 khi đối soát cùng operation khác lỗi 502 do validation. Không thay operation key tự động hoặc sửa UI đối soát trong đợt này.

## Phạm vi 10 commit

Mỗi commit kèm test phạm vi tương ứng. Đường dẫn app tính từ backend.

| # | Commit | File chính và kết quả cần đạt |
|---|---|---|
| 1 | test(ai): baseline generation and review failures | tests/ai, tests/validation, scripts. Fixture giả cho logarit, phân số, bất phương trình, nghiệm trùng, schema sai, delimiter lỗi, quota và replay. Lưu baseline trước thay đổi. |
| 2 | feat(config): configure primary and fallback providers | app/core/config.py, .env.example, docs/setup-docker.md. Đọc AI_PRIMARY_PROVIDER=openai, OPENAI_MODEL=gpt-6-luna, AI_FALLBACK_PROVIDER=gemini cùng OPENAI_API_KEY dạng SecretStr. Không có cấu hình mới thì giữ Gemini mặc định. Validate tên, cấm hai provider giống nhau, hỗ trợ tắt fallback. Không commit .env. |
| 3 | refactor(ai): isolate provider contracts | app/services/ai/{gateway,runtime}.py, blueprint/service.py, generation/service.py. Tách interface async nhận system, input, schema, deadline, priority và callback reserve. Trả JSON cùng provider/model thực tế. Chuyển kiểu Google vào adapter Gemini. Giữ pool, RPM/RPD, cooldown, 503 và đóng client. |
| 4 | feat(ai): add OpenAI Responses adapter | app/services/ai/openai_gateway.py, dependency và lock theo repo. Một client async, một key, giới hạn đồng thời riêng, tắt retry tự động của SDK, store=false. Chuyển schema theo từng tác vụ, xử lý refusal, incomplete, timeout, mã lỗi an toàn. Không truyền thinking_budget hoặc seed của Gemini. |
| 5 | feat(ai): route generation through configured providers | ai/runtime.py, ai/router.py, app/main.py, api/routes/{review,source_artifacts}.py, generation/{jobs,attempts,service}.py, blueprint/service.py. Bật theo cấu hình cho blueprint, sinh batch/lazy, repair và regenerate. Kiểm tra capability của luồng đọc nguồn trước khi định tuyến. Sửa readiness, observer, cache và metadata theo provider. |
| 6 | feat(prompts): constrain algebra output and notation | generation/prompts.py và blueprint/prompts khi cần. Tăng version cả hai đường prompt generation. Giữ mục tiêu, độ khó, mode và dữ kiện blueprint. Tự kiểm điều kiện xác định, bốn phương án khác giá trị, đúng một đáp án, final_answer khớp, lời giải nhất quán, JSON escape và delimiter. Ưu tiên khoảng dùng dấu chấm phẩy và hợp khoảng khi tương đương. Không ép biến đổi làm sai đề. |
| 7 | feat(generation): target retry feedback by validation code | generation/service.py, generation/prompts.py, validator/pipeline.py. Tạo feedback theo quy tắc bên dưới. Giữ giới hạn sửa solution, feedback giáo viên và phân biệt batch với review. |
| 8 | fix(validator): compare real set differences and interval unions | validator/logic_checker.py và module tập hợp. Chuẩn hóa có giới hạn, so sánh chính xác trước khi dùng parser tổng quát. Không sửa chuỗi hiển thị. |
| 9 | feat(review): scope warnings for inconclusive comparisons | validator/review_relations.py, generation/service.py, frontend/src/features/stage3-review. Dùng chính sách cảnh báo có điều kiện, phân biệt loại cảnh báo trên thẻ và hộp thoại. |
| 10 | test(ai): verify routing quality and rollback | tests/ai, tests/validation, tests/services, tests/api, test stage3 và docs. Chạy ma trận ngoại tuyến, báo cáo đo thực tế khi được phép, ghi cách quay lại Gemini. |

## Quyết định khi gọi AI

- Một key OpenAI độc lập với danh sách key Gemini. Việc đổi key phục vụ năng lực và giới hạn gọi. Độ đa dạng đề vẫn dựa vào ràng buộc biến thể, lịch sử và kiểm trùng. Không tự đổi model nếu model cấu hình không khả dụng.
- Dùng [Responses API](https://developers.openai.com/api/docs/quickstart) và [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs) cho [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna). Kiểm strict schema riêng cho blueprint, candidate, batch và repair, gồm required, nullable, additionalProperties và schema lồng nhau. Nếu cần DTO trung gian, chuyển về contract cũ và validate lại. Không hạ chuẩn âm thầm khi schema bị từ chối.
- Khi chọn OpenAI nhưng thiếu key, dùng Gemini nếu có key và ghi cảnh báo. Nếu lỗi tạm thời như rate limit provider, 5xx, mạng hoặc timeout còn đủ thời gian, cho phép chuyển một chiều sang Gemini tối đa một lần trong thao tác. Phân biệt 429 do rate limit với hết billing. Lỗi xác thực, quyền model, billing, sai request/schema cấu hình hay refusal phải báo rõ loại lỗi, không tự chuyển để che lỗi. Thiếu fallback giữ primary và báo trạng thái suy giảm. Không gọi AI khi startup.
- Nếu đã nhận candidate sai, retry trên provider đang dùng kèm feedback. Không đổi provider chỉ vì validator reject. Dừng khi hết deadline, quota nội bộ, permit chưa xác nhận, hủy hoặc replay. Dùng chung deadline, không khởi động lại đồng hồ. Giữ 4 lượt logic mỗi regenerate và 30 permit mỗi session. Giới hạn riêng cho blueprint và batch giữ theo contract hiện có.
- Đề xuất mỗi lần gửi sang provider khác sau một lần dispatch phải xin permit mới qua RequestContext, tính vào giới hạn hiện hữu và không nhân thêm vòng retry. Không cấp hai lần cho cùng dispatch. Giữ ngoại lệ failover 503 giữa key Gemini theo logic đang có. Tách số permit với số HTTP dispatch trong telemetry. Kiểm cả trường hợp chỉ còn một permit. Không đổi nghĩa cột DB cũ bằng migration trong đợt này.
- Không gắn kết quả Gemini vào cache OpenAI. Fingerprint gồm provider, model, prompt version, schema, input và policy liên quan. Nếu chưa thể lưu danh tính thực tế thì bỏ cache cho kết quả fallback. Kiểm giới hạn blueprint đang phụ thuộc credential_count. Log nhãn tác vụ, provider, model, nguyên nhân chuyển, thời gian, token nếu có và mã lỗi giới hạn. Không log key, đề, lời giải, prompt, raw response hoặc exception chứa payload.

## Retry và Validator

| Tín hiệu | Hành động |
|---|---|
| Sai schema hoặc delimiter | Gửi tên trường và loại lỗi cố định, yêu cầu JSON hợp lệ, đóng cặp delimiter và escape đúng. |
| AD, BD, CD đều unparsed | Nêu D là điểm chung cần kiểm tra. Nếu D là hiệu tập hợp, đề nghị viết thành hợp khoảng tương đương. Không khẳng định D sai hoặc thay đáp án đúng chỉ từ log. |
| Trùng đã chứng minh | Đổi phương án nhiễu, tính lại tính duy nhất, correct_key và final_answer. Không chấp nhận cảnh báo. |
| Sai lời giải đơn thuần | Giữ repair_solution giới hạn như hiện tại. Tách khỏi sai toán hoặc trùng câu nguồn. |
| Cùng lỗi lặp lại | So sánh mã, trường và cặp trong phạm vi operation. Đổi hướng dẫn cách biểu diễn ở lần sau. Không lặp nguyên feedback hoặc vượt budget. |

Dùng dữ liệu có cấu trúc từ worker, không parse chuỗi log. Chỉ dùng mã và hướng dẫn được định nghĩa sẵn. Source, previous, teacher feedback và nội dung sinh vẫn là dữ liệu user. Không đưa nội dung thô vào system prompt.

1. Hỗ trợ trước tập số thực trừ một điểm hữu tỉ hữu hạn, gồm setminus và backslash. Chuyển thành hai khoảng mở, chuẩn hóa thứ tự, biên đóng/mở, vô cực và hợp khoảng chồng lấn. Ví dụ ℝ ∖ {2} bằng (-∞;2) ∪ (2;+∞). Nếu cùng xuất hiện phải chặn trùng. Không suy rộng sang miền nguyên, điểm ký hiệu hoặc cấu trúc chưa hỗ trợ.
2. Phân biệt chứng minh khác nhau, chứng minh trùng và chưa kết luận. Chỉ trường hợp đầu qua kiểm tra uniqueness bình thường. Luôn chặn sai toán đã xác nhận, trùng, lỗi cú pháp, thiếu phương án và timeout. Không coi unparsed là bằng chứng khác nhau.
3. Giữ soft fallback bất phương trình hiện có. Đề xuất mở thêm sau một lần sửa có mục tiêu, chỉ cho regenerate ở review khi blocker duy nhất là no_duplicates inconclusive, cả bốn đáp án thuộc nhóm cú pháp xác định trước và qua kiểm tra trùng chính xác trong phạm vi hỗ trợ. Ví dụ các khoảng có biên hữu tỉ phân biệt trên miền thực nhưng đề chưa nói rõ miền xét. Nếu chưa xác định được loại hoặc có nguy cơ tương đương chưa kiểm soát thì vẫn chặn. Không áp dụng đại trà cho unparsed. Tách cờ bật phần mở rộng, mặc định tắt đến khi có test. Giữ math_verified=false, requires_teacher_review=true, cảnh báo rõ và giáo viên duyệt thủ công. Batch vẫn strict.

## Kiểm chứng và phát hành

- Ngoại tuyến dùng transport giả và worker thật. Test Gemini-only, OpenAI-only, cả hai, thiếu key, 401/403, 429 từng nguồn, 503, timeout, cancellation, refusal, schema lỗi, cache, concurrency, rollback, replay và bảo mật log. Kiểm tra không gọi provider thứ hai khi còn 0 permit. Chạy Ruff, mypy, pytest và test UI cảnh báo.
- Trước khi bật trên môi trường dùng thật, kiểm chứng quyền model và schema bằng mẫu giả, tắt fallback để tránh kết quả đánh giá nhầm. Gọi API thật phát sinh chi phí, tách khỏi CI mặc định. Chưa gửi đề thật hay chạy đo có phí trong bước lập kế hoạch.
- So sánh cùng bộ đề theo từng thay đổi. A dùng Gemini hiện tại. B giữ Gemini và chỉ đổi prompt. C thêm retry feedback. D giữ prompt và feedback của C, chuyển sang Luna. E thêm validator mới. F bật thử cảnh báo. Cố định input, mode, giới hạn và tải, lặp theo nhóm đại số. Đo tỷ lệ qua ngay lần đầu, kết quả sau retry, độ chính xác giáo viên kiểm độc lập, số trùng lọt, số cảnh báo, p50/p95 toàn request, permit, dispatch và chi phí mỗi câu hợp lệ. Báo riêng ca chạy fallback và worker cold/warm. Không tính cảnh báo là đã xác minh.
- Chỉ mở rộng khi không lọt lỗi cứng trên bộ hồi quy, không vượt quota, không lộ dữ liệu, chất lượng toán không giảm và có cải thiện đo được về tỷ lệ thành công hoặc thời gian với chi phí được chấp nhận. Nếu chưa đạt, chuyển AI_PRIMARY_PROVIDER về gemini, bỏ AI_FALLBACK_PROVIDER, tắt cảnh báo mới và khởi tạo lại backend. Nếu lỗi do prompt hay validator thì quay về phiên bản tương ứng, không chỉ đổi provider.
