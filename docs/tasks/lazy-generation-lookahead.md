# M2 · Lazy generation với lookahead 3

Đề xuất ngày 02/12/2026, vai trò author. Base `dev` tại `62231fe8cb3a5cb2cddd2218cd029ab983ae440b`. [Workflow v0.1 proposed](../review/WORKFLOW.md) tại `7b7387f4`. Đầu vào là đặc tả feature do người phụ trách cung cấp. [Phân công EXT v3.1](../../Ke-hoach-phan-cong-EXT-v3.1-final.md) xác định các contract liên quan. Feature này chưa có mã task hay lịch riêng trong tài liệu đó.

## Trải nghiệm và đơn vị công việc

Với 20 câu và 4 mã đề, khi xác nhận cấu hình, hệ thống ưu tiên các variant của câu 1. Người dùng mở Review ngay khi có một variant hợp lệ của câu 1 đã commit. Tab chưa có variant hiển thị trạng thái riêng. Tối đa 16 slot của các câu 1–4 đủ điều kiện. Sang câu 2 mở thêm câu 5. Dừng ở câu 5 thì hết câu 8 runner nghỉ. Nhảy tới câu 19 chỉ mở 19–20. Chuyển tab mã đề giữ nguyên cửa sổ.

## Bằng chứng trên base

| Đường chạy | Hành vi quan sát từ source | Điểm cần sửa |
|---|---|---|
| Stage 2 → API | `frontend/src/features/stage2-config/Stage2ConfigPage.jsx` lưu cấu hình rồi bắt đầu generation. `backend/app/api/routes/generation_jobs.py` kiểm owner, gọi `runner.claim` và đăng ký `runner.run` vào FastAPI BackgroundTasks cho generate/retry. `backend/app/main.py` nối runner với AI runtime. | Khởi tạo cursor cùng snapshot, giữ response 202 và nhánh shuffle-only hiện tại. |
| Runner → AI | `backend/app/services/generation/jobs.py` chạy clone trước, gọi `AIBatchAdapter.run` cho batch. Trong `ai_batch_adapter.py`, adapter đối chiếu đầy đủ tập target của plan. Trong `service.py`, `GenerationService.generate_exam_drafts` kiểm hash toàn nguồn, lập slot cho mọi source × version, duyệt theo source và có thể gọi `_request_versions` một lần cho nhiều version. Seed dùng thứ tự gốc. | Tách kiểm toàn snapshot khỏi lựa chọn nhóm slot sẽ chạy. Giữ batching cùng source, kiểm uniqueness giữa version, validation, retries và quota theo outbound request. |
| Ghi và phục hồi | `job_repository.py` dùng `persist_generation_result`, writer clone và `load_generation_completed_results`. Callback chỉ emit sau persist. `jobs.py` so số hoàn thành với toàn plan, gọi finish rồi phát done/error. `recovery.py` và migration 017 xử lý job cũ theo token/last activity. | Kết thúc một lượt chạy trong cửa sổ phải giải phóng worker mà không phát done toàn phiên hoặc biến các slot ngoài cửa sổ thành lỗi. |
| SSE → điều hướng | `generation_stream.py` cấp ticket và stream. `generation_snapshot.py` có đường đọc snapshot và cursor phục hồi. `GenerationProgressView.jsx` đã có nút “Bắt đầu duyệt” theo completedCount. `Stage2ConfigPage.jsx` còn xét trạng thái terminal. `Stage3ReviewPage.jsx` có navigator chọn câu, version tab, lưu lựa chọn và một số nhánh tự chọn câu sau. | Điều kiện mở là candidate đã persist của câu đầu. Bỏ tự đổi lựa chọn khi dữ liệu nền về. Dùng navigator sẵn có. |
| Review → Finalize | Migration 029b bọc `_review_current_snapshot_base` để thêm policy. Reader kế thừa chặn generating, partial/failed chỉ đọc. `_review_assert_editable`, `_review_recalculate`, `review_reserve_regeneration` và recovery có giả định cả phiên đã generated. `_review_progress` tính missing, duplicates, approved theo toàn đề. Migration 026 `_generation_committed` join candidate gốc với `is_current`. | Chỉ mở reader/mutation cho slot hợp lệ của phiên lazy. Giữ provenance khi candidate gốc bị thay bởi reject/regen/revert. Rà soát cả receipt trả status và SQL ghi status. |

