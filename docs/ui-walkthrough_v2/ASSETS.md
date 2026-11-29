# Danh mục asset hiện hành - 29/11/2026

Phân biệt runtime, nguồn để chỉnh sửa/tái xuất, và bằng chứng review.
PREVIEW dùng artwork có sẵn và frame Flow đã mask; không dùng model Blender,
GLB/WebGL mesh, MP4 nền đục hoặc ảnh pilot AI làm runtime.

## Asset được UI import

| Màn / vai trò | Bộ đang dùng | Số file |
| --- | --- | --- |
| Logo chung | `assets/brand/logo-exam-mirror.png` | 1 PNG |
| S00 và S01 | `assets/motion/s01-s02/frames-alpha-v001/frame-0000.webp`, RGBA 1440x810 | 1 WebP |
| S01 -> S02 | `assets/motion/s01-s02/ui-alpha-v001/frame-*.webp`, RGBA 960x540 / 33 pose / 30fps / 1.100ms | 33 WebP |
| S02 đứng yên | Chính `ui-alpha-v001/frame-0210.webp` | Đã tính trong 33 |
| Fallback giấy | `assets/s00-s02/s00-paper-spiral.png`, `s02-pleated-accordion-fan.png` | 2 PNG |
| S03, S04 tái dùng | `assets/s03/s03-prism-and-ribbon.png`, `brass-paperclip-3d.svg` | 1 PNG + 1 SVG |
| S04 | `assets/s04/s04-brass-101-cluster.png`, `s04-fanning-exam-ribbons.png` | 2 PNG |
| S05 và Summary | `assets/s05/s05-brass-roller-loupe.png`, `s05-bottom-action-ribbon.png`, `dial-3d-{starter,streaming,complete,partial}.png` | 6 PNG |

Tổng **47 file ảnh/SVG runtime**: 34 WebP, 12 PNG, 1 SVG. Hai PNG giấy gốc vẫn
được `FlowPaperLayer` dùng khi ảnh endpoint lỗi, nên không phải asset chết.
Frame0000 ở bản960 và1440 phục vụ hai kích thước khác nhau, không xóa như bản trùng.
`src/stage/paperAssets.js` ánh xạ đúng33frame; `FlowPaperLayer.jsx` phát canvas.
47binary cộng manifest runtime là48asset trong verify; full-resolution manifest
còn được kiểm riêng để xác thực provenance. Asset được nhúng trong PREVIEW;
Google Fonts vẫn cần mạng hoặc cache.

## Nguồn và công cụ đang giữ

| Nguồn | Vai trò |
| --- | --- |
| `assets/motion/s01-s02/frames-v001/` | 300 frame gốc, giữ nguyên byte làm đầu vào |
| `assets/motion/s01-s02/frames-clean-v002/` | 300 frame đã xử lý hiện hành để tái chọn/tái xuất |
| `assets/motion/s01-s02/frames-alpha-v001/` | 33 matte nguồn1440x810 + manifest; frame0000 còn dùng trực tiếp |
| `reviews/paper-alpha-20261129/masks/`, guide JSON | 33 mask, guide thực áp dụng và provenance của matte hiện hành |
| `reviews/paper-video-watermark-20261128/calibration/` | Calibration/templates/license còn cần cho pipeline v002 |
| `reviews/paper-video-watermark-20261129/alpha-fitted.png`, `retouch-support.png` | Mask hẹp dùng xử lý watermark, không phải artwork UI |

Các frame trùng nội dung trong một chuỗi vẫn giữ tên/index để bảo toàn timeline.
Không xóa các nguồn này chỉ vì runtime không import trực tiếp.

Pipeline đang giữ: `refine-paper-alpha-v002.mjs`, `retouch-paper-watermark-v002.mjs`,
`polish-paper-islands-v002.mjs`, `verify-paper-watermark-v002.mjs`,
`mask-paper-frames.py` + `paper_matte_guides.py`, `review-paper-matte.py`,
`prepare-paper-alpha-ui.mjs`, `check-paper-alpha-runtime.py` trong `scripts/`.
Đọc guard/output và manifest trước khi tái tạo; nhiều script từ chối ghi đè.

## Đã loại bỏ

279 file/121.994.403 byte: runtime MP4/poster nền đục ui-v003, runtime8giây ui-v002
trong review, study mesh giấy cũ và generator/link, các script xử lý v001 đã hết
sử dụng, rejected pilots/debug/samples, ảnh trước polish/refine và bản alpha-final
trùng byte với alpha-sheet. Không thay thế bằng bản sao media ở folder khác.

Metadata ui-v003 giữ nguyên byte tại
`reviews/asset-prune-20261129/retired-ui-v003-manifest.json` để bảo toàn mapping
0000..0210/provenance và nhận diện hash poster cũ; generator matte/verifier đọc
metadata này, không cần file MP4/WebP cũ. Chuỗi `ui-v003/manifest.json` trong
manifest alpha cũ là căn cứ lịch sử, được chuyển tới vị trí metadata lưu trữ này.
Không sửa manifest alpha hiện hành làm lệch sourceManifestSha256.

Giữ review cuối, source audit và giấy phép; các mô tả/JSON cũ ghi nhận lịch sử,
không chứng minh asset đã xóa còn tồn tại hoặc UI đang dùng phiên bản đó.
Danh sách từng file đã bỏ và hash681asset được giữ:
[manifest dọn dẹp](reviews/asset-prune-20261129/manifest.json).
