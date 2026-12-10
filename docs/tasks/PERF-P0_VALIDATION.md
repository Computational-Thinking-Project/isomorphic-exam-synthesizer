# PERF-P0 — Kết quả triển khai và kiểm chứng

Ngày: **09/12/2026 (Asia/Saigon)**. PR #153, branch `perf/resolve-p0-bottlenecks`, base `8803d199`, baseline C01 `e48b8da8`, implementation được đo tại `688c413d`.

## Trạng thái

- C02–C07 đã triển khai; giữ nguyên giao diện hiển thị, CSS/layout/assets/animation, API contract, schema và nghiệp vụ. Không sửa migration, ApplicationShell hoặc các call path generation/export/grading đã offload đúng.
- C08 đã chạy regression và bổ sung integration coverage. **Không nhận full suite PASS:** 5 PDF boundary tests timeout khi full collection; cùng 5 lỗi tái hiện với production code C01. Các test này PASS khi chạy riêng Ingestion.
- C09 controlled benchmark và frontend production waterfall đã đo đủ 30 lượt. Live invalid-token là smoke bổ sung; **nghiệm thu live với user token hợp lệ còn BLOCKED**.
- Sẵn sàng cho review implementation; giữ Draft. **Chưa đủ điều kiện merge/nghiệm thu toàn bộ**: cần xử lý/xác nhận 5 PDF failures ở môi trường CI, bổ sung live authenticated evidence, các checks cuối và review độc lập/GitHub Approve.

## Thay đổi và commit

| Mốc | Commit | Nội dung |
|---|---|---|
| C02 | `00ac7eaa` | Auth/client initialization dùng Starlette threadpool; giữ async contract, client riêng từng request và error mapping. |
| C03 | `e5050307` | Session CRUD thuần sync dùng FastAPI threadpool; session detail offload toàn bộ phần đọc tuần tự. |
| C04 | `8d1cc64e` | Legacy ingestion validation/parsing/storage, source ownership/preview/RPC và canonical producer offload. Zero-mutation guard giữ trước storage/DB writes. |
| C05 | `d0b983ad` | Review/Finalize DB boundaries offload; async locks ở event loop. Cancellation trong reservation đợi receipt rồi settle operation mới tạo, không dispatch AI hoặc settle replay của request khác. |
| C06 | `57e1b08b` | User profile/statistics/settings thuần sync; giữ SlowAPI decorators. URL thực tế là `/api/users/me/settings`. |
| C07 | `f9e7a6e4` | Handoff một lần trong memory, TTL 5 giây, khóa account/session/destination; history chỉ giữ token, không giữ session data. |
| C08 | `688c413d` | Integration HTTP nonblocking gate, navigation/reload/export/receipt coverage, invalidation trước và sau mutation; Stage2 kiểm account khi áp response. |

Handoff bị hủy khi logout/đổi account/session hoặc mutation bắt đầu/kết thúc (kể cả lỗi). Retry, direct URL, F5 và Back/Forward sau khi envelope đã dùng vẫn fetch. Stage1 truyền source detail đã giữ cùng readiness/modes từ artifact contract, không dùng response confirm-source làm full detail. Metadata vừa sửa được truyền theo. Preview tiếp tục đọc receipt/preview và dùng preferences từ cùng session detail; mọi recovery sau shuffle vẫn đọc mới. Export từ Dashboard dùng full detail nếu có; Export từ finalized receipt vẫn cần GET vì receipt/workspace item không đủ contract.

## Kiểm thử

Mọi backend test chạy **Docker Linux**, source hiện tại mount read-only, timeout hữu hạn; không chạy pytest Windows.

| Kiểm tra | Kết quả |
|---|---|
| C02 Auth và baseline/concurrency probes | 24 PASS |
| C03 Session lifecycle + ownership/nonblocking | 139 PASS |
| C04 Ingestion/Blueprint/source artifacts | 197 PASS, 28 SKIP |
| C05 Review/Finalize lifecycle, receipts, quota, cancellation | 343 PASS |
| C06 Profile/settings/statistics | 54 PASS |
| Final backend + Blueprint full collection | **2869 PASS, 493 SKIP, 5 FAIL**, 183.30 s |
| Ingestion + Review receipt rerun | 61 PASS, 11.08 s |
| C01 production code đối chứng, full collection chọn PDF boundary | Cùng **5 FAIL, 4 PASS**, 3340 deselected, 18 SKIP |
| `scripts/perf` unit + HTTP integration gate | 5 PASS; mọi kịch bản health P95 < 50 ms, unexpected error rate 0 |
| Final frontend, `npm test -- --test-concurrency=1 --test-timeout=60000 --test-reporter=tap` | **1151 PASS**, 0 FAIL/SKIP, 106.37 s |
| `ruff check backend/app scripts/blueprint` | PASS |
| `mypy backend/app --ignore-missing-imports` | PASS, 141 source files |
| `npm run lint` / production build | PASS / PASS |
| `git diff --check`; diff CSS/assets/migrations so với C01 | PASS; không có thay đổi CSS/assets/migrations |

