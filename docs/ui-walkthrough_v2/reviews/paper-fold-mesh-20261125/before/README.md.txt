# UI Walkthrough v2 — Paper Atelier (S00 đến S05)

Gói giao diện thử nghiệm này đưa trọn bộ thiết kế **Paper Atelier** từ Figma (`nHswO8ZzqeHIOOucNBY3OO`, `Page 1`) vào mã nguồn React/Vite kèm bản đóng gói độc lập `PREVIEW.html` để kiểm tra hiển thị hình ảnh 3D, hiệu ứng chuyển cảnh mặt bàn 60fps và mạch tương tác `S00 → S05` mà **không cần nối API hay sửa mã nguồn ứng dụng chính (`frontend/`)**.

## Cách mở xem ngay (khuyên dùng cho Chrome)

- Mở trực tiếp [index.html](index.html) bằng Chrome từ trình quản lý file để chọn luồng đầy đủ (`S00`) hoặc nhảy thẳng từng trạng thái.
- Hoặc mở thẳng [PREVIEW.html](PREVIEW.html) (tự nhúng toàn bộ CSS, JS và 14 ảnh PNG 3D bên trong, không cần server). Fonts Google vẫn cần mạng nếu chưa được browser cache.
- Mẹo khi test: nhấn phím **`D`** để bật/tắt thanh chuyển nhanh giữa `S00..S05`, đổi số lượng mã đề (`1..4`) hoặc chạy lại chuyển cảnh; thêm `?view=clean` vào cuối URL nếu muốn ẩn công cụ test.

## Quy chuẩn thiết kế đã tuân thủ

1. **Desktop-only:** khung fluid `100dvh`, tối thiểu `620px`, nội dung tối đa `1440px`, chữ hiển thị 1:1; không scale toàn trang và không có mobile layout.
2. **14 asset PNG 3D + 1 SVG kẹp giấy đồng cục bộ** đặt trong `assets/`: 12 PNG từ bộ Figma hiện có và 2 pose giấy trung gian do AI tạo. Không dùng URL tạm Figma.
3. **Không dùng ký tự dấu chấm giữa** trong toàn bộ giao diện và mã nguồn của `ui-walkthrough_v2`; **không dùng chữ in nghiêng** trên các màn hình chức năng (`S03–S05` và màn đích).
4. **Adaptive Density ở S05:** chọn `1–2` mã đề dùng dải cỡ lớn `Size=Large (124px)`, chọn `3–4` mã đề tự động thu gọn về `Size=Compact (62px)` vừa khít cùng vùng nhìn.

## Build lại `PREVIEW.html` từ source `src/`

Trong `docs/ui-walkthrough_v2` đã cài `framer-motion` (trọn bộ React/Vite/Tailwind còn lại được [vite.config.mjs](vite.config.mjs) trỏ trực tiếp về `../../frontend/node_modules/`).

```powershell
# Chạy dev server để xem live 60fps với Framer Motion
npm run dev

# Đóng gói lại PREVIEW.html tự chứa toàn bộ PNG + kiểm chứng tự động
npm run build
npm run verify
```

## Giới hạn bản test

- Toàn bộ luồng từ `S01` đến `S05` sử dụng dữ liệu mẫu 5 câu Đại số không hình vẽ và bộ đếm mô phỏng trong bộ nhớ tab; chưa có đăng nhập Supabase thật, parser tệp thật, AI sinh đề thật hay xuất PDF.
- Khi bấm **"Bắt đầu duyệt"** ở `S05`, màn hình đi tới trang tóm tắt hoàn tất luồng `S00–S05` (`Summary`) để quay lại `S05` hoặc về `S02` (chờ đợt thiết kế mới cho `S06–S08`).

## Chuyển cảnh S01 sang S02 (25/11/2026)

**Cập nhật bố cục S01:** cụm chữ bên trái ở trên, artwork có vùng riêng phía dưới và co đều theo khoảng trống. Giữ nguyên card đăng nhập. [Bàn giao bố cục và artifact mới nhất](reviews/s01-left-layout-20261125/README.md); chưa kiểm trực quan lại trong Chrome.

- Card đăng nhập và phần giới thiệu thoát trong 220ms. Logo dùng cùng một node; Google CTA không bay thành nút Tạo bộ đề.
- Đo artwork đang hiển thị ở S01 và anchor quạt giấy S02, blend qua hai pose trung gian. Pha giấy chạy từ 100 đến 900ms; title từ 280ms, toolbar từ 340ms, ba thẻ từ 430ms lệch nhau 80ms. Toàn cảnh ổn định khoảng 1100ms theo cấu hình.
- Chuyển bằng bàn phím hoặc bật reduced motion bỏ pha gập trang trí. Thiếu ảnh dùng endpoint blend hoặc vào ngay trạng thái đích. Resize và ẩn tab kết thúc pha giấy; rời màn hủy callback/timer.
- Tham khảo clip Gemini do user cung cấp. Đây là mô phỏng blend các ảnh raster, không phải mesh giấy 3D hay video AI chạy trong giao diện.
- [Plan, baseline và bằng chứng](reviews/s01-s02-paper-transition-20261125/README.md). Chưa kiểm motion/geometry/focus thực trong Chrome: công cụ browser từ chối URL file cục bộ; không dùng server hoặc surface khác để vượt chặn.
