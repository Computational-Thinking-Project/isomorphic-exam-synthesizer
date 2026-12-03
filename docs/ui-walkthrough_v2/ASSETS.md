# Danh mục asset hiện hành - 02/12/2026

Phân biệt runtime, nguồn để chỉnh sửa/tái xuất, và bằng chứng review.
PREVIEW dùng artwork có sẵn, frame Flow alpha và clean plate S03->S04.
Không dùng model Blender, GLB/WebGL mesh hoặc ảnh pilot AI làm runtime.
S03->S04 dùng riêng MP4v002 encode từ frame polish, dưới DOM; không import clip gốc hoặc video-clean cũ.

## Asset được UI import

| Màn / vai trò | Bộ đang dùng | Số file |
| --- | --- | --- |
| Logo chung | `assets/brand/logo-exam-mirror.png` | 1 PNG |
| S00 và S01 | `assets/motion/s01-s02/frames-alpha-v001/frame-0000.webp`, RGBA 1440x810 | 1 WebP |
| S01 -> S02 | `assets/motion/s01-s02/ui-alpha-v001/frame-*.webp`, RGBA 960x540 / 33 pose / 30fps / 1.100ms | 33 WebP |
| S02 đứng yên | `assets/motion/s02-s03/ui-alpha-v004/frame-0000.webp` | Đã tính trong93 bên dưới |
| S02 -> S03 | `assets/motion/s02-s03/ui-alpha-v004/frame-*.webp`, RGBA1440x350 /93pose /4600ms động, deadline7000ms | 93 WebP |
| S03 đứng yên | Poster đầu `s03-s04/ui-v001/pose-0000.webp`; alpha S02->S03 endpoint0299 dùng trước khi poster sẵn sàng/fallback | Tính trong2poster bên dưới; fallback tính trong93 |
| Fallback giấy | `assets/s00-s02/s00-paper-spiral.png`, `s02-pleated-accordion-fan.png` | 2 PNG |
| S03 kẹp tệp | `assets/s03/brass-paperclip-3d.svg` | 1 SVG |
| S03/S04 posters | `s03-s04/ui-v001/pose-0000.webp` và `pose-0224.webp`, RGB1440×810; cuối dùng chung Default/Max/Confirm | 2 WebP |
| S03->S04 motion | `s03-s04/ui-video-v002/motion.mp4`, H2641440×810/30fps/225frame/7,5s,3.135.298bytes, khôngaudio | 1 MP4 |
| S04 fallback | `assets/s04/s04-incoming-algebra-paper.png`, `s04-roller-fanning-paper.png` | 2 PNG RGBA gốc Figma |
| S05 Glass Mirroring | `assets/motion/s05-s06/ui-video-v001/`: `motion.mp4`, `poster-start.webp`, `poster-still.webp`, `manifest.json` | 1 MP4 + 2 WebP + 1 manifest |
| S06 Paper-Mirror | 100% CSS + DOM semantic (`s06.css`, 5 lớp bạc ấm & veil kem) | 0 asset raster mới |

Tổng **139 binary nhúng**: 131 WebP, 5 PNG, 1 SVG, 2 MP4 (cộng các manifest JSON). Hai PNG giấy gốc vẫn giữ trong
nhánh fallback cũ của FlowPaperLayer; không còn là canonical endpoint S02.
Frame0000 ở bản960 và1440 phục vụ hai kích thước khác nhau, không xóa như bản trùng.
`src/stage/paperAssets.js` ánh xạ đúng33frame; `FlowPaperLayer.jsx` phát canvas.
Sau dọn nguồn7cca811, ui-v001 chỉ còn2poster và manifest225slot/180payload provenance;
các payload trung gian không còn trong repo và không được nhúng. Verifier kiểm riêng
hash/timing của manifest,2poster và MP4. Runtime tự chứa trong PREVIEW;
Google Fonts vẫn cần mạng hoặc cache.

### S05 loop hiện hành - 02/12/2026

Video H2641280×720/24fps/190frame/7,916667s, không audio,2.084.357bytes;
hai WebP lossless1280×720 từ frame0/96 có tổng321.918bytes. Nền chuẩn hóa về
canvas#F7F3E8, bảo vệ gương/giấy/mực và giữ tương phản bóng; không thay camera,
pose hoặc timing. Rìa giấy mờ được hiệu chỉnh background spill liên tục, không
cắt bằng mask nhị phân. Runtime feather biên10–12CSSpx, không alpha trong MP4.
Source/master clean và poster RGBA cũ `assets/s05/` vẫn giữ nguyên làm nguồn;
không nhúng các nguồn đó hoặc190frame vào PREVIEW. SHA và phương pháp xem
[manifest](assets/motion/s05-s06/ui-video-v001/manifest.json),
[media index](assets/motion/s05-s06/README.md),
[kiểm chứng/giới hạn](reviews/s05-loop-background-layout-20261202/README.md).

