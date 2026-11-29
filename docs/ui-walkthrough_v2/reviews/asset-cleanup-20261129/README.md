# Dọn asset motion cũ — 29/11/2026

> Snapshot lịch sử sau dọn. Runtime hiện đã chuyển sang ui-v003 / 33 frame /
> 1,1 giây; ui-v002 được giữ trong review thay vì assets. Xem
> [handoff mới](../paper-transition-short-20261129/README.md).

Motion đang dùng trong UI: S01 → S02 v002, 8 giây, native video và hai poster ở
`assets/motion/s01-s02/ui-v002/`. Bộ chỉnh sửa hiện tại là `frames-clean-v002`;
`frames-v001` giữ làm nguồn gốc.

Đã xóa khỏi assets:

- `motion/s01-s02/frames-clean-v001/`: 300 frame xử lý cũ.
- `motion/s01-s02/candidate-v001/`: metadata bản chọn đầu, đã chuyển vào review curation.
- `s00-s02/s01-s02-paper-fold.png`, `s01-s02-paper-opening.png`: hai pose cũ không được import vào app hoặc nhúng trong PREVIEW.
- `s00-s02/TRANSITION_ASSETS.md`: spec/provenance của hai pose cũ; nội dung được giữ tại `retired-pose-provenance.md` trong folder này.

Tổng 304 file asset, 89.920.727 byte. Hash của 604 file nguồn, frame v002 và runtime
được giữ đã đối chiếu trước/sau và khớp. Xem `manifest.json`.

Bỏ component `LibraryPaperBridge.jsx` không còn dùng, bỏ hai pose khỏi required-assets.
Review v002 hiển thị frame gốc/v002; video đối chiếu ba bản đã xuất được giữ trong
lịch sử. Script verify v002 không yêu cầu thư mục frame v001; nếu tạo lại video
comparison khi không có v001 thì xuất bản gốc/v002. Curation manifest chuyển sang
`reviews/paper-video-curation-20261128/manifest.json`.

Lệnh xóa gộp ban đầu bị auto-review chặn vì nghi hai pose còn được import; lệnh
chưa được chạy. Sau khi kiểm source không còn tham chiếu, bundle không nhúng hai
PNG và build đạt, đã tách lệnh xóa motion cũ và lệnh xóa đúng các file pose kèm
kiểm tra phụ thuộc ngay trong lệnh. Các đường dẫn xóa được resolve và xác minh
trong assets, không theo reparse point. Không cần vượt sandbox hoặc đổi shell.

Build sau dọn dẹp đạt, PREVIEW giữ nguyên SHA256
`09203c07361b76d8998b090f92f69d08af5981de9723f39e5bb78d0893220ac5`.
Kiểm v002: 300/300 nguồn không đổi, RGB ngoài mask giữ nguyên và 60/60 nhóm trùng
output giống nhau. Curation verify: 692 roundtrip index/time đạt, hai video đủ
count/duration. Không sửa frame hoặc media đang dùng, không thay playback UI,
không commit/push. Không có browser test mới trong lượt dọn asset.
