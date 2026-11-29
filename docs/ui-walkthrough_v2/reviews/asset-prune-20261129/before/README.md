# UI Walkthrough v2 — Paper Atelier (S00 đến S05)

## Trạng thái hiện tại — 29/11/2026

Theo yêu cầu người dùng, đã gỡ thiết kế dựng bằng Blender khỏi walkthrough:
model, ảnh render, script Blender, renderer GLB/WebGL của S01–S02 và plugin nhúng
GLB. Artwork PNG gốc được giữ làm dự phòng; không đưa lại model Blender.
S00 và S01 dùng chung một ảnh alpha frame 0000 bản 1440×810. Ảnh được phóng theo
vùng giấy hero trước đó, dịch/scale liên tục 780 ms về vùng artwork S01 rồi giữ nguyên;
không có bước đổi ảnh/opacity sau timer. Cùng layer ở hệ tọa độ viewport giữ đúng
vị trí khi stage desktop được căn giữa. S02 dùng frame cuối của bộ Flow alpha.

Đây là gói React/Vite thử nghiệm dùng dữ liệu mẫu, độc lập với `frontend/`.
Chuyển S01 → S02 dùng canvas phát 33 frame alpha 960×540 / 30 fps trong 1,1 giây,
trích đúng mapping 0000–0210 từ bộ matte mới. Runtime lossless WebP RGBA tổng
8.351.014 byte, được nhúng vào PREVIEW; không còn import MP4 hoặc poster nền đục.
Ảnh đầu/cuối dùng chính hai frame alpha (ảnh đầu full-resolution để hero rõ hơn).
Khung artwork trong suốt, không bo góc.
Nạp/giải mã tối đa 3 ảnh đồng thời ở S01, tái dùng qua S02; rời cặp màn thì hủy
queue và bỏ tham chiếu ảnh. Dữ liệu RGBA dự kiến 68.428.800 byte khi giải mã đủ,
không phải phép đo peak memory thực tế. Không cập nhật React state theo từng frame.
Placement khởi động nhẹ, tăng tốc rồi hãm bằng các đoạn Hermite liên tục vận tốc;
S00/S01 đi 5% ở 120 ms, 70% ở 420 ms, 96% ở 660 ms và dừng ở 780 ms.
S01/S02 đi 5% ở 150 ms, 70% ở 650 ms, 97% ở 950 ms và dừng ở 1.100 ms.
Playback và placement cùng epoch từ layout commit, deadline 1,1 giây. Decode/effect trễ nối vào đúng
mốc hiện tại; quá hạn/lỗi dùng ảnh cuối, không phát kéo dài. Thư viện dùng được ngay.
Chưa nhận matte hoặc playback đã được nghiệm thu.

Bước 1-3 đã triển khai theo [bàn giao nhịp motion](reviews/paper-motion-rhythm-20261129/README.md).
Giữ 33 pose phát đều 30 fps; chưa retime từng pose hoặc bổ sung frame của bước 4.
Bounds và các mốc hội tụ/bóng chỉ là phép đọc ảnh 2D, không phải vertex 3D đã track;
chưa bù scale theo silhouette từng frame. S01 phóng theo visible bounds
[255,5,960,540], neo thấp/trái theo Figma: giấy tối đa720px, lấn trái tối đa32px
so anchor, top >=474/915 chiều cao stage và cách copy45-60px tối thiểu.
Cho tràn đáy tối đa min(120px,13vh), co uniform khi desktop thấp. Khối chữ vẫn
giới hạn 540px; form/anchor S02/timing reveal và màu/opacity giữ nguyên.
Xem [bàn giao S01 theo Figma](reviews/s01-figma-layout-20261129/README.md).
Kiểm mới: 38 test logic, build và verify đạt; PREVIEW 19.851.325 byte/SHA256
`5cbde11cd449cf551d038bd65b5762637cd4ee85f6a21f97265f82a602259879`.
Lượt build này đã đóng gói cả phần tăng size trước bị lỗi bộ nhớ, không sửa cấu
hình build. Các log thiếu bộ nhớ ở review trước là lịch sử. Chưa kiểm Chrome
playback/layout hoặc user nghiệm thu; geometry giả lập không thay native QA.

## Mở bản xem

