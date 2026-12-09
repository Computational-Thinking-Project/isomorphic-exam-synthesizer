# UI-01 — kết quả baseline local

Ngày kiểm: **28/11/2026**. Source `b19eb0c1b489260eed9af42e7246699145d12c9f`, nhánh `codex/ext04-ui-foundations`. Đây là kiểm baseline bằng fixture; tại thời điểm kiểm Hùng chưa chọn mẫu thẩm mỹ. Không phải bằng chứng tích hợp EXT-04.

**Quyết định sau kiểm:** Hùng đã chọn các mẫu và pilot Settings trong chat 28/11/2026; phạm vi tiếp theo chỉ web Chrome 1440×900. Kết quả nhiều kích thước trong báo cáo vẫn ghi đúng lượt UI-01 đã chạy; không phải yêu cầu mobile/tablet cho pilot mới. Chi tiết ở [plan](EXT04_UI_PLAN.md).

## Môi trường và quyền

- Phạm vi Hùng đã duyệt trong chat: Dashboard, Settings, Preview ở 375/768/1440px; layout, tiếng Việt/công thức dài, bàn phím/focus và ảnh. Cho phép chuyển sang Chrome; cài Playwright MCP local riêng project, không push.
- Playwright MCP chính thức `@playwright/mcp@0.0.86`, gọi qua stdio với `--browser chrome --headless --isolated --caps devtools`. Browser báo `HeadlessChrome/158.0.0.0`, Windows, DPR 1; viewport cao 900px. Không dùng Chromium tải kèm để thay Chrome trong lượt này.
- Vite/Docker fixture tại `http://127.0.0.1:4317`; dùng DashboardRoute, SettingsPage, Stage3PreviewPage và CSS sản phẩm. Source mount chỉ đọc; harness nằm ngoài source. Không mount `.env`.
- Auth synthetic; vô hiệu auth interceptors trong harness; Axios adapter chỉ trả dữ liệu sessions cố định, chặn transport khác. Preview nhận loader fixture. CSP chỉ cho kết nối cùng origin/local HMR. Các lượt capture không ghi nhận resource HTTP khác origin.
- Hai nút xác nhận tạo session/phê duyệt, đăng xuất, shuffle/reuse/export và cloud không được gọi. Settings chỉ lưu preference trên profile Chrome cô lập.

## Kết quả đã kiểm

| Ca | Bằng chứng / kết quả | Giới hạn |
|---|---|---|
| Ba màn × ba kích thước | 9 ảnh baseline; page width bằng viewport, không thấy control chồng nhau hoặc bị cắt ở các trạng thái đã chụp | Chưa là kiểm mọi tổ hợp dữ liệu/browser |
| Dashboard tên đề dài | Tên xuống dòng, thao tác vẫn đọc/nhấn được; mobile chuyển thành card | Chưa nối thao tác tiếp tục/nhân bản tới API |
| Dashboard empty/loading/error | Đã chụp ở 375px; có thông báo/tạo bộ đề/retry theo state | Chưa kiểm lỗi mạng thật hoặc retry thành công |
| Dashboard bàn phím/modal | Tab có focus; modal đưa focus vào input; 6 Tab vẫn trong dialog; Escape đóng và trả focus về nút tạo | Không submit tạo session |
| Settings bàn phím/lưu | Tab tới nhóm radio; ArrowRight đổi 2→3; Tab/Enter lưu; thông báo local và reload vẫn chọn 3 | Không chứng minh metadata GET/PATCH hoặc đồng bộ server |
| Preview công thức dài | Font KaTeX dùng thực tế tải thành công; vùng cuộn client/scroll = 293/1572, 670/1572, 1166/1572px; trang không tràn | Chỉ fixture biểu thức đã dùng |
| Preview cuộn bằng bàn phím | Chrome Tab tới vùng công thức; 8 ArrowRight đổi scrollLeft 0→320 ở 375px | Chưa kiểm engine/trình đọc màn hình khác |
| Preview lời giải dài/thiếu | 375px: lời giải câu 1 đủ 10 bước, không làm tràn trang; câu 2 null không có section lời giải; câu 3 có section | Thiếu lời giải bị ẩn, xem ghi nhận dưới |
| Preview loading/error | Chụp state tải và lỗi với nút thử lại ở 375px | Loader synthetic, chưa recovery API thật |
| Preview modal | 5 Tab vẫn trong dialog, Escape đóng và trả focus về nút phê duyệt; ảnh viewport thể hiện hộp thoại vừa màn | Không xác nhận phê duyệt/khóa |

