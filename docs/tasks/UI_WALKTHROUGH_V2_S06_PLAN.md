# S06 — Tích hợp Paper-Mirror Inward Depth vào frontend

**Motion cập nhật04/12/2026:** S06 đã có ở baselineb390abc; đợt mới chỉ nối scene10s
và reveal riêng từng thẻ. Xem [plan hiện hành](UI_WALKTHROUGH_V2_S05_S06_MOTION_PLAN.md)
và [kết quả/giới hạn](evidence/ui-v2-s05-s06-motion/README.md). Giữ controller, layout,
nghiệp vụ và direct/reduced/read-only fallback. Các mục baseline cũ bên dưới là lịch sử.

Ngày: **02/12/2026, UTC+7**. Trạng thái: **đã triển khai local theo lệnh bắt đầu code; chưa commit/push hoặc nghiệm thu toàn bộ native matrix**.
Vai trò: FE Developer, author; workflow v0.1 proposed + INPUT-20261109, mẫu M2.
Nguồn giao việc: user yêu cầu plan tích hợp S06 và đối chiếu chức năng frontend còn thiếu trong walkthrough.
Checklist trong file này là nơi theo dõi phần S06 của [plan tích hợp chung](UI_WALKTHROUGH_V2_INTEGRATION.md); không tạo tracker song song.

## Checkpoint implementation sau lệnh bắt đầu code

Đã có controller-bound Paper-Mirror, header/navigation, actions/confirm/recovery/gates,
fixture browser và kiểm tra cuối (`145/145` targeted Stage 3, `813/813` full frontend,
`eslint` 0 warnings/errors, `vite build` 23,41s, Docker `./scripts/dev.ps1 up -NoWatch` & `smoke` PASS tại `http://127.0.0.1:3000`).
[Packet kết quả/giới hạn](evidence/ui-v2-s06/README.md) ghi đầy đủ checks và native Chrome một phần.
`P0`, `C1–C5` và phần checks/tài liệu `C7` đã hoàn tất; `C6` đã dựng fixture và kiểm các ca chính, còn pending kiểm zoom 200% thật, reduced-motion trên browser, live Auth/API/PDF và nghiệm thu trực quan của user/Designer.
Thực tế 16 file frontend (6 sửa/10 mới), giữ byte 3 file notice/shuffle test không cần sửa của bảng dự kiến 19 file. Chưa commit/push.

## 1. Baseline và phạm vi

- Checkout thực tế: `feat/ui-walkthrough_v2`, HEAD `b44e207c7f4b1f5875c649404a44fdcb4813a4dc`.
- S06 source tại `19b14a6`; `b44e207` cập nhật tài liệu/portable. S06 dùng CSS + DOM, không có asset video/frame riêng cần chép sang frontend.
- Có WIP của lượt S05: 9 tracked modifications và untracked `docs/ui-walkthrough_v2/assets/motion/s05-s06/`. Giữ nguyên source, PREVIEW và media đó. Không dùng WIP làm bản release đã chốt.
- Frontend trong checkout này không khác `74b9833`, cũng không khác frontend ở các remote-tracking refs local `origin/dev@8d8aae5` và `origin/feat/integrate-ui-walkthrough-v2-stage1@a091361`. Đây là so sánh Git local, chưa refresh GitHub trong lượt này.
- Local branch tích hợp cũ không còn; local `dev@efed79b` đã cũ. Khi bắt đầu code phải kiểm lại refs/working tree và dùng nền sản phẩm đã đồng bộ, không dùng local dev cũ hoặc tự checkout làm mất WIP.
- Nguồn visual: `src/screens/S06Review.jsx`, `src/components/review/{QuestionIndexBar,PaperCard,VariantMirrorCard,QuestionContent}.jsx`, `src/styles/s06.css` trong walkthrough; master Inward Depth đã được user nghiệm thu về hình thức theo context. Lượt này đọc source/spec, không đọc lại Figma hoặc nghiệm thu browser mới.
- Nguồn nghiệp vụ: `frontend/src/features/stage3-review/`, `frontend/src/services/stage3Service.js`, [snapshot contract](../api/review-snapshot.md), [EXT-01 review UI](EXT-01/05-review-ui.md), [replay/recovery](EXT-01/03-replay-recovery.md).

