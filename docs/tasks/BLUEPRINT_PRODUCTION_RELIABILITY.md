# Blueprint production reliability — plan và bằng chứng

- Nguồn: yêu cầu FIX-01…04 do người dùng cung cấp ngày 09/12/2026.
- Chế độ: author; review độc lập sau khi tích hợp. Chưa có GitHub Approve.
- Workflow: v0.1 proposed, INPUT-20261109; docs commit `7b7387f4`.
- Baseline: `ca3ecae3469408a42adbbe14cf83814eb26b7314`; working tree ban đầu sạch.
- Không có file phân công tuần/PR được chỉ định; không tự phân công thành viên nhóm.

## Phạm vi và thứ tự

| Phần | File | Thực hiện và kiểm |
|---|---|---|
| FIX-01 | `backend/app/services/blueprint/producer.py`, `extractor.py`, `backend/app/api/routes/source_artifacts.py`, tests tương ứng | Bảo toàn lỗi có cấu trúc, lọc diagnostics; giữ cancellation, claim/lease/publication. Kiểm mã lỗi, metadata, redaction, partial success. |
| FIX-02 | Chỉ vùng có nguyên nhân đã tái hiện | Chạy Gemini với nguồn tổng hợp; không suy lỗi từ mock. Chỉ sửa nguyên nhân được xác minh và thêm regression. |
| FIX-03 | `frontend/src/features/stage1-ingestion/Stage1SourcePanel.jsx`, `sourceIngestion.js`, tests | Tách thông báo thao tác khỏi polling; không replay success khi mở phiên. |
| FIX-04 | Controller và `BlueprintStatusCard.jsx`, tests | Dùng snapshot retry hiện có, phân biệt chờ/đang chạy/ready/kết quả chưa rõ; bounded recovery, giữ chặn request trùng và Stage 2 gate. |
| Tích hợp | Toàn bộ diff | Review độc lập, backend/frontend tests, lint, typecheck, build, diff check; rebuild local và kiểm thật trong môi trường được phép. |

Backend và frontend có write scope riêng; frontend làm FIX-03 rồi FIX-04. Primary tích hợp và chịu trách nhiệm nghiệm thu. Không migration, không sửa dữ liệu cũ, không tăng budget/timeout/concurrency, không nới validation.

## Contract và đầu vào

- `SourceProductionState.error_code` và `fail_source_production` nhận mã theo `^[A-Z][A-Z0-9_]{0,79}$`.
- POST retry trả snapshot trước background task; HTTP 202 chỉ chứng minh tiếp nhận. GET không có attempt ID. Hai snapshot failed giống nhau không chứng minh lần chạy mới thất bại; hết thời gian quan sát phải biểu diễn kết quả chưa rõ và cho phục hồi.
- Claim/lease và canonical publication tiếp tục là nguồn bảo vệ concurrency; ready canonical là điều kiện duy nhất mở Stage 2.
- Supabase thật: người dùng chỉ cho kiểm Gemini, không ghi Supabase. Không chạy các ca tạo phiên/xác nhận/publication live hoặc chuyển Stage 2 live.
- Gemini thật: dùng đề tổng hợp, giới hạn budget hiện hành; báo cáo chỉ lưu mã lỗi, rule, số request và thời gian.

## Bàn giao

### Đã triển khai

- FIX-01: giữ mã extractor hợp lệ, fallback cho cấu trúc sai; log có thể đọc bằng formatter thường và có structured fields; chỉ log identity/code/type/count/time/rule cho phép. Giữ cancellation và claim/lease/publication.
- Sửa lỗi phân loại đã tái hiện: request cuối bị timeout từng kết thúc bằng `BLUEPRINT_INVALID`; nay trả `API_TIMEOUT`. Regression red→green; giữ nguyên số request, backoff và deadline.
- FIX-03: polling không tạo loading toast, giữ toast thao tác ổn định; mở phiên đã xác nhận không phát thông báo xác nhận mới.
- FIX-04: dùng snapshot POST; theo dõi các câu pending/failed cần retry, không dùng câu cũ đang chạy làm bằng chứng retry mới. Sau 30 giây **quan sát UI** chưa đủ bằng chứng, chuyển sang kết quả chưa rõ, tiếp tục polling và cho phục hồi. Mốc này không cancel hoặc tăng timeout producer. Reload canonical ready xóa trạng thái chưa rõ.
- Review độc lập tìm F01 (aggregate running cũ) và F02 (reload giữ unknown); đã bổ sung bản sửa và regression tương ứng. Reviewer đã verified cả hai bằng controller thực; không còn blocker code đã xác định trong diff.

