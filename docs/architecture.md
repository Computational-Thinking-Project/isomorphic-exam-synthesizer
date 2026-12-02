# Isomorphic Exam Synthesizer — Architecture & Component Breakdown

> **Tài liệu phân rã kiến trúc chi tiết (Architecture Breakdown) — Phiên bản hoàn chỉnh**
> **Tech Stack:** React + Vite + JavaScript (JSX) (Frontend) · Python / FastAPI (Backend) · Supabase (Database / Auth / Storage) · Docker (Container) · Gemini API (AI Service) · Typst (PDF Compiler).

> [!IMPORTANT]
> **Thứ tự Quyết định Kỹ thuật (Architecture Precedence):**
> 1. [ADR 0001 (Xác nhận nguồn trước khi sinh Blueprint)](adr/0001-confirm-before-blueprint.md)
> 2. [Issue #44](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/issues/44) — Xác nhận nguồn trước Canonical Blueprint, loại bỏ hộp kiểm cam kết an ninh người dùng.
> 3. [Issue #45](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/issues/45) — Ẩn variation modes khỏi UI; hai checkbox xáo trộn độc lập (mặc định tắt: `false`/`false`), 4 tổ hợp hợp lệ, cho phép cập nhật trước final shuffle.
> 4. [Issue #46](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/issues/46) — Confirmed-source fallback sau tối đa 4 lần thử (1 initial + 3 retries); revert về confirmed source snapshot/revision đưa về `pending_review` (giáo viên duyệt lại, không tự động approved); thiếu dữ liệu đáp án/lời giải nguồn bắt buộc fail-closed.
> 5. [Issue #53](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/issues/53) — Môi trường triển khai: Production-first / Private Beta nội bộ nhóm, ưu tiên chi phí 0đ, không bắt buộc staging server riêng biệt.
>
> *Mọi mô tả kiến trúc cũ đề cập việc trích xuất Blueprint trước confirmation, checkbox cam kết an ninh bắt buộc của người dùng, UI chọn variation modes, hoặc tự động approve khi fallback/revert đều là lịch sử/superseded bởi các quyết định trên.*

> [!IMPORTANT]
> **Ranh giới MVP vs Extension:** Tài liệu mô tả các thành phần MVP và luồng nhập PDF của PR #121. Bảo toàn bố cục DOCX, điều chỉnh độ khó trực tiếp, rubrics và đề tự luận nằm ngoài phạm vi này.

> [!NOTE]
> **Disclaimer về Validation:** Bộ kiểm tra tự động (VAL-01 đến VAL-03) chỉ đảm bảo tính đúng đắn về **cú pháp, logic phương án và miền xác định toán học**. Validator **KHÔNG** đảm bảo độ khó tương đương giữa các mã đề — đây là mục tiêu đánh giá thực nghiệm (empirical evaluation) thông qua phản hồi của giảng viên và khảo sát thực nghiệm.

---

## 1. Sơ đồ tổng thể kiến trúc hệ thống (System Architecture)

```mermaid
flowchart TB
    subgraph ClientLayer ["1. FRONTEND LAYER (React + Vite + JavaScript / JSX)"]
        direction TB
        FE_Auth["1.1 Auth & Session Manager"]
        FE_Dash["1.2 Dashboard & Statistics"]
        FE_S1["1.3 Stage 1: Ingestion, Source Preview & Confirmation"]
        FE_S2["1.4 Stage 2: Generation Configurator"]
        FE_S3["1.5 Stage 3: 1-to-1 Side-by-Side Review"]
        FE_Approve["1.6 Final Approval & Package Preview"]
        FE_Download["1.7 Export Download Center"]
        FE_Math["1.8 Math Render Engine (KaTeX)"]
        FE_Progress["1.9 Generation Progress Tracker (SSE)"]
    end

    subgraph APILayer ["2. BACKEND LAYER (Python / FastAPI — async)"]
        direction TB
        BE_Gateway["2.1 API Router & Auth Middleware"]
        BE_Parser["2.2 Document Parser Service"]
        BE_Blueprint["2.3 Auto-Blueprint & Source Confirmation"]
        BE_ConfigVal["2.4 Config Validator"]
        BE_Orchestrator["2.5 Generation Orchestrator (Auto-retry)"]
        BE_JobStream["2.6 Background Job & Progress Streamer (SSE)"]
        BE_Review["2.7 Targeted Regeneration Service"]
        BE_Revert["2.8 Fallback & Revert Handler"]
        BE_Sync["2.9 Shuffler & Key Synchronizer"]
        BE_Audit["2.10 Audit, Statistics & Observability Logger"]
    end

    subgraph AILayer ["3. AI SERVICE LAYER (Gemini API)"]
        direction TB
        AI_Client["3.1 Gemini Client Wrapper"]
        AI_Blueprint["3.2 Blueprint Extraction Pipeline"]
        AI_Generator["3.3 Isomorphic Variant Generator"]
        AI_Solver["3.4 Step-by-Step Solver"]
        AI_Schema["3.5 Structured Output Enforcer & Schema Repair"]
    end

    subgraph ValLayer ["4. VALIDATION ENGINE (SymPy & Rule Checker)"]
        direction TB
        VAL_Syntax["4.1 Syntax & Option Integrity"]
        VAL_Logic["4.2 Answer Logic & Duplicate Checker"]
        VAL_Math["4.3 SymPy Mathematical Evaluator"]
        VAL_Rule["4.4 Rule-Based Fallback Checker"]
    end

    subgraph ExportLayer ["5. EXPORT ENGINE"]
        direction TB
        EXP_Builder["5.1 LaTeX & Markdown Builder"]
        EXP_PDF["5.2 PDF Compiler (Typst)"]
        EXP_ZIP["5.3 ZIP Bundler"]
    end

    subgraph DataLayer ["6. DATABASE & STORAGE (Supabase)"]
        direction TB
        DB_Postgres[("PostgreSQL (RLS-protected)")]
        DB_Storage[("Supabase Storage")]
        DB_Auth["Google OAuth Provider"]
    end

    subgraph InfraLayer ["7. DEVOPS & CONTAINERIZATION (Docker)"]
        direction TB
        Docker_FE["Container: Frontend (Nginx + reverse proxy)"]
        Docker_BE["Container: Backend (FastAPI + Typst)"]
        Docker_Compose["Docker Compose Orchestration"]
    end

    %% Luồng tương tác chính
    ClientLayer <-->|"REST API + SSE (progress stream)"| APILayer
    APILayer <-->|"SDK / Structured Output (JSON Schema)"| AILayer
    APILayer <-->|"async DB queries + Storage Client"| DataLayer
    APILayer --> ValLayer
    APILayer --> ExportLayer
    ClientLayer <-->|"OAuth Redirect"| DB_Auth
    InfraLayer -.->|"Đóng gói"| ClientLayer
    InfraLayer -.->|"Đóng gói"| APILayer
```

---

## 2. Phân rã chi tiết từng thành phần (Detailed Breakdown)

### 2.1. Frontend Layer (React + Vite + JavaScript / JSX)

| Mã | Tên Module | Mô tả & Trách nhiệm | Ánh xạ UC |
| :--- | :--- | :--- | :--- |
| **FE-01** | **Auth & User State** | Đăng nhập Google OAuth qua Supabase Auth, lưu trữ/refresh JWT, điều hướng Protected Routes, hiển thị thông tin user. | UC01, UC02 |
| **FE-02** | **Dashboard & History** | Danh sách đề thi đã lưu: ngày tạo, trạng thái (Draft → Reviewed → Exported). Cho phép xem lại, tải về hoặc **tái sử dụng phiên** (reuse session — bắt đầu phiên mới từ source đã xác nhận). | UC03 |
| **FE-03** | **Analytics & Metrics View** | Thống kê: tổng số mã đề đã tạo, tỷ lệ duyệt lần đầu (*first-pass acceptance rate*), tần suất sinh lại câu (*regeneration frequency*). **Không** hiển thị "comparative time savings". | UC04 |
| **FE-04** | **Stage 1: Document Ingestor** | Chọn hoặc kéo thả một tệp DOCX/TeX/MD/PDF, hoặc nhập văn bản trực tiếp. Giới hạn tệp 10 MiB mặc định. PDF hỗ trợ đối soát kết quả sau khi mất kết nối. | UC05 |
| **FE-05** | **Stage 1: Source Question Previewer & Confirmer** | Hiển thị danh sách câu hỏi và đáp án nguồn đã bóc tách bằng KaTeX ở chế độ chỉ đọc (Read-only), cho phép giảng viên kiểm tra độ chính xác của đề gốc. Toàn bộ cơ chế Blueprint được chuyển thành **hộp đen (black box)** ngầm phía sau: không hiển thị thẻ tham số/quy tắc và không có nút trích xuất lại Blueprint. Giảng viên chỉ có 1 thao tác chính: bấm **"Xác nhận đề gốc và tiếp tục"** để chuyển sang Stage 2. Cảnh báo an ninh được kiểm tra và ghi nhận âm thầm (silent audit) ở tầng server; không yêu cầu giảng viên tích checkbox acknowledgement. | UC05, UC06 |
| **FE-06** | **Stage 2: Configurator** | Form cấu hình: chọn số lượng mã đề ($N \in \{1, 2, 3, 4\}$), hai tùy chọn xáo trộn độc lập (xáo trộn câu, xáo trộn đáp án) mặc định tắt (`false`/`false`), hỗ trợ 4 tổ hợp hợp lệ. Cơ chế biến thể (variation modes) là hộp đen do backend tự suy từ canonical Blueprint đã xác nhận, không hiển thị UI chọn modes. Validation phía client + server-side (BE-04). | UC07 |
| **FE-07** | **Stage 3: Side-by-Side Reviewer** | Giao diện cốt lõi: so sánh song song **ánh xạ 1-1** (1-to-1 question mapping) giữa câu gốc và câu biến thể. Hiển thị **warning badges** từ `validation_report` cho các câu bị lỗi syntax/duplicate/domain. **KHÔNG** cho phép chỉnh sửa text thủ công trên câu sinh nhằm bảo toàn tính toàn vẹn của Blueprint. | UC09 |
| **FE-08** | **Stage 3: Review Action Bar** | Cung cấp thao tác nhị phân nghiêm ngặt cho từng câu: **Accept** (chấp nhận) hoặc **Reject** (từ chối → kích hoạt targeted regeneration). Nút khẩn cấp **Revert to Source** để quay về câu gốc đã xác thực khi AI sinh lại liên tục thất bại. **Tuyệt đối không** có ô nhập text thủ công. | UC09 |
| **FE-09** | **Final Approval & Package Preview** | Sau khi 100% câu được Accept: hiển thị bản xem trước toàn bộ các mã đề sau khi xáo trộn (shuffled), bảng ma trận đáp án, lời giải chi tiết. Giảng viên bấm **"Approve Final Package"** để khóa nội dung và cho phép xuất bản. Đây là bước tách biệt khỏi Download. | UC09, UC10 |
| **FE-10** | **Export Download Center** | Sau khi Final Approval: nút tải về gói PDF đề thi, PDF đáp án, LaTeX/Markdown sạch (.zip). Chỉ khả dụng sau khi FE-09 hoàn tất phê duyệt. | UC10 |
| **FE-11** | **Math Renderer Component** | Component dùng chung sử dụng `KaTeX` (hoặc `react-katex`) kết hợp `react-markdown` để render mượt mà mọi công thức Toán học trên toàn bộ giao diện. | Tất cả |
| **FE-12** | **Generation Progress Tracker** | Component theo dõi tiến trình sinh đề qua kênh **SSE** (Server-Sent Events): hiển thị thanh tiến trình (progress bar), trạng thái từng câu đang sinh/đang validate/hoàn tất, và thông báo lỗi retry real-time. | UC08 |

---

### 2.2. Backend Core Layer (Python / FastAPI — async)

| Mã | Tên Module | Mô tả & Trách nhiệm | Ánh xạ UC |
| :--- | :--- | :--- | :--- |
| **BE-01** | **API Router & Auth Middleware** | Điểm tiếp nhận request, kiểm tra JWT token (Supabase), xử lý CORS, phân quyền user. Tất cả endpoints sử dụng **async** (`async def`). | Tất cả |
| **BE-02** | **Document Parsing Service** | Bóc tách câu hỏi, 4 phương án A/B/C/D, đáp án, và lời giải gốc (nếu có) từ file tải lên. Sử dụng `python-docx` (DOCX), regex/AST (LaTeX), parser (Markdown). Với PDF, kiểm cấu trúc rồi gửi nguyên bytes tới Gemini Flash-Lite. Dùng chung tiền kiểm nội dung với 1–20 câu và bốn phương án A–D. | UC05 |
| **BE-03** | **Source Confirmation & Auto-Blueprint Engine** | Vận hành động cơ Blueprint hộp đen theo ADR-0001 / Issue #44: Sau khi giảng viên kiểm tra bản xem trước và bấm xác nhận đề gốc (`POST /api/sessions/{session_id}/confirm-source`), hệ thống khóa dữ liệu đề nguồn, lưu snapshot source revision bền vững và kích hoạt AI-02 trích xuất Canonical Blueprint ngầm lưu vào `question_blueprints`. Trạng thái canonical Blueprint có thể là pending/running/ready/failed; chỉ khi canonical Blueprint sẵn sàng (ready) mới cho phép chuyển sang Stage 2 cấu hình sinh đề. Loại bỏ hoàn toàn việc trích xuất Blueprint trước confirmation và bỏ checkbox cam kết an ninh của người dùng. | UC06 |
| **BE-04** | **Config Validator** | Kiểm tra tính hợp lệ **server-side** cho cấu hình sinh đề: $N \in \{1, 2, 3, 4\}$, hai tùy chọn xáo trộn (`shuffle_questions`, `shuffle_options`) độc lập với 4 tổ hợp hợp lệ (mặc định tắt `false`/`false`). Không lấy client-supplied variation modes làm nguồn quyết định (backend tự suy ra từ canonical Blueprint). Trả thông báo xung đột rõ ràng nếu cấu hình vi phạm ràng buộc. | UC07 |
| **BE-05** | **Generation Orchestrator** | Điều phối luồng sinh $N \le 4$ mã đề: gửi prompt đến AI (AI-03, AI-04) → nhận kết quả → chuyển sang Validator (VAL-01..04) → kích hoạt Auto-retry nếu lỗi (1 lần ban đầu + tối đa 3 lần retry = 4 attempts). Khi hết 4 lần thử thất bại: KHÔNG trả draft AI lỗi. Hệ thống lấy đúng bản sao đề nguồn đã xác nhận (persisted confirmed source snapshot/revision) làm fallback, lưu candidate hiện hành với trạng thái `pending_review`, gán `has_warning=true`, mã `GENERATION_RETRIES_EXHAUSTED` và metadata nguồn fallback để giảng viên xem xét duyệt ở Stage 3 — KHÔNG tự động approved. Nếu nguồn thiếu đáp án hoặc lời giải bắt buộc cho downstream/export: fail-closed, chặn export. | UC08 |
| **BE-06** | **Background Job & Progress Streamer** | Sinh đề cho $N$ mã đề × nhiều câu hỏi có thể mất hàng chục giây đến vài phút. Module này quản lý **background task** (FastAPI `BackgroundTasks` hoặc task queue) và **stream tiến trình real-time** qua **Server-Sent Events (SSE)** endpoint (`GET /api/sessions/{session_id}/events?ticket={ticket}&last_event_id={id}`) với cơ chế cấp ticket xác thực ngắn hạn (`POST /api/sessions/{session_id}/events/ticket`): trạng thái từng câu (generating → validating → done / retrying), phần trăm hoàn thành, thông báo lỗi và cơ chế replay sự kiện. | UC08 |
| **BE-07** | **Targeted Regeneration Service** | Tiếp nhận sự kiện Reject một câu cụ thể từ FE-08: gọi AI sinh lại **duy nhất câu đó** (giữ nguyên toàn bộ các câu còn lại), chạy validate → lưu `validation_report` mới → trả kết quả về màn hình Review để giảng viên re-review bắt buộc. | UC09 |
| **BE-08** | **Fallback & Revert Handler** | Khi AI sinh lại liên tục thất bại hoặc giảng viên muốn phục hồi câu: lấy bản sao từ confirmed source snapshot/revision tương ứng (không lấy AI draft đầu tiên qua `regenerated_from_id`). Cập nhật trạng thái candidate thành `pending_review` (với flag `is_reverted = true`) để giảng viên bắt buộc duyệt lại, KHÔNG tự động chuyển sang `approved`. Bảo toàn audit trail và đúng 1 current candidate cho mỗi `(version_id, source_question_id)`. | UC09 |
| **BE-09** | **Shuffler & Key Synchronizer** | Chỉ chạy **sau khi 100% câu hỏi được Approve** thực hiện hoán vị ngẫu nhiên thứ tự câu và thứ tự các lựa chọn A/B/C/D cho từng mã đề; tự động đồng bộ lại bảng ma trận đáp án (`answer_keys`) và ánh xạ lời giải khớp chính xác với từng mã đề mới. | UC09 |
| **BE-10** | **Audit, Statistics & Observability Logger** | Ghi nhật ký tương tác chi tiết với enum `action_type` (`ACCEPT`, `REJECT`, `REVERT`, `REJECT_FAILED`) vào bảng `review_logs`, ghi sự kiện bảo mật vào `security_events`. Cung cấp dữ liệu thống kê cho UC04 thông qua PostgreSQL Stored Function (RPC) `get_user_analytics`. Đo latency, first-pass acceptance rate, recovery rate. | UC04 |

---

### 2.3. AI Service Layer (Gemini API Integration)

Khi giáo viên bấm **Nạp nguồn** với PDF số hoặc scan/chụp, backend kiểm tra tệp rồi gửi toàn bộ bytes PDF qua Gemini API của Google để trích xuất câu hỏi. Model mặc định là `gemini-3.5-flash-lite` và nhận tài liệu inline. Bản gốc được lưu best effort vào bucket private của Supabase sau khi câu nguồn đã commit. Log sử dụng kết quả và mã lỗi, tránh ghi bytes, nội dung đề, tên tệp gốc và khóa API.

Phiên bản đầu chưa có thông báo hoặc bước xác nhận riêng về việc gửi PDF tới Google. Ghi nhận việc xem xét bổ sung thông báo hoặc xác nhận khi dự án rà soát luồng dữ liệu người dùng trong phiên bản sau. [Contract ingestion](api/ingestion-endpoints.md)

| Mã | Tên Module | Mô tả & Trách nhiệm | Ánh xạ UC |
| :--- | :--- | :--- | :--- |
| **AI-01** | **Gemini Client Wrapper** | Quản lý kết nối SDK (`google-genai`), xử lý API Key, thiết lập timeout. Cơ chế **exponential backoff** khi bị rate limit. **Chiến lược batch/concurrent** cho pipeline $N \le 4$ mã đề × nhiều câu: dùng `asyncio.gather` với semaphore để kiểm soát số lượng request song song, tránh vượt rate limit. Hỗ trợ Prompt Caching nếu API cho phép (giảm token chi phí cho phần Blueprint lặp lại). | Tất cả |
| **AI-02** | **Blueprint Extraction Pipeline** | Prompt chuyên biệt phân tích câu hỏi gốc: trích xuất hằng số, biến số, khoảng giá trị tham số, điều kiện bất biến (chạy như hộp đen tự động ở backend). Kích hoạt sau khi đề nguồn được xác nhận (hậu UC06, không phải include của UC05). Tự động retry nội bộ với schema repair nếu AI trích xuất sai để đảm bảo blueprint sẵn sàng cho Stage 2 mà không yêu cầu giảng viên can thiệp. | UC11 |
| **AI-03** | **Isomorphic Variant Generator** | Prompt sinh câu hỏi biến thể dựa trên Blueprint đã xác nhận: đảm bảo cùng phương pháp giải, thay đổi dữ liệu theo quy tắc cho phép, tạo 3 phương án nhiễu (distractors) hợp lý. | UC12 |
| **AI-04** | **Step-by-Step Solver** | Prompt giải chi tiết từng bước cho từng câu biến thể: phục vụ giảng viên chấm thi, kiểm tra đối chiếu, và xuất bản kèm gói lời giải. | UC12 |
| **AI-05** | **Structured Output Enforcer & Schema Repair** | Ràng buộc phản hồi Gemini theo **JSON Schema** chuẩn (Pydantic models). Khi Gemini trả JSON sai schema lần đầu: thực hiện **schema repair pass** — gửi lại prompt kèm thông báo lỗi schema cụ thể (trường thiếu, kiểu sai) để AI tự sửa, trước khi kích hoạt full retry ở tầng Orchestrator. | Tất cả |

---

### 2.4. Validation Engine (Python — SymPy & Rule Checker)

> [!WARNING]
> **Giới hạn của Validator:** SymPy (VAL-03) chỉ kiểm tra hiệu quả cho các bài toán **giải tích, đại số thuần túy** (phương trình, bất phương trình, đạo hàm, tích phân, giới hạn). Đối với các dạng khó phân tích hình thức (hình học phức tạp, xác suất, tổ hợp, chứng minh, word problems), hệ thống sẽ **fallback sang Rule-Based Checker** (VAL-04). Hệ thống ưu tiên hoàn thiện trọn vẹn nhóm bài toán giải tích/đại số trước khi mở rộng các dạng toán khác.

| Mã | Tên Module | Mô tả & Trách nhiệm | Ánh xạ UC |
| :--- | :--- | :--- | :--- |
| **VAL-01** | **Syntax & Option Integrity** | Kiểm tra cú pháp: đúng 4 lựa chọn (A, B, C, D), không bị lỗi cú pháp LaTeX (thiếu ngoặc, thiếu ký tự `$`), nội dung câu hỏi không trống. | UC13 |
| **VAL-02** | **Answer Logic & Duplicate Checker** | Đảm bảo duy nhất 1 đáp án đúng; kiểm tra không có 2 lựa chọn nào trùng lặp nhau về mặt giá trị toán học (dùng SymPy simplify để so sánh biểu thức tương đương). | UC13 |
| **VAL-03** | **SymPy Mathematical Evaluator** | Dùng `SymPy` tính toán lại biểu thức: kiểm tra tập xác định (mẫu $\neq 0$, căn $\ge 0$, logarit $> 0$), giải và xác nhận nghiệm khớp đáp án, phát hiện vô nghiệm hoặc vô số nghiệm. **Chỉ áp dụng cho các dạng toán hỗ trợ phân tích hình thức.** | UC13 |
| **VAL-04** | **Rule-Based Fallback Checker** | Dành cho các dạng toán mà SymPy không giải được: kiểm tra dựa trên quy tắc tĩnh (static rules) — ví dụ: format đáp án hợp lệ, khoảng giá trị số liệu nằm trong bound cho phép của Blueprint, các phương án nhiễu đủ khác biệt. Đánh dấu `validation_confidence = "rule_only"` (thấp hơn `sympy_verified`). | UC13 |

**Output của Validation Engine:**
Mỗi câu hỏi được validate sẽ sinh ra một `validation_report` (JSONB) gồm:

```jsonc
{
  "status": "passed" | "warning" | "failed",
  "confidence": "sympy_verified" | "rule_only",
  "checks": [
    { "check": "syntax_valid",      "passed": true },
    { "check": "four_options",      "passed": true },
    { "check": "one_correct",       "passed": true },
    { "check": "no_duplicates",     "passed": true },
    { "check": "domain_valid",      "passed": false, "detail": "Denominator equals zero at x=2" },
    { "check": "answer_verified",   "passed": false, "detail": "Expected 5, got 7" }
  ]
}
```

---

### 2.5. Export Engine

| Mã | Tên Module | Mô tả & Trách nhiệm | Ánh xạ UC |
| :--- | :--- | :--- | :--- |
| **EXP-01** | **LaTeX & Markdown Builder** | Ghép dữ liệu đã phê duyệt vào template LaTeX chuẩn (header trường, mã đề, bảng ma trận đáp án, phân trang). Xuất song song Markdown sạch. Đảm bảo lời giải chi tiết được ghép vào file riêng (Solutions bundle). | UC10 |
| **EXP-02** | **PDF Compiler Engine (Typst)** | Sử dụng **Typst** (đã chốt, không dùng pdflatex) — binary nhẹ (~50 MB so với TeX Live ~3–5 GB), render toán học nhanh, hỗ trợ Unicode, được đóng gói sẵn trong Docker. Biên dịch ra file PDF đề thi, PDF đáp án, PDF lời giải cho từng mã đề. | UC10 |
| **EXP-03** | **ZIP Bundler** | Nén toàn bộ file đầu ra (PDF các mã đề, LaTeX source, Markdown, lời giải) thành 1 file `.zip`. Upload lên Supabase Storage bucket `exam-export-bundles` để phục vụ tải về. | UC10 |

---

### 2.6. Database & Storage Layer (Supabase / PostgreSQL)

#### 2.6.1. Bảng dữ liệu (Tables)

| Bảng | Trách nhiệm | Các cột / quan hệ chính |
| :--- | :--- | :--- |
| **`users`** | Định danh giảng viên từ Google OAuth. | `id` (UUID PK), `email` (TEXT UNIQUE), `full_name` (TEXT), `avatar_url` (TEXT), `created_at` (TIMESTAMPTZ) |
| **`exam_sessions`** | Phiên làm việc chính của đề thi. | `id` (UUID PK), `user_id` (UUID FK → users), `title` (TEXT), `subject` (TEXT), `status` (ENUM `session_status`: `draft`, `blueprinted`, `configured`, `generating`, `partial_generated`, `generated`, `reviewed`, `approved`, `exported`, `failed`), `gemini_call_count` (INT DEFAULT 0), `retry_count` (INT DEFAULT 0), `gemini_review_calls` (INT DEFAULT 0), `approved_at` (TIMESTAMPTZ NULL), `created_at`, `updated_at` |
| **`source_questions`** | Câu hỏi gốc bóc tách từ đề ban đầu. | `id` (UUID PK), `session_id` (UUID FK), `question_no` (INT), `stem_latex` (TEXT), `options` (JSONB — mảng 4 phương án `[{"key": "A", "text": "..."}]`), `correct_option` (CHAR(1)), `solution_md` (TEXT NULL), `raw_source` (TEXT NULL), `has_missing_answer` (BOOL DEFAULT false), `has_unparsed_omml` (BOOL DEFAULT false), `has_security_warning` (BOOL DEFAULT false), `created_at` |
| **`question_blueprints`** | Cấu trúc quy tắc biến thể dạng JSONB. | `id` (UUID PK), `source_question_id` (UUID FK → source_questions, **1-to-1**), `parameters` (JSONB — danh sách biến, khoảng giá trị), `invariants` (JSONB — điều kiện bất biến), `variation_modes` (JSONB — các chế độ cho phép), `readable_summary` (TEXT), `confirmed_at` (TIMESTAMPTZ NULL), `created_at` |
| **`generation_configs`** | Cấu hình sinh đề cho phiên. | `id` (UUID PK), `session_id` (UUID FK → exam_sessions, **1-to-1**), `n_versions` (INT 1–4), `active_variation_modes` (JSONB), `ordering_preferences` (JSONB), `created_at` |
| **`exam_versions`** | Thông tin $N$ mã đề đã sinh. | `id` (UUID PK), `session_id` (UUID FK), `version_label` (VARCHAR — "101", "102"...), `shuffle_seed` (TEXT NULL — seed ngẫu nhiên xác định), `permutations` (JSONB NULL — ma trận hoán vị câu và phương án), `is_finalized` (BOOL DEFAULT false), `created_at` |
| **`version_questions`** | Chi tiết từng câu của từng mã đề. **Bảng trung tâm của hệ thống.** | `id` (UUID PK), `version_id` (UUID FK → exam_versions), **`source_question_id`** (UUID FK → source_questions — **ánh xạ 1-to-1 bắt buộc**), `canonical_question_no` (INT — thứ tự câu chuẩn 1..M từ đề gốc, bất biến), `question_no` (INT — thứ tự câu hiển thị trên đề thi; cập nhật theo hoán vị sau shuffle), `canonical_options` (JSONB — mảng 4 phương án gốc chuẩn `[{"key": "A", "text": "..."}]`), `canonical_correct_key` (CHAR(1) — đáp án đúng gốc "A".."D"), `canonical_solution_md` (TEXT NULL — lời giải chuẩn gốc), `stem_latex` (TEXT), `options` (JSONB — mảng 4 phương án hiển thị sau shuffle), `correct_option` (CHAR(1) — đáp án đúng hiển thị sau shuffle), `solution_md` (TEXT — lời giải hiển thị sau shuffle, lưu trong DB), `status` (ENUM `question_status`: `pending_review`, `approved`, `rejected`, `regenerating`), `is_current` (BOOL DEFAULT true), `regenerated_from_id` (UUID NULL FK), `is_reverted` (BOOL DEFAULT false), `has_warning` (BOOL DEFAULT false), `validation_report` (JSONB), `retry_count` (INT DEFAULT 0), `updated_at` (TIMESTAMPTZ DEFAULT now()), `created_at`. *Chỉ mục duy nhất: Partial Index `(version_id, source_question_id) WHERE is_current = TRUE`.* |
| **`answer_keys`** | Ma trận đáp án chính thức sau shuffle. | `id` (UUID PK), `version_id` (UUID FK), `display_no` (INT — thứ tự câu sau shuffle), `display_correct_key` (CHAR(1) — A/B/C/D sau shuffle), `canonical_question_no` (INT — thứ tự câu gốc để đối chiếu), `created_at` |
| **`review_logs`** | Nhật ký hành động duyệt chi tiết. | `id` (UUID PK), `version_question_id` (UUID FK), `user_id` (UUID FK), `action_type` (ENUM `review_action_type`: `ACCEPT`, `REJECT`, `REVERT`, `REJECT_FAILED`), `reason` (TEXT NULL), `regenerated_from_id` (UUID NULL), `latency_ms` (INT NULL), `created_at` |
| **`security_events`** | Nhật ký an ninh & chống can thiệp (Append-only). | `id` (UUID PK), `session_id` (UUID NULL FK), `user_id` (UUID NULL FK), `event_type` (TEXT), `severity` (TEXT: `INFO`, `WARN`, `CRITICAL`), `sanitized_details` (JSONB NOT NULL DEFAULT '{}'::jsonb), `ip_address` (TEXT NULL), `created_at` (TIMESTAMPTZ NOT NULL DEFAULT now()) |

#### 2.6.2. Storage Buckets

| Bucket | Trách nhiệm | Chính sách |
| :--- | :--- | :--- |
| **`exam-raw-files`** | Bucket fallback cho file gốc tải lên khi thiếu `exam-sources`. | RLS theo quyền sở hữu session. Kiểm MIME và giới hạn thực tế của bucket khi triển khai PDF. |
| **`exam-export-bundles`** | Gói PDF/ZIP thành phẩm sẵn sàng tải về. | RLS: chỉ user sở hữu session mới truy cập. **Retention policy:** tự động xóa sau **90 ngày kể từ ngày tạo file (`created_at`)** (cấu hình lifecycle rule). |

#### 2.6.3. Bảo mật — Row Level Security (RLS)

> [!CAUTION]
> Hệ thống đa người dùng (multi-user) — bắt buộc bật RLS trên **mọi bảng** để đảm bảo giảng viên A không thể đọc/ghi dữ liệu của giảng viên B, kể cả khi Frontend gọi Supabase trực tiếp.

Chính sách RLS áp dụng:

```sql
-- Ví dụ RLS cho bảng exam_sessions
ALTER TABLE exam_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can only access their own sessions"
  ON exam_sessions
  FOR ALL
  USING (user_id = auth.uid());

-- Các bảng con (source_questions, version_questions, ...) RLS theo session_id → user_id
-- thông qua JOIN hoặc security definer functions.
```

#### 2.6.4. Sơ đồ quan hệ dữ liệu (ER Diagram)

```mermaid
erDiagram
    users ||--o{ exam_sessions : "owns"
    exam_sessions ||--o{ source_questions : "contains"
    exam_sessions ||--|| generation_configs : "has config"
    exam_sessions ||--o{ exam_versions : "produces"
    exam_sessions ||--o{ security_events : "records"

    source_questions ||--|| question_blueprints : "has blueprint"
    source_questions ||--o{ version_questions : "is source of (1-to-1 mapping)"

    exam_versions ||--o{ version_questions : "contains"
    exam_versions ||--o{ answer_keys : "has keys"

    version_questions ||--o{ review_logs : "has audit trail"

    users {
        uuid id PK
        text email
        text full_name
        text avatar_url
    }
    exam_sessions {
        uuid id PK
        uuid user_id FK
        text title
        text subject
        enum status
        int gemini_call_count
        int retry_count
        int gemini_review_calls
        timestamptz approved_at
    }
    source_questions {
        uuid id PK
        uuid session_id FK
        int question_no
        text stem_latex
        jsonb options
        char correct_option
        text solution_md
        bool has_missing_answer
        bool has_unparsed_omml
        bool has_security_warning
    }
    question_blueprints {
        uuid id PK
        uuid source_question_id FK
        jsonb parameters
        jsonb invariants
        jsonb variation_modes
        text readable_summary
        timestamptz confirmed_at
    }
    generation_configs {
        uuid id PK
        uuid session_id FK
        int n_versions
        jsonb active_variation_modes
        jsonb ordering_preferences
    }
    exam_versions {
        uuid id PK
        uuid session_id FK
        varchar version_label
        text shuffle_seed
        jsonb permutations
        bool is_finalized
    }
    version_questions {
        uuid id PK
        uuid version_id FK
        uuid source_question_id FK
        int question_no
        int original_no
        int canonical_question_no
        jsonb canonical_options
        char canonical_correct_key
        text canonical_solution_md
        text stem_latex
        jsonb options
        char correct_option
        text solution_md
        enum status
        bool is_current
        uuid regenerated_from_id FK
        bool is_reverted
        bool has_warning
        jsonb validation_report
        int retry_count
        timestamptz updated_at
    }
    answer_keys {
        uuid id PK
        uuid version_id FK
        int display_no
        char display_correct_key
        int canonical_question_no
    }
    review_logs {
        uuid id PK
        uuid version_question_id FK
        uuid user_id FK
        enum action_type
        text reason
        int latency_ms
    }
    security_events {
        uuid id PK
        uuid session_id FK
        uuid user_id FK
        text event_type
        text severity
        jsonb details
        text ip_address
    }
```

---

### 2.7. Infrastructure & Deployment (Docker)

| File cấu hình | Trách nhiệm |
| :--- | :--- |
| **`frontend/Dockerfile`** | Multi-stage build: Stage 1 — Node.js build ứng dụng React Vite; Stage 2 — Nginx siêu nhẹ phục vụ static files + cấu hình **reverse proxy** `/api/*` → Backend container (tránh CORS phức tạp). |
| **`backend/Dockerfile`** | Môi trường Python 3.11+ (async-ready), cài đặt `sympy`, `numpy`, `python-docx`, `google-genai`, và binary **Typst** (~50 MB). **Không** cài TeX Live (quá nặng). |
| **`docker-compose.yml`** | Khởi chạy đồng bộ `frontend` và `backend`, thiết lập bridge network nội bộ, ánh xạ port, nạp `.env` (Gemini API Key, Supabase URL, Supabase Service Role Key, Supabase Anon Key). Bao gồm **health check** cho Backend (`/health` endpoint). |
| **`.env.example`** | Template biến môi trường: `GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, `CORS_ORIGINS`, `MAX_UPLOAD_SIZE_MB`. **KHÔNG** commit file `.env` thật (nằm trong `.gitignore`). |

---

## 3. Cấu trúc thư mục dự án (Directory Structure)

```text
isomorphic-exam-synthesizer/
├── docker-compose.yml                     # Docker Compose điều phối FE & BE
├── .env.example                           # Mẫu biến môi trường
├── .gitignore                             # Cấu hình bỏ qua file nhạy cảm/tạm
├── .gitattributes                         # Tự động chuẩn hóa line endings (LF/CRLF)
├── CONTRIBUTING.md                        # Hướng dẫn đóng góp & quy ước git
├── LICENSE
├── README.md
│
├── .github/                               # CI/CD & GITHUB TEMPLATES
│   ├── workflows/
│   │   └── ci.yml                         # Pipeline kiểm tra tự động (Lint, Typecheck, Build)
│   ├── ISSUE_TEMPLATE/
│   │   ├── task.md                        # Mẫu tạo task trong sprint
│   │   └── bug_report.md                  # Mẫu báo cáo lỗi
│   └── pull_request_template.md           # Mẫu mô tả Pull Request
│
├── docs/                                  # TÀI LIỆU HỆ THỐNG
│   ├── architecture.md                    # Tài liệu phân rã kiến trúc chi tiết
│   ├── description.md                     # Đặc tả yêu cầu & phạm vi MVP
│   └── planning.md                        # Kế hoạch triển khai & task breakdown
│
├── frontend/                              # REACT + VITE + JAVASCRIPT
│   ├── Dockerfile
│   ├── nginx.conf                         # Reverse proxy /api → backend
│   ├── package.json
│   ├── vite.config.js
│   ├── src/
│   │   ├── components/                    # UI chung: Layout, KaTeX Renderer, ProgressBar
│   │   ├── features/                      # Modules chức năng theo từng Stage
│   │   ├── hooks/                         # Custom hooks (useSSE, useAuth, ...)
│   │   ├── services/                      # API client + Supabase client
│   │   └── models/                        # JavaScript data contracts / helpers
│
└── backend/                               # PYTHON / FASTAPI
    ├── Dockerfile
    ├── requirements.txt
    ├── app/
    │   ├── main.py                        # Entry point FastAPI + CORS + lifespan
    │   ├── api/                           # Các router endpoints
    │   ├── core/                          # Cấu hình, bảo mật, kết nối DB
    │   ├── models/                        # Pydantic schemas & DB models
    │   └── services/                      # Parser, AI Gemini, Validator, Exporter
```

---

## 4. Luồng dữ liệu end-to-end (Data Flow Summary)

Với PDF, backend gửi toàn bộ tệp tới Google sau khi kiểm cấu trúc và nhận bản chép JSON. Nếu toàn bộ đề hợp lệ, backend thay câu nguồn và ghi biên nhận nguyên tử. Trình duyệt đọc preview theo revision. Khi mất phản hồi, giáo viên có thể đối soát để xác định commit hoặc đóng lượt cũ. Blueprint bắt đầu sau xác nhận đề nguồn.

```mermaid
sequenceDiagram
    participant I as Instructor (Browser)
    participant FE as Frontend (React)
    participant BE as Backend (FastAPI)
    participant AI as Gemini API
    participant V as Validator (SymPy)
    participant DB as Supabase DB
    participant S as Supabase Storage

    Note over I, S: ── Stage 1: Source Exam Preparation ──

    I ->> FE: Upload file (.docx/.tex/.md)
    FE ->> BE: POST /api/sessions/{session_id}/ingest-file
    BE ->> BE: Validate in-memory (BE-02)
    alt Validation failed (missing answer, OMML error)
        BE -->> FE: HTTP 422 Unprocessable Entity (DB untouched)
        FE -->> I: Show Content Incomplete popup (Re-upload required)
    else Ingestion Valid
        BE ->> DB: Transaction: Delete old draft -> Insert source_questions
        BE -->> FE: Return parsed source questions & answers (No blueprint yet)
        FE -->> I: Render read-only source preview (KaTeX)
    end

    I ->> FE: Click "Confirm Source & Proceed" (No security checkbox required)
    FE ->> BE: POST /api/sessions/{session_id}/confirm-source (BE-03)
    BE ->> DB: Lock source & persist confirmed source revision snapshot
    BE ->> AI: Trigger Canonical Blueprint Production (AI-02 - Black box)
    AI -->> BE: Structured canonical blueprint JSON
    BE ->> DB: Save question_blueprints & set status -> blueprinted (Canonical Ready)

    Note over I, S: ── Stage 2: Isomorphic Generation ──

    I ->> FE: Set N (1..4) and shuffle preferences (two independent toggles, default OFF/OFF)
    FE ->> BE: POST /api/sessions/{session_id}/config (BE-04)
    BE ->> BE: Validate config server-side (Derive variation modes from canonical blueprint)
    BE ->> DB: Save generation_configs (status -> configured)
    I ->> FE: Click "Generate"
    FE ->> BE: POST /api/sessions/{session_id}/generate (BE-05)
    BE ->> BE: Start background worker (BE-06, status -> generating)
    FE ->> BE: POST /api/sessions/{session_id}/events/ticket (BE-06)
    BE -->> FE: { ticket, expires_at } (TTL 60s)
    FE ->> BE: Connect SSE (GET /api/sessions/{session_id}/events?ticket={ticket})

    loop For each question × N versions
        BE ->> AI: Generate variant (AI-03) + Solution (AI-04)
        AI -->> BE: Structured JSON (AI-05 enforced)
        BE ->> V: Validate (VAL-01..04)
        V -->> BE: validation_report

        alt Validation failed & attempt < 4
            BE ->> AI: Retry with error context (1 initial + up to 3 retries)
        else 4 attempts exhausted
            BE ->> DB: Fallback to confirmed source revision (status=pending_review, has_warning=true, code=GENERATION_RETRIES_EXHAUSTED)
            Note over BE: Fallback requires teacher review; never auto-approve
        end

        BE -->> FE: SSE event (progress / question_done / warning)
    end

    alt Quota reached or unrecoverable error
        BE ->> DB: Save finished questions, status -> partial_generated
        BE -->> FE: SSE event (partial_generated warning)
    else All M × N questions finished
        BE ->> DB: Save exam_versions + version_questions, status -> generated
        BE -->> FE: SSE event (generation complete)
    end

    Note over I, S: ── Stage 3: Review & Final Export ──

    FE -->> I: Side-by-side review (1-to-1 mapping + badges)

    loop For each question
        alt Accept
            I ->> FE: Click Accept
            FE ->> BE: POST /api/sessions/{session_id}/questions/{version_question_id}/accept
            BE ->> DB: review_logs (ACCEPT) + update status -> approved
        else Reject → Regenerate
            I ->> FE: Click Reject
            FE ->> BE: POST /api/sessions/{session_id}/questions/{version_question_id}/reject (BE-07)
            BE ->> DB: Lock row: status = 'regenerating', updated_at = now()
            BE ->> AI: Regenerate single question
            BE ->> V: Re-validate
            BE ->> DB: review_logs (REJECT) + insert new version_question (is_current=true)
            BE -->> FE: Updated question for re-review
        else Revert
            I ->> FE: Click Revert to Source
            FE ->> BE: POST /api/sessions/{session_id}/questions/{version_question_id}/revert (BE-08)
            BE ->> DB: Copy confirmed source revision -> version_question (is_reverted=true, status=pending_review)
            BE ->> DB: review_logs (REVERT)
            BE -->> FE: Updated fallback question for mandatory re-review (Accept or Regenerate required)
        end
    end

    Note over BE: All M × N items approved -> status = reviewed

    FE -->> I: Display shuffle toggles (re-configurable before final shuffle, 4 combinations)
    I ->> FE: Select final shuffle preferences (none / questions / options / both)
    I ->> FE: Click "Shuffle"
    FE ->> BE: POST /api/sessions/{session_id}/finalize/shuffle (BE-09)
    BE ->> BE: Deterministic shuffle questions & options according to saved preferences
    BE ->> DB: Save permutations + sync answer_keys and solution mappings

    FE -->> I: Final Approval preview (FE-09)
    I ->> FE: Click "Approve Final Package"
    FE ->> BE: POST /api/sessions/{session_id}/finalize/approve
    BE ->> DB: Update session status -> approved (locked)

    I ->> FE: Click "Download" (FE-10)
    FE ->> BE: POST /api/sessions/{session_id}/export
    BE ->> BE: Build LaTeX/MD (EXP-01) -> Compile Typst PDF (EXP-02) -> ZIP (EXP-03)
    BE ->> S: Upload ZIP to exam-export-bundles
    BE ->> DB: Update session status -> exported
    FE ->> BE: GET /api/sessions/{session_id}/export/download
    BE -->> FE: Signed Download URL (valid 1h)
    FE -->> I: Download .zip package
```
