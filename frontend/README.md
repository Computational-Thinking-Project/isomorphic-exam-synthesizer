## S05 Glass Mirroring — triển khai local 03/12/2026

S05 đã thay tiến trình cũ bằng video loop và các dòng trạng thái tích lũy. Tiến độ thật/cấu hình
nằm trong native dialog Chi tiết. Chỉ máy chủ xác nhận generated và đủ nhịp trình diễn mới tự sang
S06; partial/failed giữ phục hồi, mở lại generated dùng CTA thủ công. Không đổi API/Auth/backend.
[Plan S05](../docs/tasks/UI_WALKTHROUGH_V2_S05_PLAN.md),
[packet kết quả/giới hạn](../docs/tasks/evidence/ui-v2-s05/README.md),
[fixture S04–S06 và lệnh chạy](tests/browser/generation/README.md).
Native đã kiểm ba cỡ desktop, dialog và handoff trên fixture; live API, zoom200% và các mục
native còn thiếu được ghi riêng trong packet. Baseline đã nằm trong lịch sử local;
motion mới xem mục S05 → S06 cuối README. Chưa push đợt motion hoặc nhận nghiệm thu toàn bộ.

# Frontend — thiết lập local và checkpoint TASK-101/103

## S06 Paper-Mirror — implementation local 02/12/2026

Route `/session/:sessionId/stage3` đã dùng giấy nguồn/gương bạc ấm theo walkthrough v2,
vẫn chạy controller/service review hiện hành: Accept/refetch, reasons/Tạo lại, Khôi phục
đề gốc, partial/recovery/read-only/shuffle-only và gate Preview từ server. Lời giải nguồn
có thể mở trong giấy; Markdown/KaTeX giữ nguyên renderer. Không thay Auth/API, thứ tự
duyệt trong mã hiện tại hoặc port kịch bản/video S05 vào product.

[Plan và phạm vi từng file](../docs/tasks/UI_WALKTHROUGH_V2_S06_PLAN.md),
[packet kiểm S06 và giới hạn](../docs/tasks/evidence/ui-v2-s06/README.md),
[lệnh chạy fixture browser](tests/browser/review/README.md).
Fixture không gọi API/DB thật. Native Chrome fixture đã kiểm một phần desktop, focus,
dialog và gate; zoom200%, live Auth/API và user/Designer nghiệm thu vẫn cần kiểm riêng.
Chưa commit/push từ lượt implementation này.

## PR128 Paper Atelier — local review hiện hành 02/12/2026

Đọc [packet sửa feedback, commit và ma trận local review](../docs/tasks/evidence/pr128-local-review/README.md)
trước khi kiểm S00–S04 trên nhánh tích hợp. Candidate source/CI `00e04db`: Windows và Linux 789/789,
lint/build và Docker health đạt; native browser và GitHub Actions mới còn pending.
Packet có các ca bấm lại tab, draft→confirm→metadata, shuffle-only, overwrite warning,
portal/inert/focus, font và MP4. Các checkpoint TASK bên dưới là lịch sử.

## TASK-203b — trạng thái sau re-review04/11/2026