Contract liên quan: [Review RPC](../api/review-rpc-contract.md), [Finalize](../api/finalize-rpc-contract.md), [Preview](../api/preview-projection-contract.md), [Export](../api/private-export-contract.md), [EXT-01 mode policy](EXT-01/06-mode-policy.md), [EXT-02](EXT-02.md). Khi lập plan, các PR #122, #124, #126 chạm Preview/Bank/approve tests, #115–118 và #113 chạm Export, #125 chuẩn bị sửa hosted DB. Kiểm lại head và migration sequence trước implementation. Không lấy behavior trên các PR mở làm baseline.

## Thiết kế đề xuất

Dùng một cursor bền theo generation snapshot và một runner thức dậy khi có yêu cầu. Chỉ cắt danh sách ở FE vẫn cho phép backend chạy hết đề. Chỉ giữ cursor trong RAM mất giới hạn khi restart hoặc đổi process. Một hàng điều khiển trong PostgreSQL cùng ledger và runner sẵn có đủ cho nhiều tab/process, không cần broker mới.

```mermaid
sequenceDiagram
    participant U as Stage 2 / Review
    participant A as API
    participant D as PostgreSQL
    participant R as Generation runner
    U->>A: Generate
    A->>D: Freeze full plan, initialize focus 1
    A->>R: Wake
    R->>D: Claim eligible source under lock
    R->>R: Generate pending variants under existing limits
    R->>D: Persist variant and validation
    R-->>U: SSE question_done
    U->>A: Read review snapshot, accept ready candidate
    U->>A: Select source 2 with expected revision
    A->>D: Update focus and revision
    A->>R: Wake or coalesce
    R->>D: Re-read focus before next dispatch
    R->>D: Release lease when window drained
```

**HTTP và dữ liệu.** Đề xuất `PUT /sessions/{id}/generation-focus` nhận `{snapshot_id, source_position, expected_revision}`, trả `{snapshot_id, source_position, revision, window_end}`. Server suy ra thứ tự từ confirmed sources, kiểm owner, mode và bounds 1..Q. Cùng focus trả receipt hiện tại. Khác focus với revision cũ trả 409 kèm cursor để tab đồng bộ. Client bỏ yêu cầu điều hướng đã xung đột, chỉ ghi lại khi có thao tác mới. GET snapshot thêm focus, revision, trạng thái từng slot và số expected/materialized/reviewed; dùng cùng dữ liệu cho reload. GET/SSE reconnect không đổi focus. Mount mới phục hồi focus từ DB rồi đánh thức lại cửa sổ cùng vị trí; explicit navigation mới được đổi. Không nhận L, danh sách target, policy hoặc job token từ client.

**Migration cộng thêm.** Đề xuất bảng điều khiển private khóa chính snapshot_id, chứa focus, revision, lease token, hạn lease và source đang xử lý. Không tạo trước Q×N job. Dùng session lock và cùng thứ tự khóa cho đổi focus, nhận việc, persist và kết thúc. Claim nhóm version chưa hoàn thành của đúng một source. RPC worker kiểm snapshot/token, policy và generation result key `(snapshot_id, source_question_id, version_index)`. Migration 015 đã có UNIQUE(session_id, version_index, source_question_id) và một snapshot cho mỗi session. Tái sử dụng hai ràng buộc này cho initial result; một request AI có thể phục vụ nhiều slot. Dùng result/attempt đã lưu để biểu diễn failed và exhausted, chỉ bổ sung dấu pending retry nếu ledger hiện có không phân biệt được. RPC owner chỉ cho đổi focus của session được phép; writer/lease thao tác bằng quyền worker, khóa search_path và thu hồi EXECUTE mặc định. Chọn số migration trống lúc triển khai, không sửa lịch sử.