### Kiểm backend

- Docker Linux Python 3.11: `python -m pytest tests -q`: **2925 passed, 418 skipped**; các ca DB cần môi trường riêng không được xem là pass.
- Docker regression producer/confirm/artifact: **96 passed**.
- Docker Blueprint CLI: `docker compose -f docker-compose.blueprint.yml run --rm -T -e BLUEPRINT_RUN_LIVE_TESTS=0 blueprint python -m pytest scripts/blueprint/tests -q`: **41 passed, 1 skipped** (live opt-in).
- `python -m ruff check backend/app scripts/blueprint`: pass.
- `python -m mypy backend/app --ignore-missing-imports`: pass, 142 files.
- Windows Python 3.14, không bật UTF-8: full backend + CLI **2932 passed, 18 failed, 904 skipped**; lỗi quan sát gồm cp1258 decode fixture và PDF inspection timeout. Không nhận Windows full pass; backend tương ứng đã pass ở Docker Linux.

### Kiểm frontend

- `npm test -- --test-concurrency=1`: **1193 passed** trên bản cuối.
- `npm run lint`, `npm run build`: pass; build còn warnings OpenCV externalized modules và bundle size.
- Regression UI Stage 1 chạy riêng: **59 passed**; controller **84 passed**.
- `git diff --check`: pass.

### Kiểm Gemini thật

Nguồn MCQ tổng hợp đi qua `prepare_source_artifacts` → `BlueprintService.extract_confirmed` → validation `prepare_blueprint_artifact`, gateway thật, concurrency/budget hiện hành. Không đi qua HTTP confirm, Supabase hoặc UI; không gọi đây là live E2E. Model lấy từ cấu hình hiện tại; báo cáo cục bộ chỉ lưu diagnostics an toàn trong `outputs/blueprint/` (gitignored).

| Ca | Kết quả | Request đã cấp | Bằng chứng |
|---|---|---|---|
| 5 câu, lượt 1 | 4 ready, 1 `API_REQUEST` | 9/15 | lỗi cuối sau 3 lượt; chưa đo HTTP status ở lượt này |
| 5 câu, lượt 2 | 3 ready, 2 `API_REQUEST` | 12/15 | quan sát HTTP 503 từ Gemini; retry hiện có đã được dùng |
| 2 câu | 2 ready | 2/6 | validation canonical pass |
| 2 câu với nguồn đã sửa trước chuẩn bị | 1 ready, 1 `API_REQUEST` | 4/6 | HTTP 503 vẫn tái diễn |

### Phần chưa đạt / bàn giao

FIX-02 **chưa nghiệm thu**: đã xác định provider 503 trong các phép đo hiện tại và sửa lỗi phân loại timeout, nhưng chưa chứng minh đó là nguyên nhân duy nhất của phiên production được báo; chưa có bằng chứng lỗi AI thật không còn tái diễn. Không tăng retry/budget hoặc thay validation để che lỗi provider.

Không ghi dữ liệu Supabase theo chỉ đạo. Chưa có live partial-success retry/publication/Stage 2, CI tại head đã push, GitHub Approve hoặc PR; chưa commit/push/merge. Backend và frontend Docker local đã rebuild. Giới hạn contract: producer có thể chạy rồi fail giữa hai lần GET với cùng mã; frontend báo chưa xác định thay vì đoán kết quả lần mới.

Điều phối: backend/frontend có write scope riêng; review read-only, primary kiểm diff/test và tích hợp. Dùng native agents, không AGY; không có usage/model thống kê riêng được công cụ báo.
