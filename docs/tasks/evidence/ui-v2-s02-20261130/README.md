# S02 Library và motion S01→S02 — evidence 30/11/2026

Candidate được kiểm trên `feat/integrate-ui-walkthrough-v2-stage1`, base/HEAD tại lượt code **`e1f2534`**. Source đã đóng gói thành các commit local ở mục cuối; chưa push. [Plan và kết quả](../../UI_WALKTHROUGH_V2_S02_PLAN.md). Node/Vite dùng dependencies sẵn có, không thay package/lockfile. Không sửa backend hoặc source/PREVIEW prototype.

## Kết quả cuối

| Kiểm | Kết quả / log |
| --- | --- |
| Baseline trước sửa |96 tests pass: [baseline.txt](baseline.txt) |
| Full frontend trên source cuối |**687 pass**,0fail/skip/cancel/todo,2suites,106.272ms: [product-tests-verified.txt](product-tests-verified.txt) |
| Lint |0error/0warning: [product-lint-verified.txt](product-lint-verified.txt) |
| Production build |**1996modules**,16,46s: [product-build-verified.txt](product-build-verified.txt). Chunk-size warning còn giữ |
| Runtime assets sau build |**35binary /9.112.856byte** khớp manifest/source/output: [asset-output.json](asset-output.json), [asset-verification.txt](asset-verification.txt) |
| Lazy loading/build boundary |33motion URL nằm trong `paperAssets-HmHHQH9K.js`, không có trong initial JS. Fixture token/account/title không nằm trong hai JS chunks đã kiểm |
| Fingerprints |[source-sha256.json](source-sha256.json) ghi source/test/fixture và output JS/CSS của candidate cuối; không bao gồm secrets hoặc dữ liệu tài khoản thật |

Build output: initial JS `index-BEVXTwnU.js`1.176,04kB/gzip344,00kB; CSS `index-B7kpjABs.css`105,04kB; lazy URL module1,34kB/gzip0,55kB. Build xong mới đối chiếu35asset và graph. Các asset entry S00/S01 tiếp tục dùng byte trước đó; không copy93pose hoặc300source frames vào packet sản phẩm mới.

Commands tại `frontend/`: `npm.cmd test -- --test-concurrency=1`, `npm.cmd run lint`, `npm.cmd run build`. Các log increment/recheck còn trong packet là lịch sử trước bản cuối. Full run đầu `product-tests.txt`686pass/1fail vì test Statistics còn tìm link trên header cũ; đã cập nhật test mở menu trước. `product-tests-final.txt`687pass là trước chỉnh pure peek; `product-tests-verified.txt` là kết quả sau chỉnh cuối. Không suy pass từ phép cộng nhiều lượt.

Các lỗi ở log trung gian đã xử lý: test Help chưa mở drawer; harness cũ thiếu body/document query; test OAuth chưa cập nhật SDK session khi phát SIGNED_IN. Đã giữ log và sửa đúng fixture/guard cần thiết; không bỏ Auth gate, sửa dependency hoặc bỏ test để lấy pass. Peek ticket cuối chỉ đọc storage trong render, consume/clear nằm ở effect/handler; [ticket-purity-check.txt](ticket-purity-check.txt)19pass trước full run cuối.

## Native Chrome: sản phẩm thật và fixture

**Sản phẩm thật** tại `http://127.0.0.1:3014/dashboard`: browser có phiên đã lưu; đã quan sát profile gate rồi Library với account/dữ liệu hiện có,8phiên ở Tất cả và1phiên ở Đã chốt sau server filter. Không đọc token qua tool. Đã kiểm layout mặc định,1366×650/1440×915, mở menu, mở rồi hủy form tạo, Escape trả focus về menu trigger. Không gửi create/clone mutation mới. Tab cuối `787237610` giữ làm preview, một main, poster naturalWidth1440, direct motion tĩnh và console error rỗng ở lần kiểm cuối.

**Fixture frontend riêng** tại port3016 dùng cùng App/Router/store/controller/view/motion với SDK và axios adapter thay thế. [Cách chạy/giới hạn](../../../../frontend/tests/browser/library/README.md). Đã dừng server fixture và đóng tab test sau kiểm; không host prototype hoặc dùng workaround cho file URL block.

- Pointer Google fixture làm full-document same-origin navigation; sau profile verified, quan sát DOM `data-flow-phase=playing`, canvas opacity1 và nút tạo enabled. Mở được form tạo trong lúc clip phát, sau đó hủy; không submit. Sau deadline thấy canonical poster, canvas được gỡ và console error rỗng. Đây là native product playback với transport giả, không phải live OAuth/DB evidence hoặc FPS đo thật.
- Keyboard Enter tới Google fixture: Library tĩnh,0canvas, focus heading. F5 Dashboard: tĩnh,0canvas. Search miss vẫn có pagination; chuyển trang2/2 reset search và hiện5phiên còn lại. Empty và503 list có heading/copy/retry đúng, không biến lỗi thành empty.
- Layout ba viewport dưới đây đã đo; screenshots desktop/endpoint/form đã xem trong tool, chưa xuất thành file ảnh. Handoff silhouette chưa được nhận morph khớp pixel. Ảnh chụp nhanh trong clip ngắn có thể giữ khung Login trước đó; bằng chứng đang phát là DOM/canvas và tương tác thực, chưa phải review visual đầy đủ mọi pose.