**Thuật toán dispatch.** Sau mỗi nhóm source, đọc lại focus dưới khóa. Chọn source hiện tại trước, sau đó i+1..min(i+3,Q), bỏ slot đã materialize, đang chạy hoặc lỗi cần explicit retry. Kiểm policy từ snapshot full. Copy slot clone qua writer hiện tại; với shuffle-only giữ đường copy/confirm toàn đề, zero AI. Dùng nguyên global index để tính seed, confirmed hash và cached identities của tất cả version cùng source. Thêm đường xử lý subset vào adapter/service, chỉ kiểm đủ callback trên nhóm đã claim. Không truyền một mảng source cắt ngắn vào hàm đang kiểm hash toàn đề.

Điểm bắt đầu công việc là claim dispatch dưới khóa ngay khi có capacity. Không xếp hàng trước cả cửa sổ vào semaphore. Trước outbound đầu tiên và trước lần retry chưa gửi, đối chiếu focus/pending review và quota tại ranh giới cấp quyền dispatch. Ưu tiên targeted regen của người dùng khi có capacity tiếp theo, giữ limit và reservation của gateway. Nếu đổi focus, cho phép call đã gửi persist kết quả. Với batch nhiều version đã nhận, lưu đầy đủ từng variant; không tự gửi thêm AI cho source đã ra ngoài cửa sổ. Khi hết việc, so revision và release trong cùng transaction để tránh bỏ lỡ wake đúng lúc runner nghỉ. Retry request, hai tab và nhiều process cùng đánh thức chỉ có một lease thắng.

**Lifecycle.** Dùng phiên `generating` cho cả lúc producer chạy và lúc chờ điều hướng. Với snapshot lazy có marker, stale scanner chỉ thu hồi lease thật sự hết hạn, không fail phiên idle sau 12 phút. Deadline theo lượt chạy, không tính thời gian người dùng đọc. Slot chưa sinh → đang xử lý → đã persist hợp lệ / cần retry. Khi đã persist, decision và current candidate thuộc Review. Accept, reject có lý do, targeted regen, retry hoặc revert chỉ ghi vào candidate hiện hành theo receipt/capability EXT-01. Khóa và so candidate ID trước mutation. Retry generation chỉ đánh thức phần lỗi trong cửa sổ. Lỗi một source không xóa kết quả câu khác. Quota hết dừng dispatch và giữ phiên có thể đọc. Phân biệt warning/fallback hợp lệ với lỗi storage hoặc kết quả chưa xác minh.

**Hai phép đếm cần độc lập.** Materialized tính từ receipt initial hợp lệ, kể cả khi candidate gốc đã được thay bằng descendant hợp lệ. Xác thực liên kết version/source/snapshot và bằng chứng mutation từ receipt Review (kể cả revert tạo candidate mới); giữ các kiểm content/key/solution và provenance cho candidate tương ứng. Không bỏ điều kiện is_current khỏi helper dùng chung một cách đại trà. Review readiness tính trên current candidates. Khi đủ Q×N initial receipt, finish dưới session lock và tính lại readiness trong cùng transaction: generated nếu còn decision, reviewed nếu đủ tất cả; chặn write muộn hạ trạng thái. Khi còn thiếu slot, accept/reject/recovery không set generated. Giữ gate bắt buộc của shuffle, preview, approve/Bank và export tại server, kể cả caller gọi API trực tiếp.

