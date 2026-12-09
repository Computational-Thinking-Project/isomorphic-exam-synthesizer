# S07 Local Browser Fixture

Fixture cục bộ cho màn hình S07 (`Stage3PreviewPage`) và biên nhận phê duyệt (`ExtFinalizePage`), chạy hoàn toàn offline trên dữ liệu mock không gọi API thật.

## Khởi chạy

```powershell
node frontend/tests/browser/preview/server.mjs
```

Mặc định phục vụ tại `http://127.0.0.1:3021/session/11111111-1111-4111-8111-111111111111/stage3/preview`.

### Các kịch bản (`?scenario=`)

- `default`: bản xem trước ở trạng thái `reviewed`, hỗ trợ chỉnh sửa và lưu metadata inline (`preview_revision` tăng sau mỗi lần lưu), chuyển tab mã đề, bật/tắt `Đề học sinh` / `Bản giáo viên`, mở `Bảng đáp án` và modal `Phê duyệt & Khóa đề`.
- `locked`: trạng thái đã phê duyệt (`approved`), ẩn nút sửa metadata và hiển thị nút `Đi đến xuất đề`.
- `loading`: giữ trạng thái loading để kiểm tra `AtelierSkeleton`.
- `saved`: hiển thị màn biên nhận `ExtFinalizePage` sau khi phê duyệt.

## Kết quả kiểm tra cục bộ (08/12/2026)

- Unit test (`node --test src/features/stage3-preview/*.test.js`): **67/67 pass**.
- Browser fixture (`http://127.0.0.1:3021/`, `0` console error, `0` failed requests):
  - `1440×915`, `1366×650`, `1920×1080`: header 2 đầu cân đối, Split Desk 2 cột (`348px` + `minmax(0, 1fr)`), không tràn ngang; sửa & lưu metadata inline cập nhật `s07-live-paper-header` tức thì; chuyển tab mã đề, bật/tắt `Đề học sinh` / `Bản giáo viên` và `Bảng đáp án` vừa gọn trong khung giấy (`.s07-matrix-scroll` `932px <= 933.6px`).
  - `768×1024`: tự gập gọn thành 1 cột (`.s07-folio` trên, `.s07-sheet-column` dưới), không tràn ngang.
  - `?scenario=locked`: ẩn `btn-edit-metadata`, hiển thị pill `Đã phê duyệt & Khóa đề` cách thoáng `Đề đã khóa` và nút `Đi đến xuất đề`.
  - `?scenario=saved`: biên nhận Paper Atelier hiển thị rõ thông tin bộ đề, mã đề `101`/`102` và 2 nút hành động cách `12px`.