Mục tiêu là thay lớp trình bày S06 trên `/session/:sessionId/stage3` bằng Paper-Mirror, vẫn dùng dữ liệu và hành động thật. `Rà bộ đề` tiếp tục tới `/session/:sessionId/stage3/preview`; không tới Summary của demo. S07/S08 giữ chức năng hiện hành, không redesign trong đợt này.

Ngoài phạm vi: backend/API/schema, Auth, dependency, editor sửa câu mới, renderer mới, prototype/PREVIEW, video S05, chuyển MP4 thành frame, đổi chính sách review/streaming. Không commit/push/tạo PR/merge hoặc gửi tin từ lệnh lập plan.

## 2. Walkthrough S06 đã có gì và thiếu gì?

| Chức năng | Walkthrough hiện tại | Frontend hiện tại / điều phải giữ khi port |
| --- | --- | --- |
| Giấy nguồn trái, gương biến thể phải | CSS perspective1400px, Y+8°/−8°, bạc ấm, veil kem64%, nội dung DOM | Port hình thức; giữ semantic text/math, key và source identity thật |
| Chọn câu/mã, đọc lời giải | 5 câu fixture, mã101..104; lời giải biến thể là các dòng text | Dữ liệu động, code thật, Markdown/KaTeX và fallback parser; nguồn cũng có lời giải và phải tiếp tục truy cập được |
| Duyệt | Đổi local state sang approved ngay; approvedRevision tự tạo | POST accept theo candidate_id, Idempotency-Key; refetch snapshot xác nhận đúng candidate rồi mới tăng tiến độ/auto-next |
| Tạo lại | Đổi sang fixture thay thế sau timer900ms; tăng revision local | Reject theo API, reasons tùy chọn, xác nhận/hủy, timeout/replay và giữ key+reasons đúng lần thử; không sao chép timer |
| Khôi phục đề gốc | Chưa có | Revert đúng cặp với confirm và điều kiện confirmation_id/job_snapshot_id hiện có; candidate mới cần duyệt lại |
| Kiểm tra đáp án chi tiết | Chưa có dialog tương ứng product | Giữ dialog, Escape/Tab/trả focus, lời giải/key và khả năng xem khi read-only |
| Fallback/cảnh báo/provenance | Chỉ pending/approved/regenerating/error | Phải hiện fallback giữ nguồn, validation warning, original_clone, reverted, unknown origin; warning không tự cấm Accept |
| Ô chưa có candidate, partial | Chưa có; state luôn tạo đủ các cặp fixture | Phân biệt đang tải/chưa có snapshot với slot thiếu thật; giữ nguồn đọc được, retry cấp phiên, không tính missing là approved |
| Recovery và lỗi đồng bộ | Chưa có API/network state | POST recover, đọc lại trạng thái, chặn ghi/Preview khi chưa đối soát; lỗi mutation vẫn refetch, không rollback mù |
| Read-only, khóa, post-shuffle | Chưa có | read_only, failed, approved/exported, 423, các nhánh409; giữ đường Preview/Export hợp lệ, không hiện nhầm CTA |
| Shuffle-only | Chưa có | Review chỉ đọc; original_clone trong AI mode được Accept/Revert nhưng không Reject; giữ Thử xác nhận lại của EXT-02 |
| Reload/đổi phiên/đổi tài khoản | State demo reset | Khôi phục vị trí câu/mã hợp lệ từ sessionStorage; snapshot server là nguồn tiến độ; giữ stale-response guards và auth lifecycle |
| Điều kiện Rà bộ đề | Duyệt đủ entries local và không error/regenerating | Cần progress.ready=true, session reviewed, không busy/recovery/read_only/sync-required/retry; count100% không đủ |
| Điều hướng và nội dung dài | Thanh câu một hàng, reader cuộn riêng | Giữ vị trí đang xem khi chọn mã; 40+ câu, nội dung dài, công thức, code/title dài; focus thật theo phím, không chỉ đổi selected |