**Phục hồi.** Timeout provider áp dụng budget hiện hành; chỉ tạo confirmed-source fallback khi đạt điều kiện hiện tại. Sau lỗi ghi hoặc mất response, đọc lại receipt trước mọi retry. Khi process chết sau gửi AI nhưng trước commit, DB không chứng minh được provider đã xử lý hay chưa. Đánh dấu attempt không rõ kết quả, giải phóng lease bằng fencing, không tự phát lại outbound đó khi refresh. Nếu provider không có idempotency key, explicit retry mới có thể tốn thêm một call; ghi nhận vào quota/benchmark. Token cũ không ghi đè candidate. Sau restart, xác minh generation snapshot, focus, các operation Review và kết quả đã commit trước khi tiếp tục cửa sổ. Không để một lease in-flight biến thành replay toàn đề.

## Các bước triển khai và bằng chứng cần giao

1. **Chốt lifecycle bằng fixture PostgreSQL cô lập.** Dùng migrations tới base, tạo Q=20/N=1 và 4 cùng snapshot mixed policy. Ghi baseline TTFR và provider trace. Thêm migration mới cùng thay đổi `job_contracts.py`, `job_repository.py`, `recovery.py`. Kiểm race hai connection, duplicate wake, idle lâu, stale token và lineage sau regen trước khi nối UI.
2. **Cấp việc theo focus.** Sửa `generation_jobs.py`, `jobs.py`, `ai_batch_adapter.py`, `service.py`, kết nối với `targeted_service.py` tại ranh giới capacity chung. Kiểm mock provider thành công/lỗi/timeout với barrier đổi focus trước dispatch; assert cả source ID, version, seed, calls và quota.
3. **Cho Review hoạt động đồng thời.** Trong migration mới cập nhật reader base, wrapper capability, recover/reserve, assert-editable và recalculate/finish. Rà `backend/app/api/routes/review.py`, `services/review/{repository,service}.py` và projection `generation_snapshot.py`, bổ sung field cần thiết. Chốt snapshot JSON và receipts cho pending/ready/regenerating với owner contract. Bảo toàn check post-shuffle, approval 031, source thiếu solution và warning. Kiểm qua API với PostgreSQL thật trước khi bật FE.
4. **Điều hướng và tiến độ.** Nối focus qua `frontend/src/services/stage2Service.js`. Sửa `Stage2ConfigPage.jsx`, `GenerationProgressView.jsx` và `Stage3ReviewPage.jsx`. Giữ selector source/version theo thao tác người dùng; chống stale theo session, snapshot, revision và candidate ID. Hiển thị riêng “đã sinh X/Q×N biến thể” và “đã duyệt Y/Q×N”. Slot thiếu có placeholder; lỗi/retry và busy theo slot; kiểm nút CTA, dashboard resume, back/forward, jump và hai tab. SSE chỉ báo thay đổi, snapshot xác nhận nội dung. Chỉ refetch khi cần, gộp cập nhật nền.
5. **Tích hợp và rollout.** Cập nhật contract API/RPC và change log theo thiết kế đã được duyệt. Gắn chế độ lazy vào snapshot mới để retry lịch sử giữ đúng contract. Triển khai schema tương thích trước backend, sau đó FE; chỉ bật khi cả ba cùng hỗ trợ. Khi rollback dừng tạo snapshot lazy mới, tiếp tục phục vụ/drain phiên lazy đang tồn tại bằng reader/runner tương thích. Không đưa chúng qua runner full-batch và không xóa ledger. Chạy toàn chuỗi tới file export, lưu kết quả thực đo trên cùng SHA/config cho từng lượt.

## Điều kiện phải chứng minh ở lát cắt đầu tiên

