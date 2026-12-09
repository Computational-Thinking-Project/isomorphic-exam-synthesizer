# Kế hoạch triển khai P0 — Performance Optimization

## 1. Mục tiêu và phạm vi

Giải quyết toàn bộ ba vấn đề P0 đã được xác định trong báo cáo điều tra hiệu năng của `isomorphic-exam-synthesizer`, tập trung vào giảm độ trễ xử lý API, cải thiện khả năng phục vụ đồng thời và loại bỏ các request dư thừa khi chuyển trang.

Triển khai trong **một branch, một PR, nhiều commit độc lập**, kiểm thử sau từng nhóm thay đổi.

| Thuộc tính            | Nội dung                                                        |
| --------------------- | --------------------------------------------------------------- |
| Branch gốc            | `dev` (HEAD hiện tại khi lập nhánh: `8803d199`)                 |
| Branch triển khai     | `perf/resolve-p0-bottlenecks`                                   |
| Tên PR                | `perf: resolve P0 backend and frontend performance bottlenecks` |
| Phạm vi               | Backend và Frontend                                             |
| Database migration    | Không                                                           |
| Thay đổi API contract | Không                                                           |
| Thay đổi nghiệp vụ    | Không                                                           |
| Redesign giao diện    | Không                                                           |
| Thực hiện P1, P2, P3  | Không                                                           |

### Danh sách vấn đề

| ID    | Thành phần | Vấn đề                                           | Phạm vi ảnh hưởng                                        |
| ----- | ---------- | ------------------------------------------------ | -------------------------------------------------------- |
| P0-01 | Backend    | Blocking I/O trong quá trình xác thực người dùng | Mọi API cần xác thực                                     |
| P0-02 | Backend    | Blocking I/O trong các async endpoint nghiệp vụ  | Các API sử dụng Supabase đồng bộ                         |
| P0-03 | Frontend   | Double-fetch và request waterfall khi mở bộ đề   | Dashboard, Stage 1–3 và các luồng mở lại bộ đề liên quan |

Báo cáo gốc được thực hiện trên commit `78eaf47e`. Cần đối chiếu lại mã nguồn trên HEAD hiện tại của `dev` (`8803d199`) trước khi triển khai, tránh sửa những vấn đề đã được xử lý trong các commit mới.

---

## 2. Baseline hiệu năng hiện tại

Các số liệu đã ghi nhận trong báo cáo:

| Chỉ số                                        | Kết quả hiện tại |
| --------------------------------------------- | ---------------- |
| `/health` khi không có request cạnh tranh     | 2,2 ms           |
| `/health` khi có 3 request xác thực đồng thời | 413,0 ms         |
| Request xác thực thứ nhất                     | 413,2 ms         |
| Request xác thực thứ hai                      | 665,7 ms         |
| Request xác thực thứ ba                       | 1.270,9 ms       |
| Tổng thời gian xử lý đồng thời                | 1.275,3 ms       |
| Auth RTT trong phép đo token không hợp lệ     | 276–884 ms       |

Các phép đo cho thấy backend có hiện tượng event-loop blocking (`/health` tăng từ 2,2 ms lên 413 ms khi có 3 request xác thực đồng thời — tăng gần 188 lần). Báo cáo cũng xác định việc sử dụng Supabase client đồng bộ trong async endpoint và việc frontend tải lại dữ liệu khi chuyển trang.

> **Lưu ý:** Phép đo Auth sử dụng token không hợp lệ. Cần bổ sung baseline với tài khoản đăng nhập hợp lệ trước khi thay đổi mã nguồn để đánh giá chính xác các endpoint nghiệp vụ.

---

## 3. P0-01 — Loại bỏ blocking I/O trong Auth

Mức độ: **P0 — Nghiêm trọng**

### 3.1. Vấn đề

| File                              | Vị trí cần kiểm tra               |
| --------------------------------- | --------------------------------- |
| `backend/app/api/dependencies.py` | `get_current_user`, `get_user_db` |
| `backend/app/core/database.py`    | Khởi tạo Supabase client          |

