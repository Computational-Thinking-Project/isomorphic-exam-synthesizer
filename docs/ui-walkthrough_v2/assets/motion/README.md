# Motion đang dùng

Runtime hiện tại: **Flow alpha ui-alpha-v001**, 33frame RGBA960x540 / 30fps /
1.100ms, canvas S01->S02. S00/S01 dùng chung frame0000 RGBA1440x810 của
frames-alpha-v001; S02 giữ frame0210 của runtime. Shared layer S00/S01 dịch/scale
780ms, S01 neo thấp/trái theo Figma; không phát MP4 hoặc render model3D thật.

| Folder đang giữ | Vai trò |
| --- | --- |
| `s01-s02/ui-alpha-v001` | 33 runtime frames và manifest |
| `s01-s02/frames-alpha-v001` | 33 matte nguồn1440x810, frame đầu dùng trực tiếp |
| `s01-s02/frames-clean-v002` | 300 frame clean hiện hành để tái xuất |
| `s01-s02/frames-v001` | 300 frame nguồn gốc, không phải runtime cũ |

UI import tại `src/stage/paperAssets.js`; playback tại `FlowPaperLayer.jsx` và
`paperPlayback.js`. Timing780/1100ms và33pose giữ; chưa retime từng pose.
Thư mục ui-v003/MP4/poster đục và các pilot cũ đã dọn; metadata mapping giữ tại
`reviews/asset-prune-20261129/retired-ui-v003-manifest.json`.

Xem [danh mục đầy đủ](../../ASSETS.md) và
[bàn giao dọn asset](../../reviews/asset-prune-20261129/README.md).
Review matte hiện hành ở `reviews/paper-alpha-20261129/REVIEW.html`; ảnh sheet
canonical là alpha-sheet-dark/cream/checker. Matte/crop/bóng còn cần duyệt;
chưa native Chrome hoặc user nghiệm thu cuối.
