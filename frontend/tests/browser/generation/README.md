# S05 Glass Mirroring browser fixture

Arrival product hiện hành: S05 fade220ms, UI ngoài thẻ200ms, scene10s; trái5–5,36s,
phải theo sweep7,1–8,9s. MP4 chỉ phát khi profile product verified và khớp geometry;
các profile hiện pending nên dùng DOM rotation, kể cả ba kích thước có media.
DOM snapshot tại `script[data-arrival-observations]` lưu các mốc quan sát thực;
recorder chỉ nằm trong fixture, không điều khiển clock hoặc readiness product.

Chạy từ `frontend/` bằng PowerShell:

```powershell
node tests/browser/generation/server.mjs
```

Mở `http://127.0.0.1:3021/`. Ctrl+C để dừng; port cố định và không tự chiếm port khác.
Fixture dùng PublicEntryShell, Stage2ConfigPage và Stage3ReviewPage thật với adapter mock.
Không gọi Auth/API/AI hoặc sửa DB thật. Luồng bắt đầu ở S04; xác nhận tạo mã để vào S05.
Query `screen=s05` mở thẳng lượt generating; `n=1` đến `n=4` chọn số mã.

| Query scenario | Mục đích |
| --- | --- |
| fast | Dữ liệu xong trước script; vẫn chờ tối thiểu 12,36 giây |
| slow | Dữ liệu xong sau script; chuyển khi server mock xác nhận generated |
| hundred-generating | 100% nhưng còn generating; không tự chuyển |
| partial | Thiếu một câu; poster tĩnh, sinh bù hoặc xem chỉ đọc |
| failed | Lỗi job, retry khôi phục lượt mới |
| generated | Dùng với screen=s05: mở lại generated, CTA thủ công và không replay script |
| disconnect | Giữ snapshot; đọc lại trạng thái và reconnect |
| history | Callback resync với snapshot mock |
| warning | Cảnh báo vẫn hiện ngoài dialog |

`mode=shuffle_only` đổi copy theo bản sao, không hứa đảo thứ tự khi cờ shuffle tắt.
Thử media lỗi bằng Network Request blocking trên chính fixture; reduced motion bằng cài đặt
browser/OS. Không dùng query fixture hoặc timer minh họa như tín hiệu backend thật.

Kiểm 1366×650, 1440×915, 1920×1080, zoom 200% thật; N=1–4, 40 câu ở scenario=long.
Mở Chi tiết trước khi dữ liệu hoàn tất; giữ quá thời gian script rồi đóng: chỉ lúc đóng mới
được handoff. Kiểm native :modal, nền inert, Tab/Shift+Tab/Escape, scroll và trả focus.
Giữ tab visible ít nhất 80 giây ở hundred-generating để kiểm trên 10 vòng video.
Kiểm source bị tháo sau khi rời S05; Back/direct/reload không replay arrival S06.

Fixture mô phỏng tiến độ bằng hook; ticket/EventSource transport được kiểm riêng bởi useSSE.test.js.
Kết quả fixture không thay live Auth/API/AI, kiểm native reduced motion/zoom hoặc nghiệm thu thiết kế.
