# Tách nền 33 frame S01 → S02 — pilot

> Dọn asset 29/11: media/pilot dư và study cũ đã loại theo manifest ở
> `reviews/asset-prune-20261129`. Metadata/log dưới đây là lịch sử; xem
> [danh mục hiện hành](../../ASSETS.md) để xác định runtime và nguồn đang giữ.

> Snapshot lượt xuất matte. Theo yêu cầu tiếp theo, bộ alpha đã được dẫn xuất và
> nối vào PREVIEW; xem [handoff tích hợp](../paper-alpha-integration-20261129/README.md).
> Các hash/kiểm “runtime chưa đổi” bên dưới thuộc đúng lượt asset trước đó.

Ngày 29/11/2026. User giao xóa nền cho 33 frame motion đang dùng.
Nhánh `feat/ui-walkthrough_v2`, HEAD `efed79b`; chỉ prototype, không commit/push.

## Nguồn và baseline

- 33 chỉ số trong `assets/motion/s01-s02/ui-v003/manifest.json`, từ frame sạch
  0000–0210. Dùng frame lossless gốc 1440×810, không tách từ MP4 đã nén.
- PREVIEW giữ nguyên 8.976.984 byte, SHA256
  `269dc7f06c37a23fe31ea8ed7964020cbf68fe7fd8b0ddc599b81451e8ce4a93`.
- Đã xem frame 0000, 0105 và 0210: nền gần màu giấy, bóng tiếp xúc rộng và nhiều
  khe mở bên trong. Key theo một màu toàn ảnh có nguy cơ xóa cả giấy sáng.

## Pilot imagegen — chưa chọn làm output

Skill: imagegen. Built-in tool, transparent_background=true.
Input duy nhất: `frames-clean-v002/frame-0000.webp`.
Output lưu `imagegen-pilot-0000.png`, FFprobe xác nhận RGBA 1672×941.

Prompt đã dùng:

> Use case: background-extraction. Edit target: supplied frame 0000 of an existing UI animation. Remove ONLY the beige studio background and floor to actual transparency. Preserve ALL paper sculpture pixels, existing shape, position, exact framing and 1440x810 image aspect, individual thin paper edges, interior openings, equations, color and texture as closely as possible. Preserve a faint soft contact shadow as semitransparency, without beige floor residue. Do not invent or retype equations. Do not reposition, reframe, recrop, rotate, reshape, relight, redraw, or extend any paper, including the ribbon cropped at the right/bottom edge. This is a single animation frame whose silhouette must stay registered with the original.

Đã xem output: có alpha nhưng chữ/nếp và mép giấy không còn giữ chính xác nguồn;
kích thước canvas cũng đổi. Không đưa vào UI, không dùng làm frame đầu thay thế.
Không chạy tiếp 32 frame độc lập vì chưa giải quyết tính liên tục của chuỗi.

## Hướng xử lý user đã chọn

User đã chọn: “bắt đầu mask/ffmpeg đồng bộ”. Pilot imagegen không được dùng làm
RGB hoặc alpha của bộ xuất. Không cài thêm thư viện.

Plan đầu lượt:

1. Lưu hash nguồn và mapping đủ 33 frame. Xuất sibling RGBA, không ghi đè clean v002.
2. Calibrate matte trên đầu/giữa/cuối và vùng khe giấy; tách mask vùng vật thể,
   viền mềm và bóng. Không chromakey toàn ảnh bằng màu kem.
3. Kiểm pilot trên nền kem UI, nền tối và checkerboard; giữ chữ/RGB trong phần giấy
   đặc, loại nền trong các khe, tránh halo và mép nhấp nháy.
4. Áp dụng cùng quy tắc cho đủ 33 frame; chỉnh mask vùng khó nếu cần; đối chiếu
   mapping và silhouette giữa các frame kề nhau. Chưa gọi đạt visual từ số đo.
5. Xuất WebP RGBA và manifest hash, contact sheet + review riêng. MP4 H264 hiện
   tại không mang alpha; chỉ thay runtime sau khi xác minh cách phát/đóng gói alpha.

## Đã xuất

- `assets/motion/s01-s02/frames-alpha-v001`: 33 frame lossless WebP RGBA, 1440×810,
  mapping chính xác của ui-v003 0000–0210, 30 fps / 1,1 giây khi phát theo timeline.
  Tổng 10.490.844 byte, không phải một video alpha đã encode.
