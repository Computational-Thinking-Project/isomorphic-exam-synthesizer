# DB0 forward repair cho candidate `dev@2190c0e`, ngày 01/12/2026

Owner: Đạt (OPS), phối hợp với Hùng.
Làm theo [yêu cầu của Duy trên #73](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73) ngày 01/12, gồm:
- sửa phần còn thiếu của 026 và 029d;
- xử lý 030/031 để runtime chạy được;
- sửa các sai lệch RPC/ACL có ảnh hưởng tới hệ thống;
- test cô lập trước, rồi gửi manifest và kết quả để Duy GO.

> **Trạng thái: đã áp, lưu làm hồ sơ lịch sử.** Duy áp file này lên `luorfxpmvczsuvulkfcx` ngày 01/12/2026 khoảng 21:41 ICT, từ #125 @ `379105bc`, sha256 khớp. Receipt và hậu kiểm hosted: [receipt của Duy](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#issuecomment-7315841892). So catalog với baseline 03:39:51Z (13 nhóm, ngoài phạm vi: 0): [so sánh của Đạt](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/73#issuecomment-7316210582).
>
> **Không chạy lại.** Đây là repair riêng cho candidate `2190c0e` trước cutover EXT-04. Phần B cấp lại EXECUTE của Approve cũ và DELETE trên `exam_sessions`, đúng hai quyền migration 031 cố ý thu hồi. Chạy lại sau cutover 031 sẽ mở lại đường ghi MVP và phá cutover. Việc #114 đã merge vào dev không cho phép cutover hosted hay thay candidate tích hợp đã thống nhất.

## 1. Đầu vào

| Mục | Giá trị |
|---|---|
| Target | `luorfxpmvczsuvulkfcx`, PG 17.11, không có migration ledger |
| Catalog target | `scripts/sql/db0_ext_catalog.sql` @ `5980d86`, chạy `--read-only` lúc `2026-12-01T03:39:51Z`. Có đọc thêm `pg_attribute.attacl` để lấy quyền theo cột |
| Trạng thái target | Chuỗi #112 thiếu 026 và 029d, cộng thêm 030/031 của #114 (chi tiết ở #73) |
| Candidate | `2190c0e9ec83b2b7d40b5156d8eaf8d85f90e683` (`dev` sau khi merge #112 và #111) |
| File repair | `scripts/sql/db0_forward_repair_20261201.sql`, sha256 `a8e9c42c8bd578785a0a9b531203845a8818d6a2c188de7c07ced0ec08f7560f` |

Ở `2190c0e`, `backend/migrations/` và `backend/scripts/schema.sql` trùng từng byte với #112 `a170111`.

Repair được sinh bằng script từ catalog của một PG17 tạm. PG17 này được dựng từ `schema.sql` cộng chuỗi migration, lấy bằng `git cat-file blob`. Thân hàm lấy đúng từ `pg_get_functiondef`, ACL lấy đúng từ bản tham chiếu.

Checksum nguồn: sha256 của git blob, 16 ký tự đầu, tại `2190c0e`.

| Nguồn | Checksum |
|---|---|
| `schema.sql` | `4f66ecfc9666cacd` |
| 025 | `4c8b42627cafc3dd` |
| 026 | `7d2fef07f8575a92` |
| 028 | `734a8fba08eecb31` |
| 029d | `e700178edd15359a` |

### Candidate đổi từ `34604c5` sang `2190c0e`

Bản nháp đầu nhắm vào `34604c5` và cần thêm v2, vì `SavedGenerationConfig` của dev lúc đó đặt `extra="forbid"` và chỉ nhận mapping `1.0`/`1.1`. Hệ quả là RPC config của 028 trả mapping `1.2` thì API trả 500.

Hôm nay #112 đã được merge vào dev. Dev `2190c0e` nhận cả mapping `1.2` lẫn `generation_mode`, nên repair chỉ cần đưa DB về đúng chuỗi migration của dev. Theo quy tắc của Duy, candidate được cập nhật sang SHA sau merge. Bản v2 bị bỏ.

## 2. Nội dung repair (một transaction, idempotent)

### Phần A: các hàm thiếu 026/029d, thân và ACL lấy từ `2190c0e`

| Hàm | Lý do |
|---|---|
| `_generation_question_policy(jsonb)` | Mới. Thiếu helper này thì `POST /config` hỏng |
| `_generation_committed(uuid,uuid)` | Đang ở bản đã bỏ 026 |
| `persist_generation_result(...16 tham số)` | Đang ở bản đã bỏ 026 |
| `persist_generation_clone(uuid,uuid,jsonb)` | Đang ở bản đã bỏ 026 |
| `reuse_session_source(uuid,text,uuid,text,text,uuid)` | Đang ở bản sau 029c, chưa có 029d |

### Phần B: hoàn tác phần 031 thu quyền của writer MVP

- `GRANT EXECUTE ON finalize_approve_session(uuid,uuid,timestamptz) TO authenticated, service_role`
- `GRANT DELETE ON exam_sessions TO authenticated`

Dev `2190c0e` vẫn gọi Approve cũ và `DELETE /api/sessions/{id}`. Cả hai sẽ hỏng nếu giữ 031.

### Phần C: sửa ACL lệch mà runtime cần

- `GRANT SELECT ON exam_sessions TO service_role` (migration 025)
- `GRANT EXECUTE ON is_valid_variation_modes(jsonb) TO service_role`

### Hậu kiểm

Transaction kiểm các điều kiện sau. Nếu một điều kiện không đạt, toàn bộ transaction rollback.
- Helper tồn tại.
- `save_generation_config` có đúng 1 overload.
- Có quyền Approve.
- Có đủ quyền trên `exam_sessions`.

Cuối file chạy `NOTIFY pgrst, 'reload schema'`, đặt `lock_timeout` là 5s.

### Giữ nguyên, không ghi đè

- `confirm_exam_source` và `handle_new_user`: khác mọi head trong repo, chưa rõ nguồn, nhưng Stage 1 confirm và tạo user vẫn chạy được.
- `rls_auto_enable()`.
- 18 hàm chỉ có ở EXT-04 và các bảng đi kèm (dev không dùng).
- Policy của `generation_configs` và `security_events` khác repo, nhưng flow chạy đúng với chúng.
- Không đọc, xóa hay sửa dữ liệu.

### Ảnh hưởng tới nhánh EXT dùng DB nhóm

Sau repair, cutover 031 của #114 bị hoàn tác: Approve cũ và quyền DELETE hoạt động lại. Ai đang test #114 trên DB nhóm cần biết điểm này. Khi #114 được merge vào candidate, 030/031 sẽ đi theo đường migration bình thường.

## 3. Rehearsal và test cô lập

### Môi trường

Một stack Supabase local riêng, dựng bằng `supabase start`: Postgres 17.11, GoTrue, PostgREST, Storage, Kong. Stack này không có đường mạng nào ra DB nhóm.

DB nhóm được dựng lại từ:
- dump chỉ gồm schema `public`;
- ACL của hàm, bảng và cột, đọc từ catalog;
- 5 policy của `storage.objects`;
- bucket `exam-export-bundles` (private, ZIP, 50 MiB);
- trigger `on_auth_user_created`.

Trước khi áp repair, so bằng query của Hùng: hàm, quyền bảng và policy khớp target, **0 chỗ lệch**.

### Runtime

- Docker build từ Git archive sạch `2190c0e`, cổng 8020/3020, trỏ vào stack local.
- `PRIVATE_EXPORT_ENABLED=true`. `PRIVATE_EXPORT_RPC_TIMEOUT_SECONDS=30` và `PRIVATE_EXPORT_STORAGE_TIMEOUT_SECONDS=120` là giá trị chọn riêng cho test.
- Gọi Gemini thật.
- Hai tài khoản test A/B chỉ tồn tại trên stack local.

### Kết quả

| Bước | Trước repair | Sau repair |
|---|---|---|
| Áp repair lần 1 / lần 2 / lần 3 (file commit) | — | PASS / PASS / PASS (idempotent) |
| Catalog sau khi áp, so với `2190c0e` | — | Mọi hàm của dev khớp, trừ 2 hàm custom được giữ nguyên |
| Tạo session, ingest-text 2 câu, confirm, blueprint | PASS | PASS |
| `POST /config` (n=2) | **500**. Postgres báo `function public._generation_question_policy(jsonb) does not exist` | **200**, `mapping_version` 1.2, `generation_mode` `ai_generation` |
| Generate (2 câu × 2 mã) | chưa chạy tới | `generated`, 9 lần gọi Gemini, 0 retry |
| Review accept 4/4 | chưa chạy tới | 200 ×4, `can_finalize=true` |
| Shuffle → **Approve** | chưa chạy tới | 200, `approved` |
| Export ZIP | chưa chạy tới | `ready`, sha256 `208435f5…8999f`, 343593 byte |
| Kiểm object ZIP đã export | — | Tải object về, sha256 khớp. 9 entry, gồm `exam_101.pdf` và `exam_102.pdf` |
| B đọc session, export, review, preview, download-url và DELETE của A | — | 404 ở tất cả |
| Anonymous đọc session | — | 401 |
| A xóa session nháp | — | 204, đọc lại được 404. Session đã export của A vẫn còn |
| Log backend | — | 0 response 500 |

### Chưa kiểm được ở môi trường này

- `POST /export/download-url` trả 503, vì code yêu cầu signed URL dùng `https` mà stack local chỉ có `http`. Hosted dùng https, nhưng phải kiểm lại bước này sau khi áp.
- Chưa test SSE/F5/resume, retry/fallback, Clone, Reuse/Shuffle-only và recovery job treo. Các ca này thuộc G0/G1 của Quỳnh.

## 4. Các bước khi Duy GO (đã thực hiện 01/12)

Mục này giữ nguyên quy trình đã dùng khi áp; không dùng lại cho lần chạy mới.

1. Chạy lại `db0_ext_catalog.sql` ở chế độ read-only. Nếu kết quả khác lần đọc lúc `2026-12-01T03:39:51Z` thì dừng lại và đối chiếu.
2. Áp đúng file có sha256 ghi ở mục 1, trong một transaction, bằng `supabase db query --remote -f` (không thêm `--read-only`). Không replay chain, không reset.
3. Hậu kiểm:
   - chạy lại catalog và so với kết quả rehearsal;
   - smoke runtime `2190c0e` trỏ vào DB nhóm;
   - chạy một lượt Stage 1 → Export và `download-url` bằng tài khoản test.
4. Gửi receipt lên #73, gồm thời điểm áp, sha256, catalog trước và sau, kết quả hậu kiểm.

Rollback: không có backup, Duy đã chấp nhận điều này. Nếu hậu kiểm hỏng, phải hoàn tác đủ ba loại thay đổi, không chỉ thân hàm:

- **Định nghĩa hàm.** Khôi phục 5 hàm bị thay (thân, `SECURITY DEFINER`, `proconfig`) từ output `02_functions` của query Hùng lúc 03:39:51Z.
- **Object mới tạo.** `DROP FUNCTION public._generation_question_policy(jsonb)`, vì hàm này không có trước repair.
- **ACL hàm và bảng.** Thu lại các quyền phần A/B/C đã cấp: EXECUTE của `finalize_approve_session(uuid,uuid,timestamptz)` và `is_valid_variation_modes(jsonb)`, DELETE của `authenticated` và SELECT của `service_role` trên `exam_sessions`; ACL của các hàm thay thế phải về đúng giá trị trong catalog trước khi áp.

Sau rollback, chạy lại catalog read-only và so với baseline 03:39:51Z; mọi nhóm phải khớp.