Refine S01 full-bottom30/11 không thay byte asset: cùng frame0000, alpha logical
y2..540 được fit giữa copy+32px và host bottom−24px. Artwork giảm scale khi
desktop thấp; đáy khối gấp và bóng không bị viewport cắt. Dải giấy có crop sẵn
ở cạnh file vẫn giữ, không tái tạo phần ngoài ảnh. Xem
[packet S01](../tasks/evidence/ui-v2-s01-bottom-20261130/README.md).

### S04 mới - 01/12/2026

**Motion integration:** nền/artwork canonical của S04 nay là clean endpoint
`s03-s04/ui-v001/pose-0224.webp`, chung camera canvas với frame cuối khi phát.
Hai PNG gốc bên dưới giữ nguyên byte và placement để fallback; form/header/modal
không chuyển thành ảnh. Đây là lựa chọn runtime để giải quyết endpoint không khớp
hai slot FILL riêng, không phải Figma đã đổi hoặc user nghiệm thu layout artwork mới.
[Bằng chứng/giới hạn](reviews/s03-s04-runtime-20261201/README.md).

### Bộ S03 -> S04

`ui-video-v002` đã cắt trực tiếp còn225frame đầu, H264CRF16/30fps/start0/7,5s/video-only.
Frame225–299 (2,5s cuối) đã bỏ khỏi cả MP4 walkthrough lẫn frontend để loại rung cuộn giấy
góc trái trên. Poster `pose-0239.webp` cũ đã xóa ở cả hai nơi; thay bằng `pose-0224.webp`
lossless RGB lấy từ frame224 của MP4 mới, để video và ảnh kết thúc cùng tư thế.
Không tạo folder/version asset mới. Video encode lại từ runtime cũ, có nén mất dữ liệu.
Manifest ghi hash clip đầu vào, phạm vi frame giữ/bỏ, hash đầu ra và ffprobe225frame/7,5s.

`ui-v001/manifest.json` rút còn225slot i×1000/30ms,180payload provenance. Ngoài poster
cuối đã thay, metadata nguồn giữ hash lịch sử của bộ polish; không nhận các file nguồn
trung gian vẫn còn trên disk sau dọn7cca811. Các exporter frame01/12 là lịch sử,
không dùng để tái sinh clip10s hoặc khôi phục đuôi đã bỏ.

`ConfigMotionLayer` dùng decoder video native và vẽ xuống canvas dưới DOM, giữ tỷ lệ16:9.
Camera cuối phủ viewport, crop artwork trang trí và bảo vệ header trên desktop thấp;
không scale chữ/control. Poster cache cap2, concurrency2, ImageBitmap.close() khi bỏ;
sau settle giữ1poster và unload video, rời cặp màn giải phóng. Chỉ chuẩn bị ở S03 ổn định;
direct/reduced/DevJump dùng poster. Camera/palette được kiểm riêng với UI trong review.

Build dùng token cho2poster và MP4 rồi chèn base64 sau minify để tránh AST lớn;
verifier kiểm2poster/1video nhúng đúng1lần và225slot/180payload provenance.
Runtime dev vẫn URL
ảnh cục bộ bình thường. Bản cắt7,5s chưa được kiểm native browser.

**Kho nguồn ngoài repo,01/12/2026:** clip gốc `source/`,300frame thô `frames-v001/`
và master trước polish `video-clean-v002/` đã chuyển nguyên byte sang
[project/archive/ui-walkthrough_v2/s03-s04-20261201](../../../archive/ui-walkthrough_v2/s03-s04-20261201/README.md).
Hai candidate lỗi `ui-video-v001/` và `video-clean-v001/` đã xóa,5file/77.738.390bytes.
Các frame trung gian trong repo đã dọn ở7cca811; chỉ2poster/video runtime còn được dùng.
Script kiểm nguồn local đọc kho mới, có thể đổi bằng `S03_S04_SOURCE_ARCHIVE`; manifest gốc giữ đường dẫn
lịch sử để bảo toàn hash. Kho nguồn là dữ liệu local riêng, không nằm trong clone repo.

### Hai PNG S04 fallback giữ nguyên

Hai PNG là byte gốc của IMAGE fill, không dùng render toàn node có nền đục:
incoming1536×864/1.838.893bytes, roller1920×640/1.221.673bytes. Cả hai RGBA với
alpha0..254. Manifest `assets/s04/s04-assets.json` ghi node/imageHash, SHA256,
kích thước và slot FILL. CSS dùng object-fit cover/center ở slot448×268 và1417×357;
không sửa pixel, matte hoặc crop nguồn. Bản tích hợp motion đã kiểm fallback khi thiếu media
trong Chrome; giới hạn lượt dựng S04 trước vẫn giữ trong review lịch sử.

`s03-prism-and-ribbon.png`, `s04-brass-101-cluster.png` và
`s04-fanning-exam-ribbons.png` vẫn giữ local/tracked làm nguồn, không import
hoặc nhúng vào PREVIEW mới. Verifier kiểm đúng tập PNG hiện hành, hash RGBA mới
và không nhúng ba ảnh cũ; không còn dựa ngưỡng cứng12PNG.
[Evidence S04](reviews/s04-config-20261201/README.md) giữ kết quả và giới hạn.