1. **Focus và resume.** Dùng vị trí 1-based trong danh sách confirmed sources cho cửa sổ. Ánh xạ vị trí về source ID và question_no thật trước khi dispatch; job_repository kiểm số câu tăng dần, riêng điều đó chưa chứng minh số liên tục. Thử fixture đánh số không liên tục tại biên adapter, hoặc chứng minh validation upstream loại fixture đó. Snapshot sai bị từ chối kể cả khi focus/revision trùng. Chỉ tab có thao tác điều hướng được ghi focus. Nếu thua 409 do tab khác, đọc lại state và chờ thao tác mới để tránh hai tab giành cursor. Quay lại một slot đã lưu hiển thị ngay, không gọi lại AI cho slot đó.
2. **Wake sau khi commit.** Nếu process chết giữa transaction ghi focus và lúc bắt đầu BackgroundTasks, GET snapshot hoặc SSE không tự khởi chạy việc. Khi mở lại phiên, gửi PUT cùng snapshot/focus đã đọc để đánh thức runner idempotently; no-op ở cursor vẫn phải thử lấy lease. Cùng focus nhưng revision cũ phải đọc lại receipt trước khi wake. Nếu vẫn mở tab mà không có tiến triển, thực hiện cùng handshake có backoff khi snapshot báo còn việc hợp lệ, không có lease sống. Bỏ qua slot failed/unknown cho đến explicit retry. Test mất response 202, crash trước wake, hai tab resume và người dùng rời phiên: không có timer tự trượt cửa sổ.
3. **Lease, quota và kết quả outbound.** Migration 017 có cả list_stale_generation_jobs, fail_stale_generation_job_if_current và fail_stale_generation_job trên đường claim. Bảo vệ lazy idle ở cả query chọn và writer dưới khóa. Worker lazy truyền lease token vào wrapper reserve/save/finish; kiểm lease mới nhất và gọi writer hiện hành trong cùng transaction. Kiểm riêng trường hợp job token còn hợp lệ nhưng lease đã đổi. backend/app/services/ai/gateway.py dùng semaphore rồi gọi context.reserve_request ngay trước transport. Tại hook của initial generation, ghi bền attempt ID, source và tập version trong batch cùng transaction trừ quota, trước send. Gắn kết quả từng slot vào attempt. Với 4 variant mà chỉ 2 đã commit khi worker chết, giữ 2 receipt, đánh dấu 2 slot chưa rõ và chỉ retry chúng theo yêu cầu. Với focus hết hiệu lực trước reserve, nhả capacity và trả deferred cho runner, không trừ quota hay tính retry/fallback. Targeted regen tiếp tục dùng DurableAttemptBudget. Kiểm targeted đang chờ được phục vụ trước lần speculative kế tiếp khi capacity=1.
4. **Luồng Review xuyên các lớp.** ReviewService.check_session_guards trả 409 cho generating. Sửa các caller mutation và guard SQL theo marker lazy, current candidate và owner. ReviewSnapshotResponse/Slot trong backend/app/models/schemas.py phải truyền field mới qua FastAPI. frontend/src/services/stage3Service.js giữ slots nhưng bỏ candidate null khỏi questions: render placeholder theo slots, không tạo candidate giả. frontend/src/features/dashboard/sessionDestination.js đưa generating về Stage 2; tại đó khôi phục cursor đã lưu và cho quay lại Review nếu đã có candidate. Nếu mọi variant câu đầu đều lỗi, Stage 2 phải hiển thị lỗi và explicit retry câu đó ngay cả khi câu sau đã thành công. Test đường browser Dashboard → resume → Review, một accept và một reject khi runner bị chặn ở câu sau.
5. **Revert và trạng thái cuối.** Migration 024, _review_apply_action, có nhánh w4_frozen tạo candidate mới từ source và ghi receipt; nhánh legacy_root khôi phục root. Migration 028 (_generation_claim_010) còn dựng committed_targets bằng join is_current. Dùng chung phép đọc initial receipt cho claim/resume, snapshot và finish, rồi đối chiếu tập slot trên cả ba đường. Chứng minh cách đếm initial receipt độc lập với is_current cho cả hai nhánh và kiểm current candidate bằng bằng chứng tương ứng. Khi accept cuối chạy đồng thời finish, generation_snapshot.py hiện chỉ nhận bốn trạng thái generation. Chuyển client sang review snapshot khi phiên đã reviewed và dừng stream; mô phỏng mất SSE cuối và một lần reload để bảo đảm UI không lặp 503. Khi SSE ở hai process khác epoch hoặc mất event, đọc snapshot định kỳ có backoff trong lúc còn việc để cập nhật slot mà không thay đổi lựa chọn.