Backend full command: `timeout 240 python -m pytest -p no:cacheprovider backend/tests scripts/blueprint/tests -q`, `PYTHONPATH=/repo/backend:/repo`, `ENVIRONMENT=test`, Supabase credentials giả; mount `backend/`, `scripts/`, `docs/`, root `pyproject.toml`. Benchmark tests chạy riêng `timeout 90 python -m pytest -p no:cacheprovider scripts/perf -q` để tránh package `scripts` bị test collection khác che khuất.

5 failures đều thuộc `backend/tests/api/test_ingest.py::test_ingest_pdf_boundary`: `success-200`, `429-429`, `invalid_math-422`, `write_timeout-504`, `storage_deadline-504`, trả `PDF_INSPECTION_TIMEOUT` tại subprocess inspection (giới hạn 3 giây). Đối chứng chỉ overlay `backend/app` từ C01 trong container tạm, giữ working branch nguyên trạng; không audit/benchmark lại C01. Không tăng timeout sản phẩm hoặc mock mất inspection để làm xanh suite. 493 skips gồm các PostgreSQL/real-service opt-in gates; không nhận đã chạy RLS/migration integration thật.

Build giữ các cảnh báo hiện có: OpenCV externalized `fs/path/crypto`, bundle lớn. Không mở rộng sang bundle optimization.

## Controlled backend — cùng điều kiện C01

Cùng Docker Linux image `isomorphic-exam-synthesizer-backend:latest`, Python 3.11, một Uvicorn worker, concurrency=3, 30 rounds/scenario, 90 business requests + 30 health probes, stagger=15 ms, synchronous I/O giả lập 50 ms. 50 idle probes. Dùng lại harness C01 và feature flags của harness; không thêm worker/threadpool hoặc chạy DB queries bằng gather. Không phải số đo production DB/provider.

Lệnh: `timeout 180 python scripts/perf/benchmark_p0.py controlled --samples 30 --delay-ms 50 --concurrency 3 --stagger-ms 15 --assert-nonblocking --out-json /results/backend-controlled.json`.

Tất cả latency dưới đây là **median / P95, ms**; số trước lấy nguyên từ [C01 baseline](PERF-P0_BASELINE.md).

| Scenario | Request trước | Request sau | Health trước | Health sau | Unexpected errors sau |
|---|---|---|---|---|---|
| Auth valid | 102.49 / 153.65 | 54.32 / 56.15 | 138.83 / 139.37 | 0.87 / 1.53 | 0% |
| Auth invalid | 102.22 / 153.27 | 52.52 / 53.18 | 138.42 / 139.06 | 0.78 / 0.99 | 0% |
| Session detail | 604.80 / 907.93 | 305.27 / 307.64 | 892.43 / 895.21 | 0.74 / 1.23 | 0% |
| Source artifacts | 203.11 / 304.84 | 104.60 / 105.94 | 289.75 / 290.57 | 0.87 / 1.07 | 0% |
| Review accept | 706.46 / 1060.31 | 359.72 / 363.32 | 1044.91 / 1046.36 | 0.89 / 1.22 | 0% |
| Finalize preview | 1009.72 / 1515.54 | 511.67 / 516.06 | 1499.07 / 1501.67 | 0.85 / 1.35 | 0% |
| User profile | 102.90 / 154.99 | 54.40 / 58.15 | 139.36 / 141.48 | 1.02 / 1.73 | 0% |

Idle health sau: 0.30 / 0.48 ms (trước 0.43 / 0.77). Control workspace đã offload: 0.72 / 1.08 ms (trước 0.71 / 1.21). Mọi P0 scenario đều đạt health P95 < 50 ms. [Raw controlled JSON](perf-p0-results/backend-controlled.json).

## Frontend — production build, API giả lập

Build bằng `VITE_PRIVATE_EXPORT_ENABLED=true npm run build`, Microsoft Edge headless/CDP, 1440x900, 30 lượt mỗi flow, API delay 25 ms như C01. Supabase Auth được chặn và giả lập cục bộ; không gọi cloud. Navigation behavior/loading/error UI hiện có giữ nguyên.

Lệnh: `node scripts/perf/measure_frontend_waterfall.mjs --runs 30 --api-delay-ms 25 --out-json docs/tasks/perf-p0-results/frontend-waterfall.json`.