- **Thử motion trong UI:** mở [PREVIEW.html](PREVIEW.html), từ S00 tới S01,
  nhấp chuột **Mở thư viện đề để xem thử** hoặc nút Google mô phỏng.
  S01 hiển thị frame đầu, chuyển sang S02 phát một lần rồi giữ frame cuối.
  Truy cập thẳng S02, quay lại từ S03, thao tác bàn phím và reduced motion dùng ảnh tĩnh.
  Đổi tab tạm dừng; nếu quá hạn chuyển màn thì khi trở lại giữ poster cuối.
  Rời màn hủy RAF/timer/queue giải mã. Lỗi decode/canvas dùng ảnh alpha cuối.
  Artwork trang trí không nhận chuột/focus, không khóa UI.

- **Duyệt bản xóa dấu Gemini v002:** [so sánh gốc / v002 và video lịch sử](reviews/paper-video-watermark-20261129/REVIEW.html).
  300 frame mới ở `assets/motion/s01-s02/frames-clean-v002`; clip xem thử dùng
  frame 0000–0210 / 8 giây, có thêm bản đủ 300 frame / 10 giây và video so vùng dấu.
  V002 dùng mặt nạ hẹp và giữ kết quả giống nhau cho ảnh nguồn trùng. Giữ nguyên
  frame gốc; [video v001](reviews/paper-video-watermark-20261128/REVIEW.html) còn trong lịch sử review.
  Còn có thể mềm hoặc lệch cạnh nhỏ khi phóng lớn; chưa duyệt motion hoặc tích hợp PREVIEW.

- **Duyệt video Flow v001:** mở [trang chắt lọc frame](reviews/paper-video-curation-20261128/REVIEW.html).
  Có bản đủ 300 frame và đoạn thử 211 frame / 8 giây. Đây là ứng viên chưa duyệt;
  còn lỗi cắt mép, nền đục và dải giấy trượt khỏi khung. PREVIEW chưa tích hợp video.

- Mở [index.html](index.html) để chọn màn hoặc [PREVIEW.html](PREVIEW.html) để chạy
  gói độc lập, tự nhúng CSS, JS và ảnh. Google Fonts vẫn cần mạng hoặc cache.
- Phím `D` bật/tắt thanh chuyển màn và dữ liệu thử. `?view=clean` ẩn thanh này.
- Bản thử desktop dùng khung tối đa 1440px, chiều cao tối thiểu 620px.
- Reduced motion và chuyển bằng bàn phím dùng các trạng thái tĩnh, không đợi
  renderer 3D hoặc tín hiệu hoàn tất từ model.

## Build và kiểm tra

```powershell
npm run dev
npm run build
npm run verify
npm run test:paper-motion
```

Vite/React/Tailwind dùng dependency hiện có tại `../../frontend/node_modules/`;
Framer Motion được khai báo trong gói này. Không thêm dependency để gỡ Blender.
`verify` kiểm artwork gốc được nhúng, không còn model Blender hoặc runtime GLB,
JavaScript portable hợp lệ, không có dấu chấm giữa hoặc URL asset Figma tạm.
Build giữ cả `PREVIEW.html` và study độc lập.

Runtime tại `assets/motion/s01-s02/ui-alpha-v001`; manifest ghi hash và 33 chỉ số frame nguồn.
Tạo lại bằng `node scripts/prepare-paper-alpha-ui.mjs <đường-dẫn-ffmpeg.exe>` khi
folder chưa tồn tại. Script kiểm hash nguồn alpha và từ chối ghi đè output hoàn chỉnh.
`src/stage/paperAssets.js` import đủ URL ảnh để nhúng portable; `verify` đối chiếu
hash/mapping/đủ 33 payload và kiểm không còn MP4/poster đục trong bundle.
Controller/placement tại `src/stage/paperPlayback.js`, component tại
`src/stage/FlowPaperLayer.jsx`. Test trạng thái phát, lỗi, đổi tab, rời màn,
replay, reduced motion và ResizeObserver bằng môi trường giả lập; không thay thế
kiểm canvas/decode/layout thực trên Chrome.

## Các tài nguyên được giữ

