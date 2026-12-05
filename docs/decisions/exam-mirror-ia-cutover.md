# Quyết định Information Architecture — Cutover Exam Mirror (PR #144)

- **Trạng thái:** Đã chốt trong đợt tích hợp PR #144 (`a40f0044`, `e4a8808e`, cập nhật 05/12/2026).
- **Mục tiêu:** Tổng hợp các quyết định Information Architecture thực tế đã được nhóm và PR #144 chốt để làm tài liệu chuẩn cho toàn hệ thống.

## 1. Cấu trúc điều hướng & Không gian làm việc (Workspace IA)

- Chuyển hoàn toàn sang kiến trúc mới; **không duy trì Dashboard cũ** và **không tạo feature flag riêng cho Dashboard legacy**.
- Đổi thuật ngữ điều hướng chính từ **"Thư viện đề"** sang **"Tổng quan"** (giữ route `/dashboard` để tránh gãy deep-link).
- Các không gian chính trong `ApplicationShell`:
  1. **Tổng quan** (`/dashboard`): nút tạo bộ đề mới, khu vực **Đề đang thực hiện** và **Đề đã hoàn thành gần đây**. Đề đang thực hiện hỗ trợ quản lý nháp, tìm kiếm và lọc theo bốn bước. URL giữ từ khóa, bước và trang. Khu vực hoàn thành mở trực tiếp tối đa 10 bộ đã khóa trong Ngân hàng đề, gộp theo bộ trước khi áp giới hạn.
  2. **Ngân hàng đề** (`/bank`, `/bank/:bankItemId`): quản lý bộ đề đã phê duyệt, hiển thị tên/tag chỉ đọc, xem các lượt đã lưu (`rounds`), tái sử dụng (`reuse`), xuất tài liệu và mở chấm bài.
  3. **Chấm bài** (`/grading`, `/session/:sessionId/grading`): danh sách độc lập ưu tiên lượt đã xuất, hỗ trợ chấm bài trên web.
  4. **Thống kê** (`/statistics`), **Cài đặt** (`/settings`), **Trợ giúp** (`/help`).
- Deep link cũ `/drafts` và `/dashboard/drafts` chuyển về Tổng quan, giữ bộ lọc hợp lệ qua đăng nhập.
- Nguồn dữ liệu danh sách workspace chuẩn: `GET /api/sessions/workspace-list` qua RPC `workspace_exam_list` (`backend/migrations/036_workspace_read_models.sql`). Migration 037 lọc tìm kiếm nháp và bộ đã hoàn thành ở server. Tổng quan dùng hai lượt tải độc lập, với lỗi và retry riêng.

## 2. Quy trình tạo đề 4 bước & Stepper dùng chung

- Chốt quy trình 4 bước cho một lượt tạo đề (không quay lại quy trình 3 bước):
  - `01` **Nhập đề gốc** (`Stage1FlowStepper`)
  - `02` **Cấu hình và sinh đề** (`Stage2ConfigCard`)
  - `03` **Kiểm duyệt** (`Stage3ReviewHeader`)
  - `04` **Rà soát và phê duyệt** (`Stage3PreviewPage`)
- Cả 4 bước sử dụng cùng component `ExamFlowStepper` với định nghĩa tên/số thứ tự thống nhất và `aria-current="step"`. Stepper chỉ phản ánh tiến trình nghiệp vụ, không làm thanh điều hướng bỏ qua business guard.

## 3. Lazy Generation & Lazy Early Review

- Giữ **Lazy Generation** và **Lazy Early Review** là hành vi có chủ đích: bất kỳ biến thể nào của phiên đã sinh thành công và được backend snapshot xác nhận đã lưu đều được phép mở kiểm duyệt sớm và duyệt song song trong lúc phiên đang `generating`.
- Khi bước `03` mở kiểm duyệt sớm trong lúc `02` vẫn đang `generating`, stepper thể hiện bước `02` ở trạng thái đang sinh song song (không đánh dấu đã hoàn tất).
- Phê duyệt & khóa bộ đề ở bước `04` tiếp tục yêu cầu điều kiện đầy đủ ở cả frontend và backend (`status === 'reviewed'` và `progress.ready === true`).

## 4. Phạm vi sản phẩm MVP & Giới hạn dữ liệu cũ

- **Phạm vi sản phẩm:** Định hướng hỗ trợ giáo viên tạo các mã đề Toán tương đương từ một đề gốc bằng AI dưới sự kiểm duyệt của giáo viên; phiên bản MVP hiện tại tập trung các bài toán **Đại số không yêu cầu hình ảnh**.
- **Dữ liệu MVP cũ:** Không backfill dữ liệu thử nghiệm thiếu Bank link (`WAIVED backfill`); dữ liệu cũ thiếu liên kết Bank fail closed (`409 ERR_EXPORT_SNAPSHOT_INVALID`) theo contract Export mới.
