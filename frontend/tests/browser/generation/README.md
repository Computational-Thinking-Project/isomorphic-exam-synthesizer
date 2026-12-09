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
| partial-unknown | Dùng với screen=s05: partial không progress/snapshot từng slot; không suy thành0hoặc mọi slot failed; retry khôi phục dữ liệu mô phỏng |
| failed | Lỗi job, retry khôi phục lượt mới |
| generated | Dùng với screen=s05: mở lại generated, CTA thủ công và không replay script |
| disconnect | Giữ snapshot; đọc lại trạng thái và reconnect |
| history | Callback resync với snapshot mock |
| warning | Cảnh báo candidate S06; S05 không còn render danh sách warning SSE |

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

## PR139 regression — 04/12/2026

Candidate code `0cb6eae`: elapsed vẫn12360ms, copy AI “Phân tích cấu trúc đề gốc” /
“Tạo câu hỏi tương tự” / “Chuẩn bị nội dung để duyệt”; shuffle-only dùng đề gốc /
bản sao / bản xem. Không tick hoặc “Đã…” theo timer;3dòng dịu màu, dòng chờ thứ4.

- Unknown dialog: —/5 + Chưa có dữ liệu mỗi mã; không fake0/5, không danh sáchslotlỗi.
- Partial:9/10 thật, Ít nhất4/5 khi coverage mã102 chưa đủ; explicit failed/missing
  có regression model/view/controller riêng, không coi absent là failure.
- Generating100% AI N4: vẫn Stage2 sau đủ nhịp; shuffle-only N1 không copy AI/shuffle
  khẳng định khi cờ shuffle tắt. Kiểm preview/copy và CTA ở ba desktop theo matrix.
- Native đã xem unknown/modal1366×650, recovery/partial/shuffle1440×915, AI1366×650/
  1920×1080. Dialog showModal/Shift+Tab/Tab/Escape/focus return và0consoleerror quan sát.
- Chưa xác minh true zoom200%, native reduced/hidden matrix hoặc Auth/API thật.
  Viewport override không thay browserzoom. Deferred recovery isolation dùng unit
  controller, không nhận đã tái hiện race native. [Packet](../../../../docs/tasks/evidence/ui-v2-s05/README.md#pr-139-follow-up--04122026).

## CSS 3D S05 → S06 & dọn video nền cũ — 07/12/2026

- Sau migration S05 sang Canvas 2D (`44a473a`) và S06 sang 2 thẻ phẳng CSS 3D (`0755e9f`,
  `e4d3cff`), không còn MP4/lease ở `GenerationProgressView` hay `s05-s06-transition/`.
- Nhịp scene arrival S06 mới: `4400ms` (xoay CSS 3D `0–2200ms`, trái `2200–2560ms`,
  sweep phải `2700–4100ms`, kết thúc phẳng `transform: none`).