Hàm `get_current_user` được khai báo bằng `async def` nhưng thực hiện lời gọi mạng đồng bộ thông qua `supabase.auth.get_user(token)`. Điều này khiến event loop FastAPI bị chặn trong thời gian chờ Supabase phản hồi, làm các request phải chờ nhau.

### 3.2. Phương án xử lý

Ưu tiên giải pháp ít thay đổi kiến trúc nhất: đưa synchronous I/O sang thread pool do FastAPI/Starlette quản lý.

| Phương án                                                 | Đánh giá                                 |
| --------------------------------------------------------- | ---------------------------------------- |
| Chuyển dependency thuần đồng bộ từ `async def` sang `def` | Ưu tiên nếu cấu trúc dependency cho phép |
| Sử dụng `run_in_threadpool()` cho blocking I/O            | Sử dụng khi cần giữ async dependency     |
| Chuyển sang Supabase AsyncClient                          | Chưa cần thiết trong PR này              |
| Xác thực JWT cục bộ                                       | Ngoài phạm vi                            |

Không áp dụng đồng thời nhiều phương án nếu một phương án đã giải quyết được vấn đề.

### 3.3. Checklist triển khai

- [ ] Đọc toàn bộ implementation của `get_current_user`.
- [ ] Xác định các thao tác đồng bộ có khả năng chặn event loop.
- [ ] Kiểm tra quá trình khởi tạo Supabase client.
- [ ] Kiểm tra các dependency sử dụng kết quả từ `get_current_user`.
- [ ] Đưa blocking I/O ra khỏi event loop.
- [ ] Giữ nguyên cơ chế xử lý Bearer token.
- [ ] Giữ nguyên exception handling, HTTP status và error contract.
- [ ] Kiểm tra thread safety của Supabase client.
- [ ] Không chia sẻ mutable authentication state giữa các request.
- [ ] Kiểm tra timeout và giới hạn concurrency của thread pool.
- [ ] Bổ sung regression test.
- [ ] Chạy lại benchmark đồng thời trước khi commit.

### 3.4. Kiểm thử bắt buộc

| Test case                        | Kết quả mong đợi                    |
| -------------------------------- | ----------------------------------- |
| Không có access token            | Giữ nguyên hành vi hiện tại         |
| Token không hợp lệ               | Giữ nguyên hành vi từ chối xác thực |
| Token hết hạn                    | Không được phép truy cập            |
| Token hợp lệ                     | Xác thực thành công                 |
| Supabase Auth gặp lỗi            | Xử lý lỗi đúng contract hiện tại    |
| Nhiều request xác thực đồng thời | Không chặn toàn bộ event loop       |
| Hai người dùng gọi API đồng thời | Không lẫn thông tin xác thực        |
| Gọi `/health` trong lúc xác thực | Không phải chờ Auth hoàn thành      |

### 3.5. Điều kiện hoàn thành

- Không còn blocking network I/O trong Auth chạy trực tiếp trên event loop.
- `/health` vẫn phản hồi nhanh khi các request Auth đang chờ Supabase.
- Không phát sinh regression về authentication, authorization hoặc RLS.
- Các test liên quan đều PASS.

### 3.6. Commit

```text
fix(backend): eliminate blocking I/O in authentication dependencies
```

Commit phải bao gồm implementation và regression test tương ứng.

---

## 4. P0-02 — Loại bỏ blocking I/O trong các endpoint nghiệp vụ

Mức độ: **P0 — Nghiêm trọng**

### 4.1. Vấn đề

Ngay cả khi P0-01 đã được sửa, backend vẫn có thể bị chặn bởi các async endpoint thực hiện truy vấn Supabase đồng bộ. Ví dụ, báo cáo xác định `get_session_detail` trong `sessions.py` thực hiện nhiều thao tác PostgREST `.execute()` đồng bộ bên trong async endpoint, bao gồm:

- Kiểm tra quyền sở hữu bộ đề.
- Lấy source preview.
- Lấy exam versions.
- Lấy generation configs.
- Lấy generation source snapshot.
- Lấy EXT04 draft state.

