# S06 Paper-Mirror — implementation và kiểm local

Ngày02/12/2026 UTC+7. Author: FE Developer theo yêu cầu Trung Anh/philip-kkk.
Baseline checkout `feat/ui-walkthrough_v2@b44e207c7f4b1f5875c649404a44fdcb4813a4dc`;
source S06 prototype `19b14a6`. Implementation là working diff chưa commit/push.
Frontend baseline không khác các refs local origin/dev@8d8aae5 và origin/integrate@a091361;
không nhận đây là GitHub refs vừa fetch trong lượt code.

[Plan/chức năng/file](../../UI_WALKTHROUGH_V2_S06_PLAN.md),
[fixture/lệnh và scenarios](../../../../frontend/tests/browser/review/README.md).

## Phần đã triển khai

- Header/stepper03, thanh câu1hàng có keyboard/focus/scroll, hai card giấy Y+8° và
  gương Y−8°/perspective1400px, bạc ấm5lớp và veil64%, reader cuộn riêng, footer actions.
- Giữ controller và API hiện hành; không chép mock revision/timer900ms/approve local.
  Accept chỉ auto-next sau snapshot xác nhận, ưu tiên mã hiện tại; không tự chuyển S07.
  Tạo lại/Khôi phục trên card mở đúng confirm trong native dialog. Source solution
  mở bằng details; options/key/solution vẫn dùng renderer Markdown/KaTeX có sẵn.
- Giữ missing/partial/retry/recovery, provenance/warnings, read-only/locks/409/423,
  shuffle-only confirm retry, stale-response/idempotency/navigation guards, readiness
  server và destinations Library/Stage2/Preview/Export. Notice quan trọng vẫn bền trên
  trang; toast không thay thông báo cần đọc lại trạng thái.
- Thêm selectors trình bày thuần,2test selector và2test tích hợp keyboard40câu/direct
  reasons-confirm. Các assertions DOM cũ chỉ đổi theo cấu trúc footer/stepper mới;
  không giảm assertion nghiệp vụ hoặc skip integrity/recovery cases.

Thực tế16file frontend (6sửa,10mới), ít hơn19file dự kiến: không cần sửa
`Stage3ReviewNotifications.jsx`, `ShuffleOnlyConfirmRetry.jsx` hoặc test riêng của nó;
CSS/ghép controller hiện có đã đủ, suite riêng vẫn chạy. Không sửa App/router/Auth,
service contract, dependencies, backend, runtime asset hoặc prototype. WIP S05/PREVIEW
và untracked video của công việc khác được bảo toàn.

## Automated checks

| Kiểm | Kết quả |
| --- | --- |
| Baseline Review + ShuffleOnly + service | 97/97 PASS |
| Targeted cuối (Review + ShuffleOnly + presentation + stage3Service + Preview) | 145/145 PASS (0 fail, 0 skipped, 17,27s) |
| Full frontend cuối (`s06-full-tests-final.txt`) | 813/813 PASS (0 fail, 0 skipped, 0 cancelled, 137,99s) |
| Lint cuối (`s06-lint-final.txt`) | PASS (`eslint . --max-warnings 0`, 0 errors/warnings) |
| Build cuối (`s06-build-final.txt`) | PASS (2126 modules, 23,41s; chunk-size warning hiện hành còn) |
| Docker up/smoke cuối (`s06-docker-up-final.txt` / `s06-docker-smoke-final.txt`) | PASS (`Image isomorphic-exam-synthesizer-frontend Built`; `PASS: backend health, frontend HTTP, and frontend API proxy auth challenge.` tại `http://127.0.0.1:3000`) |
| Fixture HTTP | HTML và main.jsx 200 sau khi chạy server ngoài sandbox |