## Ma trận nghiệm thu

| AC | Ca kiểm và oracle |
|---|---|
| 01, 08 | Q20 × N1/N4, mock chặn giữa callback: mở được câu 1 trước khi cả cửa sổ hoàn tất; mọi outbound nằm trong 1–4, mapping source/version/key/solution/validation đúng. So hash, seed và được phép batch nhiều version trong một call. |
| 02, 03 | 1→2 chỉ bổ sung câu 5. Đi đến 5 rồi giữ idle quá thời hạn scanner: không lần nào bắt đầu câu 9+, trạng thái không failed. Q=1 và i=Q không vượt biên. |
| 04, 05 | Accept, reject/regen rồi revert, đi lùi, hard refresh, đóng/mở lại và reconnect từ cursor cũ. Kiểm candidate ID, decision, receipt và số calls; restart backend giữa nhóm, mở lại đúng vị trí. |
| 06 | 1→10→19→2, hai tab gửi revision cũ và đồng thời cùng focus. Chặn rồi nhả provider, kiểm không chạy pending đã lạc cửa sổ, không nhân queue theo số click, không đổi tab/câu vì SSE muộn. |
| 07 | Timeout, validation fail/retry exhaustion, quota exhausted, write fail trước commit, response mất sau commit, process chết giữa reserve/send/save. So ledger, số outbound, lỗi và fallback theo slot. Explicit retry không đụng slot đã review. |
| 09 | Duyệt hết cửa sổ đầu trong khi ngoài cửa sổ còn thiếu. Thử shuffle, preview, final approve và export trực tiếp rồi qua UI; các gate từ chối theo contract. Đủ Q×N, mọi decision, đúng key/solution thì đi hết luồng, kiểm file xuất và snapshot sau shuffle. |
| 10 | AI-only/mixed clone/fallback, shuffle-only zero AI/quota, reuse original/version, legacy full-session retry, Reject/targeted regen cùng lúc lookahead, warning policy và approved/exported read-only. |
| 11 | Owner A, user B, anon; sai session/snapshot/index/revision, L do client gửi, gọi RPC private, replay token cũ. Kiểm response, DB không đổi, provider trace rỗng cho yêu cầu bị từ chối. |

Mở rộng `backend/tests/api/test_generation_jobs.py`, `backend/tests/generation/test_ai_batch_{adapter,integration}.py`, `test_per_question_policy.py`, `backend/tests/migrations/test_generation_mode_pg.py`, hai suite `backend/tests/services/test_{review,finalize}_real_db_integration.py` và `backend/tests/exporter/test_private_export.py`. FE chạy các test Stage 2/Stage 3 hiện có và ca tương tác mới. Chạy pytest, Ruff/mypy theo CI, frontend test/lint/build và browser với API thật trên DB dùng riêng. Đính kèm SHA, lệnh, pass/fail/skip và môi trường cho từng nhóm.

**Đo trước/sau.** Dùng cùng fixture, model/provider, config, concurrency, quota và kịch bản click ở hai SHA. Đo từ lúc xác nhận đến lúc candidate câu 1 thực sự thao tác được, từ từng click đến lúc candidate đích sẵn sàng, thời gian đến khi duyệt đủ toàn đề. Chạy riêng hành trình duyệt hết và bỏ dở ở câu 5, thu số outbound thực (kể retry), duplicate dispatch cùng target/attempt, lỗi và thời gian phục hồi. Ghi N, số lượt, trung bình và phân bố thời gian, tách mock deterministic khỏi benchmark AI thật. Chưa có số đo để kết luận cải thiện.

**Quyết định cần review trên Draft.** Đề xuất mở Review từ variant hợp lệ đầu tiên của câu 1; cursor dùng chung session với kiểm revision khi hai tab chọn khác nhau. Xác nhận hai hành vi này và contract receipt khi outbound có kết quả không xác định trước khi bật feature. ETA implementation và người review chưa được giao. Bằng chứng hiện tại là audit source; các test và benchmark trên đây thuộc giai đoạn triển khai.