## Ghi nhận và đề xuất

1. **Lời giải thiếu bị ẩn:** teacher mode dùng điều kiện `isTeacherMode && q.solution_md` (`Stage3PreviewPage.jsx:862`). Giáo viên không nhận thông báo phần lời giải đang thiếu. Đề xuất pilot hiển thị nhãn “Chưa có lời giải” khi dữ liệu được phép thiếu; nếu contract yêu cầu bắt buộc thì cần hiển thị trạng thái không đủ dữ liệu và xử lý điều kiện phê duyệt theo contract. Không tự chọn policy phê duyệt từ audit này.
2. **Settings tablet:** email fixture ở 768px xuống dòng giữa từ nhưng vẫn đầy đủ, đọc được. Đây là lựa chọn tinh chỉnh layout, chưa có bằng chứng mất dữ liệu hoặc control hỏng.
3. **Vai trò màu chưa thống nhất:** Preview dùng xanh lá cho đáp án đúng và badge đã duyệt; giữ bằng chứng hiện trạng, không tự đồng nhất tất cả CTA/status với Dashboard/Settings.
4. Tại thời điểm kiểm, đề xuất giữ Paper Canvas, dùng Dashboard/Settings làm mẫu layout/form và Preview làm mẫu công thức/dialog. Hùng đã duyệt sau kiểm; xem UI-D01/UI-D02 trong [plan](EXT04_UI_PLAN.md).

## Chất lượng bằng chứng

- Lần đầu font KaTeX trả 403 do Vite harness không cho phục vụ dependency symlink; đã sửa allowlist **chỉ trong harness**, font dùng thực tế trả 200/304. `preview-*-*.png` ban đầu không dùng làm bằng chứng typography/công thức; dùng `preview-corrected-375/768/1440.png`.
- Lần đầu công thức một dòng `$$...$$` được parser coi là inline. Đã đổi delimiter thành block rồi chụp lại. Không sửa renderer sản phẩm để làm kết quả đạt.
- Assertion lời giải ban đầu so chuỗi với `innerText` bị CSS uppercase làm sai. Đã kiểm lại bằng `h4.textContent`: câu 1/2/3 lần lượt có/không/có section. Không coi metric lỗi đó là lỗi sản phẩm.
- Ảnh full-page của modal có thể đặt backdrop theo viewport tại vị trí trang đã cuộn; dùng `preview-approve-modal-375-viewport.png` để đánh giá hộp thoại.
- Console còn favicon fixture 404 và cảnh báo React Router future flags; font403 đã hết. Không nhận console hoàn toàn sạch.
- Đã đối chiếu độc lập với GPT-6.1 Sol High; kết quả kiểm không thay GitHub Approve hoặc quyết định thẩm mỹ của Hùng.

## Artifact local và phần chưa kiểm

Artifact ở `scratch/tools/playwright-output/` trong checkout gốc: `ui01-results.json`, `ui01-followup-results.json`, `ui01-states-results.json`, screenshots, snapshots và console logs. Harness ở `scratch/ext04-ui-qa/`; runner ở `scratch/tools/ui01-*.cjs`. Đây là artifact **ignored/local**, không có trong Git; báo cáo này không hứa người clone repo sẽ có chúng. MCP/config/browser cài local không đưa vào commit.

Chưa kiểm: Supabase/JWT/DB/API thật, Gemini, full import→approve→reuse→export, Settings lỗi storage, API metadata mới, tất cả state ở tablet/desktop, nhiều mã hơn fixture, screen reader, zoom và các browser khác. Source `b19eb0c` không mặc định đại diện head `dev` sau này. Trước kiểm UI sau triển khai hoặc mở rộng phạm vi cần yêu cầu Hùng duyệt đợt mới.