Lệnh từ frontend: `npm.cmd run test -- --test-concurrency=1`, `npm.cmd run lint`,
`npm.cmd run build`. Dùng concurrency1 để tránh peak bộ nhớ khi nhiều Node workers
cùng chạy. Một lượt đầu có regression assertion cũ và Node allocation failure;
đã sửa CTA Export bị rơi khi thay header, giữ lại aria label hiện hành, cập nhật
assertion footer theo DOM mới (không dump DOM vòng tham chiếu bằng strictEqual).
Không coi allocation failure của test runner là số đo RAM web hoặc browser memory.

Raw logs local ignored `scratch/s06-*.txt`; không phải artifact chia sẻ cho reviewer.
Người nhận chạy lại các lệnh/fixture ở đúng working diff hoặc commit công bố sau này.

## Native Chrome fixture đã quan sát

Chrome thật qua extension, riêng tab fixture do lượt này tạo, không thao tác phiên live.
Server sandbox ban đầu không truy cập được từ Chrome; đã dừng process đó, chạy lại
server với quyền ngoài sandbox và xác nhận HTTP200 rồi kiểm cùng Chrome. Đây là
kiểm product fixture HTTP; không mở/vượt chặn prototype file:// hoặc đổi sang IAB/CDP.

| Ca | Kết quả quan sát |
| --- | --- |
|1366×650 |Document1366×650; footer bottom634,40px. Hai card/action hiện được; reader variant cuộn nội vùng |
|1440×915 |Document1440×915; footer bottom891,20px; source/mirror đọc được. Ảnh sau resize phải chờ paint mới, không dùng capture cũ làm evidence |
|1920×1080 |DOM geometry document1920×1080, footer bottom1056px; không tuyên bố ảnh nghiệm thu visual riêng ở cỡ này |
| Font/main |Plus Jakarta Sans đã loaded;1main trong trạng thái đọc |
| Dialog |Tạo lại mở `:modal=true`; tại1366×650 rect x143,20..1223,20/y89,20..561,20. Tab từ confirm về nút Đóng, Shift+Tab ngược lại, Escape đóng và trả focus về Tạo lại |
| Accept |Fixture0/10→1/10, auto-next Câu2 trong mã hiện tại; Rà vẫn disabled |
|40câu/N4 |End focus+selected Câu40, nav cuộn5534,40px; Home về Câu1/nav0. Reader dài scrollHeight1617px/clientHeight261px, End cuộn tới1355,20px |
| Partial |Missing candidate có message/sinh bù, không có inline Accept, Rà disabled |
| Approved/N1 |5/5 + server ready bật Rà; bấm tới destination Preview của fixture |
| CSS math cuối |Hai prompt có overflowX=auto/overflowY=hidden, clientHeight=scrollHeight=36px; bỏ thanh cuộn dọc thừa, vẫn đọc công thức |
| Console |Không có error trong lượt đọc console cuối của fixture |

Đã reset viewport và đóng tab tạm. Chrome native screenshots/DOM observations nằm trong
chat, không tạo PNG artifact mới trong repo. Không tự ghi browser version vì chưa thu thập.

## Giới hạn / reviewer cần kiểm tiếp

- Chưa xác minh browser zoom200% thật: shortcut trong tab không làm thay đổi viewport/
  devicePixelRatio, không nhận là đã zoom. Chưa đo FPS/peak memory hoặc screen reader audit.
- Native chỉ các ca trong bảng; chưa kiểm tất cả scenario/lỗi mạng/reduced-motion bằng
  browser. Node suites giữ các ca regression nhưng không thay native verification.
- Chưa kiểm Auth/API/AI/PDF live xuyên luồng hoặc nghiệm thu visual của user/Designer.
  S05 mirroring/early streaming không được port bởi S06 này: contract generating→409,
  partial_generated→read_only vẫn giữ, không nhận có2–3câu là được sửa/duyệt.
- Chưa commit/push/CI/reviewer Approve/merge từ lượt này. Chỉ author implementation/checks,
  không chuyển trạng thái findings PR128 cũ thành reviewer verified.
