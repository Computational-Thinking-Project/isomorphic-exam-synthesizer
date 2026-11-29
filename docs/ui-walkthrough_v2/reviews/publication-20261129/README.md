# Gói commit UI Walkthrough v2 - 29/11/2026

Nhánh feat/ui-walkthrough_v2, base local b19eb0c. Gói chỉ có prototype này,
không sửa frontend sản phẩm/backend/v1, không push hoặc tạo PR.

Chia theo thứ tự: asset/provenance; UI/transition/tests/build; công cụ xử lý và
review evidence; PREVIEW/launcher/tài liệu. SHA commit thực tế xem git log của
nhánh. Đây là lần đưa folder untracked vào Git, không tái tạo các file đã dọn
để lập một commit delete giả. ASSETS.md là danh mục hiện hành.

Kiểm trước commit: 38/38 motion tests, npm.cmd run build và npm.cmd run verify
đều đạt. Build sau dọn đã thành công ở lượt này; các lỗi thiếu bộ nhớ trong log
trước là lịch sử, không phải lỗi build hiện tại. PREVIEW19.851.325byte/SHA256
5cbde11cd449cf551d038bd65b5762637cd4ee85f6a21f97265f82a602259879, nguyên byte
so với bản UI trước dọn. Log mới build.txt/tests.txt/verify.txt tại folder này.
Chưa native Chrome playback/layout/focus/zoom, chưa Designer/user nghiệm thu.

.gitattributes giữ nguyên byte assets/reviews/PREVIEW, tránh core.autocrlf làm
lệch các SHA256 provenance khi checkout trên máy khác. .gitignore chỉ bỏ qua
chẩn đoán process cục bộ và các stack dump build lỗi đã được tóm tắt trong
verification.json của review tương ứng; không bỏ qua asset nguồn hoặc evidence
kiểm chức năng. Những file local đó vẫn còn trên máy, không đưa vào commit.

Kiểm whitespace nhận CRLF của dữ liệu nguyên byte, giữ dòng trống cuối license
upstream và context-prefix của source.diff; không nới kiểm source UI/scripts.