Không có editor chỉnh nội dung câu trực tiếp ở cả hai implementation S06 đang đối chiếu. Không đưa editor thành yêu cầu “khôi phục chức năng” trong đợt port.

## 3. Hai khác biệt nghiệp vụ cần tách khỏi visual

### 3.1. Thứ tự duyệt

Walkthrough `findNextPendingPair` duyệt các mã của cùng câu trước rồi chuyển câu. Product `findNextUnreviewed` ưu tiên câu trong mã hiện tại, vòng trong mã rồi sang mã khác và bỏ slot thiếu; tests hiện hành khóa hành vi này.

**Đề xuất cho đợt port:** giữ thứ tự product. Chọn mã vẫn giữ câu nguồn; Accept chỉ auto-next khi request thành công, snapshot xác nhận đúng candidate và navigation epoch chưa đổi. Khi hết cặp có thể duyệt, focus `Rà bộ đề` chỉ nếu server ready; nếu còn missing thì chỉ recovery, không tự sang S07. Muốn đổi sang câu-trước/mã-sau phải chốt I-UI2-ORDER và sửa selector/tests trong một phạm vi riêng; nghiệm thu pose không tự cấp quyền đổi nghiệp vụ.

### 3.2. Vào S06 khi mới có 2–3 câu

Walkthrough S05 dùng readiness mock và timer/kịch bản để chuyển. `GenerationProgressView` product có nút duyệt sớm từ completedCount>=1, nhưng snapshot contract hiện ghi `generating → 409`, `partial_generated → read_only`. Vì vậy, có câu sinh xong không chứng minh Review đã đọc/ghi được.

**Đề xuất:** S06 mới vẫn mở từ nút/route thật hiện hành; không copy auto-navigation, ngưỡng2–3 hoặc thông điệp giả làm sự kiện backend. Deep-link chưa đủ điều kiện có thông báo và lối về Stage2. Việc vừa sinh vừa duyệt thuộc input API/streaming riêng: cần owner giao snapshot đọc được trong generating, quyền mutation, cập nhật candidate mới, retry/finalization và readiness. Chưa đủ input thì chỉ port S06, không nhận toàn bộ S05→S06 streaming đã tích hợp.

## 4. Kiến trúc đề xuất

1. Giữ `Stage3ReviewPage` là controller: load/recover/reconcile, mutation, pending/action keys, selection, navigation/read epoch, guards và route. Không tách toàn bộ controller thành hook mới chỉ để đổi hình thức.
2. Thêm helper trình bày thuần `stage3ReviewPresentation.js`: ánh xạ snapshot đã adapt sang danh sách câu/mã, trạng thái cặp, cảnh báo và quyền hiện nút. Đây không phải store thứ hai hoặc business validator. Giữ candidate_id/source_question_id/code thật; không tạo revision giả hoặc thay ID bằng qNo.
3. Dùng `Stage3Comparison` phối hợp hai component trình bày mới `Stage3PaperCard` và `Stage3VariantMirrorCard`. Giữ `ReviewQuestionContent`/`ReviewSolution` dùng chung với inspection; tiếp tục `MathRenderer`, không parse chuỗi thành lead/formula/solutionLines như fixture.
4. `Stage3ReviewHeader` và `Stage3QuestionIndexBar` dựng theo bản mới. Header/backlink/stepper nằm ngang ngoài transform; nội dung và controls trên card cùng nghiêng đúng thiết kế. Main chỉ một landmark.
5. Giữ route S06 ở protected branch hiện hành của `App.jsx`. Không chuyển vào `PublicEntryShell`: shell đó đang quản lý lifecycle artwork S00–S04; S06 không cần preload/video của các màn này. S06 tự có nền/tokens scoped trong `stage3Review.css`, tái dùng BrandLogo và font đã ở document head.
6. Không thêm Framer Motion: frontend chưa có dependency này. Dùng CSS hoặc WAAPI có sẵn cho opacity/translate140ms của nội dung, một subtree hiện hành. Pose3D tĩnh là CSS; không vẽ text lên canvas, không clone MathML, không animate width/height hoặc chạy video phía sau S06.
7. Đợt đầu không phát full arrival520ms của demo qua route: cần port S05 riêng nếu muốn nối choreography xuyên màn. Direct/F5/Back và reduced-motion ổn định ngay; đổi câu/mã chỉ animate nội dung nhẹ, controls dùng được sớm.