### 4.2. Rà soát trước khi sửa

Không refactor toàn bộ backend một cách máy móc. Trước tiên, lập danh sách các endpoint và service thực sự có blocking I/O.

| Nhóm chức năng              | Mức ưu tiên rà soát |
| --------------------------- | ------------------- |
| Session và Dashboard        | Cao nhất            |
| Ingestion và Blueprint      | Cao                 |
| Generation và Configuration | Cao                 |
| Review và Approval          | Cao                 |
| Exam Bank                   | Cao                 |
| Export                      | Trung bình          |
| Grading và Statistics       | Trung bình          |
| User Settings               | Trung bình          |

Đối với mỗi endpoint, xác định:

- Endpoint là `def` hay `async def`.
- Những service được gọi từ endpoint.
- Các thao tác network I/O, database I/O và file I/O.
- Thao tác nào đang chạy trực tiếp trên event loop.
- Thao tác nào đã chạy trong thread pool hoặc background worker.
- Các dependency về dữ liệu, transaction và thứ tự thực thi.

Chỉ đưa vào phạm vi sửa những vị trí xác nhận thực sự có vấn đề.

### 4.3. Nguyên tắc triển khai

| Trường hợp                                         | Cách xử lý                                  |
| -------------------------------------------------- | ------------------------------------------- |
| Endpoint hoàn toàn đồng bộ                         | Cân nhắc chuyển thành `def`                 |
| Endpoint kết hợp async và sync I/O                 | Đưa phần blocking I/O sang thread pool      |
| Service đồng bộ thực hiện nhiều thao tác liên quan | Cân nhắc offload tại ranh giới service      |
| Service đã chạy trong worker hoặc thread pool      | Không thay đổi nếu không có vấn đề          |
| Các query phụ thuộc thứ tự                         | Giữ nguyên thứ tự                           |
| Thao tác ghi dữ liệu hoặc RPC                      | Giữ nguyên tính nguyên tử và error handling |

**Không được hiểu P0-02 là yêu cầu chạy tất cả truy vấn database song song.** Mục tiêu là không chặn event loop khi chờ database, không phải thay đổi thứ tự thực thi nghiệp vụ. Không sử dụng `asyncio.gather()` tùy tiện với các truy vấn có phụ thuộc dữ liệu, các thao tác ghi hoặc các Supabase client chưa được xác nhận thread-safe.

### 4.4. Phân chia công việc và commit

#### P0-02A — Session, Dashboard và Exam Bank

- Kiểm tra `get_session_detail`, API danh sách session, các API lấy workspace và dữ liệu Exam Bank, cùng các ownership check liên quan.
- Loại bỏ blocking I/O đã xác nhận.
- Kiểm thử Dashboard, mở bộ đề và khôi phục tiến trình.
- Commit: `fix(backend): eliminate blocking I/O in session and workspace endpoints`

#### P0-02B — Ingestion, Blueprint và Generation

- Kiểm tra các API xử lý đề nguồn, trích xuất blueprint, lưu configuration, khởi tạo generation, polling trạng thái tiến trình.
- Xác định những tác vụ đã chạy trong background worker; chỉ sửa các blocking I/O chưa được xử lý.
- Giữ nguyên generation lifecycle, job state và cơ chế xử lý lỗi.
- Commit: `fix(backend): eliminate blocking I/O in ingestion and generation endpoints`

#### P0-02C — Review và Approval

- Kiểm tra API lấy review snapshot, duyệt câu hỏi, hoàn tác, tạo lại câu hỏi, phê duyệt và khóa bộ đề, cùng ownership check và RPC liên quan.
- Loại bỏ blocking I/O; kiểm tra tính toàn vẹn của trạng thái duyệt.
- Không thay đổi cấu trúc review snapshot hoặc cơ chế đồng bộ dữ liệu frontend (thuộc phạm vi P2).
- Commit: `fix(backend): eliminate blocking I/O in review and approval endpoints`

#### P0-02D — Các endpoint còn lại

