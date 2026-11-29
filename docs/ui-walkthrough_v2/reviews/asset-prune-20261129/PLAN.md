# Dọn element/asset cũ - 29/11/2026

User giao nêu bộ đang dùng và lọc bỏ element cũ trong walkthrough_v2.
Giữ source/UI/timing hiện hành; không commit/push hoặc sửa ngoài scope.

Runtime: 47 ảnh/SVG nhập từ source (33 alpha960, 1 start1440, 13 PNG/SVG gồm
2 fallback). Giữ600frame gốc/clean,33alpha nguồn và manifests, guide/mask,
calibration/license cần tái xử lý, review cuối và log/handoff/hash.

Bỏ đúng allowlist manifest: MP4/poster runtime đục cũ/ui-v002 review cũ,
study mesh và link/generator, v001 generators đã hết dùng, rejected pilots,
ảnh debug, snapshots media trước polish/refine, alpha-final copies byte-identical
với alpha-sheet. Không giữ backup media vừa xóa trong folder khác.

Giữ metadata ui-v003 nguyên byte trong review này cho provenance/mapping;
đổi script đọc mapping sang metadata lưu trữ. Verifier kiểm poster cũ bằng hash
thay đọc file đã bỏ; không bỏ checks asset hiện hành. Bỏ study khỏi builder và
verifier, kiểm không tái tạo study/opaque runtime. Launcher chỉ dẫn PREVIEW.

Trước xóa: resolve từng absolute path trong walkthrough, cấm reparse point,
đối chiếu SHA256 và không nằm trong runtime set; native PowerShell Remove-Item
chỉ từng file allowlist, thư mục chỉ xóa khi rỗng. Sau xóa audit 681 kept assets,
static imports/HTML references,38motiontests/build/verify. PREVIEW phải giữ byte
nếu code UI không đổi. Cập nhật catalog/README/HANDOFF; native QA không mới.
