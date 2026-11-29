# S01 - phóng giấy theo vùng artwork

> Lịch sử candidate contain và build lỗi bộ nhớ. User đã giao chỉnh tiếp theo
> Figma; bản mới được build/verify thành công tại
> [S01 Figma layout](../s01-figma-layout-20261129/README.md). Giữ log/hash dưới
> đây như checkpoint cũ, không dùng để ghi đè PREVIEW mới.

User gửi ảnh khoanh vùng dưới mô tả ở cột trái và yêu cầu tăng size giấy.
Chỉ sửa prototype, giữ ảnh nguồn/alpha, nhịp 780/1100 ms, S00 và target S02.

- `S01Login.jsx`: hàng artwork dùng chiều rộng cột trái sẵn có; giới hạn 540px
  chuyển sang riêng khối chữ nên heading/mô tả không đổi ngắt dòng theo chủ đích.
  Gap chữ/artwork từ clamp(24px,4vh,40px) về clamp(16px,2vh,24px).
- `fitLoginPaperRect`: fit vùng có nội dung [255,5,960,540] trên canvas960x540,
  uniform scale theo min(anchorWidth/705, anchorHeight/535), căn giữa visible
  bounds rồi bù khoảng trống alpha ở trái/trên. Không crop thêm hoặc sửa ảnh.
- `FlowPaperLayer`: chỉ S01 dùng fit mới. Cùng layer di chuyển từ S00 tới target
  lớn hơn rồi giữ; S01/S02 khởi đầu từ rectangle đó và gập về target S02 cũ.
  Direct/keyboard/reduced dùng cùng fit tĩnh; form/CTA và UI logic giữ.

`baseline.json`/`before/`/`PLAN.md` giữ checkpoint trước sửa. `tests.txt` có 36/36
Node tests đạt, thêm 20 anchor cao/thấp về visible bounds/contain/aspect/center,
target S01 lớn và continuity tới S02. DOM/clock/WAAPI giả lập, chưa native browser.
`geometry-examples.json` dùng anchor tổng hợp, không phải kích thước DOM đo thật;
ví dụ 725x380 tăng khoảng 26% so với fit cả canvas trong anchor540 cũ.

Build/PREVIEW: xem `verification.json` và `build.txt` cho kết quả cuối.
Hai lượt build đầu gặp thiếu bộ nhớ Windows (VirtualAlloc errno1455), kể cả khi
giảm mức song song; log giữ riêng. Verify khi build chưa thành công chỉ đọc bản
PREVIEW trước, không chứng minh source mới đã đóng gói. Không sửa dist/bundle tay.
Lượt ngoài sandbox cuối cũng thiếu bộ nhớ (allocation 7.123.840 bytes, vite exit
3221226505). Source mới chưa đóng gói. PREVIEW giữ 19.850.996 byte/SHA256
`3477f2b7de18814a039f197dfa937ddaf5389600689b7e8fc30c7214e31a31cc` của bản trước.

## Đối chiếu Figma theo yêu cầu tiếp theo

Đã đọc metadata, screenshot S01 `11:62`, S00 `4:2` và property ảnh `11:65`/`4:3`
trên file `nHswO8ZzqeHIOOucNBY3OO`, session `8512dfdd-3a0e-4597-ab05-01958a180144`.
Chỉ đọc, không sửa Figma hoặc chỉnh thêm source từ kết quả đối chiếu.

Figma S01 1440x915: layer ảnh x=-215/y=432, 980x623/FIT/opacity0.78, frame clip.
S00/S01 cùng imageHash `9a68aa3266f9eaa1088f4b5c6e317447287c2d3b`, 1573x1000.
Vùng giấy alpha>=160 S01 x~49..765, y~474..1036 trước clip; hiện tới y=915,
rộng ~717px (49,8% viewport), cắt ~121px phần đáy giấy. Copy kết thúc y=427,
card x=848/y=308, width480. S01 raw image scale bằng 68,1% của S00.

Source trước sửa fit cả canvas960 vào width<=540: giấy hiện rộng<=396,6px,
chỉ 27,5% trên stage1440, nhỏ hơn rõ so Figma. Source candidate fit visible bounds
vào hàng trống: tăng đúng hướng nhưng còn khác ý đồ Figma (contain trọn vùng giấy,
không cố tình bleed/crop ở đáy; vị trí dọc thích ứng chiều cao).
Nguồn runtime là pose Flow mới, khác silhouette PNG Figma nên không sao chép
kích thước raw980 hoặc opacity0.78 để suy đã khớp hình/độ tương phản.
`figma-comparison.json` ghi dữ kiện/nguồn và phần suy luận; chưa native comparison.

Chưa kiểm Chrome playback/layout/zoom/focus, tương quan đúng vùng khoanh hoặc
user nghiệm thu. Độ phóng tự giới hạn theo chiều cao trống; màn thấp sẽ phóng ít
hơn. Crop/matte/bóng còn như nguồn. Không server/CDP để vượt chặn file, không
commit/push hoặc sửa frontend sản phẩm/backend.
