# Motion đang dùng

Runtime Flow alpha: S01->S02 ui-alpha-v001 dùng33frame; S02->S03 ui-alpha-v004
dùng93frame RGBA1440x350 với timestamp riêng/7000ms. Bộ S01->S02 RGBA960x540 /30fps /
1.100ms, canvas S01->S02. S00/S01 dùng chung frame0000 RGBA1440x810 của
frames-alpha-v001. Sau S01->S02, S02 giữ frame0000 của bộ S02->S03 mới. Shared layer S00/S01 dịch/scale
780ms, S01 neo thấp/trái theo Figma; không phát MP4 hoặc render model3D thật.

| Folder đang giữ | Vai trò |
| --- | --- |
| `s02-s03/ui-alpha-v004` | 93runtime RGBA1440x350 /4600ms động +2400ms ổn định; deadline7000ms |
| `s02-s03/frames-alpha-v001` | 300matte nguồn1440x810, chưa duyệt visual cuối |
| `s02-s03/frames-v001` | 300frame RGB do user chuẩn bị, không suy FPS nguồn |
| `s01-s02/ui-alpha-v001` | 33 runtime frames và manifest |
| `s01-s02/frames-alpha-v001` | 33 matte nguồn1440x810, frame đầu dùng trực tiếp |
| `s01-s02/frames-clean-v002` | 300 frame clean hiện hành để tái xuất |
| `s01-s02/frames-v001` | 300 frame nguồn gốc, không phải runtime cũ |

UI import tại `src/stage/paperAssets.js`; playback tại `FlowPaperLayer.jsx` và
`paperPlayback.js`. S02->S03 dùng SourcePaperLayer + sourcePaperTiming/Layout/State/Assets.
Timing780/1100ms và33pose cũ giữ; bộ93pose mới có retiming riêng. Crop chung giữ
camera nguồn và điểm tựa, không fit bbox riêng từng ảnh. S02 fit theo cột;
outer placement nối sang vùng an toàn S03 trong1250ms đầu cùng clock7000ms.
Xem reviews/publication-20261130/; S02 dùng5/7 cột,
lề trái tối đa24px và giữ16px trước cột danh sách để tăng size fan.
S03 dùng band36vh/x=0 viewport; neo ngang xong912,5ms trước đuôi giấy nguồn tới
mép ở~987ms, dọc/scale xong1250ms. Lăn chính1250..2513,889, hãm2513,889..4500,
endpoint4600 và giữ2400ms tới7s.16pose trước lăn/76lăn-hãm/1endpoint;
Giữ nguyên52ảnh/mốc cũ, thêm41crop thật trong đoạn lăn; không đổi tổng7s.
Xem reviews/publication-20261130/; khoảng giữ pose lăn tối đa98,62ms.
Thư mục ui-v003/MP4/poster đục và các pilot cũ đã dọn; metadata mapping giữ tại
`reviews/asset-prune-20261129/retired-ui-v003-manifest.json`.

Xem [danh mục đầy đủ](../../ASSETS.md) và
[bàn giao dọn asset](../../reviews/asset-prune-20261129/README.md).
Review matte hiện hành ở `reviews/paper-alpha-20261129/REVIEW.html`; ảnh sheet
canonical là alpha-sheet-dark/cream/checker. Matte/crop/bóng còn cần duyệt;
chưa native Chrome hoặc user nghiệm thu cuối.

Các export S02->S03 v001/v002/v003 và review/before trung gian chỉ giữ local,
không nằm trong lượt commit này. frames-v001/frames-alpha-v001 là nguồn hiện hành.
