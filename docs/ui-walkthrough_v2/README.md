# UI Walkthrough v2 - Paper Atelier

## Bản hiện tại - 02/12/2026

Prototype React/Vite độc lập với frontend sản phẩm, dùng dữ liệu mẫu Đại số
không hình vẽ. Có S00->S01->S02->S03->S04->S05->S06->Summary, chưa có S07-S08.
Chưa nối Auth/parser/Gemini hoặc xuất PDF thật. Desktop-only, UI tối đa1440px, nền phủ viewport,
chiều cao tối thiểu620px; không scale toàn trang.

Form S04 đã nối thiết kế mới: tray768px, lựa chọn radio1–4, note tối đa và
modal500px/scrim46%. Metadata lấy từ
S03; chỉ xác nhận trong modal mới sang S05 mock. Giữ các artwork cũ làm nguồn,
hai PNG S04 làm fallback nếu bộ motion lỗi. Đã nối S03->S04 từ frames-clean-v002:
video native1440×810/225frame/30fps/7,5s. Đã cắt trực tiếp frame225–299 gây rung cuộn giấy
góc trái trên; poster cuối `pose-0224.webp` lấy từ frame224 của clip đã cắt.
S03 ổn định dùng poster đầu đã sạch;
S04 Default/Max/Confirm dùng cùng poster cuối để giữ liên tục.

**Cập nhật S05 Glass Mirroring (02/12/2026):** Đã nối native video loop giấy xuyên gương, nền chuẩn hóa về `#F7F3E8`, từ clip source user đã duyệt. Runtime [ui-video-v001](assets/motion/s05-s06/ui-video-v001/manifest.json): H264 1280×720/24fps/190frame/7,916667s, video-only 2.084.357bytes; hai poster WebP cùng camera cho lúc chờ tải và reduced motion/lỗi. Vùng16:9 là560×315 trên desktop, co480×270 ở1366×650; logo/font giữ nguyên, heading gần đáy vùng ảnh, tối đa4dòng trạng thái tích lũy và backlink có khoảng hở ít nhất24px trong lượt kiểm650–710px. Video pause khi tab hidden, giải phóng source khi unmount; script thông điệp, readiness và min-hold sangS06 không đổi. Hai candidate Figma `242:895`/`242:910` đã đồng bộ layout và poster PNG (Figma chưa phát video). Đã kiểm browser3cỡ desktop và hơn10loop; build/verify đạt. [Bàn giao/giới hạn](reviews/s05-loop-background-layout-20261202/README.md): chưa nối API thật, chưa user nghiệm thu bản mới, chưa xác nhận browser200%/file portable offline hoặc đo peak RAM.

**Cập nhật S06 Paper-Mirror Inward Depth (02/12/2026):** Đã đưa S06 (`187:1331`) vào luồng sau khi S05 nhận tín hiệu đủ 2–3 câu đầu: nền ấm mặt bàn, nút pill nâu `Thư viện đề`, Flow Stepper `03 Duyệt và sử dụng`, thanh câu nguồn cuộn ngang 1 hàng có vạch Cobalt, cảnh 3D `perspective: 1400px` với giấy trái `rotateY(+8deg)` và gương bạc ấm 5 lớp phải `rotateY(-8deg)` + `ReadingVeil` kem 64%. Hỗ trợ đủ 4 state (`Pending`, `Approved`, `Regenerating`, `Error`), tạo lại tăng `revision` độc lập từng cặp, luồng duyệt câu-trước/mã-sau, `ReaderViewport` cuộn dọc riêng và thanh đáy `"Rà bộ đề"` chỉ bật khi duyệt hết toàn bộ cặp. Vẫn dùng fixture Đại số mẫu, chưa nối API thật của `Stage3ReviewPage`.

[Bàn giao motion S03->S04](reviews/s03-s04-runtime-20261201/README.md) ghi phương án
endpoint khác plan ban đầu, kiểm và giới hạn. Lớp nền/artwork là clean plate;
form, chữ, radio, modal và control vẫn là DOM. Chỉ xác nhận nguồn thực mới phát,
direct/reduced-motion/DevJump dùng ảnh tĩnh. Form dùng được sớm; mở modal kết thúc
motion, Cancel không replay. Mở từ link S03->S04 trong launcher để xem.