## 5. Ma trận file frontend dự kiến

Tất cả path dưới đây tính từ repo root. “Mới” là file sẽ tạo khi được giao code, chưa tồn tại từ plan.

| File | Loại | Thay đổi cụ thể |
| --- | --- | --- |
| `frontend/src/features/stage3-review/Stage3ReviewPage.jsx` | Sửa | Ghép header/index/comparison mới, truyền snapshot/callback thật; bố trí actions và notices; giữ controller/guards, đường quay Stage2/Library/Preview/Export |
| `frontend/src/features/stage3-review/stage3ReviewPresentation.js` | Mới | Selector thuần cho các view state, labels/code thật, trạng thái theo cặp và tổng hợp icon câu qua các mã; không mutation/state local cạnh tranh |
| `frontend/src/features/stage3-review/Stage3ReviewHeader.jsx` | Mới | Nút Thư viện đề nâu, stepper03, tiêu đề phiên accessible và trạng thái khi cần; dùng BrandLogo hiện có |
| `frontend/src/features/stage3-review/Stage3QuestionIndexBar.jsx` | Mới | Thanh câu một hàng, previous/next, selected/approved/warning/missing/busy; keyboard/focus/scrollIntoView và disabled đúng retry |
| `frontend/src/features/stage3-review/Stage3Comparison.jsx` | Sửa | Bố cục scene3D và nối hai card; giữ hai export renderer để caller dialog không gãy; bỏ U+00B7 trong UI do file này tạo |
| `frontend/src/features/stage3-review/Stage3PaperCard.jsx` | Mới | Giấy nguồn chỉ đọc, reader cuộn riêng, key/source thật; nguồn thiếu vẫn có trạng thái rõ. Giữ khả năng đọc lời giải nguồn, có thể gấp/mở trong reader thay vì loại bỏ |
| `frontend/src/features/stage3-review/Stage3VariantMirrorCard.jsx` | Mới | Gương bạc ấm5lớp/veil64%, tabs code thật; renderer/cảnh báo trong reader; footer Accept/Tạo lại/Khôi phục theo capability; không tự gọi API |
| `frontend/src/features/stage3-review/Stage3InspectionDialog.jsx` | Sửa | Giữ inspection/reasons/confirm/revert; mở từ actions card mới; copy không U+00B7, focus/return và style Paper Atelier không phụ thuộc ancestor transform |
| `frontend/src/features/stage3-review/Stage3ReviewNotifications.jsx` | Sửa | Giữ giới hạn2toast/dedupe/dismiss; lỗi sync/recovery và CTA quan trọng vẫn có notice bền trên trang, không chỉ biến mất sau5s |
| `frontend/src/features/stage3-review/stage3Review.css` | Sửa | Nền/fonts/tokens scoped, pose/card/veil/scroll/keyboard/disabled, notices/dialog; co chiều cao desktop và zoom; tránh ảnh hưởng S07/S08 |
| `frontend/src/features/stage3-review/ShuffleOnlyConfirmRetry.jsx` | Sửa giới hạn | Chỉnh markup/class/layout cho notice mới; giữ request, visit guard, mode fallback và điều hướng sau server xác nhận |
| `frontend/src/features/stage3-review/stage3ReviewPresentation.test.js` | Mới | Selector theo candidate hiện hành, missing/warnings/read_only/clone/reviewed/ready; không test bằng cách chép implementation |
| `frontend/src/features/stage3-review/Stage3Review.test.js` | Sửa | Giữ regression hiện có, cập nhật selector DOM có chủ đích; thêm tích hợp card mới, keyboard/selection, async/error/ownership và đầy đủ chức năng |
| `frontend/src/features/stage3-review/ShuffleOnlyConfirmRetry.test.js` | Sửa | Chứng minh notice/CTA vẫn tới Preview đúng phiên; bảo toàn A→B→A, retry lỗi và double-submit |
| `frontend/tests/browser/review/index.html` | Mới | Fixture head/font đúng product; body/root đúng để kiểm dialog và nền |
| `frontend/tests/browser/review/main.jsx` | Mới | Dựng route/component product với API adapter mock; scenario mặc định/long/40+câu/missing/recovery/locked/shuffle; không import mock vào product |
| `frontend/tests/browser/review/server.mjs` | Mới | Fixture entry và route rewrite theo convention test có sẵn, endpoint/port được kiểm trước khi chạy; không đổi Vite product |
| `frontend/tests/browser/review/README.md` | Mới | Lệnh PowerShell, route/scenario, matrix/focus/zoom và phân biệt mock/API thật |
| `frontend/README.md` | Sửa | Dẫn plan, fixture và checklist review S06; tình trạng đã kiểm/chưa kiểm đúng candidate |