- Kiểm tra Export, Grading, Statistics, User Settings và các API Storage liên quan.
- Chỉ sửa những vị trí blocking I/O được xác nhận; bỏ qua nếu nhóm chức năng không có blocking I/O.
- Commit: `fix(backend): eliminate remaining confirmed blocking I/O`

### 4.5. Kiểm thử bắt buộc

| Nhóm        | Nội dung kiểm thử                                    |
| ----------- | ---------------------------------------------------- |
| Session     | Tạo, mở lại, lấy thông tin và khôi phục bộ đề        |
| Ingestion   | Nạp đề nguồn, xác nhận dữ liệu đã trích xuất         |
| Blueprint   | Trích xuất và lưu kết quả                            |
| Generation  | Lưu cấu hình, sinh mã đề, theo dõi tiến trình        |
| Review      | Duyệt, tạo lại, hoàn tác, phê duyệt                  |
| Exam Bank   | Truy xuất bộ đề đã hoàn thành                        |
| Export      | Xuất đề và tải tài liệu                              |
| Grading     | Nạp bài làm, chấm bài và xuất kết quả CSV            |
| Security    | Ownership, RLS và phân quyền                         |
| Concurrency | Nhiều request đồng thời từ một hoặc nhiều người dùng |

### 4.6. Điều kiện hoàn thành

- Không còn synchronous network I/O chạy trực tiếp trên event loop tại các vị trí đã xác nhận.
- Request chậm không làm đóng băng các API không liên quan.
- Không phát sinh race condition hoặc lỗi chia sẻ client giữa người dùng.
- Không thay đổi database schema, API contract hoặc nghiệp vụ.
- Không tự ý retry các thao tác ghi có thể gây trùng dữ liệu.
- Toàn bộ regression test liên quan đều PASS.

---

## 5. P0-03 — Loại bỏ double-fetch khi chuyển trang

Mức độ: **P0 — Nghiêm trọng**

### 5.1. Vấn đề

| File                   | Nội dung cần kiểm tra            |
| ---------------------- | -------------------------------- |
| `DashboardRoute.jsx`   | Luồng mở bộ đề                   |
| `Stage1Route.jsx`      | Fetch khi mount                  |
| `Stage2ConfigPage.jsx` | Khôi phục dữ liệu khi mount      |
| `Stage3ReviewPage.jsx` | Fetch session và review snapshot |
| `services/api.js`      | HTTP request và interceptor      |

Khi giáo viên mở bộ đề từ Dashboard, frontend gọi `getSessionDetail()` để lấy thông tin bộ đề trước khi điều hướng. Sau khi trang đích được mount, frontend tiếp tục tải lại dữ liệu session từ đầu.

- **Luồng hiện tại:** Mở bộ đề → `getSessionDetail()` → `navigate()` → Trang đích mount → Fetch lại dữ liệu session → Hiển thị.
- **Luồng đề xuất:** Mở bộ đề → Lấy dữ liệu session cần thiết → Điều hướng và tái sử dụng dữ liệu → Hiển thị (chỉ fetch dữ liệu bổ sung nếu cần).

### 5.2. Phương án xử lý

Ưu tiên tái sử dụng cơ chế truyền và quản lý dữ liệu hiện có của frontend (navigation state, shared session state hoặc cache hiện có, tùy cấu trúc thực tế của codebase). Không bổ sung React Query, Redux hoặc hệ thống quản lý state mới.

### 5.3. Checklist triển khai

**A. Kiểm tra luồng điều hướng**
- [ ] Xác định toàn bộ nơi gọi `getSessionDetail()`.
- [ ] Kiểm tra `opener.open` và logic xác định trang đích.
- [ ] Kiểm tra dữ liệu cần thiết để khôi phục Stage 1, Stage 2 và Stage 3.
- [ ] Kiểm tra luồng mở bộ đề đã phê duyệt hoặc xuất đề.
- [ ] Phân biệt request trùng lặp và request thực sự cung cấp dữ liệu bổ sung.

