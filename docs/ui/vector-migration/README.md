# Vector migration — điểm vào review kỹ thuật

Ngày: 05/12/2026. Trạng thái: **brief đã soạn, chưa có phản hồi review**. Người cung cấp thiết kế: Trung Anh / Philip (`philip-kkk`). Người nhận review dự kiến: Bội Anh (`htbaax`) và AI của Bội Anh; chưa ghi nhận đã nhận việc hoặc Accepted.

## Phạm vi lượt này

User giao Bội Anh **review kỹ thuật trước**, chưa giao triển khai prototype hoặc frontend. Gói này bổ sung đầu vào cho review, không đổi phân công sản phẩm, API hoặc quy trình nhóm.

Đích migration đã chọn: giữ Paper Atelier, thay toàn bộ raster/video/chuỗi frame **trang trí giao diện** bằng SVG, CSS/DOM và Canvas có vẽ lại theo kích thước. PDF, ảnh người dùng tải lên và screenshot bằng chứng không thuộc yêu cầu loại bỏ raster. Chưa có artwork hoặc renderer mới từ gói tài liệu này.

## Baseline phải phân biệt

| Nguồn | Trạng thái / cách dùng |
|---|---|
| Nhánh `feat/frontend-vector-migration`, code baseline `b7f9278` | Đã chứa PR144 qua merge `b9aef39`; PR head trước merge là `c0a16d0`. Dùng source thực trên nhánh làm căn cứ hành vi |
| Dependency commit `521d3c2` | Thêm GSAP3.15.1 và @gsap/react2.1.2; chưa có motion SVG/Canvas mới |
| Docs baseline `c801abc` | Đưa RULES/DESIGN lịch sử tháng10 vào Git. Không suy thời điểm commit là thời điểm mọi thông số đã được chọn lại |
| Prototype `docs/ui-walkthrough_v2/` | Local-only/ignored. Clone repo không cung cấp thư mục này; không yêu cầu reviewer phải có ổ đĩa hoặc context của Philip |
| Figma và artwork cũ | Tham khảo có phiên bản, không phải code đã tích hợp hoặc nghiệm thu tính khả thi |
| Lượt flat integration đã bỏ | Không coi kết quả test/registration của lượt cũ là bằng chứng cho baseline hiện tại |

Khi bắt đầu review, ghi HEAD thực tế; các SHA trên là checkpoint, không thay yêu cầu kiểm working tree hiện tại. Không tự merge, đổi nhánh hoặc khôi phục lượt integration cũ để khớp tài liệu.

## Quyết định thiết kế hiện hành cho migration

- Phong cách warm editorial/tactile paper: kem ấm, giấy ngà lì, bạc ấm, nâu; cobalt có chủ đích. Giữ nhận diện Exam Mirror.
- UI/controls dùng Plus Jakarta Sans. Accent Newsreader đã có ở hero là ngoại lệ hiện hữu, không mở rộng chữ nghiêng vào màn đọc/duyệt đề. Font công thức/đầu ra in không bị thay bởi gói này.
- Desktop chuẩn1440×915; kiểm thêm1366×650 và1920×1080. Không mở thiết kế mobile.
- Không dùng dấu chấm giữa U+00B7 làm separator UI.
- S06 theo hướng mới kết thúc với hai thẻ phẳng. Đây là đích migration; reviewer phải ghi pose thực trong baseline, không nhận code hiện tại đã phẳng chỉ từ brief.
- Chấp nhận minh họa2.5D có cấu trúc để giữ tinh thần giấy–gương; không yêu cầu tái tạo từng pixel/nếp giấy của ảnh render.
- Không tự đổi gate duyệt, readiness, auto-next hoặc progress. Giữ phạm vi Đại số không cần hình vẽ; fixture không phải contract nghiệp vụ.
- Chưa ép đồng bộ style toàn bộ màn trong lượt review kỹ thuật này.

## Nguồn màu để review

Các giá trị dưới đây chép từ [config.css](../../../frontend/src/styles/config.css), chỉ làm mốc đối chiếu vật liệu, không phải lệnh grade lại toàn ứng dụng:

| Vai trò | Mốc |
|---|---|
| Canvas | `#f7f3e8` |
| Cobalt | `#304c9d` |
| Cobalt hover | `#263f86` |

Nâu/giấy/bạc phải đối chiếu token và CSS đúng vùng trong source. Không dùng palette trắng–zinc/vàng hoặc Inter body của preview03 tháng10 để ghi đè hướng trên. Trước triển khai, Designer cần giao gallery vật liệu đã chọn và token đầy đủ; thiếu đầu vào thì ghi rõ, không tự sáng tác contract.

## Cách bắt đầu

1. Đọc [AGENTS](../../../AGENTS.md), [CONTRIBUTING](../../../CONTRIBUTING.md), [WORKFLOW](../../review/WORKFLOW.md) và [M4/M5](../../review/TEMPLATES.md#m4). Workflow hiện giữ trạng thái proposed/pilot như nguồn, không tự nâng thành policy mới.
2. Đọc baseline và quyết định trong file này.
3. Đọc [technical review packet](TECHNICAL_REVIEW.md) và [danh mục thư viện](LIBRARIES.md).
4. Review độc lập; phân biệt quan sát source, quan sát browser, đề xuất và phần chưa kiểm. Kết luận review không phải GitHub Approve hoặc user nghiệm thu.

[Hướng dẫn và prompt khởi động cho AI của Bội Anh](../../../agents/htbaax/README.md). Kết quả trả theo mục đầu ra của technical review packet; hiện chưa có phản hồi, chưa ghi Accepted hoặc giao code.

## Những gì đã có / còn thiếu

- Đã có dependency nền và code PR144 để review. Clone khác cài theo lockfile bằng `npm ci` trong frontend; node_modules không được chia sẻ qua Git.
- Chưa có source React Bits/SpotlightCard hoặc Heroicons trong repo; chưa cần chúng để review khả thi SVG/CSS/Canvas.
- Chưa có gallery vector, renderer mới, benchmark mới hoặc review từ Bội Anh.
- Reviewer có thể bắt đầu từ source tracked. Nếu cần so pixel/nhịp prototype, yêu cầu snapshot có version hoặc pack chia sẻ; ghi phần đó là thiếu input thay vì đoán hoặc mở nhầm walkthrough lịch sử.

Figma tham khảo: [file Exam Mirror](https://www.figma.com/design/nHswO8ZzqeHIOOucNBY3OO/). Node Inward Depth187:1331 là checkpoint nghiêng cũ; không dùng làm bằng chứng endpoint phẳng mới. Ghi node/version thực sự đã mở nếu có quyền truy cập.

## Thứ tự sau review — chưa giao triển khai

Designer xử lý input/finding → duyệt gallery vật liệu và pose → FE pilot trên prototype → kiểm trên desktop → bàn giao pack có version để tích hợp frontend. Việc chọn người triển khai và bắt đầu code cần giao việc tiếp theo; Bội Anh hiện nhận phạm vi review kỹ thuật.
