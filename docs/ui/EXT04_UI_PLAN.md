# EXT-04 frontend — kiểm kê, pilot và bàn giao

## M5 — Settings F02 và UI-05, 02/12/2026

- Quỳnh [chốt duration contract](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/119#discussion_r4758130311): new writes integer `1..9007199254740991`, omit retains, null clears. Legacy GET values above this range remain stored; unrelated sparse PATCH stays usable. Backend validation/contract remains Quỳnh's output.
- Implemented the safe upper bound and legacy warning. The legacy duration input is blank rather than showing a rounded number; blank alone does not clear it. Editing another field omits duration. Explicit replacement or the clear button is required to send a new value/null, including recovery after an uncertain response. JSON numeric overflow to positive Infinity is treated as the same legacy marker, never serialized back.
- Docker Node 22, network disabled: full frontend **683 tests passed**, lint/build passed (existing chunk-size warning). Independent GPT-6.1 Sol High: **43 targeted tests passed** and source review found no remaining blocker in this change.
- Hùng approved UI-05 in chat. Chrome local 1440×900 fixtures verified legacy warning/blank, school-only PATCH, explicit null clear and 401 → explicit GET → explicit save with no automatic second PATCH. No horizontal overflow or external resource requests in these captures. Keyboard supplement verified Tab focus with visible 2px outline on legacy clear/Save, and Enter clearing/saving exactly one null PATCH.
- Limits: the browser 401 fixture bypasses Axios interceptors; real interceptor recovery is covered by unit tests, not this browser run. No Supabase/Gemini, hosted auth or whole-flow acceptance. The original one-Tab capture did not establish focus coverage; the supplement above covers only the named controls. Local harness/screenshots stay ignored.

## M5 — Settings F01, 01/12/2026 (historical)

- Synchronized with `dev@62231fe`; historical UI evidence below remains tied to its original heads.
- Settings PATCH opts out of Axios auth replay. A 401 requires explicit GET recovery, retaining submitted edits; GET may refresh authentication but never triggers another PATCH. Saving again requires teacher confirmation.
- Author verification: Docker Node 22, network disabled, **680 tests passed**, lint/build passed (existing bundle-size warning). Independent GPT-6.1 Sol High verification: **40 targeted tests**, including the real interceptor/service/controller recovery path.
- F02 was awaiting Quỳnh's duration limit and legacy handling at this checkpoint; the decision and implementation are recorded above.
- UI-05 was pending approval at this checkpoint; the actual run and its limits are recorded above. No hosted acceptance is claimed.

## M2 / phạm vi

- Nguồn: [EXT v3.1 ngày 25/11](../../Ke-hoach-phan-cong-EXT-v3.1-final.md), yêu cầu trực tiếp của Hùng trong chat ngày 28/11/2026.
- Author Hùng / agent chính; reviewer độc lập GPT-6.1 Sol High. Không tự phân công thêm thành viên.
- Nhánh `codex/ext04-ui-foundations`, base `dev@b19eb0c`; nhánh #73 và file đề xuất tính năng cũ giữ nguyên. Hùng yêu cầu commit/push và mở Draft PR ngày 29/11/2026; head xuất bản ghi tại PR.
- Workflow v0.1 proposed + INPUT-20261109, docs `7b7387f`. Hạn báo kết quả EXT theo phân công là tối 01/12; ETA hoàn tất pilot/tích hợp chưa cam kết.
- Đợt này: kiểm kê, quy định nháp, baseline UI-01 và triển khai pilot frontend Settings sau khi Hùng duyệt. Xuất bản Draft để review frontend; chưa deploy/tích hợp API thật, không sửa backend/API/token/CI hoặc rollout policy.
- Quy định đề xuất: [README](README.md). Bảng dưới chỉ theo dõi phần UI; input API giữ ID/nơi tổng hợp ở plan provider, không tạo bảng trạng thái API thứ hai.

## Kiểm kê tĩnh tại b19eb0c

| Hiện có / bằng chứng | Khoảng trống / xử lý đề xuất |
|---|---|
| `frontend/tailwind.config.js`, `frontend/src/index.css` có semantic colors | Hai nguồn khai báo; alias và shadow không đối xứng. Chưa gom trước khi duyệt phạm vi ảnh hưởng |
| `frontend/src/features/stage2-config/stage2.css` có theme scoped riêng | Giữ nguyên cho đến khi đánh giá riêng; không mặc định cùng theme với Settings |
| `frontend/src/components/` có MathRenderer, BrandLogo | Chưa có bộ primitives dùng chung; chỉ tạo phần pilot cần |
| `StatisticsPage.jsx` có width/grid bằng inline style và màu `#304c70` trùng highlight | Phân biệt style dữ liệu hợp lệ và giá trị trang trí có thể chuẩn hóa |
| Dashboard/Settings dùng max width 1160px; Statistics có mẫu max-w-6xl | Chưa tự chọn một width chung khi chưa xem ảnh; đây là lựa chọn thiết kế, chưa là bug |
| `src/test-loader.mjs` bỏ CSS; `src/test-support/domHarness.js` là DOM giả lập | Giữ kiểm hành vi; không báo browser/layout PASS từ Node tests |
| Stage 1 có native-browser fixture; ui-walkthrough có ảnh/preview | Bằng chứng từng phạm vi/head; không chứng minh UI EXT-04 hiện tại |
| `.github/workflows/ci.yml` job frontend chỉ npm ci + build | Đề xuất thêm lint/tests sau review owner; chưa có browser gate chung |
| Settings hiện lưu số mã qua localStorage theo user | Giữ tính năng này; tám trường server metadata là phần mới, không gọi preference cũ là server-synced |
| Preview adapter trả shape đóng, Approve hiện gửi body null | Cần nối revision/đích theo DTO provider; không để adapter bỏ field mới hoặc gọi Approve thiếu revision |

## Mẫu tham chiếu và yêu cầu kiểm

Mẫu được Hùng duyệt trong chat ngày 28/11/2026: Dashboard (list), Settings (form), Stage3PreviewPage (math/dialog), giữ Paper Canvas. Đây là lựa chọn cho pilot EXT-04, không tự thành policy toàn nhóm.

Phạm vi triển khai/kiểm tiếp theo được thu gọn: web trên Chrome, cửa sổ chuẩn 1440×900; không làm riêng layout/breakpoint hoặc bộ kiểm mobile/tablet. Giữ kiểm nội dung dài, công thức, trạng thái và bàn phím/focus. Bằng chứng UI-01 ở nhiều kích thước bên dưới là lịch sử đã chạy, không phải yêu cầu tiếp tục duy trì các kích thước đó. Quyền kiểm đợt mới vẫn cần gửi yêu cầu cụ thể trước.

Đợt UI-01: Hùng **đã đồng ý trong chat** kiểm ba màn trên ở 375/768/1440px, browser local, fixture không gọi Supabase/Gemini; layout, tiếng Việt/công thức dài, bàn phím/focus, ảnh tham chiếu. Đã thực hiện bằng Playwright MCP qua Chrome, [kết quả và giới hạn](UI01_BASELINE.md). Các đợt bổ sung phải yêu cầu riêng trước khi thực hiện.

Các ca chuẩn bị: populated và tên dài Dashboard; form và trạng thái saved Settings; Preview nhiều mã, lời giải thiếu/dài, công thức dài và modal. Kiểm empty/loading/error khi fixture hỗ trợ, ghi ca chưa chạy, không tự coi yêu cầu phạm vi là bằng chứng PASS. Browser fixture không xác nhận Approve/reuse/export DB thật.

## Spec pilot Settings (bố cục đã duyệt; code và UI-02 local đã kiểm)

- Giữ thông tin tài khoản và số mã mặc định MVP. Thêm nhóm metadata mặc định với tám field theo DTO Quỳnh: school/subject/exam_type/grade/semester/academic_year/exam_date/duration_minutes.
- Layout đã duyệt: page header → thông tin tài khoản → card “Mặc định cho đề mới” hai cột → số mã mặc định, tại cửa sổ Chrome chuẩn. Label/hint/lỗi liên kết bằng ID. Không đưa dashboard metrics vào Settings.
- Hai cơ chế lưu phân biệt rõ: metadata API theo owner; số mã localStorage theo user. Không hiển thị lưu thành công chung nếu chỉ một nhóm thành công. Hùng đã duyệt hai nút theo nhóm: “Lưu thông tin đề mặc định” và “Lưu số mã trên trình duyệt này”.
- API GET/PATCH settings từ #114: missing field giữ nguyên; null xóa. Không gửi null chỉ vì GET đang tải hoặc field chưa chỉnh. PATCH chỉ field thay đổi; nếu người dùng cố ý xóa thì gửi null. Client hỗ trợ validation nhưng server là nguồn quyết định.
- Loading: chưa cho ghi metadata khi chưa đọc baseline. Error: retry GET, giữ phần local riêng. Empty: GET thành công với metadata null, không giả dữ liệu mặc định. Saving: khóa submit trùng; lỗi PATCH giữ draft. Saved: hiển thị dữ liệu server xác nhận.
- Request cũ sau unmount/account switch không được cập nhật tài khoản mới. Mất PATCH response: đọc lại server để đối soát trước khi tự nhận thành công; có thể thử lại chỉ payload đã biết theo contract, không áp mặc định vào lượt cũ.
- Defaults chỉ áp cho import mới, reuse giữ nguồn kể cả null. Settings không tự ghi lại metadata của session/Bank đã có.
- Tests khi triển khai: PATCH missing/null, server normalization/error, hai cơ chế lưu, stale GET/PATCH, đổi user, retry giữ draft, keyboard, nội dung dài. Tích hợp thật cần DB/migration/schema cache phía provider.

### Ranh giới tự quyết và phụ thuộc Settings

- Theo EXT v3.1, Hùng giữ frontend/tích hợp; Quỳnh giữ backend/DB. Hùng tự quyết chi tiết UI và triển khai frontend trong bố cục đã duyệt, không cần xin lại nhãn/control/state nếu giữ contract.
- Đã đối chiếu #114 head `80134f25bb573109d2825e118fc26aaf3ef7758f`: `users.py` trả trực tiếp `ExamMetadata` đủ tám trường ở GET/PATCH; `exam_metadata.py` định nghĩa chuẩn hóa, kiểu và giới hạn. Không có câu hỏi contract Settings mới cần mở lại để code frontend bằng mock đúng DTO này.
- SQL Settings hiện ở fixture rehearsal; migration chính thức/head tích hợp/DB và schema cache còn theo Q05 trên #114. Việc create/import chép defaults cũng cần đầu ra backend; code frontend Settings không chứng minh luồng này đã chạy. Khi cần tích hợp, tiếp nối yêu cầu bàn giao với Quỳnh theo thread đang có, không mở câu hỏi trùng hoặc chờ toàn bộ Bank/Finalize/Export mới code pilot.
- Đổi schema/API/ngữ nghĩa defaults phải trao đổi Quỳnh. Đổi token/CSS/CI/component API dùng chung ảnh hưởng feature khác phải phối hợp owner liên quan; không cần các thay đổi đó để mở khóa pilot Settings.

## Thứ tự triển khai sau các quyết định

1. Chốt mẫu visual và phạm vi pilot; tạo primitives tối thiểu cần cho Settings.
2. Code service/controller/form metadata theo DTO đã bàn giao; giữ preference MVP; kiểm mock rồi browser theo đợt được cho phép.
3. Dashboard/Bank: draft khác approved/exported; thao tác theo ID, không dùng tên/mã hiển thị làm khóa; nối Reuse với Tâm.
4. Preview/saved-result: adapter giữ opaque revision/target, Approve gửi đúng revision; reload/lost response đọc F-018 trước; mã Preview chỉ dự kiến, mã receipt mới chính thức. Thay điều hướng thẳng sang Export hiện tại bằng màn kết quả bền vững “Đã duyệt và lưu”, đúng bộ/lượt/mapping, có “Về ngân hàng” và “Xuất đề của lượt này”. Không tự Approve khi điều hướng.
5. Bank → Export đúng session_id; Export UI thuộc Bội Anh, không tạo màn tải cạnh tranh. Consumer xác nhận contract trước nối key/reload với Đạt.
6. Tích hợp head/migration thật, kiểm recovery/ownership và đối chiếu snapshot/ID/mã. Không nâng mock thành Integrated.

## Quyết định / input cần nhận

| ID | Người quyết / phối hợp | Đề xuất cụ thể | Trạng thái / điều kiện mở khóa |
|---|---|---|---|
| UI-D01 | Hùng | Giữ Paper Canvas; dùng Dashboard/Settings làm mẫu chính và Preview làm mẫu math/dialog | Accepted trong chat 28/11/2026 cho pilot; web Chrome 1440×900 |
| UI-D02 | Hùng | Pilot Settings metadata trước Bank/Preview; card mới hai cột; hai nút lưu riêng local/server như spec | Accepted trong chat 28/11/2026; code/test và browser UI-02 bằng fixture đã kiểm ngày 29/11; chưa tích hợp API/DB thật |
| UI-D03 | Hùng + owner frontend bị ảnh hưởng; Duy điều phối rollout nếu cần | Gom token theo alias-preserving mapping, primitives nhỏ; chỉ áp pilot trước, CI thêm lint/tests rồi browser gate | Proposed; chưa gửi/được nhóm chấp nhận, không sửa shared enforcement |
| F-018 | Quỳnh → Hùng | Dùng quyết định và fixture provider, không thiết kế lại receipt | Decided; fixture tổng hợp tại #114 `80134f2`, code/DB/integrated còn chờ |
| I-EXT-05 | Đạt/Bội Anh ↔ Hùng/Quỳnh | Bank mở Export bằng đúng session_id; giữ identity/key/effective_config theo contract Export | Đạt/Bội Anh đã đề xuất/xác nhận phía UI, chờ Hùng đối chiếu; chưa Integrated |

F-018 nguồn: [Quỳnh chốt](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/114#issuecomment-7225114873), [fixture synthetic](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/80134f25bb573109d2825e118fc26aaf3ef7758f/docs/tasks/fixtures/F-018-receipt.json).
I-EXT-05 nguồn: [Đạt bàn giao](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/113#issuecomment-7231276361), [Bội Anh xác nhận](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/113#issuecomment-7238328814).

## Bàn giao hiện tại

- Đã làm: kiểm kê code/provider, quy định/plan nháp, baseline UI-01 và pilot Settings gồm form tám trường, service dùng authenticated API hiện có, controller tải/lưu/recovery và tests. Số mã vẫn local theo user, có nút lưu riêng. Không thêm global primitives/dependency hoặc thay API.
- Recovery PATCH: khóa sửa/submit trong lúc chờ; lỗi transport/5xx hoặc response không hợp lệ chuyển sang chưa xác định, giữ draft và yêu cầu GET đối soát trước khi lưu tiếp. Chỉ giữ ý định sửa của các field đã gửi, field không sửa lấy dữ liệu server mới để tránh ghi đè thay đổi từ tab khác. Không tự replay PATCH.
- Đã kiểm UI cũ: baseline Chrome theo [UI01_BASELINE](UI01_BASELINE.md). Đây không phải bằng chứng visual cho form mới.
- Đã kiểm code mới trong Docker `review105-frontend:20261122` (Node 22, không secrets): `npm test` **649/649 pass** sau sửa recovery; lần đầu thiếu mount backend fixture làm ba ca Review lỗi ENOENT, thêm đúng fixture rồi chạy lại đạt. Sau chỉnh semantics thông báo lỗi, `node --test src/features/settings/*.test.js src/services/examSettingsService.test.js` **15/15 pass**, `npm run lint` và `npm run build` đạt bản cuối. Build còn cảnh báo chunk >500 kB. Logs local ignored: `scratch/tools/settings-check.log`, `scratch/tools/settings-final-check.log` tại checkout gốc.
- Đã phủ: PATCH sparse/null, strict full response, Unicode/date/year/range, lỗi 422, lưu local khi server lỗi, duplicate submit, stale/aborted GET/PATCH/recovery sau đổi tài khoản, lost response và concurrent thay đổi field không sửa. Không nhận các unit tests này là kiểm JWT/DB thật.
- UI-02: Hùng đã đồng ý trong chat ngày 29/11/2026; đã kiểm form mới trên Chrome local 1440×900 bằng fixture, gồm layout, keyboard, validation, load/save/retry và ảnh; kết quả bên dưới.
- Đã chấp nhận: quyền kiểm UI-01, mẫu UI-D01 và pilot UI-D02 từ Hùng; phạm vi tiếp theo web Chrome 1440×900. Chưa chấp nhận policy chung hoặc API integration.
- Review độc lập: GPT-6.1 Sol High đã đối chiếu UI-01, toàn bộ code pilot và bằng chứng UI-02, đồng thuận không còn blocker trong phạm vi đã kiểm. F-UI02-01 (recovery làm dirty field không sửa) đã sửa và reviewer xác minh bằng reproduction độc lập, chạy 9/9 controller tests và đọc logs kiểm của author. Reviewer xem độc lập ảnh/metrics/keyboard UI-02, không nhận đã tự chạy Docker. API/DB thật chưa kiểm. Chưa là GitHub Approve.
- Xuất bản Draft PR theo yêu cầu Hùng ngày 29/11/2026, nhận review frontend trước; chưa nghiệm thu API/DB thật. Không đưa Playwright/config/harness/ảnh local vào commit.

## UI-02 — kết quả ngày 29/11/2026

- **Bản và môi trường tại thời điểm kiểm:** `b19eb0c` + thay đổi frontend Settings trong worktree này; dùng contract #114 `80134f2`. Playwright MCP `0.0.86`, installed Chrome headless 158 trên Windows, 1440×900. Docker Node 22/Vite tại `127.0.0.1:4318`, chỉ mount source/harness đọc, không `.env`. Dùng SettingsPage/service thật với Axios adapter fixture; auth interceptor bị vô hiệu chỉ trong harness. Không có Supabase/Gemini hoặc API/DB thật.
- **Bố cục:** 16 capture trạng thái đều page width 1440; hai cột, nhãn/field/lỗi/nút không tràn hoặc chồng trong ảnh. Nội dung dài vẫn nằm trong control, có thể di chuyển con trỏ để đọc. Console từng capture có 0 errors; resource HTTP ghi nhận đều cùng origin. Không nhận đã kiểm mọi dữ liệu/engine.
- **Lưu/validation:** initial và all-null không dirty; PATCH chỉ trường đổi với số JSON đúng kiểu; xóa school gửi đúng `{school:null}`. Khối lớp 13 bị native validation chặn, focus về field và không PATCH. Năm học sai có lỗi liên kết field/alert và không PATCH; 422 giữ draft, có lỗi school, sửa rồi retry thành công.
- **Loading/retry/tách lưu:** GET lỗi/loading khóa metadata; lưu số mã local đã kiểm thành công khi GET lỗi, chưa thao tác lưu local ở ca loading. GET retry mở lại metadata. PATCH chậm khóa tám field/submit, chỉ một write rồi hiển thị success. Lưu local không gọi PATCH metadata hoặc xóa lỗi server.
- **Mất response:** fixture commit PATCH school rồi làm mất response và thay đổi subject từ tab khác. UI khóa sửa/lưu, đọc lại GET và nhận subject mới `Vật lý`, không tự PATCH thêm hoặc ghi đè subject.
- **Bàn phím:** trace bổ sung 11 Tab từ school qua các trường, segment/nút lịch native và duration đến nút Save; Enter chỉ gửi một PATCH school. Native calendar icon có khung focus đen; host date input có `:focus-visible=false` ở bước này, nên không dùng assertion host đó để kết luận mất focus. Các field/nút khác trong trace có outline 2px.
- **Sửa sau kiểm:** Chrome có thể hiển thị native date theo tháng/ngày/năm. Giữ control và ISO contract, thêm dòng “Ngày đã chọn: 01/12/2026 (ngày/tháng/năm)” theo giá trị draft, nối `aria-describedby`. Không đổi ngày qua timezone hoặc thay kiểu dữ liệu. Đã chụp lại 16 trạng thái và kiểm bàn phím sau sửa; component test xác minh hint/ARIA.
- **Kiểm cuối sau sửa hint:** `node --test src/features/settings/*.test.js src/services/examSettingsService.test.js` **15/15 pass**, lint và build đạt trong Docker. Cảnh báo chunk >500 kB vẫn còn, chưa đổi bundling. Hồi quy toàn frontend **649/649** đã chạy trước chỉnh hint; không nhận đã chạy lại toàn suite sau chỉnh hint.
- **Review:** GPT-6.1 Sol High đọc độc lập đủ 16 ảnh, metrics/console, keyboard trace/ảnh focus, code hint và log kiểm cuối; đồng thuận kết quả/giới hạn, không còn blocker UI-02. Không phải GitHub Approve hoặc acceptance tích hợp backend.
- **Artifact local ignored:** checkout gốc `scratch/tools/playwright-output/ui02-*.png`, `ui02-results.json`, `ui02-keyboard-results.json`, snapshots; harness `scratch/ext04-ui02-qa/`, runner `scratch/tools/ui02-*.cjs`, log `scratch/tools/settings-ui02-final-check.log`. Chúng không có trong Git và người clone không tự có ảnh/tool. Playwright/config/browser vẫn chỉ local, không push.
- **Chưa kiểm:** Supabase/JWT/PostgREST, migration/schema cache, metadata được chép khi nhập đề mới, reload theo DB thật, multi-user backend isolation, luồng Bank/Finalize/Export. Phối hợp Quỳnh theo bàn giao Q05 trước tích hợp, không coi fixture đủ nghiệm thu A09 toàn luồng. Không kiểm mobile/tablet hoặc browser khác theo phạm vi Hùng đã thu gọn.
