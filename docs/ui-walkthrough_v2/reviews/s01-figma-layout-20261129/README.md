# S01 - giấy lớn, neo thấp/trái theo Figma

User giao chỉnh sau đối chiếu screenshot và properties S01 `11:62`, S00 `4:2`
trên Figma `nHswO8ZzqeHIOOucNBY3OO`. Dữ kiện Figma đầy đủ ở review trước
`../s01-paper-fit-20261129/figma-comparison.json`; lượt này không sửa Figma.

## Đã sửa

- `fitLoginPaperRect` dùng vùng giấy alpha>=160 [255,5,960,540] trên canvas960x540.
  Visible width cap720px, lấn trái tối đa32px so anchor nhưng không ra ngoài
  viewport; ranh phải ở trong cột trái. Top >=474/915 chiều cao stage và >=top
  anchor sau copy. Cho bleed đáy tối đa min(120px,13vh), giảm uniform scale khi
  chiều cao còn lại không đủ; không kéo riêng x/y hoặc sửa/crop ảnh nguồn.
- `S01Login` tăng gap giữa copy/artwork lên clamp(45px,5.5vh,60px). Khối chữ vẫn
  max540px, heading/mô tả/form và logic không đổi. Artwork dùng toàn cột trái
  của source candidate trước, đã được đóng gói trong lượt này.
- Placement đọc chiều cao thật của stage để tính neo/crop. Chỉ fit S01 đổi;
  hero S00, target S02, common epoch/780ms/1100ms/33pose/30fps giữ. Direct,
  keyboard/reduced static và interrupt/cleanup giữ. Chưa retime từng pose.
- Giữ màu/opacity hiện tại vì pose Flow và bóng khác PNG Figma; không tự sao
  opacity0.78 của ảnh tham chiếu. Crop hiển thị ở stage; crop/matte có sẵn của
  nguồn không được phục dựng hay retouch trong lượt này.

Khung chuẩn1440x915 với anchor tổng hợp tương ứng cột: visible x47.2..767.2,
y474..1020.38, rộng720px và cắt105.38px đáy. Figma x48.53..765/y474.36..1035.7,
rộng716.47px và cắt120.7px. Đây là so geometry/ảnh, chưa so DOM native.

## Bằng chứng

- `PLAN.md`, `baseline.json`, `before/`: source và artifact trước lượt sửa.
- `tests.txt`: 38/38 Node tests đạt. Có20anchor cao/thấp về copy-safe top,
  ranh phải/crop/aspect, chuẩn Figma, đọc viewportHeight và target liên tục;
  các ca epoch/hidden/late decode/reduced/interrupt cũ vẫn đạt. Clock/DOM/WAAPI/
  Image/canvas giả lập không thay browser playback.
- `geometry.json`: ba anchor tổng hợp, không phải đo DOM hoặc screenshot UI.
- `build-initial.txt`: build1.984 modules đạt ngay lượt này; không cần sửa config,
  không thêm dependency. Candidate contain trước lỗi bộ nhớ vẫn giữ log lịch sử.
- `verify.txt`: 48asset/12PNG,33frame alpha/full-res start/hash/inlineJS đạt.
  68file alpha/manifest và study giữ nguyên SHA256 theo baseline.
- PREVIEW19.851.325byte, SHA256
  `5cbde11cd449cf551d038bd65b5762637cd4ee85f6a21f97265f82a602259879`.
  Study vẫn `440635ea1b6886625265d7a8639b2a713468708218cf1517e7fd7f51243c4f80`.
  `verification.json` và `source.diff` ghi phạm vi cuối.

Nhánh feat/ui-walkthrough_v2/efed79b, toàn walkthrough vẫn untracked. Không
commit/push, sửa frontend sản phẩm/backend hoặc đưa Blender trở lại.

## Còn chờ

Chưa native Chrome geometry/crop/playback/FPS/zoom/focus/rapid navigation và
user nghiệm thu. Không dùng server/CDP/surface khác để vượt chặn file.
Mở PREVIEW mới tại S01 để duyệt size và vùng đáy; tiếp S00->S01->S02 để xem
shared layer từ hero xuống target lớn rồi gập vào library. Màn thấp co nhiều hơn;
không nhận size720 là bất biến trên mọi viewport.
