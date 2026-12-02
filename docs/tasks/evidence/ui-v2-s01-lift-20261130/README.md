# Nâng artwork S01 sau review vị trí

30/11/2026, FE Developer/author, branch `feat/integrate-ui-walkthrough-v2-stage1`, HEAD `7c1007f` + WIP local. User yêu cầu analyze vị trí lý tưởng rồi nhích artwork góc trái dưới lên. Tiếp nối [packet S01](../ui-v2-s01-20261130/README.md); packet cũ/fingerprint giữ làm lịch sử, không đại diện source sau refine này.

## Phân tích và quyết định

Đã xem native product `/login` trước/sau ở1440×915 và1366×650; đọc `fitEntryLoginPaper`, CSS anchor/copy và kiểm1920×1080. Tại1440×915, alpha trên bắt đầu y474, đoạn mô tả kết thúc y329: khoảng hở145px, ảnh vượt đáy khoảng105px. Nâng khoảng46px vẫn còn gần100px dưới chữ và giảm phần bị cắt. Tại1366×650, khoảng hở ban đầu chỉ khoảng54px nên không áp cùng mức nâng cố định.

`fitEntryLoginPaper` tính scale như trước rồi mới nâng `min(48px, 5% hostHeight, safeTop-anchorTop+12px)`, chặn giá trị âm. Anchor theo sau copy với gap tối thiểu45px trong CSS hiện hành; chỉ dùng thêm tối đa12px của vùng này để còn khoảng33px ở màn thấp. Tính sau scale để ảnh không lớn thêm và phủ lại phần vừa nâng. Giữ x/scale, Hero geometry và timeline780ms.

## Native sau sửa

| Viewport | Nâng | Image rect top / bottom | Kết quả |
| --- | --- | --- | --- |
|1440×915 |45,75px |423,14 /974,63 | Alpha top≈428,24; cách mô tả≈99,24px; kích thước980,42×551,49 không đổi |
|1366×650 |≈20,73px |312,27 /713,76 | Alpha top≈315,99; cách mô tả≈32,89px; kích thước713,76×401,49 không đổi |
|1920×1080 |48px |506,36 /1057,85 | Không overlap copy/controls, không overflow ngang |

1440/1366 đã xem screenshot trong tool, chưa lưu ảnh artifact. Card Login giữ vị trí. Pointer S01→S00→S01 kết thúc tại rect mới1440×915, transform none, console error log rỗng. Viewport override reset, tab preview giữ tại `http://127.0.0.1:3014/login`; Vite product đã mở lại do server lượt trước dừng. Không host prototype hoặc dùng surface khác vượt file URL block.

## Checks

- Focused `node --test src/AppEntry.test.js src/features/entry/*.test.js`:21pass. Điều chỉnh assertion alpha registration trong test sẵn có, không thêm test lặp style.
- Full frontend run [tests.txt](tests.txt):649pass,1file failure do Node báo không tìm thấy `micromark-util-edit-map/index.js` khi nạp AppHelp. File vẫn có khi kiểm sau run; chưa xác định nguyên nhân lỗi nạp một lần này. Chạy lại đúng `node --test src/AppHelp.test.js`:10/10pass, không thay code/dependency, xem [app-help-retry.txt](app-help-retry.txt). Như vậy659tests có kết quả pass qua hai lượt, không nhận full run đầu đã xanh hoặc nguyên nhân đã sửa.
- Lint max-warnings0 đạt: [lint.txt](lint.txt). Build đạt: [build.txt](build.txt),1950modules; chunk-size warning còn như trước. Build xong kiểm3asset output SHA256 khớp manifest, không đổi byte ảnh.
- Source runtime chỉ đổi `entryPaperGeometry.js`; SHA256 candidate ở [source-sha256.json](source-sha256.json). Không thay assets/package/Auth/prototype, không stage/commit/push. Native OAuth, zoom200/reduced và nghiệm thu Designer/user vẫn theo phần pending của packet S01 trước.
