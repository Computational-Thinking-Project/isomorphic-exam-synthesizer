# Gói review kỹ thuật — vector migration

Đọc [baseline](README.md) trước. Ngày05/12/2026; trạng thái **đề xuất cần review, chưa có kết luận của Bội Anh**. Phạm vi reviewer: source tracked của PR144 và khả năng migration; chưa giao chỉnh source, tạo artwork hoặc thay dependency.

## Mapping vùng cần đọc

Đường dẫn trong bảng tính từ repo root. Thông tin dưới đây là readback source ở baseline của gói, không phải quan sát browser.

| Vùng | Nguồn tracked để kiểm | Hướng thay thế cần phản biện |
|---|---|---|
| Logo dùng chung | [BrandLogo](../../../frontend/src/components/BrandLogo.jsx), [entryAssets](../../../frontend/src/features/entry/entryAssets.js), public/brand-logo.png | SVG vector thật; tìm mọi bản dùng lại và nhánh fallback |
| S00/S01 giấy hero | [S00Hero](../../../frontend/src/features/entry/S00Hero.jsx), entryAssets, [paperAssets](../../../frontend/src/features/paper-motion/paperAssets.js) | SVG chia lớp, giữ pose/nhận diện; không trace nguyên ảnh render |
| S02 và S01→S02 | [libraryAssets](../../../frontend/src/features/paper-motion/libraryAssets.js), paperAssets và các consumer trong paper-motion | Quạt giấy SVG/DOM với timeline thay chuỗi ảnh; thống nhất pose tĩnh/động |
| S03 và S02→S03 | [SourcePaperLayer](../../../frontend/src/features/paper-motion/SourcePaperLayer.jsx), [sourcePaperFrames](../../../frontend/src/features/paper-motion/sourcePaperFrames.js), [sourcePaperTiming](../../../frontend/src/features/paper-motion/sourcePaperTiming.js) | Các lớp giấy SVG mở/gấp; nội dung thực vẫn DOM |
| S04 và S03→S04 | [S04Background](../../../frontend/src/features/paper-motion/S04Background.jsx), [ConfigMotionLayer](../../../frontend/src/features/paper-motion/ConfigMotionLayer.jsx), [configMotionPlayback](../../../frontend/src/features/paper-motion/configMotionPlayback.js) | SVG/DOM giấy–con lăn thay PNG/video; định danh đầu/cuối theo layout |
| S05 loop và trạng thái | [S05ArtworkLoop](../../../frontend/src/features/stage2-config/S05ArtworkLoop.jsx), [GenerationProgressView](../../../frontend/src/features/stage2-config/GenerationProgressView.jsx), [s05Presentation](../../../frontend/src/features/stage2-config/s05Presentation.js) | Canvas2D hình học cho một giấy→gương→ba giấy; SVG tĩnh cùng pose khi cần |
| S05→S06 | [arrival state](../../../frontend/src/features/stage3-review/arrival/reviewArrivalState.js), [timeline](../../../frontend/src/features/stage3-review/arrival/reviewArrivalTimeline.js), [rotation](../../../frontend/src/features/stage3-review/arrival/reviewArrivalRotation.js), thư mục arrival | Animate vỏ DOM đích; tránh video cần register riêng từng viewport |
| S06 và trang phụ | [stage3Review.css](../../../frontend/src/features/stage3-review/stage3Review.css), [HelpPage](../../../frontend/src/features/help/HelpPage.jsx), [ExamFlowStepper](../../../frontend/src/components/ExamFlowStepper.jsx) | Tái sử dụng DOM/CSS; thay artwork lặp trên trang phụ, giữ semantic controls |

Reviewer phải truy ngược import/consumer để tìm đủ runtime và fallback. Danh sách này là bản đồ bắt đầu, chưa phải chứng nhận inventory đầy đủ. Không lấy số file hiện có làm lượng tải của một phiên sử dụng.

## Runtime hiện tại khác đích thiết kế ở đâu?

| Hạng mục | Source baseline hiện tại | Đích đã chọn / thông số dự kiến để review |
|---|---|---|
| Exit S05 / chrome S06 | REVIEW_TIMING.exit220ms / chrome200ms | Giữ220ms /200ms, chrome rõ rồi mới chạy thẻ |
| Scene S05→S06 | REVIEW_SCENE.duration10000ms, handoff5000ms, paperFade360ms, sweep7100–8900ms | Scene2760ms; vỏ ổn định2500ms; nội dung cả hai thẻ cùng fade từ2580 đến2760ms |
| Pose cuối | Rotation source kết thúc paper+8°, mirror−8° và dùng endpoint transform thực | Hai thẻ phẳng, lấy geometry DOM làm chuẩn; cần kiểm stylesheet thực, không chỉ đọc rotation keys |
| S05 loop | Video/poster trong s05Assets và S05ArtworkLoop | Khoảng7916,667ms/cycle làm nhịp tham khảo ban đầu, chưa có renderer mới |
| Các transition trước S05 | Source timing/layout và media hiện có | Mốc tham khảo1,1s /4,6s chuyển động /7,5s; source S02→S03 còn deadline/hold7000ms, không gộp thành cùng một duration |

Các mốc đích là brief migration từ prototype local và lựa chọn user, chưa phải constant trong code hiện tại. Không sửa timing để làm tài liệu đúng; ghi bất đồng/khả thi và đề xuất trước. Reviewer cần dữ liệu runtime hoặc snapshot có version nếu muốn xác nhận pixel/nhịp.

## Đầu vào và ranh giới triển khai dự kiến