**Dự kiến 19 file frontend: 9 file sửa và 10 file mới.** Khi code chỉ thay đúng hunk theo task; nếu cần thêm file ngoài bảng, ghi lý do/phụ thuộc vào plan trước khi mở rộng.

Các file đọc/tái dùng, không dự kiến sửa: `App.jsx`, `sessionPaths.js`, `PublicEntryShell.jsx`, `entry.css`, `frontend/index.html`, `MathRenderer.jsx`, `mathRendererCore.js`, `services/stage3Service.js`, `services/stage2Service.js`, `hooks/useSSE.js`, `Stage2ConfigPage.jsx`, `GenerationProgressView.jsx`, `Stage3PreviewPage.jsx`, các file Export, `package.json`/lockfile và toàn bộ runtime assets. Product đã nạp font ở head; không thêm link trong JSX. Tests service/Preview hiện có vẫn phải chạy hồi quy.

## 6. Các lát triển khai và commit dự kiến

Đây là đề xuất đóng gói cho khi được giao code/commit; không phải lệnh thực hiện Git. Mỗi lát giữ app chạy được. Các file lặp chỉ nhận hunk của mục đích tương ứng.

### P0 — Chốt baseline trước code (S)

- [x] Kiểm lại nhánh/HEAD/WIP và nguồn S06 đã chốt; dùng nền checkout `feat/ui-walkthrough_v2@b44e207`, giữ nguyên WIP S05/video chưa chạm.
- [x] Ghi rõ giữ product review order và chưa mở early streaming.
- [x] Chạy targeted baseline (97/97 PASS) trước khi port, giữ service contract hiện hành.

File tài liệu: file plan này và mục link/status trong `UI_WALKTHROUGH_V2_INTEGRATION.md`. Phụ thuộc: không. Kiểm: diff/link/working-tree snapshot.

### C1 — `refactor(review): derive S06 presentation from current snapshots` (M)

Files: `stage3ReviewPresentation.js` mới, test mới, `Stage3ReviewPage.jsx`.

- [x] Selector dùng dữ liệu snapshot thật, code và candidate identity; không giới hạn dữ liệu vào5câu/4fixture hoặc tạo fallback candidate giả.
- [x] Controller dùng selector nhưng API/pending/reconcile/readiness và thứ tự review không đổi.
- [x] Null candidate/unknown state/read_only/warning/ORIGINAL_CLONE có kết quả rõ; tests hồi quy cũ giữ hành vi.

Phụ thuộc P0. Kiểm targeted selector + Stage3Review/service tests. Rủi ro cao đặt sớm: không nhầm qNo với candidate_id, không nhân đôi count nested/flat.

