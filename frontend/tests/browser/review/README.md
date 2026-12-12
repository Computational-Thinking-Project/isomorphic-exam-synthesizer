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
| long | 40 câu, nội dung và lời giải dài, tab mã ALG-B, cuộn độc lập hai thẻ, chuyển nhóm câu bằng mũi tên |
| warning | Fallback/validation warning vẫn đọc được và được duyệt |
| partial | Missing candidate, nguồn vẫn đọc được, read-only và sinh bù cấp phiên |
| recovery | Regenerating, recovery và kiểm tra lại |
| readonly | Chỉ đọc, inspection vẫn mở được, không có mutation |
| shuffle | Bản sao chỉ đọc, Thử xác nhận lại và destination Preview |
| approved | Server ready/reviewed, nút Rà bộ đề bật |
| locked | 423 và detail exported, CTA Export/Preview chỉ đọc |
| generating | 409 chưa đủ điều kiện, đường về tiến trình |
| sync-error | Mutation đã commit nhưng GET đầu lỗi; khóa ghi đến khi đọc lại |

### Kiểm thanh câu và con trỏ

Thêm `&count=41` vào query để đổi số câu của fixture (1–100). Thử ở 1366×650,
1440×915, 1920×1080 và zoom 200%.

- Với `?scenario=default&count=1`, không có mũi tên. Nút thao tác được có con trỏ bàn tay.
- Với `?scenario=long&count=41&n=4`, chọn mã thứ hai rồi bấm mũi tên phải.
  Chỉ dải số trượt trong khung, hai thẻ và mã đang duyệt giữ nguyên. Không cuộn ngang.
  Đổi chiều liên tục và kiểm nhóm cuối. Mũi tên ở giới hạn bị khóa và có con trỏ cấm.
- Tab tới câu trong nhóm đang xem. Dùng Home, End và phím ngang để chọn câu.
  Kiểm focus, trạng thái từng câu và tự chuyển nhóm sau khi duyệt hết các mã của một câu.
  Đổi chiều rộng cửa sổ để kiểm tra câu đang chọn vẫn trong khung.
- Bật giảm chuyển động để kiểm đổi nhóm tức thời. Với `?scenario=readonly&count=40`,
  kiểm vẫn chuyển nhóm, đọc lời giải và giữ nguyên quyền chỉ đọc.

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

## S06 header stepper alignment — 04/12/2026

Commit C1 `db0a5a7` (`refactor(stage3): align S06 progress stepper with stage1 and stage2`)
trên nhánh `feat/integrate-ui-walkthrough-v2-stage2`:
- `ol.stage3-flow-stepper` đổi `aria-label="Tiến trình tạo đề"`, wording đồng bộ
  `Chuẩn bị đề gốc` → `Cấu hình và tạo mã` → `03 Duyệt và sử dụng` (chỉ bước 03 có
  `aria-current="step"`), font `Plus Jakarta Sans` `13px` (`500`/`600`), vòng tròn check
  `22×22` `#FBF7EE`/`#AA6627`, pill espresso `#221D18`/`#FBF7EE` + số `#E39B56`, kèm
  `.stage3-review-workspace .sr-only` để chữ `.sr-only` không lộ trong fixture `configFile: false`.
- Kiểm trực quan trên `127.0.0.1:3020` ở `1366×650`, `1440×915` và `1920×1080`: `0` console error,
  `overflow-x: clip` không tràn ngang, stepper một hàng (`516.16×29.5px`), khoảng cách tối thiểu
  `192.35px` ở `1366×650` giữa `Thư viện đề` và `BrandLogo`, `.sr-only` (`01`, `02`, `h1`,
  `badge`) ẩn hoàn toàn trên màn hình.
- Giới hạn fixture: mock snapshot local, chưa kiểm trên live API/Auth hoặc true zoom `200%`. Server
  `3020` đã tắt sau khi kiểm.

## S06 question navigation and progress layout — 12/12/2026

- `9652d37c` giới hạn thanh chọn câu ở tối đa 5 tag mỗi nhóm. Số nhóm và sức chứa vẫn
  thích ứng với chiều rộng thực của thanh. Các mũi tên chỉ xuất hiện khi có nhóm khác.
- `696e0ddb` đặt thanh câu và thanh tiến độ cùng hàng khi vùng trên đủ rộng. Container
  query chuyển thành hai hàng khi thiếu chỗ, thanh tiến độ nằm trên thanh câu. Cảnh báo
  và thông báo phục hồi tiếp tục chiếm hàng riêng.
- C3 đồng bộ skeleton tải với bố cục này và hiển thị 5 tag.
- Kiểm DOM/unit là bằng chứng bố cục cấu trúc. Kiểm native tại các viewport desktop và
  zoom lớn cần được ghi riêng, không suy ra từ test.

## S06 2 thẻ phẳng & CSS 3D arrival — 07/12/2026

Commits C1 `0755e9f` và C2 `e4d3cff` trên nhánh `feat/frontend-vector-migration-v2`:
- Hai thẻ S06 nằm phẳng ở trạng thái nghỉ (`transform: none`, bỏ `rotateY(±8deg)` / `±4deg`);
  S05 → S06 arrival chạy hoàn toàn bằng CSS 3D (`strategy: "css-cards"`, bỏ toàn bộ video MP4
  và `ReviewArrivalLayer`), tổng scene `4400ms`: xoay mượt `0–2200ms` (+108°/-102° → 0°),
  fade thẻ trái `2200–2560ms`, sweep gương phải `2700–4100ms`, hoàn tất `4400ms`.
- `arrivalObservations.js` cập nhật các mốc `[0, 1200, 2200, 2600, 2700, 3400, 4100]`.
- Đã kiểm trên `127.0.0.1:3020` ở `1366×650`, `1440×915`, `1920×1080` (tĩnh) và `1440×915`
  (`?arrival=1` full run + interrupt click giữa pha xoay + chuyển tab `#ALG-B`): `0` console
  error, `0` request `.mp4`, `[data-review-arrival-media]` = `0`, thẻ settle phẳng hoàn toàn.
- Ghi chú sandbox: browser sandbox dải `<script>` nên đọc DOM/style trực tiếp thay cho
  `script[data-arrival-observations]`; chưa kiểm trên live API/Auth hoặc true zoom `200%`.
  Server `3020` đã tắt sau kiểm.