Refine S02 size/placement không sửa asset, sampling hoặc duration; xem
[bàn giao mới](reviews/publication-20261130/README.md). S02 dùng vùng5/7 và khe cột;
outer placement chuyển sang S03 trong1250ms đầu cùng clock7000ms.
S03 dùng band36vh và x=0 viewport; neo ngang tại912,5ms, xem
[refine S03 theo finding ảnh](reviews/publication-20261130/README.md).

## Nguồn và công cụ đang giữ

### Bộ S02 -> S03, đã nối runtime - visual acceptance pending

`assets/motion/s02-s03/frames-v001/` chứa 300 frame RGB1440x810 do user
chuẩn bị. `frames-alpha-v001/` giữ300alpha RGBA cùng index/canvas. Bộ runtime
`ui-alpha-v004/` chọn93ảnh, crop chung1440x350 không resample,10.133.086byte,
16pose trước lăn/76lăn-hãm/1endpoint. Mở1250ms, lăn chính đến2513,889ms, hãm đến4500,
endpoint4600 và giữ2400ms tới7s. Giữ52binary/mốc cũ, thêm41crop thật cho đủ frame150..225.
Decoded RGBA estimate187.488.000byte/~178,8MiB, không phải peak memory đo thật.
Các runtime export v001/v002/v003 cũ không được đưa vào lượt commit này.
Nguồn frames-v001/frames-alpha-v001 vẫn là đầu vào hiện hành, không phải runtime cũ.
Script tái tạo matte:
`scripts/mask-s02-s03-frames.py` giữ thuật toán/guide matte hiện hành. Các pilot,
baseline trước sửa và exporter phụ thuộc pack cũ chỉ giữ local, không commit.
Bàn giao và kết quả kiểm93RGBA/600hash nguồn tại `reviews/publication-20261130/`.
Manifest v004 cùng manifest alpha nguồn giữ mapping/crop/hash để đối chiếu.
Build chỉ cần runtime hiện hành và dependencies local, không cần export cũ. Không suy FPS nguồn từ
số file; raw300/alpha300 không được nhúng vào PREVIEW. Không sửa byte nguồn.

### Bộ S01 -> S02 hiện hành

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

## Đã loại bỏ (cập nhật 02/12/2026)

- **Đợt S05 Glass Mirroring (02/12/2026):** thay 6 PNG S05 tiến độ cũ (`dial-3d-{starter,streaming,complete,partial}.png`, `s05-brass-roller-loupe.png`, `s05-bottom-action-ribbon.png`) bằng 1 poster RGBA tĩnh `assets/s05/s05-paper-through-glass.png` (`1848×851`, `1.348.909` bytes, `SHA256: ab875346ce88c2237a6fc97cfe328ff383c62817bfe1bc9513dc1a2f7a5e8c2a`) và manifest [s05-assets.json](assets/s05/s05-assets.json) đối chiếu node Figma `242:857`. Chưa có loop giấy xuyên gương thật.
- **Đợt 02/12/2026 (S00-S04 runtime-only):** xóa toàn bộ các thư mục nguồn trung gian, frame dư và bản backup cho S00-S04 để chỉ giữ đúng runtime assets hiện hành (cùng manifest tương ứng) và giữ lại phần asset S05, brand:
  - Đã xóa: `s01-s02/frames-v001/` (300 file), `s01-s02/frames-clean-v002/` (300 file), 33 file nguồn dư trong `s01-s02/frames-alpha-v001/` (chỉ giữ `frame-0000.webp`), `s02-s03/frames-v001/` (300 file), `s02-s03/frames-alpha-v001/` (301 file), `s02-s03/ui-alpha-v004-with-wm/` (94 file backup), `s03-s04/frames-clean-v002/` (301 file), 238 frame không nhúng trong `s03-s04/ui-v001/` (chỉ giữ `pose-0000.webp`, `pose-0239.webp` và `manifest.json`), và 3 PNG nguồn cũ (`s03-prism-and-ribbon.png`, `s04-brass-101-cluster.png`, `s04-fanning-exam-ribbons.png`).
  - Đã xóa cục bộ thư mục `reviews/` (nằm ngoài tracked repo).

- **Đợt 29/11/2026:** 279 file/121.994.403 byte: runtime MP4/poster nền đục ui-v003, runtime8giây ui-v002
trong review, study mesh giấy cũ và generator/link, các script xử lý v001 đã hết
sử dụng, rejected pilots/debug/samples, ảnh trước polish/refine và bản alpha-final
trùng byte với alpha-sheet. Không thay thế bằng bản sao media ở folder khác.

Metadata/manifest còn giữ chỉ phản ánh lịch sử provenance; không chứng minh asset nguồn đã xóa còn tồn tại trên cây làm việc.