**B. Loại bỏ fetch trùng lặp**
- [ ] Tái sử dụng session detail đã tải trong quá trình điều hướng.
- [ ] Không gọi lại cùng API nếu dữ liệu hiện có đầy đủ và còn phù hợp.
- [ ] Chỉ tải dữ liệu bổ sung mà trang đích thực sự cần.
- [ ] Hiển thị trạng thái loading ngay khi người dùng bắt đầu thao tác.
- [ ] Giữ nguyên logic xác định trang đích theo trạng thái bộ đề.

**C. Bảo đảm tính nhất quán**
- [ ] Refresh trang vẫn tải dữ liệu chính xác.
- [ ] Truy cập URL trực tiếp vẫn hoạt động.
- [ ] Nút Back và Forward của trình duyệt hoạt động đúng.
- [ ] Chuyển nhanh giữa hai bộ đề không hiển thị nhầm dữ liệu.
- [ ] Không để response đến muộn ghi đè dữ liệu của bộ đề đang mở.
- [ ] Dữ liệu đã thay đổi được cập nhật hoặc vô hiệu hóa đúng lúc.
- [ ] Không tái sử dụng cache của tài khoản trước sau khi logout.
- [ ] Không sử dụng dữ liệu cache để thay thế authorization phía backend.

### 5.4. Những request không được xóa tùy tiện

| Request                      | Nguyên tắc xử lý                                          |
| ---------------------------- | --------------------------------------------------------- |
| `getSessionDetail()`         | Loại bỏ lần gọi trùng lặp không cần thiết                 |
| `fetchReviewSnapshot()`      | Giữ nếu cung cấp dữ liệu riêng mà session detail không có |
| `listWorkspace('round')`     | Giữ nếu cần để xác định đúng lượt đề                      |
| Generation polling           | Giữ nguyên                                                |
| Refresh dữ liệu sau mutation | Giữ nếu cần bảo đảm trạng thái nhất quán                  |
| Authorization phía backend   | Giữ nguyên                                                |

### 5.5. Kiểm thử bắt buộc

| Kịch bản                            | Kết quả mong đợi                        |
| ----------------------------------- | --------------------------------------- |
| Dashboard → Stage 1                 | Đúng dữ liệu và tiến trình              |
| Dashboard → Stage 2                 | Khôi phục đúng configuration            |
| Dashboard → Stage 3                 | Hiển thị đúng mã đề và trạng thái duyệt |
| Mở bộ đề đã phê duyệt               | Điều hướng đúng                         |
| Mở bộ đề đã xuất                    | Khôi phục đúng trạng thái               |
| Refresh trang                       | Không mất dữ liệu                       |
| Truy cập URL trực tiếp              | Hoạt động bình thường                   |
| Chuyển nhanh giữa hai bộ đề         | Không lẫn dữ liệu                       |
| Backend trả lỗi                     | Hiển thị lỗi và cho phép xử lý lại      |
| Logout rồi đăng nhập tài khoản khác | Không sử dụng dữ liệu tài khoản cũ      |

### 5.6. Điều kiện hoàn thành

- Không còn double-fetch session detail không cần thiết trong một lần mở bộ đề.
- Không thay đổi trạng thái hoặc thứ tự các bước nghiệp vụ.
- Không phát sinh stale data gây hiển thị sai thông tin bộ đề.
- Network Waterfall xác nhận các request dư thừa đã được loại bỏ.
- Các frontend test liên quan đều PASS.

### 5.7. Commit

```text
fix(frontend): eliminate redundant session fetching during navigation
```

---

## 6. Thứ tự triển khai và kế hoạch chia commit

1. **Bước 0 — Chuẩn bị:** Kiểm tra `dev`, tạo branch, ghi nhận baseline.
2. **Bước 1 — P0-01:** Sửa Auth và kiểm thử concurrency.
3. **Bước 2 — P0-02A:** Session, Dashboard, Workspace và Exam Bank.
4. **Bước 3 — P0-02B:** Ingestion, Blueprint và Generation.
5. **Bước 4 — P0-02C:** Review và Approval.
6. **Bước 5 — P0-02D:** Các endpoint còn lại có blocking I/O.
7. **Bước 6 — P0-03:** Loại bỏ double-fetch phía frontend.
8. **Bước 7 — Integration test:** Kiêm thử toàn bộ luồng nghiệp vụ.
9. **Bước 8 — Benchmark và hoàn thiện PR:** So sánh trước/sau, review và nghiệm thu.