Mở từ launcher [index.html](index.html), có ba đường S04 Default/Max/Confirm.
[Evidence S04 trước motion](reviews/s04-config-20261201/README.md) giữ lịch sử
triển khai form. Sau cắt đuôi02/12:92/92 tests paper-motion đạt;
kiểm browser trước đó thuộc bản10s, chưa nghiệm thu bản7,5s. Chrome từng kiểm ba viewport,
radio/modal/focus/reduced-motion/fallback và file portable offline. Xem báo cáo
motion cho giới hạn; chưa user nghiệm thu hoặc kiểm browser zoom200% thật.

Sau lượt dọn asset ở7cca811, runtime S03–S04 chỉ còn2poster, video và các manifest;
không còn thư mục frame trung gian trong repo. Manifest ui-v001 giữ225slot/180payload
provenance; UI chỉ nạp2poster. Clip gốc, frame thô và master trước polish nằm ở
[kho nguồn ngoài repo](../../../archive/ui-walkthrough_v2/s03-s04-20261201/README.md).
Hai candidate lỗi `ui-video-v001`/`video-clean-v001` đã xóa theo yêu cầu user01/12;
Runtimev002 đã cắt tại chỗ02/12, không tạo folder phiên bản mới. `plans/`, `reviews/`, `scripts/` vẫn local/ignored theo
policy hiện hành; các link evidence và lệnh build/verify/test cần bộ local đó.
Clone mới có thể mở trực tiếp `PREVIEW.html`; không mặc định có các script tái dựng.
PREVIEW được sinh lại từ source sau khi cắt đuôi. Hash và kết quả kiểm mới ghi ở
mục FE Developer của workspace `context/HANDOFF.md`; các báo cáo01/12 là lịch sử.

Mở [index.html](index.html) để chọn màn hoặc [PREVIEW.html](PREVIEW.html) để chạy
gói tự chứa CSS/JS/ảnh. Không cần host server; Google Fonts cần mạng hoặc cache.
Phím D bật/tắt công cụ mẫu, `?view=clean` ẩn công cụ. Reload khởi tạo lại fixture.

## Artwork và chuyển cảnh

Bộ đang dùng là **Flow alpha**: S01->S02 ui-alpha-v001, S02->S03 ui-alpha-v004;
thêm2poster RGB `s03-s04/ui-v001` và motion native `s03-s04/ui-video-v002`;
xem [ASSETS.md](ASSETS.md) để biết
đúng file, màn sử dụng, fallback và nguồn tái xử lý. Không dùng Blender/GLB,
hoặc study mesh cũ trong UI. MP4 nền đục S03->S04 là backdrop toànviewport riêng;
không import clip nguồn chưa xử lý. Study cũ đã gỡ khỏi launcher và build.

S03->S04 dùng video decode native vẽ vào canvas, đồng hồ navigation và uniform scale.
Không decode cả225ảnh: cache chỉ2poster1440×810; hết motion giữ endpoint và unload video.
Chuẩn bị sau khi S03 ổn định; chưa sẵn sàng thì sang S04 tĩnh, không khóa xác nhận nguồn.
Portable chèn payload mới sau minify để giảm peak bộ nhớ của build. MP4CRF16 là bản nén
runtime; video được encode lại khi cắt, poster cuối là WebP lossless từ chính clip mới,
không gọi MP4 là lossless. Poster đầu và hai PNG fallback không đổi.

- S00/S01: cùng frame0000 alpha1440x810, một img/source xuyên suốt, dịch/scale
  780ms rồi giữ pose. S01 phóng theo visible bounds, neo thấp/trái theo Figma,
  width tối đa720px. S01 đo đáy copy không transform, chừa32px phía trên và24px
  dưới artwork; co theo chiều cao còn lại để hiện đáy khối giấy và bóng trên
  desktop thấp, thay cách crop đáy cũ. Cạnh dải giấy ngoài canvas nguồn vẫn giữ.
