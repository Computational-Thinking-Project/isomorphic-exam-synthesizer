# S06 Paper-Mirror browser fixture

Từ thư mục `frontend/` trong PowerShell:

```powershell
node tests/browser/review/server.mjs
```

Mở `http://127.0.0.1:3020/`. Port cố định, server sẽ báo lỗi nếu đã bị chiếm.
Ctrl+C để dừng. Fixture dùng route/component/controller product với snapshot adapter mock;
không đăng nhập, gọi API thật, sửa DB hoặc tạo PDF. Reload reset dữ liệu mẫu, còn vị trí
câu/mã có thể được khôi phục từ sessionStorage như product.

Query `?scenario=...&n=4&delay=slow`:

| scenario | Ca kiểm |
| --- | --- |
| default | Pending, Accept/refetch/auto-next trong mã hiện tại; Tạo lại có reasons; Khôi phục nguồn |
| long | 40 câu, nội dung/lời giải dài; tab mã ALG-B; cuộn hai reader và thanh câu |
| warning | Fallback/validation warning vẫn đọc được và được duyệt |
| partial | Missing candidate, nguồn vẫn đọc được, read-only và sinh bù cấp phiên |
| recovery | Regenerating, recovery và kiểm tra lại |
| readonly | Chỉ đọc, inspection vẫn mở được, không có mutation |
| shuffle | Bản sao chỉ đọc, Thử xác nhận lại và destination Preview |
| approved | Server ready/reviewed, nút Rà bộ đề bật |
| locked | 423 và detail exported, CTA Export/Preview chỉ đọc |
| generating | 409 chưa đủ điều kiện, đường về tiến trình |
| sync-error | Mutation đã commit nhưng GET đầu lỗi; khóa ghi đến khi đọc lại |

Kiểm 1366×650, 1440×915, 1920×1080 và browser zoom200%; N=1/2/4. Ghi browser/version,
viewport, zoom, HEAD/working diff khi chụp. Kiểm Arrow/Home/End đưa focus thật tới câu/mã,
Tab vào reader, đọc hết nội dung dài, focus ring không bị cắt. Inspection phải khóa nền ở
native top layer; Tab/ShiftTab/Escape, hủy không ghi và focus trở về opener.

`delay=slow` giúp đổi câu/mã trong pending Accept; kết quả không được kéo selection ngược.
Kiểm reduced-motion trong browser: đổi nội dung tức thời, không animation140ms.
Fixture không thay native product có Auth/API thật hoặc nghiệm thu visual của user/Designer.
Không dùng fixture/surface khác để vượt chặn Computer Use/browser policy.
# Arrival S05 → S06 — bổ sung 04/12/2026

Giữ các scenario review hiện hành. Query `arrival=1` mở launcher kiểm S06 độc lập;
bấm `Chạy arrival S06` tạo one-use intent và REPLACE vào route product. Không giả
readiness S05; dùng generation fixture3021 để kiểm toàn flow và gate generated.
Direct/reload/Back vẫn tĩnh. Dùng `delay=slow` để kiểm snapshot load chậm;
`scenario=long`, `warning`, `partial`, `readonly`, `locked`, `generating`, `n=1..4`
để kiểm các trạng thái. Partial/error/locked không chờ scene.

`script[data-arrival-observations]` là JSON snapshot DOM/computed styles tại các
mốc thực, không thay timer. Kiểm scene0/chromeopacity1, trái5–5,36s, sweep7,1–8,9s,
complete10s; nhấn Tab hoặc chọn câu/mã giữa scene phải settle trước khi xử lý.
Các profile video product pending mặc định dùng DOM. Play/decode rejection được
kiểm bằng unit lifecycle tests; không gọi DOM fallback là native MP4 acceptance.