- Artwork tĩnh: file SVG có viewBox/path/gradient/mask, không raster hoặc data URI bitmap nhúng bên trong. SVG cần animate từng lớp phải ở DOM hoặc qua component, không chỉ `<img>`.
- Canvas: hình học/path/gradient, redraw theo kích thước và mật độ điểm ảnh; không dùng ảnh render làm nền phóng to. SVG tĩnh là fallback dự kiến. Nếp giấy/shading có thể đơn giản hóa2.5D, cần gallery Designer duyệt trước code.
- GSAP điều khiển timeline đồ họa mới; giữ một owner cho mỗi thuộc tính. Không đưa Framer Motion của prototype vào frontend chỉ vì prototype đang dùng nó; reviewer đối chiếu package thực.
- Animation nhận readiness/navigation đã có; completion chỉ là trạng thái trình diễn. Backend readiness, Lazy Generation, quyền duyệt, approval gate, progress và flow PR144 không bị thay bởi việc tải xong asset.
- Không thay controller/API/auth/store hoặc thêm event public trong lượt review. Nếu cần interface mới, ghi consumer/provider, vòng đời và lý do; chưa tự coi đề xuất đó là contract.
- Prototype ignored không có trên clone khác. Không dùng đường dẫn ổ đĩa/context Philip làm dependency bắt buộc. Source ở bảng trên đủ để bắt đầu review kiến trúc; thiếu gallery/prototype pack được ghi thành input thiếu.

## Câu hỏi cần reviewer trả lời

1. Mapping còn bỏ sót runtime, fallback, logo hoặc data URI trang trí nào? Chỉ rõ consumer.
2. Phần nào SVG/CSS đủ dùng, phần nào thực sự cần Canvas2D? Nêu công redraw/resize và mức đơn giản hóa hình cần chấp nhận.
3. Canvas cần cơ chế nào để không stretch buffer cũ khi zoom/DPR/resize? Khi mất context hoặc khởi tạo thất bại, có thể hiển thị SVG mà không chặn tác vụ không?
4. Có tái sử dụng được arrival state/layout hiện tại và animate cùng vỏ DOM đến endpoint phẳng không? Liệt kê coupling với media clock, readiness hoặc focus cần tháo.
5. Phải quản lý pause/hidden, cancel, unmount, reduced motion và callback completion thế nào để không double-complete hoặc giữ UI inert?
6. GSAP/@gsap/react và Lucide hiện có đã đủ chưa? Nếu thêm component/thư viện, chứng minh nhu cầu, renderer, source/version/license và công tích hợp so với tự dựng.
7. Review hiện tại có đủ input để bắt đầu gallery/pilot không? Nếu thiếu, yêu cầu đúng artifact/node/state và phép kiểm mà nó phục vụ.
8. Nêu thứ tự pilot và rủi ro lớn nhất; chưa nhận triển khai hoặc thay thứ tự sản phẩm từ việc đề xuất thứ tự kỹ thuật.

## Các ca cần lên kế hoạch kiểm sau khi có pilot

| Nhóm | Ca và bằng chứng cần có |
|---|---|
| Độ nét | Desktop1366×650/1440×915/1920×1080, DPR1/2/3, zoom100/200/400%; SVG không nhúng raster, Canvas redraw; phân biệt soft shadow và thiếu resolution |
| Hình thức | Màu nền/vật liệu, clipping viewBox/filter, rim/bóng, chữ/công thức dài; so cùng viewport với baseline/gallery |
| Loop/arrival | Loop không nhảy, chrome trước thẻ, sweep tắt trước nội dung, endpoint đúng DOM; Back/direct/reload/resize giữa cảnh |
| Vòng đời | Hidden/resume, cancel/unmount, reduced motion, context failure; không callback lặp, không rò RAF/timeline/listener |
| Hành vi | Readiness thật, partial/failed/retry, focus/keyboard/inert; không mở gate do animation kết thúc |
| Hiệu năng | Cùng máy/cùng hành trình đo tải, frame time/dropped frames/bộ nhớ; không suy vector luôn nhanh hơn video |
| Đóng gói | Sau cutover không request media/raster trang trí, kể cả fallback; portable và build thường đều kiểm |

Các ca trên chưa được thực hiện từ gói docs này. Không cần chạy toàn bộ product suite chỉ để xác nhận tài liệu; nếu reviewer chạy kiểm, phải ghi command, HEAD, môi trường và kết quả thật.

## Đầu ra review và điều kiện bàn giao

Dùng [M4](../../review/TEMPLATES.md#m4) cho finding và [M5](../../review/TEMPLATES.md#m5) khi có vòng phản hồi. Gắn ID `VM-F01`, `VM-F02` liên tục, giữ cùng ID khi kiểm lại. Mỗi finding ghi vị trí/head, loại bằng chứng, tác động, mức ưu tiên, hướng xử lý và tiêu chí kiểm lại; thiếu bằng chứng thì ghi inconclusive.

Trả kết luận: **có thể bắt đầu pilot / cần sửa spec trước / thiếu input**, kèm phần khả thi, blockers, input còn thiếu và giới hạn chưa kiểm. Đây không phải GitHub approval, nghiệm thu mỹ thuật hay xác nhận backend.

Kết quả hiện tại: **chưa review**. Nơi nhận kết quả mặc định: phản hồi cho người dùng trong chat của Bội Anh; chỉ ghi file/đăng PR khi được giao thêm quyền. Chưa gửi tin, tạo PR, phân công thành viên hoặc ghi Accepted thay người nhận.