- S01->S02: 33lossless WebP RGBA960x540 / 30fps / 1.100ms; canvas phát một lần
  từ mapping nguồn0000..0210 rồi bàn giao sang poster đầu của bộ S02->S03.
  Landing đăng ký mép trái/chiều cao/chân giấy; hai silhouette còn khác nhau,
  chưa coi là morph khớp pixel. Không crossfade các pose.
  Nạp/giải mã tối đa3ảnh đồng thời từ S01; rời cặp màn hủy queue/tham chiếu.
- S02 đứng yên dùng frame0000 của `s02-s03/ui-alpha-v004` theo lựa chọn user.
  S02 chia5/7 cột để dành thêm vùng artwork; fan tràn lề trái tối đa24px,
  chừa16px trước danh sách. Rộng khoảng540px trên1366x650,
  568px trên1440x900/1920x1080
  (geometry tính từ source, không phải số đo Chrome).
  S01 landing dùng cùng số đo cột/controls; canvas cũ giữ tới khi poster mới load.
  S02->S03 dùng93pose/7000ms với timestamp từng ảnh, không phải30fps cố định.
  Crop chung1440x350 từ[0,428,1440,778] giữ nguyên toàn bộ RGBA của93pose.
  Một lớp artwork dưới trái, crop chung; placement chuyển từ S02 sang vùng an
  toàn S03 trong1250ms đầu cùng navigation epoch; chuyển động xong4600ms,
  giữ endpoint ổn định tới deadline7000ms, không khóa controls.
  S03 neo mép canvas dải giấy tại x=0 viewport, band mong muốn36vh (+28,6%
  so với28vh cũ) và co theo controls. Bản đọc chừa128..238px/22vh phía đáy.
  Neo ngang hoàn tất912,5ms trước lúc đuôi giấy nguồn chạm mép (~987ms);
  vị trí dọc/scale hoàn tất1250ms, vẫn dùng cùng navigation epoch.
  Lăn chính1250..2513,889ms, hãm2513,889..4500ms; endpoint4600ms, ổn định2400ms.
  Bộ93pose phân bổ16trước lăn/76lăn-hãm/1endpoint. UI hai cột vào
  ở120/180ms, xong400/460ms. Pose đầu giữ S02; không vẽ lại clip nguồn.
  Không fit bbox riêng từng pose; resize chốt placement mới, không replay clip.
  S03 dùng alpha frame0299 khi hoàn tất hoặc mở thẳng, rồi bàn giao clean poster
  đầu S03->S04 khi nạp xong. Các ảnh đạo cụ S03 cũ đã bỏ
  khỏi màn này; PNG vẫn được S04 sử dụng.
- Bộ mới10.133.086byte; estimate decoded187.488.000byte/~178,8MiB, chưa phải peak
  memory đo thật. Chỉ preload một landing poster trong S01;93frame decode sau
  khi bộ33frame kết thúc/được giải phóng. Rời S03/hoàn tất giải phóng bộ93frame.
- Placement và playback dùng cùng epoch layout/deadline. Effect/decode trễ nối
  vào mốc hiện tại, không restart hoặc kéo dài; quá hạn/lỗi chọn endpoint.
- Direct S02/S03, quay lại, keyboard và reduced motion dùng ảnh tĩnh. Tab ẩn dừng
  paint; trở lại theo deadline, quá hạn không replay. Artwork không nhận chuột,
  không khóa CTA hoặc lấy focus của thao tác đang dùng.
- Bộ S01 alpha8.351.014byte, estimate decoded RGBA68.428.800byte/65,3MiB cho33frame,
  chưa phải peak memory đo thật. Ảnh đầu full-res và canvas/cache là phần riêng.

Pose S01->S02 giữ nhịp đều; S02->S03 đã retime bằng timestamp. Matte còn có thể viền sáng,
crop nguồn, khe hở hoặc bóng ước lượng; không nhận đã phục dựng phần mất.

Size/placement S02 và S03: xem [bàn giao hiện hành](reviews/publication-20261130/README.md).
Nhịp hiện hành:93pose, lăn đủ frame150..225, động4,6s và ổn định đến7s: [bàn giao/timing](reviews/publication-20261130/README.md).

