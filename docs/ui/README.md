# UI hiện có — bản nháp quy định cho pilot EXT-04

> **Chuẩn nâng cấp & đồng bộ Paper Atelier (14/12/2026):** Đọc [PAPER_ATELIER_PRIMITIVES_SPEC.md](PAPER_ATELIER_PRIMITIVES_SPEC.md) (đặc tả hợp nhất token, 4 Surface Primitives, 1 Primary CTA và 3 Wave triển khai) cùng [UI_COHESION_RUBRIC.md](../review/UI_COHESION_RUBRIC.md) (bộ 12 tiêu chí VCI cho reviewer) trước khi thiết kế lại hoặc refactor giao diện màn hình mới.

**Review vector migration05/12/2026:** [Điểm vào và baseline](vector-migration/README.md). Đây là brief review kỹ thuật riêng, chưa thay quy định/owner của pilot EXT-04 bên dưới và chưa giao triển khai UI.

Trạng thái quy định chung: **proposed**, cập nhật 29/11/2026. Hùng đã duyệt mẫu Paper Canvas và pilot Settings hai cột/tách lưu cho web Chrome 1440×900. Pilot đã code/test và kiểm UI-02 bằng fixture trong working tree; chưa tích hợp API/DB thật hoặc thành policy toàn nhóm. Baseline sản phẩm `b19eb0c`; workflow v0.1 proposed + INPUT-20261109, tài liệu `7b7387f`. [Plan, kết quả UI-02 và quyết định còn chờ](EXT04_UI_PLAN.md); [kết quả UI-01 trên Chrome](UI01_BASELINE.md).

## Căn cứ và phạm vi

- Giữ React JSX, Tailwind 3 và Paper Canvas đang có. Không chuyển TypeScript/Tailwind 4 trong pilot.
- Nguồn giá trị hiện tại: [Tailwind](../../frontend/tailwind.config.js), [CSS](../../frontend/src/index.css); chúng chưa phải một nguồn duy nhất.
- [Thiết kế Statistics](statistics/04-design-system.md) chỉ là nguồn tham khảo cho Statistics. [Walkthrough](../ui-walkthrough/README.md) là demo/historical evidence, không thay code sản phẩm hoặc contract hiện hành.
- Hùng phụ trách frontend EXT-04; Quỳnh giữ API/DB; Duy giữ Review; Tâm giữ Reuse; Đạt/Bội Anh giữ Export. Tài liệu này không đổi trách nhiệm hoặc API.

## Ngôn ngữ thiết kế đề xuất

| Vai trò | Utility hiện có | Cách dùng đề xuất |
|---|---|---|
| Nền trang / bề mặt / nhóm phụ | `bg-canvas`, `bg-surface`, `bg-rail` | Tái sử dụng nền đang có, hạn chế thêm lớp card và bóng mới |
| Chữ chính / nội dung / phụ | `text-strong`, `text-ink`, `text-muted` | Nội dung quan trọng không chỉ khác nhau bằng màu |
| Viền / viền control | `border-line`, `border-control-border` | Phân biệt viền trang trí với ranh giới control |
| Nhấn / lựa chọn | `highlight`, `accent.*` | Giữ vai trò tại mẫu được chọn; chưa ép mọi CTA chuyển cùng màu |
| Thông tin / đã duyệt / lỗi | `support.*`, `approved.*`, `danger.*` | Luôn có nhãn; màu đã duyệt không chứng nhận nội dung toán đúng |

- Giữ font stack hiện có; xác minh font thực tế trong browser, không mặc định Inter đã được tải.
- Dùng thang spacing Tailwind hiện tại; `gap-1.5`/`gap-2.5` là giá trị hợp lệ. Chưa khóa typography thành đúng năm bậc.
- Mỗi ngữ cảnh quyết định có một hành động nổi bật. Hành động từng dòng khác hành động toàn trang/modal; nhiều nút tải không tự là lỗi.
- Trên màn hoàn chỉnh có tiêu đề trang rõ ràng; modal dùng tên/heading phù hợp và trả focus khi đóng. Không ép mỗi component con có `h1`.
- Không thêm màu, gradient, hiệu ứng hoặc thư viện chỉ để trang trí khi mẫu hiện có đã đáp ứng.

## Tái sử dụng và ngoại lệ

Đã có `MathRenderer`, `BrandLogo`, component theo feature; **chưa có** thư viện `components/ui` với Button/Card/Form primitives.

Primitives dự kiến chỉ tạo khi pilot cần: Button, FormField, Alert, Loading/Empty state, PageHeader. Tên/props còn là đề xuất, chưa phải API component được bàn giao.

- Style động cho tỷ lệ biểu đồ/tiến trình và grid phụ thuộc dữ liệu được phép trong component chuyên trách, kiểm giá trị hữu hạn/biên phù hợp.
- Arbitrary utilities dùng cho grid và nội dung toán không bị cấm hàng loạt. Giá trị trang trí lặp lại mới là ứng viên token.
- Giữ KaTeX cuộn cục bộ; không dùng `overflow:hidden` che nội dung để làm test hết tràn trang.
- `.paper-ui` đang có focus, touch target và reduced-motion theo phạm vi CSS hiện tại. Không mặc định chúng đã phủ mọi control, radio, checkbox hoặc toàn bộ Export.
- Stage 2 có scoped variables/theme riêng. Chưa tự xóa, gộp hoặc bật thêm dark mode.
- Nếu sau này gom token, giữ alias `--gold-border` ↔ `accent.border`; rà `danger.border` và khác biệt shadow trước khi sinh CSS. Không đổi màu/alias bằng phép gộp gần đúng.

## Spec và kiểm trước bàn giao

1. Đọc task, mẫu theo commit và API contract đúng revision; viết spec trong plan task, tránh bản contract song song.
2. Nêu layout, source field, state, hành động, owner, ID, recovery, responsive, keyboard/focus và nội dung dài.
3. Mỗi đợt kiểm browser/trực quan gửi yêu cầu cụ thể cho Hùng trước; phần cần phản hồi phải chờ. Thao tác trong đợt đã được phép không cần hỏi lại; thay phạm vi phải hỏi. Không tự bỏ kiểm hoặc tự quyết thay lựa chọn thẩm mỹ.
4. Dùng code sản phẩm với fixture cố định; tách mock API khỏi bằng chứng tích hợp thật. Không mount secrets hoặc gọi cloud trong baseline fixture.
5. Kiểm code/hành vi, browser thật và hình ảnh là các lớp khác nhau. Node DOM harness bỏ CSS không chứng minh geometry.
6. Agent chính và GPT-6.1 Sol High đọc cùng context/base/diff, kiểm độc lập, đối chiếu đến đồng thuận; không tự biến review agent thành GitHub Approve.
7. Báo head, môi trường, ca đã kiểm, kết quả, phần chưa kiểm và người cần quyết. Không dùng ảnh/QA lịch sử làm PASS cho head hiện tại.

Không sửa AGENTS, bật lint cấm style hay thay CI từ tài liệu nháp này. Cần review các owner trước khi biến đề xuất thành quy định dùng chung.