### C2 — `feat(review): add atelier header and question navigation` (M)

Files: `Stage3ReviewHeader.jsx` mới, `Stage3QuestionIndexBar.jsx` mới, `Stage3ReviewPage.jsx`, `stage3Review.css`, `Stage3Review.test.js`.

- [x] Header/backlink/stepper03 theo walkthrough; một main và h1 accessible; giữ thông tin phiên truy cập được.
- [x] Chọn câu/mã giữ cặp đúng; navigator cuộn ngang với40+câu, trạng thái không chỉ dựa màu. Icon tick cả câu chỉ khi đủ mọi mã, khác với approval cặp hiện hành.
- [x] Arrow/Home/End đưa focus thật vào lựa chọn, active tab/panel đúng ID; click không tự mở inspection. Manual navigation trong lúc Accept vẫn vô hiệu hóa late-auto-next.

Phụ thuộc C1. Kiểm targeted + keyboard trên fixture (40 câu/Home/End đã kiểm Chrome thật).

**Checkpoint A (Đạt):** targeted tests, lint/build; so route/selection/readonly và read epoch với baseline, chưa nhận full native matrix từ Node harness.

### C3 — `feat(review): render live questions on paper and mirror cards` (M + S)

Files: `Stage3PaperCard.jsx` mới, `Stage3VariantMirrorCard.jsx` mới, `Stage3Comparison.jsx`, `stage3Review.css`, `Stage3Review.test.js`.

Chia thực hiện card nguồn rồi card biến thể trong cùng mốc, kiểm từng bước; nếu diff vượt khả năng review thì tách thành hai commit cùng mục đích hiển thị.

- [x] Pose/tone/5lớp/veil và font bám source; nội dung, options, key, lời giải đi qua renderer hiện có. Không nhầm key là approval hoặc mất lời giải nguồn.
- [x] Hai reader cuộn riêng; không dùng fixed534px ở mọi viewport, không clip công thức/link/CTA. Transform không làm menu/modal bị cắt.
- [x] Tabs dùng version_code thật; missing không hiển thị candidate cũ. Không dùng AnimatePresence giữ hai bản câu/key trong DOM khi chuyển.

Phụ thuộc C2. Kiểm source/variant alignment, Markdown/KaTeX, long/empty và key marker bằng tests + Chrome fixture (`1366×650`, `1440×915`, `1920×1080` geometry).

### C4 — `feat(review): retain accept regenerate and revert on mirror actions` (M)

Files: `Stage3ReviewPage.jsx`, `Stage3VariantMirrorCard.jsx`, `Stage3InspectionDialog.jsx`, `stage3Review.css`, `Stage3Review.test.js`.

- [x] Accept inline dùng mutate hiện hành; chỉ auto-next sau refetch hợp lệ, không auto-S07; lỗi/snapshot mất/replacement candidate không được tự approved.
- [x] Tạo lại/Khôi phục mở confirm trong dialog; cancel không gọi API, reasons/key/retry giữ binding, clone capability đúng. Mỗi cặp busy độc lập theo guard đang có.
- [x] Đổi câu/mã/session khi chờ không bị response kéo ngược; native dialog giữ Tab/ShiftTab/Escape/busy/return focus (`Stage3InspectionDialog` giữ ngoài card transform).

Phụ thuộc C3. Kiểm toàn bộ regression mutation/identity/idempotency/timeout/auto-next; keyboard dialog thật đã kiểm trên Chrome fixture.

### C5 — `feat(review): preserve recovery and locked states in S06` (M)

Files: `Stage3ReviewPage.jsx`, `Stage3ReviewNotifications.jsx` (giữ nguyên do không cần sửa), `ShuffleOnlyConfirmRetry.jsx` (giữ nguyên), `ShuffleOnlyConfirmRetry.test.js` (giữ nguyên), `Stage3Review.test.js`, `stage3Review.css`.