| Viewport | Poster image box (left/top/width/height, px) | Pager bottom | Main / overflow ngang |
| --- | --- | --- | --- |
|1366×650|−65,79 /284,39 /1437,34 /349,35|630,90|1 /không |
|1440×915|−67,28 /525,33 /1509,08 /366,79|887,75|1 /không |
|1920×1080|172,71 /689,20 /1509,08 /366,79|1048,00|1 /không |

Poster có vùng alpha/transparent khác image box; không coi box rộng1509px là giấy thật tràn qua list. Geometry đăng ký mép/chân theo source, phần artwork hiển thị chừa khoảng trước cột phải. Login regression cuối ở viewport mặc định: full-res image1440 loaded, box top322,57/height387,03, visible, đáy≈709,60 trong host734px; geometry full-bottom không đổi.

**Containment khi vùng desktop hẹp:** viewport683×325 giả lập không gian CSS thường gặp khi zoom lớn; toolbar rộng325px, nội dung402px cuộn ngang cục bộ. Tab tới Đã xuất tự cuộn76,8px, control right619,21px vẫn truy cập được. Giữ hai cột, không tạo mobile layout. Native Ctrl+Plus không cho thay đổi DPR/kích thước đã xác nhận trong tool, nên **chưa nhận Chrome zoom200% thực đã pass**; phép thử viewport hẹp chỉ là containment bổ sung. Viewport override đã reset.

## Coverage và phần chưa nghiệm thu

- Playback16tests port thành suite frontend tracked: ordered33pose/1100ms, skip theo clock, late decode/deadline, sparse/fail/canvas, hidden/tab-throttle, cancel, repeat-start,3decode workers và clear alpha. Geometry tests mới kiểm registration/visible host sau banner/resize/invalid recovery. AppEntry/intent tests kiểm pointer/profile_pending/StrictMode/storage lỗi/expiry/keyboard/account binding/OAuth error. Node clocks/DOM/Image/SDK vẫn là fixture.
- Motion33ảnh8.351.014byte, decoded estimate68.428.800byte/~65,3MiB;3workers là concurrency, có thể giữ đủ33ảnh. Warmup tối đa15s khi hồ sơ pending; clip kết thúc release pack, poster chậm chỉ giữ canvas đã vẽ tối đa3s từ epoch. Chưa đo peak memory, frame cadence/FPS hoặc decode profile native.
- Live Google return/cancel/error/expiry, account A→B→A, native reduced-motion/hidden/rapid interruption/load-fail/full focus matrix, Chrome zoom200%, Docker3000 rebuild/acceptance và Designer/user visual approval còn pending. Không gọi full S00–S08 đã tích hợp. S02→S03 và Bank/reuse/PDF chưa port.
- Giữ finding **S01-EDGE-01** về crop nguồn; không thay artwork để che kết quả. Chưa nhận mọi pose/handoff đã visual pass từ tests/build hoặc DOM phase.

Product helper/tests/assets/build độc lập với prototype scripts/reviews/plans ignored. Những thư mục local đó, log tạm trước và Designer S06 giữ nguyên. Không có GitHub Approve/CI mới từ các kiểm local này; trạng thái Git sau đóng gói ở mục dưới.

## Đóng gói commit theo lệnh user

User giao lượt commit sau implementation, ngày30/11/2026. Đã lưu `fba0260` cho runtime assets/playback, `a992604` cho S02/shared shell/verified Login arrival và `a3d6da9` cho fixture native riêng. Tài liệu/plan/evidence được đóng gói ở commit docs tiếp theo. Chưa push/merge hoặc tạo PR.

Trước đóng gói đã đối chiếu45fingerprint và35asset/output hash với candidate đạt687tests/lint/build. Lượt này không chạy lại các checks đó. Hygiene chỉ bỏ một dòng trống cuối `paperPlayback.js` và `paperPlayback.test.js`, cùng whitespace cuối dòng/EOF của6log; đã so sánh để xác nhận phần code và nội dung kết quả không đổi. `source-sha256.json` giữ `sha256` gốc khi kiểm và thêm `packagedSha256`/ghi chú cho đúng2file EOF được chuẩn hóa. Binary, timing, manifest runtime và output build giữ nguyên.

Stage bằng allowlist cụ thể; không `git add .`/`-A`, không force-add prototype ignored hoặc build output. Log tạm `docs/tasks/evidence/s01-focused-latest.txt` vẫn giữ local ngoài các commit. Các ghi nhận working tree/chưa commit của lượt code là checkpoint lịch sử, không phải trạng thái sau đóng gói.