Dự kiến tối đa 9 commit chính:

| Commit | Nội dung                                 | Phụ thuộc                        |
| ------ | ---------------------------------------- | -------------------------------- |
| C01    | Baseline và công cụ đo hiệu năng         | Không                            |
| C02    | P0-01: Auth blocking I/O                 | C01                              |
| C03    | P0-02A: Session và Workspace             | C02                              |
| C04    | P0-02B: Ingestion và Generation          | C02                              |
| C05    | P0-02C: Review và Approval               | C02                              |
| C06    | P0-02D: Blocking I/O còn lại             | C02                              |
| C07    | P0-03: Frontend double-fetch             | Baseline và API contract ổn định |
| C08    | Integration regression tests bổ sung     | C02–C07                          |
| C09    | Báo cáo benchmark và tài liệu nghiệm thu | C08                              |

```text
perf/resolve-p0-bottlenecks
│
├── test(perf): establish P0 performance baseline
├── fix(backend): eliminate blocking I/O in authentication dependencies
├── fix(backend): eliminate blocking I/O in session and workspace endpoints
├── fix(backend): eliminate blocking I/O in ingestion and generation endpoints
├── fix(backend): eliminate blocking I/O in review and approval endpoints
├── fix(backend): eliminate remaining confirmed blocking I/O
├── fix(frontend): eliminate redundant session fetching during navigation
├── test: add P0 integration regression coverage
└── docs(perf): record P0 benchmark results and validation
```

---

## 7. Benchmark và tiêu chí nghiệm thu

### 7.1. Điều kiện benchmark

- Cùng máy, cấu hình Docker, số lượng backend worker, Supabase project và dữ liệu bộ đề thử nghiệm.
- Sử dụng cả token hợp lệ và không hợp lệ; production build cho frontend.
- Lặp lại 30–50 mẫu cho mỗi kịch bản; ghi nhận median, P95 và tỷ lệ lỗi.
- Không ghi access token hoặc thông tin xác thực vào log benchmark.

### 7.2. Mục tiêu nghiệm thu

| Chỉ số                              | Baseline              | Mục tiêu                                                  |
| ----------------------------------- | --------------------- | --------------------------------------------------------- |
| `/health` khi có 3 request Auth     | 413 ms                | Tiệm cận baseline idle, mục tiêu tham khảo P95 dưới 20 ms |
| Auth request đồng thời              | Có hiện tượng tuần tự | Không còn serialize do event-loop blocking                |
| Backend synchronous I/O đã xác nhận | Có                    | Không chặn event loop                                     |
| Fetch session detail trùng lặp      | Có                    | Không                                                     |
| Authentication / Authorization / Business regression | —    | 0                                                         |
| Database migration mới              | —                     | 0                                                         |
| Test liên quan thất bại             | —                     | 0                                                         |

---

## 8. Những nội dung tuyệt đối không đưa vào PR

- Không chuyển sang xác thực JWT cục bộ.
- Không thay đổi cơ chế RLS hoặc ownership.
- Không refactor toàn bộ backend sang async.
- Không thay đổi database schema hoặc migration.
- Không tối ưu query bằng cách thay đổi nghiệp vụ.
- Không thay đổi thuật toán sinh đề, logic chấm bài hoặc export pipeline ngoài xử lý blocking I/O đã xác nhận.
- Không tái cấu trúc toàn bộ frontend state management, ApplicationShell, GSAP animation, route-based code splitting, bundle/KaTeX/asset.
- Không xử lý các vấn đề P1, P2 và P3.

---

## 9. Ràng buộc kỹ thuật và quy trình thực hiện

### 9.1. Bảo toàn UI/UX (không thay đổi giao diện)

