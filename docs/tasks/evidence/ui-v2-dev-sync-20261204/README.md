# Dev sync stage2 — kết quả local 04/12/2026

Author merge theo plan, không phải reviewer Approve hoặc native visual acceptance.

## Baseline và commit

- Integration trước triển khai: `2ab90af`. Plan riêng: `5fe57c1`.
- Dev target cố định: `54ac51785150a9fd20fbe75f750c736ebb1fad48`.
- Worktree: `workspace/tmp/integration-dev-sync-20261204`, branch phụ
  `chore/sync-dev-stage2-20261204`. Baseline đối chứng tách riêng tại
  `workspace/tmp/integration-dev-baseline-20261204@5fe57c1`.

| Lượt | Target | Merge commit | Kiểm tại checkpoint |
| --- | --- | --- | --- |
| R1 Overleaf | 68d9f31 | c9a5eb7 | Diff chỉ cron17→7; không chạy workflow import |
| R2 R09 | ab0524f | e655acd | Exporter + job repository:457 pass/1 skip |
| R3 docs OMR | 666d106 | a9ed500 | Changelog giữ DEC-UIV2-LOCAL, auto-merge sạch |
| R4 print | 71356ec | 3de8712 | Exporter:453 pass/1 skip |
| R5 OMR | 55e5169 | fe04a00 | OMR/print render Typst:74 pass |
| R6 drafts API | 7d3c674 | 86aecaa | Sessions API:136 pass; PostgreSQL:10 opt-in skip |
| R7 Bank | 54ac517 | c208025 | Bank snapshot:59 pass |

Không conflict, không dùng ours/theirs, không viết patch backend/frontend để merge
được. So baseline plan tới R7 có đúng32path upstream. Thêm docs kết quả riêng sau R7.
Dev target là ancestor; candidate sau R7 ahead67/behind0 so target. Không push
chuỗi merge, không merge vào dev hoặc tự tạo PR/comment từ lượt này.

## Bảo toàn

- Tree frontend trước/sau: `74ca1a43d3b779c4a75f81ba3b3f4e12ba391fee`, hoàn toàn giống.
- `docs/ui-walkthrough_v2/`:0tracked file. `.gitignore`, README cleanup và local
  exclude giữ nguyên. Prototype vẫn ở checkout chính; worktree merge không chứa nó.
- API/backend/export thay đúng phạm vi plan: R09 provenance, configured PDF/format,
  standalone OMR, Dashboard drafts bucket và Bank source adapter. Không tự bật Q05,
  cutover, OMR request, web grading hoặc thêm Dashboard bucket vào frontend.

## Candidate checks

| Check | Kết quả |
| --- | --- |
| Frontend tests | 815 pass,0fail/skip |
| Frontend lint | PASS |
| Frontend build | PASS37,34s; warning chunk size hiện hành |
| Backend Ruff | PASS backend/app và scripts/blueprint |
| Backend Mypy | PASS138source files |
| Full backend + Blueprint, Linux filesystem | **2752 pass,2 fail,458 skip**,231,04s |
| Docker HTTP smoke | PASS /health200, OpenAPI có bucket, unauth sessions401 |

Container dùng image backend đã cài sẵn dependency/Typst; mount candidate read-only,
`--network none`, test credentials giả; không gắn DB cá nhân hoặc thay container
ứng dụng đang chạy. Full suite cuối chép nguyên source vào filesystem Linux tạm
trước khi chạy để giảm ảnh hưởng bind mount Windows. Không đổi dependency/timeout/assertion.
HTTP smoke dùng Uvicorn/lifespan thật trong container riêng, không publish port;
recovery scanner có warning do DB giả không kết nối được, không chứng minh live API/DB.

### Hai failure còn mở

`backend/tests/api/test_ingest.py::test_ingest_pdf_boundary[success-200]` và
`[429-429]` đều nhận503 `PDF_INSPECTION_TIMEOUT`, trước khi ghi nguồn, thay vì200/429.

Đối chứng baseline `5fe57c1` trước merge bằng cùng image, không network, với
`pytest tests/api/test_ingest.py -k test_ingest_pdf_boundary` tái hiện cả hai lỗi,
và thêm invalid_math/write_timeout/storage_deadline cùng timeout:5fail/4pass.
Test file/parser không có diff giữa baseline và candidate; diff sessions chỉ ở
list/helper drafts, không sửa route ingest PDF. Đây là bằng chứng lỗi tái hiện từ
trước merge trong môi trường kiểm này, chưa phải chẩn đoán nguyên nhân RAM/CPU.

Không sửa deadline3s hoặc mock inspection để làm suite xanh. Cần task riêng đối
chiếu thời gian cold-start inspection và ổn định test trước khi nhận full-suite pass.

### Những phép kiểm chưa đạt hoặc chưa chạy

- Full suite lần đầu từ bind mount Windows bị timeout validator; dừng để chẩn đoán,
  không tính là pass. Chạy lại riêng nhóm unsupported-topic trên baseline:5pass.
  Trên Linux filesystem full suite không còn failure validator, vẫn còn hai PDF failure.
-458skip gồm PostgreSQL opt-in, thiếu asyncpg, live API opt-in, XeLaTeX không cài
  và các điều kiện môi trường khác; xem log đầy đủ. Chưa kiểm migration/Q05 bằng DB thật.
- HTTP smoke lần đầu timeout startup10s; lần sau cho tối đa60s và giữ log startup
  đã pass. Không sửa product để bỏ lifespan hoặc Auth.
- Không chạy native UI mới; tree frontend không đổi. Không tuyên bố visual/RAM/FPS pass.

Raw log/script không commit. Bằng chứng local tại
`workspace/tmp/integration-dev-merge-plan-20261203/`:
`r2-tests.log`, `r4-tests.log`, `r5-tests.log`, `r6-tests.log`, `r7-tests.log`,
`final-frontend-{tests,lint,build}.log`, `final-{ruff,mypy}.log`,
`final-backend-linux-tests.log`, `baseline-pdf-ingest.log`, `baseline-validator.log`,
`backend-first-failure.log`, `final-docker-smoke.log`.

Bước tiếp: xử lý/xác minh hai PDF timeout và các checks môi trường còn mở; sau đó
push integration theo quyền được giao và review theo CONTRIBUTING. Không nhận CI
GitHub đã chạy hoặc toàn suite xanh từ kết quả local này.
