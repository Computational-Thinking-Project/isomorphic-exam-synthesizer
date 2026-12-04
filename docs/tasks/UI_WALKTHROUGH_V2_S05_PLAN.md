# S05 Glass Mirroring — tích hợp frontend

## Follow-up PR #139 — plan sửa review Duy, 04/12/2026

Phần này là plan hiện hành cho review, ưu tiên hơn mô tả script/tick lịch sử bên dưới.
Baseline `feat/integrate-ui-walkthrough-v2-stage2@686ffca`, đã push; working tree sạch
trước khi cập nhật plan. PR #139 đang mở vào `dev@168710f`, reviewer Duy
(`johannguyen015`) Request changes trên cùng HEAD lúc 13:28 UTC+7 ngày04/12.
[Review tổng hợp](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/139#pullrequestreview-6184457062).
Tại lúc lập plan chỉ cập nhật tài liệu. Sau lệnh triển khai của user, C1–C3 đã commit
local; kết quả bên dưới ưu tiên hơn trạng thái plan ban đầu. Chưa push/đăng phản hồi.

### Kết quả triển khai follow-up

- C1 `e8e54a6`: reset và operation ref cho recovery; sáu deferred regression đều
  fail trên baseline vì busy kế thừa, rồi pass sau sửa. Controller54/54 PASS;
  scoped lint và build PASS38,86s. Không bỏ stale response guard.
- C2 `19a9d05`: slot vắng status là unknown; chỉ explicit failed/missing đúng phạm
  vi thành danh sách lỗi. Per-version chưa đủ coverage dùng “Ít nhất” với done đã
  biết, hoặc dấu — khi chưa biết; tổng partial3/4 giữ nguyên. Model/view regression
  mới fail trước sửa; targeted64/64 PASS, scoped lint/build PASS43,88s. View notices
  không cần đổi vì đã dùng cùng summary. Fixture thêm partial-unknown, không DB.
- C3 `0cb6eae`: nhãn trung tính, settled thay complete của nhịp trình diễn; bỏ tick,
  suffix giữ chiều rộng, dòng chờ có ellipsis riêng tránh dấu chấm kép. Giữ clock
  hook runtime/timing/gate; targeted69/69 PASS. Full serial853/853 PASS,0fail/skip/
  cancel203,36s → lint PASS → build2156modules/25,59s PASS, chỉ chunk-size warning cũ.
- Docker frontend development đã rebuild;5/5file source sửa khớp SHA256 host/
  container; smoke backend health/frontendHTTP/proxy401 PASS. Không live Auth/AI.
- Native Chrome fixture: unknown dialog —/5 ở1366×650, recovery1440×915; AI N4
  generating100% ở1366×650/1920×1080 không chuyển; shuffle-only N1 ở1440×915 copy
  đúng,0tick; partial9/10 giữ tổng và per-version lower bound. Dialog showModal,
  Shift+Tab/Tab wrap, Escape/focus return PASS ca đã kiểm;0consoleerror quan sát.
  True zoom200% không xác minh: shortcut không đổi viewport/DPR; native reduced/
  hidden matrix chưa kiểm đủ. Không biến unit/viewport override thành native pass.
- Dev remote vẫn168710f. Mô phỏng merge với candidate0cb6eae sạch conflict; delta
  ba file backend của #138, không delta frontend. Không actual merge hoặc chạy
  tests trên virtual merge tree. CI candidate mới chưa chạy vì chưa push.
- [Packet re-review](evidence/ui-v2-s05/README.md#pr-139-follow-up--04122026).
  Author claimed_fixed, chờ Duy reverify đúng thread; không GitHub Approve.

### Đánh giá và quyết định

- **P1 recovery lock:** lifecycle reset session/account không reset `isReadingStatus`;
  request cũ bị guard bỏ qua finally nên có thể để lại cờ busy. Đã đối chiếu code,
  chưa chạy deferred regression tái hiện. [Thread](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/139#discussion_r4796274463).
- **P1 unknown/missing:** đã gọi trực tiếp `summarizeS05` tại baseline: partial,
  progress null, statuses rỗng,2mã×2câu trả4slot lỗi và0/2 từng mã. Đây là kết quả
  sai về mức bằng chứng, không phải lỗi backend. [Thread](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/139#discussion_r4796274472).
- **P2 presentation:** giữ elapsed time cho nhịp UX, không đợi sự kiện backend ở
  từng dòng. Không coi elapsed time là bằng chứng đã kiểm toán học. Thay copy
  khẳng định hoàn tất và tick bằng nhãn quá trình trung tính; không thêm giải thích
  kỹ thuật lên UI. Hướng này là đề xuất triển khai tiếp theo, chưa phải reviewer
  chấp nhận hoặc nghiệm thu UX.

### Chuỗi commit dự kiến

Các C1–C4 ở mục follow-up này độc lập với C1–C8 lịch sử bên dưới. Mỗi commit code
chứa regression cùng mục đích; stage chính xác path/hunk, không add toàn repo.

#### C1 — `fix(stage2): reset status recovery across session and account changes`

File sửa:

- `frontend/src/features/stage2-config/Stage2ConfigPage.jsx`
- `frontend/src/features/stage2-config/Stage2ConfigPage.test.js`

Đưa state đọc trạng thái về nhóm lifecycle rõ ràng; reset khi session/account/visit
đổi. Giữ epoch guard, không bỏ guard finally hoặc cho request A clear busy của B.
Scope mỗi operation theo lifecycle và lượt đọc hiện tại; invalidate khi unmount.
Không thay service/API, resync/reconnect contract hoặc thêm polling.

Regression deferred-promise: A đang đọc→B; A→B→A; đổi account khi giữ sessionId;
request mới B đang đọc trong khi A resolve/reject; unmount. Phiên mới phải đọc được,
response cũ không clear busy/error/reconnect hoặc ghi đè kết quả của request mới.
Kiểm double-click vẫn chỉ tạo một operation đọc hợp lệ.

#### C2 — `fix(s05): distinguish unknown progress from confirmed missing slots`

File sửa:

- `frontend/src/features/stage2-config/s05Presentation.js`
- `frontend/src/features/stage2-config/s05Presentation.test.js`
- `frontend/src/features/stage2-config/S05ProgressDetails.jsx`
- `frontend/src/features/stage2-config/GenerationProgressView.jsx`
- `frontend/src/features/stage2-config/GenerationProgress.test.js`
- `frontend/src/features/stage2-config/Stage2ConfigPage.test.js`

Quy tắc bằng chứng:

- Status `partial_generated` chứng minh phiên kết thúc một phần, không chứng minh
  slot cụ thể nào thiếu. Không dùng `partial && !item` để tạo danh sách lỗi.
- Chỉ đưa slot vào danh sách lỗi khi có status `failed`/`missing` rõ ràng, hợp lệ
  trong phạm vi mã/câu hiện tại. Slot vắng status giữ unknown. Không phát minh
  coverage flag từ partial, percent hoặc số phần tử của một map SSE chưa đầy đủ.
- Tổng3/4 từ progress hợp lệ vẫn hiện3/4 và còn1câu chưa hoàn tất; không gán câu/mã
  cho phần thiếu nếu không có bằng chứng tương ứng. Không đổi unknown thành0 thật.
- Từng mã chỉ hiện số hoàn tất chính xác khi dữ liệu bao phủ đủ các slot của mã
  hoặc có bằng chứng hoàn tất authoritative hiện hành. Với map chưa đủ coverage,
  có thể hiện số done đã biết dưới dạng “Đã nhận ít nhất N câu”; trường hợp không có
  status hiện “Chưa có dữ liệu”, không0/2 hoặc “Cần thử lại”. Dùng cùng summary cho
  dialog và notices, tránh hai nơi diễn giải trái nhau.
- Giữ partial recovery, nút sinh bù và Xem phần đã tạo theo status phiên; thông báo
  tổng quát không cần bịa danh sách slot. Không thêm dependency/backend/HTTP field.

Regression bắt buộc: partial không snapshot; partial progress `hasData:false`;
partial có tổng3/4 nhưng map rỗng; map một phần; snapshot3done+1failed; explicit
missing; zero thật; generated và generating100%; config thiếu; N1–4; key ngoài
phạm vi. Kiểm cả dialog và notices. Sửa assertion cũ đang đòi3slot lỗi chỉ vì có
1done trong map partial, thay bằng expectation đúng về coverage, không skip test.

#### C3 — `refactor(s05): keep timed presentation without completion claims`

File sửa:

- `frontend/src/features/stage2-config/s05Presentation.js`
- `frontend/src/features/stage2-config/s05Presentation.test.js`
- `frontend/src/features/stage2-config/useS05Presentation.test.js`
- `frontend/src/features/stage2-config/GenerationProgressView.jsx`
- `frontend/src/features/stage2-config/GenerationProgress.test.js`
- `frontend/src/features/stage2-config/s05.css`

Copy AI: “Phân tích cấu trúc đề gốc” → “Tạo câu hỏi tương tự” → “Chuẩn bị nội dung
để duyệt”; dòng chờ “Đang hoàn thiện bộ đề…”. Shuffle-only: “Chuẩn bị đề gốc” →
“Tạo các bản sao” → “Chuẩn bị bản xem”; dòng chờ “Đang chuẩn bị bộ đề…”. Không hứa
đảo thứ tự khi shuffle flags tắt, không dùng “Đã…” hoặc tick hoàn tất do timer.

Giữ mỗi nhịp2400ms+720ms, dòng chờ3000ms, minimum12360ms, dots400ms, tích lũy dòng,
fade200ms/dịch4px và màu dịu của dòng trước. Đổi model/attribute nội bộ complete
thành settled nếu cần để phân biệt nhịp trình diễn với job completed; suffix dòng
đã đi qua giữ chiều rộng nhưng không icon xác nhận. Live region không đọc dots.
“Bộ đề đã sẵn sàng để duyệt” chỉ xuất hiện khi server confirmed generated; failed/
partial luôn ưu tiên recovery. Không nối trạng thái nghiệp vụ với animation/video.

Regression clock tại2399/2400/3120/9360/12359/12360ms: nhãn không tự thành câu xác
nhận, không tick; elapsed không đổi progress/readiness; generating100% không chuyển;
generated sớm/muộn, dialog/hidden/reduced/retry vẫn đúng. Không đổi timer hook runtime
nếu chỉ model/view/CSS đủ; không đổi motion S05→S06 hoặc MP4 assets.

#### C4 — `docs(review): record PR139 fixes and re-review evidence`

File sửa:

- `docs/tasks/UI_WALKTHROUGH_V2_S05_PLAN.md` (mục follow-up này)
- `docs/tasks/UI_WALKTHROUGH_V2_INTEGRATION.md`
- `docs/tasks/evidence/ui-v2-s05/README.md`
- `frontend/tests/browser/generation/README.md`

Ghi mapping thread/commit, bước tái hiện, kết quả/giới hạn thật và ý đồ elapsed UX.
Không tạo tracker/finding ID cạnh tranh, không sao chép raw log lớn. Nếu native
cần scenario partial-no-snapshot, thêm query/scenario vào **fixture hiện hành**
`frontend/tests/browser/generation/main.jsx` cùng regression phục vụ C2, không flow
mock song song hoặc gọi DB thật. HANDOFF FE ngoài commit repo sản phẩm.

### Checkpoint trước re-review

1. C1 targeted controller tests; C2 model/view/controller; C3 model/hook/view/gate.
   Các regression mới phải thất bại trên baseline trước sửa khi phù hợp.
2. Candidate cuối chạy tuần tự trong frontend: `npm.cmd test -- --test-concurrency=1`
   → `npm.cmd run lint` → `npm.cmd run build`; ghi số test mới thực tế, không dùng
   kết quả840 cũ làm pass cho candidate sửa.
3. Đối chiếu dev mới trước khi quyết định đồng bộ. Hai commit #138 tại lúc review
   là thay đổi export; không tự merge/cherry-pick từ lệnh lập plan này. Khi được giao
   đồng bộ, báo file thay đổi và chạy lại checks phù hợp trên candidate kết quả.
4. Kiểm Docker đúng source candidate và CI/Docker CI đúng HEAD đã push; không dùng
   checkpoint cũ thay cho kết quả mới. Native fixture: ba desktop, unknown/zero/
   partial3/4, copy AI/shuffle-only, dialog/keyboard/focus, hidden/reduced motion,
   zoom200% thật. Viewport override không thay true zoom; fixture khác Auth/API thật.
5. Author trả `claimed_fixed` ở đúng hai thread sau commit/checks; reviewer mới
   ghi verified. P2 phản hồi ý đồ UX và copy mới, không nhận đã được Duy chấp nhận.

Không sửa backend/schema/Auth/router/useSSE/service contract, prototype local,
MP4 registration, dependency hoặc PDF timeout. User đã giao code và commit C1–C4
ở lượt triển khai; không push/merge hoặc đăng comment trong phạm vi này.

Ngày 03/12/2026. FE Developer / author. Baseline `feat/ui-walkthrough_v2@b44e207`.
User giao implement plan C1–C8. Implementation đang local, chưa commit/push.
Các mục C1–C8 dưới đây là nhóm thay đổi dự kiến để đóng gói, không phải commit đã tạo.

## Quyết định

- Giữ runtime ui-video-v001 nguyên byte, không frame pack/dependency/backend/Auth/contract/prototype.
- Script AI ba bước, mỗi bước 2400ms running +720ms hold; dòng chờ thứ tư giữ 3000ms.
  Mốc tối thiểu 12360ms; script/tick là trình diễn, không phải xác nhận kiểm toán học.
- Chỉ authoritative generated mới tự sang S06. SSE done kích hoạt đối soát snapshot/detail một lần.
  Percent100, câu đầu tiên, loop video và isDone đơn lẻ không cấp quyền duyệt.
- Partial/failed ở lại phục hồi; partial có Xem phần đã tạo, S06 read-only theo contract.
- Chi tiết mở native dialog, hoãn handoff khi đang đọc. Reduced motion bỏ delay nhưng giữ gate.
- Hidden pause script/video; rời route/account/run cleanup timer và media. Backlink không hủy job.
- Giữ Stage2ConfigPage controller, useSSE/service hiện hành và S06 mutations/readiness đã có.

## Nhóm thay đổi để đóng gói

| Nhóm / tiêu đề dự kiến | File |
| --- | --- |
| C1 feat(s05): add glass mirroring runtime assets | `frontend/src/assets/exam-mirror/s05/{motion.mp4,poster-start.webp,poster-still.webp,manifest.json}`; `frontend/src/features/stage2-config/{s05Assets.js,s05Assets.test.js}` |
| C2 feat(s05): model presentation timing and review readiness | `frontend/src/features/stage2-config/{s05Presentation.js,s05Presentation.test.js,useS05Presentation.js,useS05Presentation.test.js}`; helper clock `frontend/src/test-support/s05Clock.js` |
| C3 feat(s05): add native video loop with static fallbacks | `frontend/src/features/stage2-config/{S05ArtworkLoop.jsx,S05ArtworkLoop.test.js}` |
| C4 feat(s05): replace legacy progress UI with glass mirroring | `frontend/src/features/stage2-config/{GenerationProgressView.jsx,GenerationProgress.test.js,S05ProgressDetails.jsx,s05.css}`; xóa `stage2.css`; đổi flow canvas trong `frontend/src/styles/config.css` |
| C5 fix(stage2): gate automatic review navigation on server completion | `frontend/src/features/stage2-config/{Stage2ConfigPage.jsx,Stage2ConfigPage.test.js}` |
| C6 feat(flow): animate the S05 to S06 handoff | Hunk Stage2ConfigPage; `frontend/src/features/stage2-config/{s05ReviewArrival.js,s05ReviewArrival.test.js}`; hunk `frontend/src/features/stage3-review/{Stage3ReviewPage.jsx,stage3Review.css}` |
| C7 test(s05): add browser fixtures for generation and review handoff | `frontend/src/features/entry/AppConfigRoute.test.js`; `frontend/tests/browser/generation/{index.html,main.jsx,server.mjs,README.md}` |
| C8 docs(s05): document integration and local review evidence | File này; `docs/tasks/UI_WALKTHROUGH_V2_INTEGRATION.md`; `frontend/README.md`; `docs/tasks/evidence/ui-v2-s05/README.md` |

Helper clock được thêm để dùng chung test timer/handoff có thời gian điều khiển được.
Không cần sửa Stage3Review.test.js: arrival được kiểm bằng helper, controller route regression và native fixture;
giữ nguyên toàn bộ WIP test S06. Không sửa PublicEntryShell/App/router/service/useSSE.

## Thay thế và giữ lại

Bỏ card/stepper/thanh phần trăm/badge duyệt sớm/footer/table luôn hiện của S05 cũ.
Thông tin lần sinh và bảng từng mã chuyển vào dialog chỉ đọc; failed dùng cùng layout S05.
Giữ snapshot/reconnect/history/retry, warning/error, stale-response guards, cấu hình lưu sẵn,
chống submit lặp và các đích Preview/Export của phiên khóa.

Interface thay đổi chỉ nội bộ GenerationProgressView: serverStatus, generationMode, config,
automatic, runKey. Callback onComplete nhận thông tin automatic/reduced khi handoff tự động;
CTA manual không gửi tín hiệu automatic. Không có thay đổi HTTP/schema/payload.

## Checkpoint local sau triển khai

C1–C8 đã có implementation, fixture và tài liệu local; chưa tạo các commit dự kiến.
Full candidate cuối813/813PASS,0fail/skip/cancel; targeted controller/view cuối51/51PASS;
lint đạt; build2133modules/18,52s; Docker up/smoke đạt và5/5hash runtime/media khớp host.
Native đã kiểm phần desktop/modal/handoff, các mục còn thiếu giữ trong packet.

## Kiểm và bàn giao

- Asset hashes; timing exact 2399/2400/3120/9360/12359/12360ms; readiness sớm/muộn.
- 100%-generating không chuyển; done phải đối soát; partial/failed không tự chuyển.
- Chi tiết mở/hidden hoãn handoff; đổi run cleanup; reduced motion giữ gate dữ liệu.
- Native video StrictMode phải gắn lại src sau cleanup, play rejection/still/unmount.
- Controller tests kiểm URL Stage3 thật và màn đích; các ca snapshot, retry, A→B→A vẫn giữ.
- Full tests, lint, build tuần tự; Docker smoke; browser desktop/modal/handoff/loop.
- Native zoom200%, reduced-motion/hidden ở browser, media lỗi browser và live Auth/API/AI ghi riêng
  nếu chưa kiểm; tests/build không phải visual pass hoặc phép đo peak RAM/FPS.

[Kết quả và giới hạn](evidence/ui-v2-s05/README.md). Baseline diff/hash giữ local ignored trong scratch.
Khi commit, tách các hunk S05 trên hai file S06 dùng chung khỏi WIP S06 nền. Không add . hoặc -A.