**Checkpoint công bố tại re-review 04/11/2026,14:16:47UTC (21:16:47 giờ Việt Nam):** code head đã công bố **b9bbd5ac2d2b9b65b34a6c9bd8cb3a74f2cf1e5c**, PR31 Open/Ready, target dev **ac18e724**; chưa Approve/merge. [Re-review của Duy](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/31#pullrequestreview-5769824230) là review submission **CHANGES_REQUESTED**, không phải chỉ đề nghị trong Conversation. Reviewer đã đọc code và log CI: CI Pipeline/Docker success, merge ref **6cba8c2** của b9bbd5a vào ac18e724 có **311/311 frontend tests,0fail/skip, lint/build đạt**. Đây là kết quả được reviewer xác minh từ log, không phải native browser coverage. Checkpoint này gắn với head đã được re-review; lần bổ sung regression tiếp theo phải có kết quả/head riêng trước yêu cầu kiểm lại.

Bản sửa F01 ở **5233322**, F03 ở **38c3553**, tài liệu/nghiệm thu ở **86d8cb4/b9bbd5a** đã nằm trong head công bố. Local311tests/lint/build đạt, bundle961.94kBwarning. Native Chrome fixture ngoài repo và user Docker đã báo đạt focus/picker/Hủy/giữnháp/chuyểntext/Tab/Escape/zoom200/F5 giữURL/2câuC,A. Giữ đúng phạm vi author/user reported; reviewer chưa tái chạy native evidence đó. Node dialog stub chỉ kiểm lifecycle, không mô phỏng inert. **F01 còn mở vì thiếu regression native tái chạy được trong gói review; chưa có bằng chứng code showModal hiện tại vẫn lỗi. F02 đã đồng bộ tài liệu theo re-review, chờ reviewer xác minh bản cập nhật; F03 reviewer xác nhận từ code/test; F04 non-blocking, browser matrix chưa chốt.**

Classifier incomplete422 tạo lỗi/hướng sửa; native dialog đóng trước callback mở picker/chuyểntext. Panel giữ nguồn/input và guard201, không tự POST khi đóng/đổi mode/chọn file. [M2, plan native regression và browser matrix](../docs/tasks/TASK-203b.md).

Browser evidence hiện có: Chrome trên Windows (author fixture/user Docker); Safari/iOS và browser khác chưa kiểm, matrix hỗ trợ sản phẩm chưa chốt. Đã thêm harness native tái chạy trong frontend/test-support/stage1-native: Chrome156/Windows10 candidate8/8assertions PASS, baseline phát hiện focus-out FAIL; reviewer chưa xác minh bản bổ sung. Xem M2 để biết kết quả bàn phím/picker và phần manual chưa chạy lại. Giữ giới hạn screen reader/Storage/directmutation/parser/AI/confirm/Stage2/export. Các checkpoint TASK201/TASK103 bên dưới là lịch sử, không mô tả trạng thái PR31 hiện hành.

## TASK-201 — kiểm cuối local04/11/2026

- Nhập text hoặc một DOCX/TeX/MD vào draft có ID bằng client hiện có. Chọn/sửa/đổi cách nhập không tự gửi; file được kiểm trước POST và upload100% còn chờ xử lý. Preview nguồn/options/key chỉ đọc, Blueprint ẩn. [Plan/acceptance/giới hạn](../docs/tasks/TASK-201.md), [Stage1 README](src/features/stage1-ingestion/README.md).
- User đã chạy migration002 còn thiếu ở runtime, xác minh RPC/grants rồi kiểm text/ba định dạng file/F5,422giữ nguồn, chặn empty/oversize/nhiều file/đuôi sai/PDF thật, chọn lại file, pending/cancel và đổi tài khoản. Agent bổ sung GET đối chiếu/mode switch/layout. Ghi riêng bằng chứng user, agent, mock và API thật; không suy Storage audit hoặc direct non-owner mutation đã đạt.
- Source bị ép ở native200% đã sửa bằng chiều cao tối thiểu40rem cho existingID workspace; cuộn dọc tiếp cận được nguồn/CTA/file input. User trả100% kiểm bình thường; agent kiểm lại đúng375×812CSS trên bản cuối, không tràn ngang. Không đổi new/create/Auth/backend/Stage2 hoặc dependency.
- `npm.cmd test`:285/285pass, `npm.cmd run lint` và `npm.cmd run build` đạt trên candidate sau sửa zoom04/11; bundle956.34kB warning giữ. Kiểm cuối đối chiếu hash với bản đó, không nhận rerun khi chỉ sửa docs. Native mốc100% chưa quan sát riêng; controller/component tests đã kiểm100% vẫn pending.
- Phép thử parser in-memory với bộ mẫu cộng đệm khoảng trắng1MiB chạm timeout20s; chưa profiling/BEfix hoặc nhận mọi file≤10MiB xử lý trong timeout15s. Reviewer cần thấy giới hạn này. TASK203b dialog và TASK204 confirm/Stage2 chưa ghép từPR29.
- P1/P2 đã push24cfe3c; P3 đã commit local241a1ae, zoom08f0cb2, tài liệu nghiệm thu ở mốc riêng. Chưa push các mốc mới hoặc có CI tương ứng; chưa Ready/merge. Các checkpoint W1 bên dưới là lịch sử.


## Kiểm cuối W1 — 27/10/2026

- User có quyền chốt đã chọn scope W1: Dashboard/API thật, tạo/mở draft và clone; trạng thái chưa có màn thông báo rõ, ghép ở tuần sau. User xác nhận ca lỗi mở tại Dashboard→bỏ chặn→Thử mở lại khôngF5→đúngID/nội dung đạt, cùng các ca entry/reload/account đã đạt trước đó. Clone sao chép nguồn và Blueprint của phiên sang draft độc lập.
- Kiểm cuối local tại e09d4cc:154tests, lint và build đạt; sau đó chỉ cập nhật tài liệu, source/runtime vẫn111ca09. Dev0307b1c mới fetch đã là ancestor, không cần merge mới. PR17 remote vẫnDraft/c2613c4; chưa push local hoặc cóCI/review cho head cuối. Sẵn sàng bàn giao review W1, chưa nhận đã merge.
- Chỉ bắt đầu W2 khi toàn bộ nhánh phần1/W1 đã merge dev. Snapshot GitHub27/10 còn PR17/19/20 mở, nên mốc đó chưa đạt. Không tự lấy PR15/16 hoặc bắt đầu201/203b/204 trong lượt kiểm này.

## Dashboard mở theo detail mới — 27/10/2026

- Lượt2 entry metadata đã user kiểm UI thật trên Docker development và báo đạt: tạo/replace/list, F5new/draft/clone, lỗi detail do browser chặn và thử lại sau bỏ chặn, signed-out, B không mở phiênA, reset form khi logouttabkhác/loginA. Không nhận Nginx/static, naturalexpiry hoặc ingestionW2 đã kiểm.
- Dashboard nay GET detail mới trước Tiếp tục/Xem, có pending/hủy/error/thử lại, chặn click lặp và bỏ phản hồi cũ khi rời trang/đổi tài khoản. Chỉ nối đích draft đã có; các trạng thái khác thông báo chưa kết nối/chưa hỗ trợ. Không POST khi mở, không thêm màn hoặc readiness/job contract.
- Agent154tests/lint/build và browser Auth/API mô phỏng đạt (0POST/0pageerrors); chưa có user kiểm UI thật cho chính hành vi mở mới này. Xem [Dashboard README](src/features/dashboard/README.md). Chưa TASK103Done hoặc bắt đầu201/203b/204.

Frontend sản phẩm dùng React/Vite và JavaScript/JSX. Đây là hướng dẫn cho repo sản phẩm; bộ `ui-draft` trong workspace là tài liệu thiết kế riêng.

## Đồng bộ dev — lượt 1, 27/10/2026

- Nhánh TASK103 nhận dev `0307b1c` (PR18 AI/Blueprint) từ nền Dashboard `c2613c4`; merge không xung đột, giữ nguyên App/Dashboard/Stage1 và client dùng chung. Chưa lấy PR15/16 hoặc triển khai thêm màn/trạng thái.
- Kiểm cây kết hợp trước commit: frontend146tests/lint/build đạt. Image backend build theo lockfile đạt; snapshot không chứa env thật, container tạm không mạng: backend + standalone Blueprint304tests đạt/1live opt-in skipped/1Starlette deprecation warning; Ruff đạt, Mypy52source files đạt, SymPy LaTeX smoke và pip check đạt.
- Các kiểm này không gọi AI/cloud và không restart container sản phẩm. UI Stage1 qua Docker/Google thật vẫn là lượt2; full status routing và màn đích còn theo plan, TASK103 chưa hoàn tất. Nhật ký chi tiết ở workspace `tmp/task103-sync-dev-20261027/QA.md`.

## Checkpoint hiện hành — TASK103 lượt C, 26/10/2026

- Nền dev đã merge tại170b847; create/detail service và SQL prerequisite đã lưu tại a117f0c/51db6be. User đã kiểm API thật: tạo/đọc phiên thành công, B đọc phiên A bị404, exam_versions setup đạt metadata checks. Các checkpoint pending merge bên dưới là lịch sử.
- Tạo đề mới mở `/session/new/stage1`, form thông tin chỉ POST khi xác nhận; thành công replace sang ID thật. Tiếp tục draft (kể cả bản clone) mở đúng ID và đọc lại detail. Không tự tạo khi mount/F5. Nếu trạng thái mới không còn draft thì hiện thông báo; các màn trạng thái khác còn chưa nối.
- Agent146 tests/lint/build đạt; kiểm trình duyệt local bằng Auth/API mô phỏng đạt create/replace/F5/retry/protected/account reset/mobile và Dashboard/clone/mở bản sao. Chưa kiểm màn entry mới bằng Docker/OAuth/cloud thật hoặc Nginx; không lấy kiểm API lượt B thay cho kiểm UI mới.
- Đây là entry/metadata của103, chưa có nhập/trích xuất/xác nhận nguồn W2 hoặc Stage2. TASK103 chưa Done. Chi tiết: [Stage1 entry](src/features/stage1-ingestion/README.md).

## Đồng bộ nền dev — 26/10/2026

- Đang ghép `origin/dev` tại `bbb7c5e` vào `feat/task-103-dashboard-api` bằng merge dừng trước commit. Auth PR #7 đã squash merge vào dev; không còn chờ review Auth để tiếp tục Dashboard.
- Giữ nguyên Dashboard API/list/phân trang/Clone Modal và account guard; nhận các file Blueprint/config/health từ dev. Không đưa mock vào route sản phẩm, không nhận các PR backend W2 đang chờ merge.
- Kiểm tự động sau ghép: agent chạy **113/113 Node tests**, lint và build đều đạt ngày26/10. DashboardRoute giữ nguyên nội dung so với mốc đã kiểm trước merge; diff cây chuẩn bị commit với dev chỉ còn11file Dashboard/setup DB/docs. Chưa kiểm browser/cloud/Docker mới; checkpoint24/10 bên dưới vẫn là bằng chứng lịch sử. Tạo mới/Mở Stage chưa được triển khai trong lượt đồng bộ này.

## Checkpoint TASK-103 — 24/10/2026

- Nhánh `feat/task-103-dashboard-api` đã đồng bộ PR6 tại merge `e7530a4` (dev `2c68b3a`). Dashboard tải list thật, phân trang, đủ10nhãn trạng thái và mở Clone Modal với service thật. Thành công tải lại trang1; adapter riêng chuyển thông báo lỗi nhưng giữ một API/Supabase client/store và xử lý401 chung. Tạo/mở Stage vẫn là thông báo.
- Tại code `6c16807`, TV1 kiểm trình duyệt/API/Supabase thật: danh sách trống và có dữ liệu; modal mở/đóng, focus/Tab/Esc, chặn tiêu đề trống; clone201, danh sách tự cập nhật và F5 giữ bản sao. Lỗi mạng giữ modal/tiêu đề, không tự đăng xuất/gửi lại; chủ động thử lại sau khôi phục mạng thành công.
- TV1 kiểm A có4phiên thử; B tải list200 không thấy phiên A và gọi clone ID nguồn A có thật nhận404, không tạo bản ghi. Verifier chỉ đọc do TV1 chạy trả `passed: true`: nguồn/bản sao mỗi bên1câu và1blueprint, nội dung đúng fixture, ID khác và liên kết đúng bản sao. Dữ liệu là fixture kỹ thuật, không phải đề/blueprint đã được AI hoặc giáo viên duyệt. Chi tiết và giới hạn ở [bằng chứng Dashboard](src/features/dashboard/README.md#live-browser-and-cloud-verification--24102026).
- Sau đồng bộ, TV1 báo frontend host **85 tests** và lint/build đạt; lượt Docker tiếp theo: backend **209 passed, 1 warning trong14.22s**, frontend **85 tests passed**. Warning là `StarletteDeprecationWarning` về `httpx` trong TestClient, không phải test fail; chưa đổi dependency trong phạm vi này. Đây là kết quả TV1 chạy, agent không rerun Docker.
- Mốc ghép modal: agent kiểm **113/113 Node tests**, lint/build và **18/18 ca ghép riêng** bằng ReactDOM thật với DOM/SDK/HTTP mô phỏng. Bộ18 không nằm trong113 hoặcCI, không phải kiểm trình duyệt/cloud. Chi tiết tại [checkpoint Dashboard](src/features/dashboard/README.md).
- Còn thiếu: màn/route và nơi tạo bản ghi phiên được nhóm chốt, ghép/kiểm Tạo mới và Mở/Tiếp tục. Phân trang nhiều trang, race và lỗi HTTP khác đã kiểm bằng fixtures; chưa kiểm nhiều trang cloud, mọi chiều/endpoint quyền hoặc cleanup khi cloud clone lỗi. Chưa đánh dấu TASK-103 Done hoặc đã được reviewer nghiệm thu.

## Chạy bằng Docker của nhóm

Giữ Docker Desktop chạy Linux containers. Tại thư mục gốc repo, chạy lần lượt:

```powershell
.\scripts\dev.ps1 setup
# Điền cấu hình public frontend và backend trong .env gốc theo bảng bên dưới.
.\scripts\dev.ps1 doctor
.\scripts\dev.ps1 up
```

`setup` chỉ tạo `.env` từ mẫu nếu file chưa có. Docker dùng **`.env` ở gốc repo** để nhận `VITE_SUPABASE_URL` và `VITE_SUPABASE_PUBLISHABLE_KEY`; không tự lấy hai giá trị từ `frontend/.env.local`. Dùng cấu hình Supabase/Google hiện có, không tạo lại project/provider. Không đưa secret vào `VITE_*`.

Để gọi API profile thật, điền đủ bốn biến trong chính `.env` gốc:

| Biến | Giá trị cần điền |
|---|---|
| `VITE_SUPABASE_URL` | Project URL dùng chung của nhóm. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Publishable key của project đó. |
| `SUPABASE_URL` | Cùng giá trị với `VITE_SUPABASE_URL`. |
| `SUPABASE_ANON_KEY` | Cùng publishable key với `VITE_SUPABASE_PUBLISHABLE_KEY`; đây là tên biến backend hiện đang đọc. |

Hai biến `VITE_*` phục vụ frontend; backend đọc hai biến không có tiền tố này. Supabase hướng dẫn dùng publishable key với Python client tại [Python quickstart](https://supabase.com/docs/guides/getting-started/quickstarts/flask). API `/api/users/me` hiện dùng key public kết hợp JWT của người đăng nhập để kiểm quyền theo user; không cần service-role key cho endpoint này.

### Profile trên Supabase

TV1 Trung Anh và TV3 Duy cùng quản lý Supabase. Ngày 23/10/2026 TV1 đã áp [setup_auth_profiles.sql](../backend/scripts/setup_auth_profiles.sql) khi bảng `public.users`, function đồng bộ và custom trigger chưa tồn tại. Script lấy định nghĩa Auth từ [schema.sql](../backend/scripts/schema.sql), tạo bảng/FK/RLS/policy/trigger, cấp SELECT cho `authenticated` và bổ sung profile từ các tài khoản Auth đã có. Năm cờ kiểm cuối đều true; sau đó tài khoản Google B mới tự có profile với ID khớp Auth và API profile trả 200 theo kiểm thủ công của TV1.

**Không chạy lại script trên project đã setup.** Script dành cho trạng thái chưa có các đối tượng Auth và không thay thế chúng. Khi triển khai schema còn lại, Duy cần đối chiếu các đối tượng Auth đã áp; không chạy nguyên `schema.sql` vì có policy trùng tên. Đây không phải migration đầy đủ cho các bảng nghiệp vụ.

Hai lỗi đã xử lý trong quá trình setup: backend thiếu URL/key và Data API báo `PGRST205` do chưa có `public.users`. Nếu đổi `.env`, chạy lại `up` để Compose cập nhật environment; chỉ `restart` không nạp cấu hình mới. Health check đạt không thay việc kiểm API profile.

Kiểm profile bằng nút đăng nhập/Thử lại tải hồ sơ trên `/login`, rồi xem yêu cầu `/api/users/me` trong Network. Mở thẳng URL này trên thanh địa chỉ không đi qua API client gắn token, nên phản hồi `401 {"detail":"Missing authorization header"}` là kết quả đúng cho yêu cầu chưa xác thực; nó khác lỗi500 của yêu cầu ứng dụng.

Mở `http://localhost:3000/login` và `http://localhost:8000/docs`. Giữ terminal `up` mở để theo dõi thay đổi source. Không chạy frontend/backend trực tiếp cùng cổng trong lúc dùng Docker.

Mở terminal khác tại gốc repo để kiểm:

```powershell
.\scripts\dev.ps1 test
```

Khi dừng, Ctrl+C chỉ dừng theo dõi source; chạy `.\scripts\dev.ps1 down` để dừng các container. Sau khi sửa env, chạy lại `up`. Xem [hướng dẫn Docker](../docs/setup-docker.md) cho đổi cổng và xử lý lỗi.

## Chạy trực tiếp bằng Node.js

Cần Node.js/npm đã cài. Lượt kiểm trực tiếp ngày 19/10/2026 dùng Node.js 22.20.0; checkpoint Docker mới ở mục Kiểm tra bên dưới.

Tại thư mục gốc repo:

```powershell
if (-not (Test-Path -LiteralPath .env)) {
    Copy-Item -LiteralPath .env.example -Destination .env
}
npm.cmd --prefix frontend ci
# Điền cấu hình public bên dưới trong .env gốc trước khi chạy dev.
npm.cmd --prefix frontend run dev
```

Giữ nguyên `.env` nếu đã có; không ghi đè cấu hình hiện tại. Điền `VITE_SUPABASE_URL` và `VITE_SUPABASE_PUBLISHABLE_KEY` bằng cấu hình public của Supabase project dùng chung trong **`.env` ở gốc repo**.

Vite chạy với project directory `frontend` và `envDir: '../'`, nên đọc env từ gốc repo, cùng vị trí `.env` Docker dùng. `frontend/.env.example` là mẫu cũ, không phải nguồn cấu hình đang dùng. `.env` được Git ignore. Backend-only secrets (Google client secret, Supabase service-role/secret key) không được dùng tiền tố `VITE_`, vì các biến này có thể được đưa vào bundle frontend.

Mở `http://localhost:3000/login`. Nếu Vite chuyển sang 3001, dùng đúng URL được terminal thông báo. Khởi động lại Vite sau khi sửa env.

## Redirect và cấu hình nhóm đã chuẩn bị

- Dùng Supabase project/provider Google hiện có, không tạo lại chỉ để chạy frontend.
- Nút Google dùng `redirectTo = window.location.origin + '/login'`. Supabase Redirect URLs cần cho phép origin/cổng local tương ứng; checkpoint nhóm đã chuẩn bị `http://localhost:3000/login` và `http://localhost:3001/login`.
- Callback cấu hình bên Google là `<SUPABASE_PROJECT_URL>/auth/v1/callback`; `/login` là đích quay về frontend sau đó.
- `/api` được Vite proxy tới `API_PROXY_TARGET`, mặc định `http://localhost:8000` khi chạy trực tiếp và được cấu hình `http://backend:8000` trong Docker. Profile nối `GET /api/users/me`; Dashboard nối list/clone theo checkpoint24/10. Chạy được Vite hoặc health check không thay việc kiểm các request nghiệp vụ.
- Cấu hình Docker của Tâm đã được đồng bộ vào nhánh Auth. Compose dev truyền hai biến public vào Vite; bản static dùng build args. Sau đổi env cần chạy lại `up` để áp dụng.

## Trạng thái Auth hiện tại

| Trạng thái | Hành vi |
|---|---|
| `checking` | Chưa xác minh được phiên; chặn trang nội bộ. Nếu kiểm phiên lỗi tạm thời/chưa xác định, có thông báo và nút Thử lại. |
| `unauthenticated` | Có thể bắt đầu đăng nhập Google. |
| `profile_pending` | Đã nhận phiên Supabase; hook tải profile từ backend. Trong lúc chờ hoặc lỗi vẫn chặn Dashboard, cho thử lại và đăng xuất. |
| `authenticated` | Profile hợp lệ khớp tài khoản/lượt đăng nhập; mở Dashboard và hiển thị tên. |
| `reauth_required` | Phiên hiện tại bị chặn; cho đăng xuất phiên cũ rồi đăng nhập lại. Request mới và kết quả của request cũ không được tiếp tục dùng phiên này. |

Bootstrap dùng `getSession` và một auth subscription; sự kiện mới/version mới có ưu tiên hơn kết quả bootstrap trả về muộn. `SIGNED_OUT` xóa trạng thái user/session và thông báo trung tính rằng phiên đã kết thúc, không tự đoán nguyên nhân. Đăng xuất từ UI dùng scope `local`.

Các module dùng chung:

- [supabase.js](src/services/supabase.js): một Supabase client qua `getSupabase()`.
- [authStore.js](src/features/auth/authStore.js): trạng thái phiên/profile và version của lượt đăng nhập.
- [api.js](src/services/api.js): Axios client cho API sản phẩm, lấy token hiện tại, 401 refresh/retry tối đa một lần, 403 giữ nguyên lỗi. Lỗi tạm không tự yêu cầu đăng nhập lại; lỗi không còn phiên được xử lý khi scope/token vẫn hiện hành. Không gọi signOut từ interceptor.
- [profile.js](src/services/profile.js): lấy profile qua API client dùng chung và kiểm ID/email cơ bản.
- [ingestion.js](src/services/ingestion.js): service nhập text/file và validator; sai response thành công được báo kết quả chưa rõ. P2 đã ghép text, file UI còn P3.
- [useAuthProfile.js](src/features/auth/useAuthProfile.js): tải/thử lại profile, đối chiếu tài khoản/version, hủy và bỏ kết quả cũ khi cleanup.
- [UserAvatar.jsx](src/features/auth/UserAvatar.jsx): ảnh từ metadata của phiên Google có ID khớp profile; thiếu/lỗi ảnh hiển thị chữ viết tắt. Dashboard giữ tên từ backend, reset component theo tài khoản/version/URL ảnh.
- [authErrors.js](src/services/authErrors.js) và [authRefresh.js](src/services/authRefresh.js): phân loại lỗi Auth và chia sẻ refresh promise đồng thời.

Việc kiểm phiên trong frontend không thay backend JWT validation/RLS/ownership. Không dùng publishable key làm Bearer access token hoặc ghi token/session thật vào log để kiểm.

## Kiểm tra

Tại `frontend`, chạy lần lượt:

```powershell
npm.cmd run test
npm.cmd run lint
npm.cmd run build
```

### Bằng chứng kiểm tại mốc chốt tài liệu 23/10/2026

| Phạm vi | Kết quả và nguồn |
|---|---|
| Google login, profile backend | TV1 kiểm thật: `/api/users/me` 200, Dashboard đúng tên/ảnh. |
| Khôi phục và kết thúc phiên | TV1 kiểm thật: reload giữ phiên/profile; sign-out về Login, mở Dashboard/reload vẫn bị chặn; đăng nhập lại thành công. |
| Tài khoản mới và đổi A/B | TV1 kiểm thật: B chưa tồn tại trước login, profile tự tạo có ID khớp Auth; reload đúng B và chuyển lại A đúng thông tin. |
| RLS SELECT profile | TV1 chạy truy vấn `users.select('id')` không lọc tài khoản bằng JWT từng A và B: mỗi lần thành công, chỉ có một dòng ID của chính user. Không suy ra quyền ghi/sessions/storage. |
| Refresh chủ động | TV1 gọi helper `refreshSessionOnce()` với Supabase thật rồi `getMyProfile()`: hai cờ refresh/profile khớp đều true; vẫn ở Dashboard đúng tài khoản và F5 giữ phiên. Đây chưa phải ca token tự hết hạn. |
| Avatar | TV1 kiểm ảnh thật và đổi URL ảnh lỗi trong DevTools: chuyển chữ viết tắt, reload lấy lại ảnh. |
| Frontend tự động | Agent kiểm ngày 22/10: 51/51 Node tests, lint/build đạt; TV1 báo test/lint/build đạt sau khi thêm avatar ngày 23/10, không cung cấp số test mới. |
| Browser giả lập | Agent kiểm ngày 22/10: 17/17 ca App/React StrictMode với Auth/HTTP giả lập, gồm lỗi/retry, 401, logout và đổi tài khoản. Đây là lượt riêng, không cộng vào Node tests và không chứng minh expiry thật. |
| Docker trước khi ghép profile mới | TV1 kiểm ngày 21/10 tại `225c3db`: backend 70 tests/1 warning, SymPy parser và frontend test/lint/build đạt. Không phải lượt kiểm Docker mới nhất của toàn bộ nhánh Auth. |

Unit tests dùng source thật và Auth/HTTP giả lập, không cần key/env hoặc gọi Supabase thật. Không ghi token, email hoặc ID tài khoản thật vào tài liệu/bằng chứng. Agent không chạy lại test/lint/build trong lượt chỉ sửa tài liệu này.

`scripts/dev.ps1 test` chạy backend tests, SymPy parser và frontend test/lint/build trong Docker; không tự chạy các ca browser hay Google OAuth thật. Job frontend trong [ci.yml](../.github/workflows/ci.yml) chỉ build; [docker-ci.yml](../.github/workflows/docker-ci.yml) chạy helper trên để kiểm test/lint/build trong container. Kết quả CI của head mới sau push cần xem trên PR. Warning Starlette/httpx ở checkpoint cũ chưa được sửa dependency trong task này.

## Phần đang chờ tích hợp/review

- TASK-101: code Google login/profile/avatar đã được squash merge qua PR #7 vào dev tại `bbb7c5e`. Token tự hết hạn hoặc refresh thật thất bại chưa kiểm trên cloud; hành vi 401/refresh thất bại có kiểm giả lập. Việc merge không thay bằng chứng cho các ca chưa kiểm.
- TASK-103: list API/phân trang và Clone Modal đã nối; browser/cloud list, clone, persistence, copy câu/blueprint và ca B bị chặn clone nguồn A đã đạt theo TV1 ở checkpoint24/10. Điều hướng Stage/nơi tạo phiên chưa chốt; chưa kiểm phân trang nhiều trang cloud hoặc mọi endpoint/chiều quyền.
- Chưa kiểm lại bản static Nginx hoặc CI của commit merge Dashboard sắp lưu. Bằng chứng sessions chỉ áp cho các thao tác/fixture đã nêu; không suy ra quyền UPDATE, storage hoặc cleanup khi lỗi cloud. Quyền SELECT profile không thay kiểm các phần đó.

Nhánh đang triển khai: `feat/task-103-dashboard-api`, ban đầu từ nền Auth `978003a`; đang đồng bộ dev sau khi Auth squash merge. PR #6 Clone Modal đã merge tại `2c68b3a` và đã ghép vào Dashboard. Trước khi PR #17 vào dev, cần lưu merge, kiểm diff chỉ còn phạm vi TASK-103 và hoàn tất các tiêu chí tạo/mở còn thiếu. **TASK-103 chưa hoàn tất.** Quyết định Auth và SQL được ghi ở [DEC-TV1-002](../docs/change_log.md#dec-tv1-002-tích-hợp-google-oauth-profile-và-bootstrap-auth); các checkpoint23–24/10 phía trên là lịch sử theo phạm vi đã nêu.
## S05 → S06 staged arrival — 04/12/2026

S06 giữ Paper-Mirror và các thao tác thật; auto handoff từ S05 có fade220ms,
chrome200ms rồi scene10s. Trái rõ ở5s, phải theo light sweep7,1–8,9s.
Các profile video product đang pending registration, nên production dùng DOM
rotation cùng nhịp, giữ layout hiện hành. Tab/chọn câu/mã settle ngay; direct,
reload/Back/reduced motion không buộc chờ scene. Không đổi gate generated/server.
[Plan và scope commit](../docs/tasks/UI_WALKTHROUGH_V2_S05_S06_MOTION_PLAN.md),
[packet kiểm/giới hạn](../docs/tasks/evidence/ui-v2-s05-s06-motion/README.md).

## Frontend cleanup — 13/12/2026

Raster assets for entry, library and the retired 33-frame S01–S02 animation
have been removed following vector migration. Legacy canvas playback and
the unused 93-pose schedule have also been retired. Current DOM artwork,
placement profiles remain in use. The hidden S03–S04 video layer and its posters
have subsequently been removed; S04 retains the existing CSS background.

The obsolete public PNG logo and library artwork were removed. The current
application logo is the shared SVG component. External consumers of the old
public image URLs must use their own retained copy or the current branding asset.

Development previews remain available. The library browser fixture rejects
create/clone mutations, and the Stage2 preview links to the Dashboard preview.
These previews therefore still cover behavior beyond the read-only fixture.
Keep the statistics, math and SSE previews until replacement coverage is confirmed.

Cleanup reduces the tracked source tree. Existing Git history still contains
the deleted assets. Local dependencies and generated build output are separate.

S03–S04 cleanup removes hidden media work without adding replacement artwork.
Source confirmation, server readiness and the existing config tray reveal remain.
Use the config browser fixture to check pointer/keyboard, direct/Back, reduced
motion, confirm dialog and the source readiness gate. Native verification of this
cleanup is pending.


## S00 editorial polish — 13/12/2026

The landing page now introduces the product with a short headline and an
account-aware action. Both the hero and process section retain four steps:
Nhập đề gốc, Tạo mã đề, Kiểm duyệt, Xuất bộ đề.
Login keeps its existing introductory copy.

The old pain-point collage is replaced by a readable source/example comparison.
The feature section focuses on teacher review, with supporting notes on formulas
and export. Decorative controls in the example are non-interactive and labeled
as an illustration. FAQ copy describes Algebra without diagrams, the supported
input formats, teacher review and per-question regeneration. Absolute claims about
difficulty, accuracy, attractive roots and free usage were removed from S00.

Implementation mapping:
- b9ac2929 — hero wording, account-aware CTA and its transition label.
- 30e6326f — source/example comparison and removal of the old collage styles.
- 16c796fd — four-step process wording.
- 53495574 — review example and compact supporting benefits.
- c77c7aa8 — FAQ and closing action.

Sources and limits:
- Charles Liu, short 018, https://www.youtube.com/shorts/sLgd5KNw-Jw —
  local English transcript read; applies removal of redundant eyebrows/taglines.
- Charles Liu, short 015, https://www.youtube.com/shorts/Y6NbxiFkP1A —
  local English transcript read; used as a prompt to remove vague promotional copy.
- Existing workspace notes REV-014 and RESOURCE-REVIEW informed the use of spacing,
  selective color and readable examples. No new continuous video viewing.
- https://www.nngroup.com/articles/applying-writing-guidelines-web-pages/ —
  concise, scannable and objective copy.
- https://design-system.service.gov.uk/styles/headings/ — descriptive heading hierarchy.
- https://linear.app/ — text structure inspected, not a visual reference acceptance.

Verification: targeted AppEntry and landing tests passed. Full serial frontend suite
passed 1236/1236; lint and production build passed (2073 modules). Build retains
OpenCV externalization and large-chunk warnings. Native visual verification is pending because the
Chrome preview connection timed out and the browser later became unavailable.
Before visual acceptance, inspect 1366x650, 1440x915 and 1920x1080, true 200% zoom,
Vietnamese line breaks, CTA/artwork clearance, paired equations, formula reading
order, FAQ keyboard/focus and reduced motion. Check both guest and authenticated
CTA labels and the transition to the library. The local fixture is not live Auth/API
acceptance. No word-count reduction percentage has been measured.


## S01 login copy alignment — 13/12/2026

Login (`/login`) now aligns with the S00 editorial wording criteria from PR #189
under Option 1 (matching the hero headline without the decorative `<em>` stress):

- `EntryStory.jsx` (`mode="login"`): uses the unified headline
  `"Từ một đề gốc, tạo nhiều mã đề Toán."` and updates the lead copy to
  `"Lưu đề gốc, tạo câu tương tự, duyệt từng câu và xuất bộ đề PDF trong Thư viện đề."`
  (removing `"đẳng cấu"`, `"sinh"`, and `"sẵn sàng in cho lớp học"`).
- `LoginView.jsx`: updates the card description to
  `"Dùng tài khoản Google để mở Thư viện đề và lưu đề gốc, câu đang duyệt."`
  and aligns the help link copy to `"Cần xem trước cách dùng?"` + `"Xem hướng dẫn sử dụng"`.
- `login.css`: removes unused `.entry-story--login em` rules, sets `.entry-headline-top`
  to `display: block`, and sets `.entry-story--login p` to `max-width: 42ch`.

Implementation mapping on `refactor/s01-login-copy-alignment`:
- `7e70d0e` — S01 copy and CSS alignment (`EntryStory.jsx`, `LoginView.jsx`, `login.css`).
- C2 — updates `S00ExtendedSections.test.js` and `AppEntry.test.js` assertions plus this note.

Verification (run after all code and test edits, before this docs append):
- Targeted (`AppEntry.test.js`, `S00ExtendedSections.test.js`, `entryMotion.test.js`): 48/48 passed.
- `npm.cmd run lint`: 0 errors, 0 warnings.
- `npm.cmd test -- --test-concurrency=1`: 1239/1239 passed (0 fail, 0 skipped).
- `npm.cmd run build`: passed (2074 modules).
- Visual browser inspection of `/login` across desktop (`1366×650`, `1440×915`, `1920×1080`)
  and mobile (`390×844`) viewports remains pending.
