# PR #128 — sửa feedback và local review

Ngày 02/12/2026, author: Trung Anh/philip-kkk, vai trò FE Developer. Workflow v0.1 proposed + INPUT-20261109, M2/M3/M5. Đây là kết quả author tự kiểm, chưa phải reviewer xác minh hoặc GitHub Approve.

## UUID case follow-up — Duy F128-02, 02/12/2026

**Candidate code local: `1a55092`, parent `0196c7e`; trạng thái author `claimed_fixed`.**
Nhánh `feat/integrate-ui-walkthrough-v2-stage1`. User giao code/commit sau plan;
chưa push/đăng M5/resolve hoặc reviewer xác minh lại. Các phần candidate00e04db/789tests
bên dưới là snapshot của lượt sửa đầu, không phải kết quả kiểm fix UUID này.

- Giữ [thread gốc Duy F128-02](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/128#discussion_r4764805995)
  và [follow-up UUID của Duy](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/128#discussion_r4765908905).
  Không dùng ID trùng của Bội Anh để phản hồi. Duy verified_fixed F128-01/03 ở6cfb804,
  còn UUID là phần partially fixed của F128-02; chưa suy việc sửa này đóng scope prototype.
- Lỗi: route uppercase/API canonical lowercase khiến callback source status và preload
  bỏ snapshot hợp lệ; header/live metadata guard tiếp tục dùng draft. Test đầu dùng UUID
  toàn chữ số nên không kiểm được A–F; service case-insensitive riêng không bao phủ route.
- Sửa trong `Stage1Route.jsx`: helper cục bộ đối chiếu hai chuỗi không rỗng bằng lowercase,
  dùng cho status/preload/openConfirmed và ghép sourceState/metaOverride. Giữ nguyên
  isCurrent/accountKey/routeKey/owner, key/remount, ID trong URL/payload và API contract.
  Không thêm UUID validator, service/global helper, dependency hoặc sửa PublicEntryShell.
- Chỉ3file code/test trong commit này: Stage1Route.jsx, Stage1SourcePanel.test.js,
  AppConfigRoute.test.js. 86file WIP asset/test S02–S03 của công việc khác được giữ hash,
  sau đó công việc đó commit0196c7e trước fix UUID; không đưa chúng vào commit UUID.

| Kiểm của author | Kết quả |
|---|---|
| Red trước sửa | Metadata2/10pass,8fail; preload2/8pass,6fail. Ca numeric cũ vẫn pass. |
| Metadata sau sửa | 10/10: numeric/lowercase/URL uppercase/URL mixed-case/API uppercase, mỗi ca pending/ready. Khóa title/grade, đóng editor, chặn stale title/grade handlers, giữ metadata hợp lệ từ PATCH draft trả muộn mà không mở khóa. |
| Preload sau sửa | 8/8: giữ case URL khi GET; draft chưa preload, confirm bật preload từ child ngay, pending vẫn khóa Continue; ready/pointer chuyển sang canonical stage2 và giữ video instance. |
| Ownership/negative | UUID khác thật sự, thiếu/null/non-string/empty ID bị loại; null cleanup không unlock; PATCH trả muộn và stale handler sau đổi phiên hoặc account không ghi sang phiên mới. |
| Targeted panel/route | 74/74 PASS. |
| Windows Node22 full cuối | `npm.cmd test -- --test-concurrency=1`:809/809 PASS,0fail/skip/cancel,134,15s. |
| Lint/build | `npm.cmd run lint`:exit0/max-warnings0; build2119modules/24,52s, chunk-size warning còn. |
| Docker local | Up/smoke đạt backend health/frontend HTTP/API proxy challenge;3/3file source/test UUID container khớp SHA256 host. |
| Native/CI mới | Native browser pending; lượt này không push và chưa kiểm Actions của commit UUID mới. Không dùng CI/native cũ làm pass cho candidate mới. |

Full suite đầu808/809: test preload mới phụ thuộc chờ50ms cho import URL. Bản test cuối
kiểm tín hiệu preload ngay sau confirm (bắt lỗi UUID), rồi chờ import URL có giới hạn1s;
đã chạy lại full809/809, không nới media deadline/runtime hoặc skip/assertion. Các phép
kiểm dùng DOM/media harness và adapter mock; không chứng minh native playback/inert/focus.
Computer Use trước bị policy stop vì không xác định URL Windows đủ chắc chắn; không dùng
surface/CDP khác để vượt chặn. Không ghi dữ liệu API thật trong các test UUID.

### Reviewer chạy lại UUID

Từ `frontend/`, chạy tests hai file trước, sau đó lint/full suite/build:

```powershell
node --test --test-concurrency=1 src/features/stage1-ingestion/Stage1SourcePanel.test.js src/features/entry/AppConfigRoute.test.js
npm.cmd run lint
npm.cmd test -- --test-concurrency=1
npm.cmd run build
```

Manual trên Docker/phiên thử riêng có UUID chứa A–F:

1. Mở URL S03 với UUID uppercase hoặc mixed-case; API trả ID canonical lowercase.
2. Mở editor title hoặc đổi grade lúc draft; xác nhận nguồn. Kiểm cả canonical pending
   và ready trước Continue: header Đã xác nhận đề gốc, title/grade khóa, editor đóng.
3. Trong Network không có PATCH metadata khởi tạo sau confirm; PATCH draft đã bắt đầu
   trước confirm có thể hoàn tất nhưng không mở lại UI. Kiểm thêm đổi phiên/tài khoản.
4. Confirm bật preload; pending chưa được Continue. Sau ready dùng pointer Continue,
   video/canonical stage2 đúng phiên. Keyboard/reduced/direct/back giữ fallback hiện hành.

Không bấm sinh lượt mới hoặc overwrite dữ liệu duyệt chỉ để kiểm UUID. Raw log local
`scratch/s04-tail-check-20261202/uuid-*` ignored, không phải artifact chia sẻ của reviewer.
Ghi HEAD/browser/OS/mock hay API thật và kết quả tự chạy; reviewer mới ghi verified_fixed.

---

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