## Kiểm và build

Cập nhật S01 full-bottom30/11: source và PREVIEW đã build lại,64tests và142asset
verify đạt. [Packet kết quả/giới hạn](../tasks/evidence/ui-v2-s01-bottom-20261130/README.md)
ghi riêng native sản phẩm và phần native prototype chưa kiểm do file URL block.
Các script hiện giữ local/ignored theo quyết định Git trước; để chạy checks ở
checkout này đã khôi phục4script và1manifest lịch sử từ `7c1007f^`, không khôi phục
binary cũ. Verify bỏ qua `plans/`/`reviews/` local trong quét text, vẫn kiểm hash
runtime/provenance và không nhúng poster cũ. Không nhận clean-clone tooling đã sửa.

```powershell
npm.cmd run test:paper-motion
npm.cmd run build
npm.cmd run verify
```

Dùng dependencies local của walkthrough và `../../frontend/node_modules`, không
thêm thư viện. Build chỉ sinh PREVIEW; không sửa bundle/dist bằng tay.
Verify kiểm142asset, đủ33+93frame/hash/source provenance/full-res start, PNG fallback,
inlineJS hợp lệ, không MP4 đục/model/study cũ, không U+00B7 hoặc URL asset tạm.

Kiểm63test, build và verify tại
[bàn giao nhịp lăn hiện hành](reviews/publication-20261130/README.md);
byte/hash PREVIEW trong gói đó. Bàn giao tích hợp29/11 là checkpoint lịch sử.
[Gói commit trước](reviews/publication-20261129/README.md) là baseline13fff69.
Kết quả dọn tại [bàn giao asset](reviews/asset-prune-20261129/README.md).
Node tests dùng clock/DOM/WAAPI/Image/canvas giả lập, thêm React SSR/element
callbacks với motion stubs; không thay native Chrome.
Chưa nghiệm thu playback/layout/crop/FPS/focus/zoom hoặc user duyệt cuối.
Không dùng server/CDP/surface khác để vượt chặn file local.

## Nguồn và review hiện hành

- [Danh mục asset](ASSETS.md):139binary nhúng;93frame S02->S03 từ300alpha,
  masks/guides/calibration/license còn dùng. Tênv001 của frame gốc là source,
  không phải phiên bản runtime đã bỏ.
- [Review matte](reviews/paper-alpha-20261129/REVIEW.html): so nguồn/alpha, đổi nền,
  phát thử1,1giây. [Sheet tối](reviews/paper-alpha-20261129/alpha-sheet-dark.jpg).
  Hash/coreRGB pass không chứng minh silhouette hoặc motion đã được nghiệm thu.
- [Review clean v002](reviews/paper-video-watermark-20261129/REVIEW.html): nguồn
  và xử lý hiện hành. Video ở đây là bằng chứng tái xử lý, không phải runtime UI.
- [Curation nguồn](reviews/paper-video-curation-20261128/REVIEW.html): các frame và
  clip nguồn dùng đối chiếu. Giữ raw source; không dùng clip này để thay alpha.
- [S01 layout theo Figma](reviews/s01-figma-layout-20261129/README.md).
- [Nhịp motion bước1-3](reviews/paper-motion-rhythm-20261129/README.md).
- [Dọn asset mới](reviews/asset-prune-20261129/README.md):279file/122MB đã bỏ,
  manifest hash và phạm vi kiểm. Review/log trước đó là lịch sử.

Lược đồ code: `src/stage/paperAssets.js` nhập asset; `FlowPaperLayer.jsx` và
`paperPlayback.js` xử lý playback/placement; `paperTiming.js` giữ clock/profile;
`SourcePaperLayer.jsx`, `sourcePaperTiming/Layout/State/Assets.js` xử lý bộ S02->S03;
`src/screens` là màn; `src/data` là fixture. Script tái xử lý liệt kê trongASSETS.
Các nguồn/guide/mask hiện hành vẫn giữ để tiếp tục chỉnh pose, không xóa chỉ vì
không được app import. Không khôi phục model hoặc thư viện renderer đã gỡ.