- Artwork PNG/SVG nguồn ở `assets/brand`, `assets/s00-s02`, `assets/s03..s05`.
- Bố cục, typography, màu và tương tác mẫu S00–S05/Summary.
- [PAPER_FOLD_STUDY.html](PAPER_FOLD_STUDY.html): nghiên cứu mesh WebGL viết bằng
  code trước đây, không được dựng bằng Blender và không chạy trong PREVIEW.
  Đây vẫn là study độc lập, không phải chuyển cảnh video đã tích hợp.

## Motion trong assets sau dọn bản cũ — 29/11/2026

Trong `assets/motion/s01-s02/` chỉ giữ:

| Folder | Vai trò |
| --- | --- |
| `ui-alpha-v001` | 33 frame RGBA 960×540 đang được UI import; canvas 1,1 giây |
| `ui-v003` | Video và poster nền đục trước khi nối alpha; giữ lịch sử, không import |
| `frames-clean-v002` | 300 frame đã xử lý, dùng chỉnh sửa/tái xuất |
| `frames-v001` | 300 frame nguồn gốc để tái xử lý |
| `frames-alpha-v001` | 33 frame RGBA nguồn; frame 0000 full-resolution dùng chung S00/S01 |

Đã xóa `frames-clean-v001`, `candidate-v001`, hai pose imagegen trung gian cũ
và spec cũ của chúng; bỏ component bridge không còn được dùng. Metadata chọn
frame v001 chuyển vào review, video đối chiếu lịch sử vẫn được giữ ngoài assets.
Danh sách file đã dọn và hash các nguồn được giữ ở
`reviews/asset-cleanup-20261129/manifest.json`.

Bản runtime 8 giây `ui-v002` đã chuyển vào
`reviews/paper-transition-short-20261129/before-ui-v002/` để đối chiếu, không import vào UI.
Xem [bàn giao rút motion về khoảng chuyển màn](reviews/paper-transition-short-20261129/README.md).

## Bộ alpha 33 frame — 29/11/2026

Đã xuất `assets/motion/s01-s02/frames-alpha-v001` bằng mask/FFmpeg theo lựa chọn
của user, không dùng RGB từ pilot imagegen. Đủ 33 frame đúng mapping ui-v003,
1440×810, lossless WebP RGBA; 13 guide silhouette và nội suy signed-distance cho
20 frame còn lại, tách bóng tiếp xúc khỏi nền kem. Tổng frame 10.490.844 byte.
Đã dùng bộ này làm nguồn xuất runtime alpha 960×540 và nối vào PREVIEW theo yêu
cầu tiếp theo. Xem [bàn giao tích hợp alpha](reviews/paper-alpha-integration-20261129/README.md).

Mở [review so nguồn/alpha và phát thử 1,1 giây](reviews/paper-alpha-20261129/REVIEW.html),
hoặc [sheet nền tối](reviews/paper-alpha-20261129/alpha-sheet-dark.jpg).
33/33 RGB trong lõi giấy đặc giữ nguyên; 300 nguồn và 300 clean không đổi hash.
Viền mảnh, khe hở và độ ổn định khi phát vẫn cần duyệt, đặc biệt 0112–0138 và
mép nhiều lớp phía trên. Chưa kiểm playback trên Chrome hoặc nghiệm thu alpha.

## Giới hạn

Alpha đã nối cho S01/S02; matte còn có thể viền sáng, crop vào mép giấy hoặc sót
nền nhỏ và bóng ước lượng. Crop nguồn không được dựng bù. S00/S01 dùng chung ảnh
đầu alpha; chuyển dạng chỉ bắt đầu S01 → S02. Vùng sửa dấu còn có thể mềm/chênh sắc nhỏ. Motion được tích hợp để duyệt
trên UI, chưa phải nghiệm thu hình ảnh cuối. Chưa kiểm playback/layout trên Chrome
trong lượt tích hợp này.

S01–S05 dùng fixture Đại số và trạng thái mô phỏng trong bộ nhớ. Không có Auth,
parser, Gemini sinh đề hoặc xuất PDF thật. S05 dẫn tới Summary, không nhận các
màn S06–S08 đã được triển khai.

Các model, script và bằng chứng Blender đã chuyển ra ngoài walkthrough tới
`scratch/blender-removal-20261128/` ở gốc repo. Có manifest SHA256 và bản source
trước khi gỡ để khôi phục; thư mục scratch không được Git theo dõi. Các mốc
Blender cũ trong context là lịch sử, không còn mô tả bản đang chạy.
