# Isomorphic Exam Synthesizer 📐

> **Hệ thống sinh đề thi trắc nghiệm Toán học THPT đẳng cấu (Isomorphic Math Exam Synthesis)**  
> Ứng dụng mô hình AI (Gemini Structured Outputs), bộ thẩm định toán học 4 tầng (Syntax, Logic, SymPy CAS, Rule Fallback), xáo trộn ngẫu nhiên xác định (Deterministic Shuffling) và xuất bản đa định dạng (Typst PDF, LaTeX, Markdown ZIP).

---

## Quick start (Docker)

**Policy đang đề xuất trong [PR #56](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/56), chưa có xác nhận nhóm thông qua.**

**Nội dung đề xuất cho development/test:** Mỗi thành viên phải tự cài Docker trên **máy cá nhân** (Docker Desktop với Linux containers trên Windows/macOS; Docker Engine + Compose trên Linux), có bản checkout Git và tự chạy các container của mình. Không sử dụng máy của Đạt hoặc máy của bất kỳ thành viên nào làm Docker host chung thay cho thiết lập local. `localhost:3000`/`localhost:8000` chỉ trỏ đến máy đang chạy; mỗi người chịu trách nhiệm `.env`, log và kết quả kiểm thử của checkout riêng.

Quy định này áp dụng cho chạy ứng dụng và kiểm thử phát triển; bản preview UI tĩnh không cần Docker. Một deployment HTTPS/private beta truy cập chung ([Issue #53](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/issues/53) / [PR #51](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/51)) là công việc OPS **riêng**, chỉ thực hiện khi có phương án host, người vận hành, quyền truy cập và nghiệm thu được phê duyệt; không mặc định dùng máy Đạt và không thay thế nghĩa vụ tự chạy local.

**UI walkthrough:** prototype v2 được owner giữ và phát triển local, không còn được phân phối cùng checkout sản phẩm. Frontend sử dụng source và runtime assets đã tích hợp riêng; xem [kế hoạch tích hợp](docs/tasks/UI_WALKTHROUGH_V2_INTEGRATION.md). Khi cần bản trình bày, dùng snapshot PREVIEW do owner cung cấp, tách khỏi ứng dụng có Auth/API.

Hướng dẫn tham gia: [CONTRIBUTING](CONTRIBUTING.md), [quy trình giao việc/review](docs/review/WORKFLOW.md) và [5 mẫu dùng chung](docs/review/TEMPLATES.md). Agent bắt đầu từ [AGENTS.md](AGENTS.md). Bộ workflow v0.1 đang chờ review/pilot; lịch tuần và trạng thái được ghi trong WORKFLOW.

Thông tin và runbook production đã được ghi tại [Production deployment architecture](docs/deployment/production.md). Đây là snapshot bằng chứng ngày 2026-12-10; xác minh lại trạng thái live trước mọi lần triển khai.

Install Git and Docker (Docker Desktop + WSL 2/Linux containers on Windows;
Docker Desktop on macOS; Docker Engine with Compose on Linux). Reopen your
terminal after installation. No host Python or Node installation is needed.

Clone the repository to **your own computer** (default branch: `dev`):

~~~powershell
git clone https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer.git
cd isomorphic-exam-synthesizer
~~~

Then from the repository root, on Windows:

~~~powershell
.\scripts\dev.ps1 setup
.\scripts\dev.ps1 doctor
.\scripts\dev.ps1 up
~~~

Default URLs: frontend http://localhost:3000, API docs http://localhost:8000/docs.
For different host ports, see [multiple checkouts and ports](docs/setup-docker.md#multiple-checkouts-and-occupied-ports).
The up command waits for health checks and starts watching source changes.
Ctrl+C stops watching; use the down command to stop the containers.

~~~powershell
.\scripts\dev.ps1 test
.\scripts\dev.ps1 logs
.\scripts\dev.ps1 down
~~~

Setup preserves an existing .env. Empty cloud keys support local health checks
and tests that use mocks; they do not verify real login, persistence or generation.
Google login and the profile API require Supabase configuration; see the
[frontend Auth setup and verification](frontend/README.md). Real Gemini requires
backend credentials and the relevant integration checks. Never commit real secrets.

For macOS/Linux use PowerShell 7: pwsh ./scripts/dev.ps1 setup (and the same actions).
For static Nginx build verification, stop dev and use docker compose up --build --detach --wait.

See [team setup, credentials, dependency updates and troubleshooting](docs/setup-docker.md).

---

## 📁 Cấu trúc Thư mục Dự án

```text
isomorphic-exam-synthesizer/
├── frontend/                  # React + Vite + JavaScript / JSX (Single Page Application)
│   ├── src/
│   │   ├── components/        # KaTeX MathRenderer, WarningBadges, UI dùng chung
│   │   ├── features/          # Auth, Dashboard, Stage 1 (Ingest), Stage 2, Stage 3
│   │   ├── hooks/             # Custom hooks (useAuth, useSSE, ...)
│   │   ├── services/          # API client (api.js), Supabase client, mocks
│   │   └── models/            # JavaScript data contracts / helpers / JSON fixtures
│   ├── Dockerfile             # Multi-stage build + Nginx static serving
│   ├── nginx.conf             # Reverse proxy /api/* -> backend container
│   ├── package.json           # Frontend dependencies & scripts
│   └── vite.config.js         # Cấu hình Vite & alias path
├── backend/                   # Python 3.11 / FastAPI async engine
│   ├── app/
│   │   ├── api/               # API endpoints & dependencies (Auth, JWT, Ownership)
│   │   ├── core/              # Config, rate limit, CORS, error handlers
│   │   ├── models/            # Pydantic schemas khớp contracts & DB models
│   │   └── services/          # Parsers, AI Gemini, 4-tier Validator, Exporter
│   ├── scripts/               # Scripts kiểm thử độc lập (smoke tests API, AI, CAS)
│   ├── Dockerfile             # Python 3.11-slim + Typst binary
│   └── requirements.txt       # Backend dependencies
├── agents/                    # Thư mục cấu hình workspace theo thành viên nhóm
├── docs/                      # Tài liệu kiến trúc, đặc tả, kế hoạch & change log
├── .github/workflows/ci.yml   # CI Pipeline: Linting, Backend TypeCheck, SymPy smoke test
└── docker-compose.yml         # Container orchestration (Frontend + Backend)
```

---

## 🛠 Tech Stack
- **Frontend:** React 18, Vite, JavaScript (JSX), TailwindCSS, KaTeX, Zustand.
- **Backend:** FastAPI, Python 3.11, Pydantic v2, SymPy (CAS), Typst (PDF).
- **AI Service:** Google Gemini API (Structured Outputs).
- **Database & Auth:** Supabase (PostgreSQL với Row-Level Security, Google OAuth).
- **CI/CD & DevOps:** Docker, Docker Compose, GitHub Actions.

---

## 👥 Đóng góp Dự án
Xem chi tiết tại [CONTRIBUTING.md](CONTRIBUTING.md).
