# M2 — Cấu hình một khóa OpenAI cho backend

Ngày 12/12/2026. Đã lập kế hoạch trên `dev@56611306`. Chưa triển khai.

## Mục tiêu và phạm vi

Backend đọc một biến tùy chọn `OPENAI_API_KEY` từ môi trường hoặc `.env` ở gốc repo. Khi thiếu khóa, ứng dụng vẫn khởi động như hiện tại. Khóa này độc lập với danh sách khóa Gemini. Chưa chọn model, thêm SDK, gọi OpenAI hay thay luồng sinh đề.

Nếu chỉ cần lưu khóa trên máy, chỉ thực hiện bước local bên dưới. Không cần nhánh hoặc commit cho thao tác đó. Để ứng dụng đọc được khóa qua `Settings`, thực hiện cả phần Git.

## Nhánh và commit dự kiến

Tách `chore/openai-api-key-config` từ `dev`, PR về `dev`. Chưa có mã task được giao nên tên nhánh dùng mô tả. Nếu có mã, đặt mã sau `chore/` trước khi tạo nhánh.

| Thứ tự | Commit | File và việc cần làm |
| --- | --- | --- |
| 1 | `docs(backend): plan optional OpenAI key configuration` | `docs/tasks/OPENAI_API_KEY.md` lưu phạm vi, thứ tự và tiêu chí kiểm cho Draft PR. |
| 2 | `chore(config): load optional OpenAI API key in backend settings` | Thêm dòng trống `OPENAI_API_KEY=` vào [.env.example](../../.env.example). Khai báo `OPENAI_API_KEY: SecretStr = SecretStr("")` trong [config.py](../../backend/app/core/config.py). Ghi cách cấu hình backend trong [setup-docker.md](../setup-docker.md). |
| 3 | `test(config): verify OpenAI key loading and isolation` | Thêm `backend/tests/ai/test_openai_settings.py`, dùng dữ liệu giả và cách ly môi trường theo [test_key_pool.py](../../backend/tests/ai/test_key_pool.py). |

## Thực hiện và kiểm tra

- [ ] Tạo nhánh và lưu commit 1 khi bắt đầu triển khai. Đối chiếu lại base và trạng thái Git.
- [ ] Thực hiện commit 2. [Compose](../../docker-compose.yml) đã cấp `.env` cho backend qua `env_file`. Không cần sửa Compose, frontend, dependency hay cơ sở dữ liệu.
- [ ] Thực hiện commit 3. Dùng file tạm và biến môi trường giả để kiểm tra thiếu khóa, giá trị rỗng, đọc từ file, ưu tiên biến môi trường, che giá trị trong `repr` và không đưa khóa vào `get_gemini_api_keys()`. Không gọi mạng.
- [ ] Chạy từ gốc repo với môi trường Python của dự án.

```powershell
python -m pytest backend/tests/ai/test_openai_settings.py backend/tests/ai/test_key_pool.py -q
ruff check backend/app/core/config.py backend/tests/ai/test_openai_settings.py
mypy backend/app --ignore-missing-imports
git diff --cached --check
git diff --cached --name-only
```

- [ ] Trước từng commit, kiểm tra danh sách staged đúng phạm vi. Chỉ file mẫu được chứa dòng khai báo trống. Không đưa khóa thật vào Git, log, ảnh hoặc PR.

## Cấu hình local ngoài Git

- [ ] Chủ khóa nhập trực tiếp giá trị sau dấu bằng của `OPENAI_API_KEY=` trong `.env` ở gốc repo. Nếu biến đã tồn tại, cập nhật dòng đó. Giữ nguyên cấu hình khác. Không dùng tiền tố `VITE_`.
- [ ] Sau khi có code, chạy lại lệnh up theo [hướng dẫn Docker](../setup-docker.md) để container nhận môi trường mới. Nếu chạy Python trực tiếp, khởi động lại backend. Kiểm tra health và chỉ trả về đúng/sai cho việc đã nạp giá trị không rỗng. Kết quả này chưa xác minh khóa có quyền truy cập OpenAI.
