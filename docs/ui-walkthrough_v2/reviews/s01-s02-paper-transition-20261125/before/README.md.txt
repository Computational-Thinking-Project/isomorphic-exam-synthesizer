# UI Walkthrough v2 — Paper Atelier (S00 đến S05)

Gói giao diện thử nghiệm này đưa trọn bộ thiết kế **Paper Atelier** từ Figma (`nHswO8ZzqeHIOOucNBY3OO`, `Page 1`) vào mã nguồn React/Vite kèm bản đóng gói độc lập `PREVIEW.html` để kiểm tra hiển thị hình ảnh 3D, hiệu ứng chuyển cảnh mặt bàn 60fps và mạch tương tác `S00 → S05` mà **không cần nối API hay sửa mã nguồn ứng dụng chính (`frontend/`)**.

## Cách mở xem ngay (khuyên dùng cho Chrome)

- Mở trực tiếp [index.html](index.html) bằng Chrome từ trình quản lý file để chọn luồng đầy đủ (`S00`) hoặc nhảy thẳng từng trạng thái.
- Hoặc mở thẳng [PREVIEW.html](PREVIEW.html) (tự nhúng toàn bộ CSS, JS và 12 ảnh PNG 3D bên trong, không cần server).
- Mẹo khi test: nhấn phím **`D`** để bật/tắt thanh chuyển nhanh giữa `S00..S05`, đổi số lượng mã đề (`1..4`) hoặc chạy lại chuyển cảnh; thêm `?view=clean` vào cuối URL nếu muốn ẩn công cụ test.

## Quy chuẩn thiết kế đã tuân thủ

1. **Desktop-only (`1440×915`):** tự động căn giữa trên nền bàn giấy kem ấm và tự co tỷ lệ gọn gàng nếu cửa sổ hẹp hơn `1440px`.
2. **Đủ 12 asset PNG 3D + 1 SVG kẹp giấy đồng cục bộ** đặt trong `assets/` (không dùng bất kỳ URL tạm nào từ Figma).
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