- Không thay đổi CSS, layout, typography, màu sắc, hình ảnh, icon, animation hoặc hiệu ứng chuyển cảnh.
- Không thêm, xóa hoặc thay đổi vị trí các thành phần UI.
- Tái sử dụng loading state và error state hiện có.
- Chỉ sửa logic data fetching, quản lý dữ liệu và điều hướng trong phạm vi P0-03.
- Giữ nguyên thiết kế trực quan và luồng nghiệp vụ.

### 9.2. Ràng buộc concurrency

- Ưu tiên thread pool được FastAPI/Starlette quản lý.
- Không tự tạo thread pool riêng cho mỗi request.
- Không tăng số lượng thread hoặc Uvicorn worker để che giấu blocking I/O.
- Không chia sẻ Supabase client chứa mutable authentication state giữa các request.
- Kiểm tra timeout, thread pool saturation và request cancellation.
- Không chuyển các tác vụ phụ thuộc event loop sang sync endpoint một cách máy móc.
- Giữ nguyên thứ tự thực thi các thao tác ghi và RPC.

### 9.3. Quy tắc tái sử dụng session detail

- Ưu tiên tái sử dụng dữ liệu vừa tải trong cùng một lần điều hướng.
- Dữ liệu phải thuộc đúng session ID và tài khoản hiện tại.
- Không coi navigation state hoặc cache là nguồn dữ liệu vĩnh viễn.
- Refresh, truy cập URL trực tiếp hoặc dữ liệu không còn hợp lệ phải gọi backend để lấy dữ liệu chính xác.
- Không loại bỏ các request cung cấp dữ liệu nghiệp vụ khác nhau.
- Vô hiệu hóa dữ liệu khi logout hoặc khi mutation liên quan làm thay đổi session.
- Response từ request cũ không được cập nhật state của session hoặc tài khoản mới.

### 9.4. Kiểm chứng event-loop blocking

- Bổ sung regression test với blocking I/O giả lập có kiểm soát.
- Trong lúc một request đang chờ blocking I/O, xác nhận endpoint không liên quan vẫn được xử lý.
- Test phải thất bại trên implementation cũ và thành công sau khi sửa.
- Benchmark thực tế phải giữ nguyên số lượng backend worker.
- Đo lại baseline median/P95 trước khi sửa để so sánh với median/P95 sau khi sửa.
- P95 dưới 20 ms của `/health` là mục tiêu tham khảo, không phải ngưỡng tuyệt đối trong mọi môi trường.
- Ghi nhận riêng HTTP 401 mong đợi và lỗi hệ thống ngoài dự kiến.

### 9.5. Quy trình thực hiện từng commit

1. Xác nhận vấn đề còn tồn tại trên HEAD hiện tại.
2. Xác định phạm vi và dependency liên quan.
3. Viết regression test tương ứng.
4. Triển khai phương án sửa nhỏ nhất.
5. Chạy test liên quan.
6. Kiểm tra diff và loại bỏ thay đổi ngoài phạm vi.
7. Commit khi các kiểm tra đạt yêu cầu.
8. Tiếp tục task kế tiếp.

- Không dồn toàn bộ regression test vào C08.
- Không tạo commit hình thức nếu nhóm endpoint không có lỗi.
- Không giới hạn cứng số lượng commit nếu cần tách thay đổi để bảo đảm khả năng review và rollback.

---

## 10. Definition of Done (Checklist nghiệm thu P0)

- [ ] P0-01 đã được xử lý và benchmark lại.
- [ ] P0-02 đã rà soát đầy đủ các nhóm endpoint.
- [ ] Các blocking I/O được xác nhận đã được xử lý.
- [ ] P0-03 đã loại bỏ request trùng lặp.
- [ ] Authentication và authorization không có regression.
- [ ] Toàn bộ luồng nghiệp vụ chính được kiểm thử.
- [ ] Không thay đổi database schema hoặc API contract.
- [ ] Backend và frontend test liên quan đều PASS.
- [ ] Các CI check bắt buộc đều PASS.
- [ ] Có báo cáo benchmark trước và sau khi sửa.
- [ ] Các commit độc lập, đúng phạm vi.
- [ ] PR đã được review độc lập.
- [ ] Không còn finding nghiêm trọng chưa xử lý.