- `applied-guides.json`: snapshot 13 pose guide thực sự dùng, cùng hash trong
  manifest. Các guide được vẽ từ nguồn; contour làm mượt Hermite có giữ góc giấy;
  signed-distance interpolation cho 20 frame giữa. Không có optical flow/AI segmentation.
- Mask giấy tách riêng `masks/matte-XXXX.png`. Phần giấy đặc giữ RGB nguồn; viền
  xử lý decontamination và bóng có alpha riêng màu trung tính ấm. RGB viền/bóng
  được xử lý, không nhận toàn bộ pixel đã giữ nguyên.
- FFmpeg libwebp lossless BGRA; sau encode mở lại từng file để kiểm alpha/core RGB.
  `scripts/mask-paper-frames.py` và `paper_matte_guides.py` tái tạo pipeline, từ chối
  ghi đè mặc định. Chế độ refine kiểm hash file sở hữu và lưu bản trước khi thay.
- Đã bỏ cách key toàn ảnh và tìm gradient quanh dải chữ vì gây thủng giấy/răng cưa.
  Đã sửa riêng 0112/0118/0125/0131 khi sheet cho thấy matte nhầm quạt phía sau là
  khe nền. Bản trước giữ tại `pre-fan-opening-refine`, không phải output hiện hành.
- `REVIEW.html`: so gốc/alpha theo slider, đổi nền, nút phát 1,1 giây có reduced
  motion và dừng khi tab ẩn. Đây là trang review asset, không phải thay runtime UI.
- `alpha-sheet-dark.jpg`, `alpha-sheet-cream.jpg`, `alpha-sheet-checker.jpg`:
  đã xem toàn bộ 33 thumbnail trên ba nền. Đã xem pilot full-size và soi riêng
  nguồn/alpha/mask ở đoạn chuyển hình. Không nhận đã xem full-size mọi frame hoặc
  phát thật trên Chrome.

## Kiểm và giới hạn

`verification.json`: đủ 33 file/mapping/kích thước/alpha, 33/33 RGB lõi giấy đặc
giữ nguyên, đủ 300 frame gốc và 300 clean không đổi SHA256. Guide và output hash
được đối chiếu. Kiểm này không chứng minh mọi phần giấy đều nằm trong matte.

Các đường bao là matte thủ công/nội suy nên còn cần review viền sáng, phần giấy
mỏng, mép bậc và vùng khe 0112–0138; có thể còn crop vào mép hoặc sót nền cục bộ.
Crop sẵn trong nguồn không được dựng bù. Bóng được ước lượng và có thể cần cân
độ mềm/độ đậm sau khi đặt trên nền UI thực. Chưa user duyệt alpha hoặc Chrome QA.

Chưa sửa UI/controller/CSS; PREVIEW vẫn dùng MP4 nền đục ui-v003. Build/verify
ghi ở transcript của folder này; PREVIEW phải giữ hash baseline. Bước tiếp là
duyệt/retouch matte, rồi chọn cách phát alpha có ngân sách decode/đóng gói phù hợp.

Đã chạy build PASS (1.952 modules), verify PASS (17 runtime asset / 12 PNG inline),
review inline JS syntax PASS. PREVIEW 8.976.984 byte/hash baseline không đổi;
study giữ `440635ea1b6886625265d7a8639b2a713468708218cf1517e7fd7f51243c4f80`.
Xem `checks.json`, `build.txt`, `verify.txt`; không coi đó là browser pass.

Lệnh tái tạo bằng dependency cục bộ:

```powershell
& 'C:\Users\Admin\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe' -B scripts/mask-paper-frames.py --sheet
& 'C:\Users\Admin\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe' -B scripts/mask-paper-frames.py --generate --ffmpeg 'D:\ffmpeg-8.0.1-essentials_build\bin\ffmpeg.exe'
& 'C:\Users\Admin\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe' -B scripts/review-paper-matte.py
```

Lệnh generate cố ý từ chối khi output đã có. Không xóa output chỉ để chạy lại;
chế độ refine yêu cầu danh sách index rõ, đối chiếu hash và backup trước khi thay.
Các PNG/JPG `pilot`, `guided`, `raw`, `grid`, `partial` là phân tích/pilot lịch sử;
output hiện hành chỉ ở `frames-alpha-v001` và các sheet/review được sinh từ manifest.