- [x] Fallback/warning/origin/reverted/missing/loading/error đều thấy được, notice bền có action đọc lại/retry; không suy missing chỉ từ request chưa xong.
- [x] Partial/read_only/failed/423/409/shuffle-only giữ capability và route; retry cấp phiên vẫn về Stage2, không mở ghi chỉ vì card đang pending.
- [x] Rà bộ đề giữ gate server; all-approved+ready=false vẫn khóa, ready chỉ mở nếu các UI guard hợp lệ. Revert/regenerate luôn hiện lại trạng thái cần duyệt từ snapshot.

Phụ thuộc C4. Đã kiểm targeted Review + ShuffleOnly + presentation + service + Stage3Preview (`145/145 PASS`).

**Checkpoint B (Đạt ở phạm vi implementation & local checks):** hoàn tất functionality parity; full suite `813/813 PASS`, lint 0, build `23.41s`, Docker smoke PASS và Chrome fixture đã kiểm một phần (chưa nhận native full matrix nếu mới chạy các ca chính trên mock fixture).

### C6 — `test(review): add native S06 scenarios and desktop verification` (M)

Files mới: `frontend/tests/browser/review/{index.html,main.jsx,server.mjs,README.md}`.

- [x] Fixture dựng chính component/route product, snapshot mock minh bạch; có delayed mutation/refetch, lỗi đọc, partial/locked/shuffle-only và nội dung40+câu.
- [ ] Hướng dẫn đã mở và kiểm 3 desktop (`1366×650`, `1440×915`, `1920×1080` geometry), keyboard 40 câu, dialog focus, Accept, Partial, Approved/N1; **còn pending zoom 200% thật, reduced-motion trên browser và ảnh visual ở `1920×1080`**.
- [x] Dữ liệu demo không đi vào bundle production, không hardcode secrets/user của thành viên; script không phụ thuộc thư mục prototype ignored.

Phụ thuộc C5.

### C7 — `docs(review): record S06 integration and verification coverage` (S)

Files: `frontend/README.md`, plan S06 này, `UI_WALKTHROUGH_V2_INTEGRATION.md`, `docs/tasks/evidence/ui-v2-s06/README.md`.

- [x] Ghi candidate/base, mapping feature/viewport/browser, checks cuối (`145/145` targeted, `813/813` full, lint 0, build `23.41s`, Docker up/smoke PASS) và giới hạn còn mở trong packet.
- [x] Đồng bộ status/input và links; không mang native pass PR128 cũ sang S06 mới.
- [x] Cập nhật FE Developer trong workspace `context/HANDOFF.md` ngoài commit repo sản phẩm.

## 7. Ma trận kiểm bắt buộc

| Nhóm | Ca kiểm / điều kiện đạt |
| --- | --- |
| Baseline data | N=1/2/4, Q=0/1/5/40+, code không mặc định101, title/code dài; candidate null, source mapping khác ID, options dict/array; không dựng fixture fallback lên phiên thật |
| Math | Markdown/inline/block math, lời giải nguồn/variant, solution null/rỗng/placeholder và parser lỗi; horizontal overflow của công thức có lối đọc, không mất key |
| Accept | Pending→approved sau snapshot; double-click; request lỗi nhưng snapshot đã commit; replacement candidate; stale GET; đủcount nhưng readyfalse; readytrue nhưng busy/read_only/recovery vẫn khóa |
| Navigation | Chọn source không mở popup; đổi mã giữ source; giữ product next order, wrap/skipmissing theo baseline; không tựPreview; manual navigation/keyboard trong pendingAccept; restore vị trí sauF5 |
| Regenerate/Revert | Cancel không POST; đúng candidate/idempotency/reasons khi timeout/retry; 503 pre-reservation/replay-terminal; source fallback/original_clone/reverted; source thiếu solution; candidate mới pending |
| Recovery | Đang regenerating khi reload chỉ recovery đúng cơ chế, đọc lại thành công/lỗi, reconcile failure khóa ghi, thiếu candidate/partial retry về Stage2; toast không che notice/CTA |
| Modes/locks | AI/shuffle-only/clone slot; generated/reviewed/failed/read_only; post-shuffle409 có đúng route, generic409 không giả post-shuffle; 423 phải xác nhận detail; approved/exported khóa ghi |
| Lifecycle | A→B→A, đổi account/logout, unmount trong GET/POST/recovery, stale handlers/refetch; giữ cơ chế Auth hiện có; phát hiện lỗ hổng mới ghi finding riêng, không nới guard để test pass |
| Accessibility | Một main, heading/section label, current/selected và aria-controls, key khác approved, roving tab/focus thật, source/variant reader keyboard; modal Tab/ShiftTab/Escape/busy/return focus và link Markdown |
| Visual | 1366×650, 1440×915, 1920×1080, zoom200%; desktop2cột, navigator1hàng, footer/action đọc được, không scale trang, focus ring không clip; layout cho zoom giảm không gian đọc, không làm tính năng mobile |
| Motion | Đổi cặp140ms/reduced-motion instant; một candidate DOM, không ghost MathML/key, không reset selection vì animation; không import video S05 hoặc Framer Motion |
| Integration | Mở từ Stage2, deep-link/F5/Back, quay Library/Stage2/Preview/Export; S00–S04, S07/S08 và service tests không hồi quy; giữ font trong head |

