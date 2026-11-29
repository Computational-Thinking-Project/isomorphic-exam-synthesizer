# Motion đang dùng

Chuyển cảnh hiện có: **S01 → S02 / canvas ui-alpha-v001 / 1,1 giây**.

| Đường dẫn | Dùng cho |
| --- | --- |
| `s01-s02/ui-alpha-v001/` | 33 lossless WebP RGBA 960×540, dùng cho canvas và hai endpoint |
| `s01-s02/ui-v003/` | MP4/poster nền đục trước đó, không import vào UI |
| `s01-s02/frames-clean-v002/` | 300 frame xử lý mới nhất, dùng tái xuất |
| `s01-s02/frames-v001/` | 300 frame nguồn, giữ để chỉnh lại từ gốc |
| `s01-s02/frames-alpha-v001/` | 33 RGBA nguồn; frame 0000 full-resolution là ảnh chung S00/S01 |

Code import ở `src/stage/paperAssets.js` và `FlowPaperLayer.jsx`. Manifest runtime nằm trong `ui-alpha-v001`.
Thời lượng dùng chung với placement/deadline tại `src/stage/paperTiming.js`.
Bản runtime 8 giây nằm ở `reviews/paper-transition-short-20261129/before-ui-v002`, không dùng trong app.
Không đặt bản chọn/review/ảnh xử lý cũ trong assets. Video đối chiếu và metadata
lịch sử nằm ở `reviews/`. Chất lượng hình/motion vẫn đang chờ duyệt cuối.

Bộ alpha dùng mask đồng bộ, giữ RGB lõi giấy đặc và có bóng tiếp xúc bán trong suốt.
Xem `reviews/paper-alpha-20261129/REVIEW.html` để so nguồn/alpha, đổi nền và phát thử
1,1 giây. Kiểm hash/core RGB không chứng minh đường bao đã đúng hoàn toàn.
Handoff runtime: `reviews/paper-alpha-integration-20261129/README.md`.
S00/S01 hiện dùng chung ảnh đầu, phóng theo visible bounds hero rồi về anchor login
theo vùng giấy nhìn thấy trong 780 ms, với nhịp khởi động/tăng tốc/hãm liên tục.
S01 đã tăng size theo visible bounds của frame đầu, neo thấp/trái và bleed đáy
theo Figma, co trên desktop thấp; không đổi ảnh hoặc target S02.
Handoff size hiện tại: `reviews/s01-figma-layout-20261129/README.md`.
S01/S02 vẫn 1.100 ms,
placement và playback cùng epoch từ layout commit; chưa retime 33 pose.
Handoff mới: `reviews/paper-motion-rhythm-20261129/README.md`.
`reviews/paper-shared-hero-20261129/README.md` giữ lịch sử ghép chung artwork 620 ms.

PREVIEW đã đóng gói S01 mới; build/verify và38tests đạt. Lỗi thiếu bộ nhớ của
candidate contain ở `reviews/s01-paper-fit-20261129` là lịch sử; không sửa config
để đạt build. Chưa native Chrome/user nghiệm thu.
