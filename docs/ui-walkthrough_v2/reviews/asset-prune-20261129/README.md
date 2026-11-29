# Dọn element và asset không dùng - 29/11/2026

> Build sau dọn đã được chạy lại thành công ở lượt chuẩn bị commit. Xem
> [kiểm mới](../publication-20261129/README.md); trạng thái build lỗi dưới đây
> là snapshot lịch sử. Chẩn đoán process và stack dump gốc chỉ lưu local,
> không nằm trong gói Git; các kết quả tóm tắt vẫn được giữ.

User giao xác định bộ asset hiện hành và lọc bỏ element cũ trong walkthrough_v2,
sau đó hỏi tiến trình giữ thư mục Blender. Không sửa UI, backend hoặc Figma,
không commit/push. [Danh mục hiện hành](../../ASSETS.md) là điểm vào chính.

## Đã dọn

279 file, 121.994.403 byte: MP4/poster đục ui-v003; runtime8giây ui-v002 trong
review; study mesh giấy cũ, generator và link launcher; script pipeline v001 đã
hết dùng; rejected pilots/debug/samples; media trước polish/refine; alpha-final
copies trùng byte với alpha-sheet. Không sao chép media đã xóa sang folder khác.
`manifest.json` ghi từng file/bytes/SHA256 trước khi bỏ và hash681asset giữ lại.

Runtime không đổi:47binary (33alpha960 +1start1440 +12PNG +1SVG), manifest và
nguồn xác thực vẫn đủ. Giữ600frame gốc/clean,33matte nguồn, masks/guides,
calibration/licenses, review cuối và lịch sử metadata. Hai PNG giấy gốc vẫn là
fallback đang được import; không xóa như asset chết.

Metadata ui-v003 được giữ nguyên byte ở `retired-ui-v003-manifest.json` cho
mapping/provenance; ui-v002 metadata ở `retired-ui-v002-manifest.json`.
Hai script matte đọc mapping từ metadata lưu trữ mới. Verifier nhận diện poster
cũ bằng SHA256 thay đọc file đã bỏ; checks ảnh/manifest hiện hành vẫn giữ.
Builder không import/generate study nữa; launcher dẫn đến transition thật S01.
Verifier v002 không ghi lại nhãn runtime ui-v002 đã lỗi thời.

Các README review cũ có banner lịch sử; link alpha-final được chuyển sang sheet
canonical trùng byte. Source trước sửa tại `before/`; `source.diff` ghi diff
các file đã snapshot. Không có model Blender hoặc runtime3D được đưa trở lại.

## Kiểm

- Hash681asset được giữ khớp toàn bộ;47binary runtime không nằm trong allowlist xóa.
- Resolve từng absolute path trong đúng walkthrough, kiểm SHA256 và reparse
  ancestor trước xóa. Native PowerShell chỉ xóa từng file allowlist; không xóa
  đệ quy một target suy đoán. Thư mục chỉ được xóa sau khi xác minh rỗng.
- 38/38 motion tests đạt (`tests.txt`), Node/DOM/WAAPI giả lập.
- Active module imports, current HTML/media, documentation links, Python AST,
  JavaScript syntax và mapping33frame với archived metadata đã đối chiếu.
- `npm.cmd run verify` đạt48asset (`verify.txt`). PREVIEW byte-identical:
  19.851.325byte/SHA256 `5cbde11cd449cf551d038bd65b5762637cd4ee85f6a21f97265f82a602259879`.
- Build đã thử, chưa đạt trong lượt dọn: lần đầu process exception, retry giảm
  parallel/GC lỗi VirtualAlloc errno1455. Log `build-first-failure.txt` và
  `build.txt`. Lượt ngoài sandbox bị ngắt/mất session khi user gửi yêu cầu mới,
  không có kết quả đủ xác nhận nên không nhận build pass.
  Artifact cũ hợp lệ và không đổi; verify không thay bằng chứng rebuild.

## Thư mục Blender bị giữ

Xóa thư mục rỗng trong sandbox ban đầu báo đang được tiến trình khác dùng.
User yêu cầu xác định PID. `Find-FolderUsers.ps1` dùng truy vấn file-handle47 của
Windows, không đọc nội dung file hoặc đóng handle thuộc process khác. Probe
delete-share không đặt delete-on-close/file disposition. `folder-users.json`
ghi hai thư mục không có PID trả về, status0 và DeleteShareError0.

Ngoài sandbox thấy310process và không có blender.exe. Không xác định được PID
gây lỗi ở thời điểm ban đầu; không kết luận đó là Blender. Sau kiểm tra đã xóa
được đúng hai thư mục rỗng `assets/blender/s01-s02` và `assets/blender` ngoài
sandbox, không dừng/đóng ứng dụng nào. Không còn thư mục Blender trong gói.

Chưa native Chrome/visual/playback QA mới. Bước tiếp build lại khi đủ bộ nhớ;
không sửa bundle tay hoặc đổi UI để lấp lỗi môi trường. Giới hạn matte/crop,
mock dữ liệu và Google Fonts của bản UI trước vẫn giữ.