Harness được bổ sung đếm unexpected HTTP errors và min/max request count trên **mọi lượt**; tách `404 /finalize/receipt` mong đợi khỏi lỗi. Các chỉ số latency vẫn tính như C01. Không suy từ số request giảm rằng mọi P95 navigation đều giảm.

| Flow | Session GET trước → sau | Tổng API / lượt | Nav median/P95 trước → sau (ms) | Waterfall median/P95 trước → sau (ms) | HTTP errors |
|---|---|---|---|---|---|
| Dashboard → Stage1 | 2 → 1 | 1–1 | 185.69/199.66 → 123.72/139.61 | 73.58/101.49 → 26.39/39.74 | 0% |
| Dashboard → Stage2 | 2 → 1 | 1–1 | 185.94/189.66 → 124.09/185.64 | 73.65/89.17 → 26.93/39.78 | 0% |
| Stage1 → Stage2 | 1 → 0 | 1–1 | 199.57/214.70 → 198.69/212.75 | 110.53/118.78 → 36.81/38.93 | 0% |
| Dashboard → Preview | 3 → 1 | 3–3 | 296.73/313.51 → 187.03/248.40 | 168.11/182.55 → 104.88/119.40 | 0% |
| Finalize receipt → Export | 1 → 1 | 2–3 | 136.57/139.78 → 133.74/139.24 | 85.98/101.48 → 72.62/88.95 | 0% |
| Direct URL Stage2 | 1 → 1 | 2–2 | 266.45/329.14 → 264.87/268.68 | 80.94/86.48 → 77.86/86.38 | 0% |

180/180 flow runs hoàn thành. Mỗi lượt Dashboard→Preview vẫn có 1 receipt 404 expected (30 tổng). Trình tự các GET workspace/Export độc lập có thể khác nhau; min/max request count được giữ trong JSON.

[Raw frontend JSON](perf-p0-results/frontend-waterfall.json). Export từ finalized receipt giữ 1 GET session detail cần thiết; không dựng detail từ receipt thiếu dữ liệu. Direct URL Stage2 giữ 1 GET. Dashboard→Export reuse còn được kiểm chứng trong integration DOM test.

## Live invalid-token — smoke bổ sung, chưa nghiệm thu authenticated

Server tạm dùng source `688c413d`, cùng image/config Supabase và flags lazy generation/private export/EXT04/EXT03 = true, một worker qua `--reload`. Client gửi từ Windows host, 50 idle probes, 30 Auth single samples, 30 rounds x3 concurrent Auth, stagger 15 ms. Chỉ gọi GET health và GET users/me bằng invalid token; 401 được tính expected. Không dùng service-role thay user token.

**Khác C01:** port 8001 thay 8000 và `--lifespan off` để không khởi chạy background recovery. Vì vậy live là smoke bổ sung, không coi là phép nghiệm thu đồng điều kiện hoặc suy rộng thành hiệu năng authenticated production. Trong setup, container tạm đầu tiên đã được dừng khi nhận ra lifespan bật recovery; không gửi mutation nghiệp vụ, nhưng chưa kiểm chứng kết quả write/no-write của background scan trong khoảng khởi động đó. Container benchmark cuối đã dừng sau đo.

| Scenario | Samples | Median trước / sau (ms) | P95 trước / sau (ms) | Errors sau |
|---|---|---|---|---|
| Idle health | 50 | 14.14 / 4.37 | 16.09 / 28.22 | 0% |
| Invalid Auth single | 30 | 298.54 / 305.89 | 498.53 / 436.14 | 0%; 30 expected 401 |
| Concurrent invalid Auth | 90 | 568.74 / 346.68 | 913.19 / 539.97 | 0%; 90 expected 401 |
| Health trong Auth load | 30 | 841.13 / 6.51 | 964.59 / 39.62 | 0%; 30x200 |

Live P95 health **chưa đạt mục tiêu tham khảo 20 ms**. [Raw live JSON](perf-p0-results/backend-live.json).

Còn BLOCKED: valid-token Auth single/concurrent + health và authenticated business endpoints; cần user test account/access token cùng phạm vi dữ liệu được phép đọc. Không tạo tài khoản giả trên shared DB, không đưa token vào source/log/Git. Chỉ đánh dấu nghiệm thu live hoàn tất sau khi có evidence hợp lệ.

## Điều kiện còn lại trước merge

- Chạy/đọc CI của commit cuối; không suy local PASS thành CI PASS.
- Xử lý hoặc xác nhận 5 PDF full-collection failures trong môi trường phù hợp; giữ riêng lỗi có sẵn và regression mới.
- Bổ sung live authenticated evidence và làm rõ môi trường đo theo điều kiện đã duyệt.
- Review độc lập, xử lý findings nếu có và GitHub Approve theo CONTRIBUTING. Agent tự kiểm không thay approval.