## Bản triển khai trên Draft

Migrations `033_lazy_generation_window.sql` và `034_review_during_lazy_generation.sql` bổ sung cửa sổ lưu trong DB, quyền worker, ghi nhận lượt gọi AI trước transport và Review trên slot đã lưu. Worker dùng lại `active_job_id` làm fencing token. Ràng buộc hiện có yêu cầu token khi phiên ở trạng thái `generating`, nên lúc idle DB thay token và xóa lease. Scanner cũ bỏ qua các phiên lưu focus. Khi người dùng mở lại phiên, client đọc focus rồi đánh thức cửa sổ đang chờ.

Đặt `LAZY_GENERATION_ENABLED=true` sau khi schema và các API trên Draft đã được triển khai trong cùng môi trường. `POST /sessions/{id}/generate` trả thêm `lazy: true` cho job mới theo cửa sổ. Các job đã lưu focus tiếp tục dùng endpoint focus khi cờ tạo job mới được tắt. Giữ bộ đọc và migration trong thời gian các phiên đã mở còn sử dụng.

`PUT /sessions/{id}/generation-focus` kiểm `snapshot_id`, `source_position` tính từ 1 và `expected_revision`. Request có `retry: true` chỉ áp dụng cho vị trí hiện tại. Server tăng revision khi chấp nhận retry để request cũ không mở lại lần gọi đã chạy. `409 ERR_GENERATION_FOCUS_CONFLICT` trả focus hiện hành trong `detail.focus`. Client đọc lại focus rồi chờ thao tác mới. Snapshot Stage 2 trả `focus`, thứ tự số câu nguồn và trạng thái biến thể. Snapshot Review giữ `generation_focus` của phiên lazy sau khi runner kết thúc để người dùng tiếp tục thao tác chuyển câu thủ công. `generation_state` theo slot có mặt khi phiên đang sinh.

Stage 2 giữ SSE để nhận tiến độ. Hai trang đọc snapshot định kỳ khi phiên lazy còn hoạt động để khôi phục sau gián đoạn, kể cả khi hai API instance khác SSE epoch. Khoảng đọc hiện tại là 2 giây và có giới hạn đánh thức lại mỗi 6 giây. Review khôi phục câu theo focus đã lưu, giữ tab người dùng chọn nếu có candidate và mở tab đầu tiên có candidate khi vào Review. Sau khi accept, người dùng chủ động đổi câu.

## Bằng chứng kiểm thử

| Tiêu chí | Bằng chứng |
|---|---|
| AC-01 đến AC-03, AC-08 | Fixture PostgreSQL tập 20 câu kiểm Q1–4, mở thêm Q5, dừng ở Q8 khi focus là 5, nhảy đến Q19–20. Cùng ca chạy với 1 và 4 mã đề. Kiểm HTTP giữ transport câu 2 lại rồi đọc và Accept câu 1. |
| AC-04 đến AC-07 | Hai kết nối gửi cùng revision chỉ có một lần ghi. Đổi cửa sổ trước reserve không tính quota. Sau khi một trong bốn variant đã lưu, hết lease giữ variant đó và chỉ cho explicit retry ba slot chưa rõ. Kiểm scanner cũ bỏ qua phiên lazy, tab khôi phục có thể hoàn tất phiên sau crash cuối. UI giữ selection khi điều hướng nhanh. |
| AC-09 | PostgreSQL từ chối trực tiếp Shuffle, Preview, Approve và export khi mới một câu sẵn sàng. Khi đủ slot và quyết định, chạy Shuffle, Approve EXT-04, đọc snapshot export, tạo ZIP và kiểm PDF bằng Typst trong Docker. Nội dung Markdown khớp câu, đáp án và lời giải trong snapshot đã duyệt. |
| AC-10 | Review SQL giữ trạng thái generating qua Accept, targeted regeneration và Revert. Gateway nhường capacity kế tiếp cho targeted regeneration khi đang chờ. Hồi quy EXT-02 chạy cả đường shuffle-only dùng zero AI/quota và đường AI có policy theo câu. |
| AC-11 | PostgreSQL từ chối tài khoản khác đọc hoặc đổi focus, owner gọi RPC worker và worker ghi bằng token cũ. API kiểm thứ tự từ snapshot và payload chỉ nhận vị trí, revision và lựa chọn retry. |

