# UI Walkthrough v2 - Paper Atelier

## Bản hiện tại - 29/11/2026

Prototype React/Vite độc lập với frontend sản phẩm, dùng dữ liệu mẫu Đại số
không hình vẽ. Có S00->S01->S02->S03->S04->S05->Summary, chưa có S06-S08.
Chưa nối Auth/parser/Gemini hoặc xuất PDF thật. Desktop-only, stage tối đa1440px,
chiều cao tối thiểu620px; không scale toàn trang.

Mở [index.html](index.html) để chọn màn hoặc [PREVIEW.html](PREVIEW.html) để chạy
gói tự chứa CSS/JS/ảnh. Không cần host server; Google Fonts cần mạng hoặc cache.
Phím D bật/tắt công cụ mẫu, `?view=clean` ẩn công cụ. Reload khởi tạo lại fixture.

## Artwork và chuyển cảnh

Bộ đang dùng là **Flow alpha ui-alpha-v001**; xem [ASSETS.md](ASSETS.md) để biết
đúng file, màn sử dụng, fallback và nguồn tái xử lý. Không dùng Blender/GLB,
MP4 nền đục hoặc study mesh cũ trong UI. Study cũ đã gỡ khỏi launcher và build.

- S00/S01: cùng frame0000 alpha1440x810, một img/source xuyên suốt, dịch/scale
  780ms rồi giữ pose. S01 phóng theo visible bounds, neo thấp/trái theo Figma,
  width tối đa720px, gap copy45-60px, crop đáy có giới hạn và co trên desktop thấp.
- S01->S02: 33lossless WebP RGBA960x540 / 30fps / 1.100ms; canvas phát một lần
  từ mapping nguồn0000..0210 rồi giữ frame cuối. Không crossfade các pose.
  Nạp/giải mã tối đa3ảnh đồng thời từ S01; rời cặp màn hủy queue/tham chiếu.
- Placement và playback dùng cùng epoch layout/deadline. Effect/decode trễ nối
  vào mốc hiện tại, không restart hoặc kéo dài; quá hạn/lỗi chọn endpoint.
- Direct S02/quay từ S03, keyboard và reduced motion dùng ảnh tĩnh. Tab ẩn dừng
  paint; trở lại theo deadline, quá hạn không replay. Artwork không nhận chuột,
  không khóa CTA hoặc lấy focus của thao tác đang dùng.
- Runtime alpha8.351.014byte, estimate decoded RGBA68.428.800byte/65,3MiB cho33frame,
  chưa phải peak memory đo thật. Ảnh đầu full-res và canvas/cache là phần riêng.

Pose giữ nhịp đều, chưa làm bước4 retime/bổ sung frame. Matte còn có thể viền sáng,
crop nguồn, khe hở hoặc bóng ước lượng; không nhận đã phục dựng phần mất.

## Kiểm và build

```powershell
npm.cmd run test:paper-motion
npm.cmd run build
npm.cmd run verify
```

Dùng dependencies local của walkthrough và `../../frontend/node_modules`, không
thêm thư viện. Build chỉ sinh PREVIEW; không sửa bundle/dist bằng tay.
Verify kiểm48asset, đủ33frame/hash/source provenance/full-res start, PNG fallback,
inlineJS hợp lệ, không MP4 đục/model/study cũ, không U+00B7 hoặc URL asset tạm.

Mốc chuẩn bị commit: 38tests/build/verify mới đều đạt; PREVIEW19.851.325byte/SHA256
`5cbde11cd449cf551d038bd65b5762637cd4ee85f6a21f97265f82a602259879`.
Bằng chứng kiểm mới: [gói commit](reviews/publication-20261129/README.md).
Kết quả dọn tại [bàn giao asset](reviews/asset-prune-20261129/README.md).
Node tests dùng clock/DOM/WAAPI/Image/canvas giả lập, không thay native Chrome.
Chưa nghiệm thu playback/layout/crop/FPS/focus/zoom hoặc user duyệt cuối.
Không dùng server/CDP/surface khác để vượt chặn file local.

## Nguồn và review hiện hành

- [Danh mục asset](ASSETS.md):47binary runtime; nguồn300gốc/300clean/33alpha,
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
`src/screens` là màn; `src/data` là fixture. Script tái xử lý liệt kê trongASSETS.
Các nguồn/guide/mask hiện hành vẫn giữ để tiếp tục chỉnh pose, không xóa chỉ vì
không được app import. Không khôi phục model hoặc thư viện renderer đã gỡ.
