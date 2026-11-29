# Nhịp giấy S00/S01/S02 - thực hiện bước 1-3

Ngày 29/11/2026, user giao thực hiện bước 1-3 của plan sau khi phân tích clip
`ericaakawasaki_ssspin.io_1795925936.mp4`. Nguồn 240x180, 607 frame/60 fps,
10,13 giây, SHA256 `468110abd7ea311700a20c06a399462ce2cc17414ba34c82435d0ea42e19ee6c`.
Clip tham khảo nhịp, không được nhập vào runtime; không suy được easing/camera
gốc hoặc cơ chế scroll/tween của website từ bản ghi này.

## Đã triển khai

- Bước 1: đo alpha>=160 đủ 33 pose, ghi bounds và 6 ước lượng hội tụ/tiếp xúc
  trong `pose-measurements.json` và `pose-landmarks.jpg`. Các dấu là những vùng
  nhìn thấy khác nhau, sai số ước lượng 40 px, không phải cùng vertex được track.
  Bounds ngang đổi 705 -> 960 px và chạm crop ở pose sau; không dùng bounds làm
  thước zoom vật thể. Giữ target/anchor và tỷ lệ ảnh, không bù silhouette mỗi frame.
- Bước 2: S00/S01 cùng artwork đứng yên, dịch/scale trong 780 ms thay 620 ms.
  Mốc ms/progress: 0/0, 120/0.05, 420/0.70, 660/0.96, 780/1.
  Nội suy monotone Hermite (weighted harmonic tangents), đầu/cuối vận tốc 0,
  vận tốc chung tại các chỗ nối. Xuất easing CSS Bezier cho từng đoạn WAAPI;
  global easing linear để không áp easing hai lần. Chỉ animate transform.
- Bước 3: S01/S02 giữ 1.100 ms; placement đạt 5% ở 150 ms, 70% ở 650 ms,
  97% ở 950 ms rồi dừng ở 1.100 ms, thay ease-out đi 96% trong nửa thời gian.
  `FlowPaperLayer` tạo một epoch theo screenKey trong layout effect. Placement
  gán WAAPI currentTime theo epoch; controller lấy cùng epoch và chỉ hẹn timer
  cho thời gian còn lại. Effect/decode trễ vào pose theo clock, không restart;
  khởi tạo quá hạn chọn endpoint, không tạo motion/timer muộn.
- Giữ 33 pose/30 fps/thứ tự/hai endpoint; chưa làm retiming từng pose của bước 4.
  Giữ chữ/form, anchor cuối S01/S02, timing reveal các thành phần S02 và UI
  tương tác ngay. Cùng img/source S00/S01, interrupt snapshot, resize cleanup,
  hidden-tab deadline, direct/keyboard/reduced static, pointer/focus giữ.

Source đổi: `src/stage/paperTiming.js`, `paperPlayback.js`, `FlowPaperLayer.jsx`
và test `scripts/test-paper-playback.mjs`. Không đổi CSS/matte/source ảnh,
không Blender/thư viện/API/backend, không commit/push.

## Bằng chứng

- `baseline.json`, `before/`, `PLAN.md`: checkpoint và source trước sửa.
- `timing-profiles.json`, `timing-curves.png`: tiến độ tính từ code, không phải
  screenshot UI hoặc phép đo FPS thực. Ở nửa thời gian, hero 64,88%, fold 57,30%.
- `css-parity.json`: 808 mẫu giải ngược Bezier CSS độc lập khớp polynomial JS,
  sai số tiến độ tối đa 1,50e-15; không kiểm engine WAAPI của trình duyệt.
- `tests.txt`: 34/34 Node tests đạt. Có monotonic/no overshoot/C1, mốc đã chốt,
  tỷ lệ/đường đi một điểm nhìn thấy trên pose đầu, exact target, epoch trễ,
  decode + effect trễ, quá hạn và các ca cleanup/hidden/reduced cũ. DOM/clock/
  Image/canvas/WAAPI/geometry giả lập không thay kiểm browser.
- `build.txt`, `verify.txt`: build 1.984 modules và verify 48 asset đạt;
  nguyên 68 file alpha/manifest theo baseline, không đổi study.
- PREVIEW 19.850.996 byte, SHA256
  `3477f2b7de18814a039f197dfa937ddaf5389600689b7e8fc30c7214e31a31cc`.
  Study vẫn `440635ea1b6886625265d7a8639b2a713468708218cf1517e7fd7f51243c4f80`.
  `source.diff` và `verification.json` giữ phạm vi/kết quả cuối.

## Còn chờ duyệt

Chưa native Chrome playback/layout/FPS/zoom/focus/rapid navigation hoặc user nghiệm
thu. Không dùng server/CDP/surface khác để vượt chặn file. Giới hạn crop/matte/
bóng của nguồn và 33 pose rời rạc còn nguyên; timing mới không tạo pose trung gian.
Resize giữa motion vẫn kết thúc placement về target mới như bản trước.

Mở PREVIEW tại S00, chuyển S01/quay lại khi đang đi rồi tiếp S02 để duyệt nhịp.
Không có đổi ảnh ở cuối S00/S01; paper fold kết thúc 1.100 ms sau layout commit.
Reveal danh sách S02 giữ timing trước, không thuộc deadline riêng của artwork.
Nếu vẫn thấy bước nhảy pose, bước tiếp là user giao bước 4 để retime/chọn thêm pose,
không tự tăng frame hoặc kéo dài transition trong lượt này.