Các ca PostgreSQL, Typst và benchmark dùng DB disposable cùng đề tổng hợp. Dùng `RUN_TASK207_REAL_DB_TESTS=1` và `TASK207_TEST_DSN` theo fixture. Các ca benchmark trong `backend/tests/migrations/test_lazy_generation_window.py` cần thêm `RUN_LAZY_MOCK_BENCHMARK=1` hoặc `RUN_LAZY_REAL_BENCHMARK=1`. Benchmark thật chọn một credential backend qua `LAZY_BENCHMARK_KEY_INDEX` tính từ 1, giới hạn số outbound và chỉ ghi metric. Migrations 033 và 034 đã được kiểm trong DB thử nghiệm.

## Kết quả benchmark

Đề tổng hợp 20 câu, một mã đề, một lượt cho mỗi kịch bản. Harness chạy hai đường full batch và lookahead qua runner của ứng viên triển khai. TTFR tính từ lúc bắt đầu yêu cầu sinh đến lúc API Review trả candidate câu 1. Chuyển câu được đo từ lúc đặt focus đến lúc có candidate. Thời gian kịch bản gồm các lượt Accept và chờ runner xử lý nốt cửa sổ. Harness đọc lại snapshot mỗi 25 ms khi chờ và chuyển câu sau 60 ms.

| Môi trường | Kịch bản | TTFR | Chờ mỗi lần chuyển câu | Thời gian kịch bản | Lượt gọi AI |
|---|---|---:|---:|---:|---:|
| Giả lập | Full batch, duyệt đủ | 4,09 s | 0,20 s | 9,39 s | 20 |
| Giả lập | Lookahead, duyệt đủ | 0,92 s | 0,28 s | 7,92 s | 20 |
| Giả lập | Full batch, dừng tại câu 5 | 4,18 s | 0,21 s | 5,38 s | 20 |
| Giả lập | Lookahead, dừng tại câu 5 | 0,90 s | 0,23 s | 2,63 s | 8 |
| Gemini | Full batch, duyệt đủ | 82,34 s | 0,24 s | 88,58 s | 20 |
| Gemini | Lookahead, duyệt đủ | 5,58 s | 4,42 s | 92,55 s | 20 |
| Gemini | Lookahead, dừng tại câu 5 | 4,93 s | 4,66 s | 36,72 s | 8 |

Giả lập dùng transport cố định 50 ms và validator giả lập. Lượt thật dùng `gemini-3.5-flash-lite`, concurrency cấu hình 3 và validator hiện hành. Lượt thật chạy trước tối ưu tái sử dụng snapshot trong cùng lease và chỉ đánh thức worker khi lease rảnh. Lượt giả lập trong bảng chạy sau hai thay đổi đó. Full batch đã gọi cả 20 lượt khi Review câu đầu mở, nên benchmark thật không cần chạy thêm một phiên full batch để đếm số lượt gọi nếu dừng tại câu 5.

Các kịch bản hoàn tất đều ghi nhận 0 prompt lặp và 0 slot lỗi hoặc fallback. Một lần thử credential trước benchmark bị từ chối `API_AUTH`, dữ liệu so sánh dùng cùng một credential hoạt động. Trong lượt thật đã đo, Review bắt đầu sớm hơn, chuyển câu ngay lập tức có thời gian chờ và tổng thời gian duyệt đủ tăng khoảng 4 giây. Kết quả thuộc fixture và lịch thao tác trên.
