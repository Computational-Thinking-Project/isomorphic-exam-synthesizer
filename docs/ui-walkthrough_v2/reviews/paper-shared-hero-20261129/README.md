# S00 → S01: giữ một artwork alpha xuyên suốt

User báo chuyển S00/S01 chưa mượt và muốn phóng element S01 cho khớp vùng S00,
sau đó dùng cùng element ở vị trí S01 như cũ. Đã triển khai theo cách hiểu này;
không đổi layout chữ hoặc form đăng nhập, không tăng anchor cuối của S01.

## Đã sửa

- `AtelierStage.jsx`: bỏ PNG hero riêng, timer 620 ms, exit bay tiếp 440 ms và
  gate ẩn alpha login. Chỉ giữ hộp hero vô hình làm anchor; layer alpha ở tọa độ
  viewport phục vụ cả S00/S01/S02, không nằm lệch trong stage max-width căn giữa.
- `paperAssets.js`: một img alpha frame 0000 full-resolution 1440×810 giữ nguyên
  src/DOM qua S00 và S01, rõ hơn khi phóng hero. 33 frame 960×540 vẫn dùng cho fold.
- `fitHeroPaperRect`: uniform scale theo chiều cao vùng giấy nhìn thấy, canh top
  và right với hero cũ. Bounds alpha>=160 đo từ file: PNG cũ 1573×1000 có
  [423,68,1573,969]; alpha 960×540 có [255,5,960,540]. Không scale riêng x/y;
  do silhouette khác, không nhận mọi mép/pixel trùng nguyên artwork cũ.
- S00 → S01 chỉ dịch/scale cùng layer trong 620 ms về anchor login hiện có rồi
  giữ tại đó. S01 → S00 cùng cách di chuyển ngược. Nếu điều hướng ngắt giữa chừng,
  snapshot rectangle đang hiển thị trước cancel để lần kế tiếp không bắt đầu từ
  target cũ. Direct entry/keyboard/reduced motion đặt pose tĩnh ngay.
- Frame đầu giữ nguyên hình trong S00/S01; S01 → S02 mới chạy fold alpha 1,1 giây
  như trước. S00 không preload toàn bộ pool 33 ảnh; pool vẫn từ S01 và hủy khi rời.
- Không sửa source ảnh/matte hoặc UI S01Login/S02Library, không thư viện mới,
  không frontend sản phẩm/backend/Blender/commit/push.

## Kiểm và giới hạn

27/27 Node test PASS: giữ 21 ca alpha trước, thêm hero visible bounds trên 9
kích thước desktop, cùng pose S00/S01 không fold, duration/target login 620 ms,
snapshot khi ngắt chuyển, instant placement và offset stage căn giữa.
DOM/clock/WAAPI/geometry là giả lập, không thay browser interaction.

Build PASS 1.984 modules; verify PASS 48 asset/12 PNG, đủ shared endpoint full-res
và 33 frame runtime. PREVIEW 19.849.875 byte, SHA256
`9716b7198d7d77600bd5868e53650d116877c0cf8773394c31eb83992df53b97`.
Study giữ `440635ea1b6886625265d7a8639b2a713468708218cf1517e7fd7f51243c4f80`.
Chi tiết tại `verification.json`, `tests.txt`, `build.txt`, `verify.txt`. Baseline và bản source
trước thay đổi ở `baseline.json` và `before/`. Nhánh `feat/ui-walkthrough_v2`, HEAD
`efed79b`, walkthrough untracked. Chưa commit/push.

Chưa kiểm Chrome geometry/playback/focus/zoom/rapid navigation hoặc user nghiệm
thu. Matte mảnh/crop/sót nền nhỏ/bóng ước lượng còn như trước, nay dễ thấy hơn khi
phóng hero; không tự nhận đã chữa matte. Không dùng server/CDP để vượt chặn file.
Mở PREVIEW từ S00, chuyển tới S01 rồi quay lại giữa chừng để duyệt đường đi; ảnh
không được đổi/nhấp nháy cuối transition. Tiếp S02 vẫn fold 1,1 giây và UI dùng ngay.
