# PR #128 — sửa feedback và local review

Ngày 02/12/2026, author: Trung Anh/philip-kkk, vai trò FE Developer. Workflow v0.1 proposed + INPUT-20261109, M2/M3/M5. Đây là kết quả author tự kiểm, chưa phải reviewer xác minh hoặc GitHub Approve.

## Phiên bản cần đối chiếu

- PR: [#128](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/128), base `62231fe8cb3a5cb2cddd2218cd029ab983ae440b`.
- Feedback gốc kiểm `a7386af`; lượt sửa bắt đầu từ `0a1cffda8d54b9028ed574d6124bc06c579230ef` trên `feat/integrate-ui-walkthrough-v2-stage1`.
- Candidate source/CI của packet: `00e04db`. Commit chứa packet này chỉ đổi tài liệu. Kiểm `git rev-parse HEAD` và các commit phía dưới trước khi chạy; bản local chưa push không nằm trên PR remote.
- Giữ mọi WIP prototype có trước lượt sửa; không đổi backend, schema/API, Auth, dependency, MP4 hoặc bytes artwork. Không dọn prototype/raw logs trong đợt này.

## Commit và mapping feedback

Hai reviewer dùng trùng ID: luôn ghi tác giả và giữ link gốc khi trả lời M5.

| Commit | Phạm vi/file chính | Feedback | Kết quả author |
|---|---|---|---|
| `6bf7c9b` | `.gitattributes`, LF cho SVG runtime | Duy F128-03, Bội Anh F128-01 | Asset integrity Windows đạt; không bỏ hash/byte assertions hoặc đổi manifest. |
| `5c42bc2` | DashboardRoute và pagination tests | Duy F128-01 | Regression mới thất bại trước sửa, đạt sau sửa; bấm lại tab trang 1 giữ total/paging. |
| `d82651e` | Stage1Route, Stage1SourcePanel và route/panel tests | Duy F128-02 | Đồng bộ snapshot source cho badge và metadata guard; stale handler không PATCH sau confirm; response draft trả muộn không mở khóa. |
| `4cc6795` | S04 card/dialog, CSS và config tests | Bội Anh F128-02/F128-04, Tâm S04-01/S04-02 | Copy shuffle-only, cảnh báo ghi đè, focus/disabled; giữ payload EXT-02. |
| `6210a36` | Portal dialog, scoped tokens, test harness và config/route tests | Bội Anh F128-03, phần modal | Kiểm cấu trúc body/root, inert assignment, Tab/Escape/backdrop/scroll/focus cleanup trong Node. Native còn pending. |
| `37c980e` | Stage1Route, GenerationProgressView, LibraryHeader, AppEntry/AppConfigRoute tests | Bội Anh F128-03/F128-04, phần HTML | Main không lồng nhau; scrim type button và drawer đóng bằng scrim/Escape. |
| `e21df67` | PublicEntryShell, product/fixture HTML heads | Bội Anh F128-04, phần font | Font link chuyển vào head; URL/font giữ nguyên. Native font/layout còn pending. |
| `00e04db` | CI workflow và change log | Bội Anh F128-01, lỗ hổng CI | Linux lint/full tests/build, Windows asset integrity job. Chưa chạy GitHub Actions cho cấu hình bổ sung. |
| Commit tài liệu chứa packet | Plan tích hợp, frontend README, packet | Bàn giao local review | Ghi bước tái hiện, expected, bằng chứng và giới hạn; không tự resolve thread. |

Nguồn: [Duy](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/128#pullrequestreview-6144839723), [Bội Anh](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/128#pullrequestreview-6144861801), [Tâm](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/128#issuecomment-7335282237).

Khác dự kiến nhỏ: C6 đặt assertion S05 trong `AppConfigRoute.test.js`, nơi có shell thật bao quanh progress, thay vì test page độc lập. `s04ModalFocus.js` không cần sửa; helper đã hoạt động với cấu trúc portal. C1 chỉ có diff attributes vì blob SVG trong Git vốn đã LF.

## Vì sao tests/CI cũ không bắt được?

- Dashboard reset pageInfo nhưng page/tab không đổi, nên không có effect tải lại. Tests cũ kiểm đổi tab/chuyển trang, thiếu ca click lại tab hiện tại.
- S03 có hai controller; callback mới của lượt MP4 chỉ chuyển readiness sang shell. Header và metadata mutation vẫn dựa vào parent draft cũ. Tests cũ tách xác nhận nguồn khỏi chỉnh metadata.
- SVG CRLF là lỗi tái lập của test được thêm trong chính PR. Gọi nó là baseline của lượt motion không miễn xử lý trước khi giao PR.
- DOM harness cũ không có body/root đầy đủ; phần inert không chạy mà modal tests vẫn xanh. Helper mới chỉ chứng minh cấu trúc/lifecycle, không mô phỏng native inert hoặc accessibility tree.
- Tests kiểm payload EXT-02 nhưng chưa kiểm đủ copy hoặc cảnh báo mất dữ liệu khi tạo lượt mới.
- CI frontend cũ chỉ build, dù job có chữ Lint. CI xanh cũ không chứng minh lint/frontend tests đã chạy.

Hai lỗi chức năng tái hiện được bằng thao tác và state xác định; chưa có căn cứ gán chúng cho RAM.

## Kết quả tự kiểm

| Kiểm | Kết quả và giới hạn |
|---|---|
| Windows Node 22 full suite | `npm.cmd test -- --test-concurrency=1`: **789/789 PASS**, 0 fail/skip/cancel, 135.65s. |
| Lint | `npm.cmd run lint`: exit 0, 0 warnings. |
| Build | `npm.cmd run build`: exit 0, **2119 modules**, 22.87s; chunk-size warning còn. |
| Checkpoint A | Source panel/AppConfigRoute 57/57, lint/build đạt. |
| Config/modal regression | 75/75 trên ba file config/page/route; có red-before/green-after cho copy, portal và landmark. |
| SVG | Byte/hash assertions nguyên vẹn; brass-paperclip-3d.svg LF 881 bytes, SHA-256 `2a88bc86e2df822848400d9b9b7c75d67400258600099f49f91d67f4f2ca3c66`. |
| Docker local | Frontend/backend healthy; backend health, frontend HTTP và API proxy auth challenge đạt. 8 file frontend trong container khớp SHA-256 host. |
| Linux Node 22 full suite | Container chạy với fixture mount chỉ đọc: **789/789 PASS**, 0 fail/skip/cancel, 110.05s. |
| Runtime parity | MP4, 2 poster, 2 PNG giữ hash từ baseline và có output tương ứng trong build. |
| GitHub Actions mới | Chưa chạy: chưa push. Job Linux và Windows phải được kiểm trên head sau push. YAML được đọc/diff review; parser YAML local chưa có, không cài thêm dependency để kiểm. |
| Native browser | **Chưa kiểm ở lượt này**. Computer Use không xác định được URL Chrome trên Windows đủ chắc chắn để áp dụng policy và dừng. Không dùng IAB/CDP hoặc surface khác để vượt chặn. |

Lượt Linux đầu chạy trực tiếp trong container đạt 786/789, ba lỗi đều ENOENT `/backend/tests/fixtures/ext01_review_transitions.json`. Container frontend mặc định không chứa fixture dùng chung. Không sửa/skip Stage 3 tests; chạy lại bằng read-only fixture mount như workflow test Docker sẵn có. CI checkout toàn repo có fixture này.

Raw logs/hash tại `scratch/pr128-remediation-20261202/` là local ignored; không phải artifact chia sẻ được của reviewer. Packet chỉ công bố kết quả có giới hạn. Reviewer tự chạy và lưu evidence của mình; không dùng kết quả native lịch sử làm pass cho candidate này.

## Cách chạy kiểm tự động

Từ root repo, PowerShell:

```powershell
git rev-parse HEAD
git status --short
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend test -- --test-concurrency=1
npm.cmd --prefix frontend run build
.\scripts\dev.ps1 up -NoWatch
```

Không ghi đè `.env` đang có. `up` chỉ dựng môi trường; không chứng minh luồng Auth/API hoặc browser đã đạt. So sánh SHA-256 source host/container khi nghi Docker đang giữ code cũ.

Để kiểm riêng SVG trên Windows, từ `frontend`:

```powershell
git check-attr text eol -- src/assets/exam-mirror/source/brass-paperclip-3d.svg
node --test src/features/paper-motion/sourcePaperAssets.test.js
```

Expected: eol lf và test PASS, giữ nguyên assertions. Một Windows checkout cũ có thể còn CRLF trước khi cập nhật working-copy file; giữ WIP trước khi chuẩn hóa EOL, không dùng reset toàn repo.

Để chạy full frontend suite trong Linux container, cần mount fixture đúng như action `test` trong `scripts/dev.ps1`. Ví dụ sau khi up:

```powershell
$fixturePath = Join-Path (Get-Location) 'backend\tests\fixtures'
docker compose -f docker-compose.yml -f docker-compose.dev.yml run --rm --no-deps --volume "${fixturePath}:/backend/tests/fixtures:ro" frontend npm test -- --test-concurrency=1
```

## Native fixtures và giới hạn

Từ `frontend`, mở hai terminal riêng:

```powershell
node tests/browser/library/server.mjs
node tests/browser/config/server.mjs
```

- Library: `http://127.0.0.1:3016/dashboard`, 25 phiên giả, API chỉ đọc. Dùng tab Tất cả để kiểm hai trang. Những status filter có ít phiên trong fixture này không đủ kiểm nhiều trang; ca đó có Node regression hoặc cần dữ liệu test riêng.
- S03/S04: `http://127.0.0.1:3018/session/10000000-0000-4000-8000-000000000077/stage1` bắt đầu draft, có câu nguồn và canonical pending sau confirm.
- Thêm `?ready=instant` để canonical ready ngay; `?ready=instant&media=late` để media trễ 900ms. Reload reset dữ liệu. Dùng một tab config fixture mỗi lần.
- Config fixture chỉ cho POST confirm-source trong RAM; PATCH/config/generate thật đều bị chặn. Không dùng fixture này để nhận đã kiểm live backend hoặc tạo bản sao end-to-end.
- Direct stage2 có thể về login theo stub Auth của fixture; đi từ stage1 qua confirm/Continue. Kiểm deep link thật trên Docker local riêng.
- Xem thêm [fixture config](../../../../frontend/tests/browser/config/README.md). Đóng terminal fixture sau kiểm.

## Ma trận reviewer cần tự chạy

Ghi browser/OS, viewport/zoom, HEAD, mock hay API thật, thao tác và bằng chứng. Không chỉ ghi "đã xem UI".

| Finding/nhóm | Chuẩn bị và thao tác | Expected |
|---|---|---|
| Duy F128-01 | 25 phiên; Tất cả trang 1, bấm lại Tất cả, Sau, bấm lại tab ở trang 2. Lặp với status có hơn 20 phiên. | Tổng 25 và trang 1/2 giữ nguyên ở click page 1; Sau mở page 2; click tab tại page 2 quay page 1. No-op không gửi thêm list request. |
| Duy F128-02 | Draft có nguồn hợp lệ, confirm; giữ ở S03 khi pending và khi ready trước Continue. | Badge Đã xác nhận đề gốc, không còn chỉnh title/grade; Network không phát sinh PATCH sau confirm. Canonical pending vẫn khóa Continue. |
| S03 race | Node regression chạy PATCH trước confirm rồi trả response draft muộn; thao tác từ handler cũ sau confirm. Kiểm thêm đổi session/account khi request pending. | Chỉ PATCH đã bắt đầu trước confirm tồn tại; không mở khóa metadata, không ghi sang phiên/account mới. |
| Bội Anh F128-01 / Duy F128-03 | Windows clean checkout có autocrlf; chạy integrity suite. | LF và raw byte/hash khớp manifest. Không chỉ dựa vào Linux CI. |
| Bội Anh F128-02 / Tâm S04-02 | AI/shuffle-only, N=1/4, cờ shuffle lưu bật/tắt, mở lại cấu hình. | Shuffle-only ghi bản sao/không AI; không gọi số câu là biến thể hoặc hứa đảo thứ tự khi flags tắt. Payload/identical warning giữ đúng contract. |
| Tâm S04-01 | Phiên generated/partial_generated, vào tạo lượt mới, mở modal của mỗi mode. | Có cảnh báo thay bản nháp và dấu duyệt/dấu rà. Chỉ mở rồi hủy trên phiên có dữ liệu duyệt; không xác nhận overwrite để kiểm. |
| Bội Anh F128-03 modal | Mở modal, kiểm DOM tại body ngoài root; kiểm root.inert, accessibility tree, Tab/Shift+Tab/Escape, click backdrop, đổi route/unmount. | Chỉ nội dung modal có thể tương tác; focus đầu vào Điều chỉnh lại, trap hai chiều; đóng trả focus đúng, bỏ inert và khôi phục scroll. Không còn modal orphan. |
| Bội Anh F128-03 landmark | Mở /session/new/stage1 và S05 generating qua shell. | Một main, không có main lồng nhau; region tiến độ vẫn có nhãn. |
| Bội Anh F128-04 | Mở drawer, scrim/Escape; Tab vào mode selector; kiểm disabled khi chưa ready/submitting; kiểm font ở head product/fixture. | Scrim không submit; focus cobalt, disabled rõ; font giữ thiết kế và không thêm stylesheet khi đổi route. |
| Visual | 1366x650, 1440x915, 1920x1080 và zoom 200%; N=4, hai mode, modal có cảnh báo dài. | Font/màu Paper Atelier đúng, vùng cuộn tiếp cận được CTA, không cắt nút hoặc nội dung. |
| Motion | Draft -> confirm -> pointer Continue, cold/warm media; keyboard, reduced motion, back/direct. | MP4 và deadline/fallback không hồi quy; không dùng video readiness để bỏ gate nghiệp vụ. |

Các ca live thay đổi trạng thái cần phiên thử riêng. Không dùng dữ liệu duyệt hiện có để bấm tạo lượt mới; không chạy SQL/xóa session từ packet này. PDF `503 PDF_INSPECTION_TIMEOUT` đã được báo trên PR là vấn đề backend riêng, không được tính là finding FE đã sửa trong lượt này.

## Giao lại reviewer

Author chỉ nên trả `claimed_fixed` kèm commit/command/phạm vi đã kiểm. Giữ nguyên thread và ID theo từng tác giả; không tự resolve hoặc ghi reviewer verified.

M3/PR body cần link packet này, HEAD mới sau push, checks mới và native pending. Phần từng ghi "chưa có review" hoặc HEAD a7386af phải được cập nhật khi có quyền đăng. Chưa push/đăng phản hồi từ lượt code local này. Approve/merge theo trạng thái GitHub thật và kết quả reviewer, không suy từ packet.
