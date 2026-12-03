# S05 Glass Mirroring — tích hợp frontend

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
