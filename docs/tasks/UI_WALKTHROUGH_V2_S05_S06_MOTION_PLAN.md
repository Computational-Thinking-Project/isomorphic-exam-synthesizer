# S05 → S06 staged arrival — implementation 04/12/2026

FE Developer, author; user giao implement plan C1–C7. Baseline
`feat/integrate-ui-walkthrough-v2-stage2@b390abc`. S06 Paper-Mirror/nghiệp vụ đã có;
đợt này thay presentation motion, không port lại mock controller.

## Contract đã triển khai

- Giữ gate S05: generated xác nhận từ server + trình diễn tối thiểu12,36s,
  tab visible, Chi tiết đã đóng. Timer/video không thay readiness.
- Fade S05 opacity220ms → REPLACE → S06 loading/recovery thật → chrome200ms.
  Sau khi header/index/footer opacity1 mới chạy scene10s.
- Scene0–5s: MP4 tốc độ1 nếu profile product verified, geometry ổn định và media
  decoded; còn lại DOM yaw/translation theo nhịp prototype, kết thúc đúng transform product.
- Trái fade5–5,36s; code sweep/mask tích lũy phải7,1–8,9s; scene hoàn tất10s.
  Runtime MP4 chỉ5s/24fps/120frame, không phát sweep bake từ clean10s.
- Content chưa reveal inert/aria-hidden theo từng thẻ. Tab/Enter/pointer/click
  settle trước thao tác; không chờ đủ10s mới thao tác được, không kéo lại focus.
- Hidden pause clock/player. Real resize sau scene bắt đầu settle; resize khi chrome
  chuẩn bị thì đo lại; duplicate resize không kết thúc scene. Cold media/play/decode
  lỗi trước first frame dùng DOM; lỗi sau khi đã trình bày thì settle endpoint.
- Direct/reload/Back, manual generated, partial/locked/error và reduced motion không
  bắt chờ scene. Intent có token/session/account/visit/run và chuyển lease một lần;
  chờ snapshot không làm mất lease, đổi scope/unmount giải phóng.

## Scope từng commit thực tế

| Mục | Commit | Paths và thay đổi |
| --- | --- | --- |
| C1 | a4a35ea | `frontend/src/assets/exam-mirror/s05-s06-transition/`:manifest +9payload; `stage3-review/arrival/reviewArrivalAssets{,.test}.js` |
| C2 | a0ee37c | `arrival/reviewArrivalTimeline{,.test}.js`, `reviewArrivalState{,.test}.js`:clock/state thuần |
| C3 | af75084 | `arrival/`:layout/playback/rotation/reveal/animation/media/hook/layer/CSS và tests lifecycle |
| C4 | cb89d4a | Stage3Comparison/PaperCard/VariantMirrorCard/CSS/Review.test:surfaces, props mặc định readable |
| C5 | 96887a5 | Stage2ConfigPage/GenerationProgressView, timing/CSS/intent/tests; Stage3Page/Header/QuestionIndexBar/CSS/Review.test; hook/layer lifecycle integration |
| C5 bổ sung | ba64b22 | First-ready render, geometry/cancellation, clip overflow ngang, decoder exceptions và regression tests |
| C6 | 9ecabcd | Generation/review fixtures + README; `tests/browser/review/arrivalObservations.js` |
| C7 | docs commit chứa file này | Plan/packet/README/index integration và bàn giao |

`stage3-review/` ở bảng tính từ `frontend/src/features/`. Header và QuestionIndexBar
thêm data attribute để nhóm chrome, không thêm wrapper làm đổi layout.
AppConfigRoute tests được chạy nguyên trạng; không sửa assertion chỉ để tạo diff.

C5 bổ sung tách riêng do native finding: thẻ xoay vượt viewport tạo scrollbar ngang,
gây resize/geometry cancellation ngay đầu scene. CSS `overflow-x:clip` giữ vertical
scroll; controller lấy signature lúc bắt đầu scene. First-ready render cũng được
derive về chrome ngay, tránh frame tĩnh/focus sớm trước layout effect.
Không gộp những sửa production này vào commit fixture.

## Media và registration

Chép nguyên byte từ prototype local runtime `ui-video-v002`, snapshot `8b99578`.
9payload tổng7.270.089bytes, source/master không copy. Manifest frontend giữ
provenance nhưng thêm `productRegistration:pending` cho cả ba variant.
Product không fetch video cho profile pending. Import URL vào bundle không phải
preload ba MP4. Chỉ một lease/variant được chuẩn bị khi profile đã verified.

Không dùng geometry/reference overlay của prototype làm product acceptance. Chỉ
đổi profile sang verified sau overlay product đạt corners≤2CSSpx và viền/veil/bóng/
nền khớp; chưa có evidence đó trong đợt này. Vì vậy DOM là production strategy
hiện hành ở cả ba desktop; không tự stretch video hoặc sửa layout product.

## Nghiệp vụ giữ nguyên

Accept/Regenerate/Revert, reasons/idempotency, refetch xác nhận candidate, inspection,
source solution, provenance/warnings, recovery/retry, partial read-only, shuffle-only,
khóa phiên, vị trí câu/mã và server gate Rà bộ đề giữ implementation hiện có.
Không copy thứ tự duyệt/mock approval/timer900ms hoặc route Summary từ walkthrough.
Chỉ bỏ workspace arrival440ms và thay exit360ms bằng opacity220ms.

Không sửa backend/API/schema/Auth/router/dependency/S07/S08 hoặc prototype local.
Không xử lý PDF inspection timeout trong scope này.

## Kiểm và bàn giao

Xem [packet kết quả](evidence/ui-v2-s05-s06-motion/README.md). Checkout test độc lập
`workspace/tmp/review-arrival-self-contained-20261204@9ecabcd` không có prototype;
chạy full frontend tests → lint → build tuần tự với dependency hiện hành.
Native Chrome fixture3020/3021 tách khỏi live Auth/API; profile MP4 vẫn pending.
Không commit raw logs. Không push/PR/merge dev từ lượt implementation này.

Pending: native zoom200% thực, reduced-motion/hidden/resize đầy đủ, video registration/
decode cold-warm/performance và live Auth/API. Không coi tests DOM hoặc build là
visual/performance/Designer acceptance. Baseline backend còn hai PDF timeout đã ghi
trong packet dev-sync; không nhận đã sửa hoặc full backend xanh.
