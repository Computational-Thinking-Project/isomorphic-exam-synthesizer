# S05 → S06 product motion — local evidence 04/12/2026

Author implementation trên integration, baseline `b390abc`. Candidate runtime
`9ecabcd` gồm C1–C6 và fix lifecycle riêng `ba64b22`; xem
[plan/map commit](../../UI_WALKTHROUGH_V2_S05_S06_MOTION_PLAN.md).
Chưa push/PR/Designer hoặc user nghiệm thu product.

## Automated checks

- Asset payload9file/7.270.089bytes hash khớp. Profile product cả3pending.
- C1 asset test PASS; C2 state/visible-clock4tests PASS.
- C3 arrival15tests/lint/build PASS; C4 S06 regression77tests PASS.
- C5 targeted167tests PASS. Sau native fix và cleanup decoder:98arrival/S06tests PASS,
  eslint scoped PASS. Không nới assertion hoặc đổi readiness để pass.
- Candidate `9ecabcd` tại checkout sạch không có prototype: full suite theo command
  CI `npm.cmd test -- --test-concurrency=1` đạt838/838,0fail/skip (146,77s).
  Lint PASS; build PASS16,61s với warning chunk size hiện hành. Command chạy tuần tự.
- Lần chạy default parallel đầu:837pass/1fail ở test S03 preload StrictMode
  `AppConfigRoute.test.js:549` (chờ20ms, chưa thấy video.src). Chạy riêng file đó
  đạt19/19; full serial CI đạt838/838. Giữ nguyên test/assertion và code S03; ghi
  lại tính nhạy timing, chưa kết luận nguyên nhân phần cứng hoặc sửa test trong đợt này.

## Native Chrome đã quan sát

Fixture chạy component/controller product với adapter mock, không Auth/API/AI/DB thật.
Browser Chrome extension3, product URL3020(review)/3021(generation). Server phải chạy
ngoài sandbox vì socket sandbox không truy cập được từ Chrome; không bypass file://
policy, không dùng CDP/alternate browser surface để mở prototype bị chặn.

| Ca | Quan sát |
| --- | --- |
| S05 generating → generated → S06, viewport thường1482×734 | Đi đúng route stage3, strategyDOM; sceneTime7986 đã quan sát, hoàn tất đọc được; không consoleerror |
| 1440×915,N2 | Chromeopacity1 trước scene; empty shells xoay; trái rõ trước phải; scene hoàn tất10000/reasonended |
| 1366×650,N4 | Complete10000/ended; 1main; body scrollWidth1366 bằng viewport, footer/actions không bị cắt ở ảnh đã xem |
| 1920×1080,N1,40câu/nội dung dài | Complete10000/ended; 1main; reader trái548/scroll1472, phải441/scroll1561, giữ cuộn độc lập |
| 1440×915,N3,warning,Tab giữa scene | Settle reasoninteraction, focus Câu tiếp theo, count vẫn0/15; cảnh báo và thao tác còn nguyên |
| Inspection sau settle | `dialog:modal` true, Escape đóng, focus trả nút Kiểm tra đáp án |
| Reload route S06 | Complete tĩnh, không replay arrival |

Native screenshots và DOM observation được xem trực tiếp. Fixture recorder ghi
computed style/inert/pose tại các mốc thực trong `script[data-arrival-observations]`;
không monkey-patch clock, media hoặc controller. Chrome/frame sampling có lúc
nhảy qua threshold giữa hai frame; timing model không phải FPS đo thật.
Quan sát không thay kiểm accessibility toàn diện hoặc nghiệm thu vật liệu MP4.

## Finding và sửa lại

1. First-ready render trước đây còn statecomplete từ lúc loading:derive ngay phasechrome
   để không flash nội dung/focus trước reveal200ms. Có React regression test.
2. Native1440 scene kết thúc ở1–2ms/reasongeometry-changed:rotation gây overflow ngang
   làm viewport đổi. Clip ngang tại workspace, giữ cuộn dọc, đo lại trước scene;
   sau sửa cả3desktop hoàn tất10000/ended. Duplicate resize/pre-chrome resize có test riêng.
3. Chờ snapshot phải giữ lease; đổi session phải giải phóng lease cũ. Targeted route
   tests tái hiện và kiểm scope. Decoder sync exception cũng fail-open/dispose.

## Phần chưa được xác minh

- Không profile MP4 nào product verified; chưa live overlay video→DOM, cold/warm
  playback/decode, FPS hoặc memory. DOM fallback là lựa chọn production hiện tại.
- Zoom200% thật chưa xác minh: shortcut browser không tạo thay đổi DPR/viewport đo
  được; không lấy viewport override làm bằng chứng zoom. Override đã reset khi kết thúc.
- Reduced-motion, hidden/resume và resize lifecycle có unit tests; native matrix
  đầy đủ các nhánh này, Tab/Shift+Tab toàn vòng và mọi scroll/focus case còn pending.
- Live Auth/API, lỗi mạng thật và nghiệm thu Designer/user product chưa chạy.
- Backend không đổi; hai PDF_INSPECTION_TIMEOUT baseline của dev-sync còn nguyên.

## Reproduce và files

Từ frontend: chạy `node tests/browser/generation/server.mjs`, mở3021 `?screen=s05`
để kiểm gate và toàn flow. Review độc lập: `node tests/browser/review/server.mjs`,
mở3020 `?arrival=1`, bấm Chạy arrival S06. N1–4, scenario long/warning/partial,
delay=slow được mô tả trong README fixtures. Direct URL intentionally static.

Runtime/source/tests nằm trọn trong frontend. Prototype vẫn local ignored, không
track lại; hash toàn1.617file so backup đã verified vẫn0diff sau implementation.
Backend/package/lockfile so b390abc không diff. Raw logs ở
workspace/tmp/review-arrival-*.log; không commit logs lớn.