Khi được giao code, từ `frontend/`:

```powershell
node --test src/features/stage3-review/stage3ReviewPresentation.test.js src/features/stage3-review/Stage3Review.test.js src/features/stage3-review/ShuffleOnlyConfirmRetry.test.js src/services/stage3Service.test.js src/features/stage3-preview/Stage3PreviewPage.test.js
npm.cmd run test
npm.cmd run lint
npm.cmd run build
```

Chờ build kết thúc rồi kiểm Docker theo setup repo: `./scripts/dev.ps1 up -NoWatch`, `./scripts/dev.ps1 smoke` từ repo root. Ghi HEAD và nguồn host/container đúng bản. Node harness không chứng minh native focus/inert/math geometry. Không chạy checks walkthrough khi không sửa walkthrough; nếu scope sau này có sửa source prototype, chạy test:paper-motion → build hoàn tất → verify theo quy định riêng.

**Checkpoint C (Đạt phần kiểm kỹ thuật & Docker candidate; chờ zoom 200%/live E2E/reviewer Approve):** full suite `813/813`, targeted `145/145`, lint `0`, build `23.41s`, Docker `./scripts/dev.ps1 up -NoWatch` & `smoke` cuối PASS (`http://127.0.0.1:3000`); Chrome fixture đã kiểm một phần trong packet, còn chờ kiểm zoom 200% thật, reduced-motion trên browser, live Auth/API/PDF và reviewer Approve theo CONTRIBUTING.

## 8. Input, rủi ro và bước bắt đầu

Theo dõi I-UI2-VISUAL/I-UI2-ORDER tại [bảng input plan chung](UI_WALKTHROUGH_V2_INTEGRATION.md#7-input-và-điểm-cần-chốt-nơi-tổng-hợp-của-task-ui), không tạo input trùng. S06 static source đã có; API review hiện hành đủ làm port hiển thị/functional parity. Early streaming là delta còn cần input riêng, không chặn port tĩnh.

Rủi ro chính: copy demo làm mất functionality; count thay readiness; stale candidate sau regenerate; overflow/focus do perspective; lỗi nềnđọc trênveil; stylesheet scope ảnh hưởng Preview; và lấy WIP video/S05 làm dependency ngầm. Cách xử lý nằm trong kiến trúc, checkpoints và matrix trên.

Bước đầu sau khi user giao code: P0 rồi C1–C2; không thay mock state vào controller, không copy cả AtelierStage/router của demo. Người phụ trách trong scope user giao là Trung Anh/philip-kkk; reviewer/ETA task mới chưa được chỉ định. Các mốc native/visual/Git của plan này vẫn chưa thực hiện.
