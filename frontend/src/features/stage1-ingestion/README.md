# Stage1 — source ingestion và session entry

## TASK-203b — trạng thái sau re-review04/11/2026

**Checkpoint công bố tại re-review 04/11/2026,14:16:47UTC (21:16:47 giờ Việt Nam):** code head đã công bố **b9bbd5ac2d2b9b65b34a6c9bd8cb3a74f2cf1e5c**, PR31 Open/Ready, target dev **ac18e724**; chưa Approve/merge. [Re-review của Duy](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/31#pullrequestreview-5769824230) là review submission **CHANGES_REQUESTED**, không phải chỉ đề nghị trong Conversation. Reviewer đã đọc code và log CI: CI Pipeline/Docker success, merge ref **6cba8c2** của b9bbd5a vào ac18e724 có **311/311 frontend tests,0fail/skip, lint/build đạt**. Đây là kết quả được reviewer xác minh từ log, không phải native browser coverage. Checkpoint này gắn với head đã được re-review; lần bổ sung regression tiếp theo phải có kết quả/head riêng trước yêu cầu kiểm lại.

Bản sửa F01 ở **5233322**, F03 ở **38c3553**, tài liệu/nghiệm thu ở **86d8cb4/b9bbd5a** đã nằm trong head công bố. Local311tests/lint/build đạt, bundle961.94kBwarning. Native Chrome fixture ngoài repo và user Docker đã báo đạt focus/picker/Hủy/giữnháp/chuyểntext/Tab/Escape/zoom200/F5 giữURL/2câuC,A. Giữ đúng phạm vi author/user reported; reviewer chưa tái chạy native evidence đó. Node dialog stub chỉ kiểm lifecycle, không mô phỏng inert. **F01 còn mở vì thiếu regression native tái chạy được trong gói review; chưa có bằng chứng code showModal hiện tại vẫn lỗi. F02 đã đồng bộ tài liệu theo re-review, chờ reviewer xác minh bản cập nhật; F03 reviewer xác nhận từ code/test; F04 non-blocking, browser matrix chưa chốt.**

Classifier incomplete422 tạo lỗi/hướng sửa; native dialog đóng trước callback mở picker/chuyểntext. Panel giữ nguồn/input và guard201, không tự POST khi đóng/đổi mode/chọn file. [M2, plan native regression và browser matrix](../../../../docs/tasks/TASK-203b.md).

Browser evidence hiện có: Chrome trên Windows (author fixture/user Docker); Safari/iOS và browser khác chưa kiểm, matrix hỗ trợ sản phẩm chưa chốt. Đã thêm harness native tái chạy trong frontend/test-support/stage1-native: Chrome156/Windows10 candidate8/8assertions PASS, baseline phát hiện focus-out FAIL; reviewer chưa xác minh bản bổ sung. Xem M2 để biết kết quả bàn phím/picker và phần manual chưa chạy lại. Giữ giới hạn screen reader/Storage/directmutation/parser/AI/confirm/Stage2/export. Các checkpoint TASK201/TASK103 bên dưới là lịch sử, không mô tả trạng thái PR31 hiện hành.

## TASK-201 checkpoint04/11/2026

`Stage1Route` giữ literalnew/create và GETdetail ban đầu. Với IDdraft, `Stage1SourcePanel` dùng plainJS `sourceIngestion` controller và useSyncExternalStore, tái sử dụng [ingestion service](../../services/ingestion.js), client/Auth/store và MathRenderer hiện có. [M2/acceptance](../../../../docs/tasks/TASK-201.md) là nguồn scope và giới hạn review.

Text/file chưa gửi tách khỏi nguồn đã lưu; submit rõ ràng mới POST. File picker/drop dùng chung validator: một DOCX, TeX, MD hoặc PDF từ 1 byte đến 10 MiB. Native input được reset để chọn lại cùng file; đổi text/file giữ input. Sau nạp, Stage 1 đọc snapshot từ GET chi tiết phiên. Với PDF, thanh tải kết thúc trước bước đọc đề. Khi dừng chờ hoặc mất kết nối, dùng **Đối soát lượt nạp PDF** để xác định commit hoặc đóng lượt cũ. Intent khôi phục sau F5 trong cùng tab. [Contract ingestion](../../../../docs/api/ingestion-endpoints.md) Preview nguồn/options/key chỉ đọc, Blueprint ẩn.

Pending khóa gửi/mode; revision/signal/account/route guard cả progress và response. Có total mới tính%,100% chỉ chuyển sang đang xử lý.422giữ input/source/cause choPR31;409yêu cầu GET, non-draft chỉ đọc. Cancel/timeout/5xx/invalid200 giữ cảnh báo chưa rõ và khóa gửi ngay cả sau GET. GET không chứng minh rollback/POST đã dừng; đây không phải durable lock quaF5. Giữ client timeout15s và refresh401 chung, không thêm POSTretry/cache/store.

`SourceQuestionPreview` và [Stage1SourcePanel.test.js](Stage1SourcePanel.test.js) cùng kiểm công thức/options/key, count và lifecycle. Testharness chỉ bổ sung chuẩn Text/Comment.nodeValue; tests mới dùng DOM events, không React internals. Bộ ingestion có22service/29controller/14component cases nằm trong tổngfrontend285, không cộng riêng vào tổng lần nữa.

Candidate sau sửa zoom04/11 đã285tests/lint/buildpass(bundlewarning956.34kB). ExistingID main có min-height40rem: ở viewport thấp/200% trang cuộn dọc, tránh ép vùngnguồn22.6px; newmetadata không đổi. Dockerfrontend rebuildHealthy và native200%,100% theo user,375×812CSS theo agent đã kiểm trên candidate; runtime/test hash được giữ khi cập nhật docs cuối.

User live kiểm text/MD/TeX/DOCX2câuC/A/F5, lỗi incomplete giữ nguồn/file, validation native gồmPDF thật, same-file reselection, pending/cancel, BkhôngmởA và trởAinputrỗng. Agent GET/mode-switch/layout bổ sung evidence. L01missingRPC đã được user sửa bằng migration002 và ảnh metadata; không nhận agent deploy. Native100% chưa quan sát riêng; fixture/controller/component đã kiểm. Direct BPOST/RPC, Storage object audit, fullAI/confirm/Stage2/export không được nhận là đã đạt.

Một parser smoke in-memory với1MiB trailing spaces chạm20s/exit124; chưa rootcause/profiling/BEfix, cần reviewer đánh giá trước khi khẳng định giới hạn tích hợp. Mẫu64KiB đã qua parser và dùng cho ca nativepending. Không dùng input PDF bị chặn làm evidence PDFexport/AI.

P1/P2 công bố24cfe3c; P3 đã commit local241a1ae, zoom08f0cb2; tài liệu nghiệm thu lưu mốc riêng. Chưa push các mốc mới hoặc có CI tương ứng. Chuẩn bị review TASK201 không hoàn tất203b/204. Các ghi chúTASK103 sau đây là lịch sử của session entry, không mô tả phần ingestion hiện tại.

## Lịch sử TASK-103 — entry metadata


Live increment2 checkpoint,27/10: TV1 reported success on Docker development with real login/API for new/F5 without creation, one explicit create/replace/list, existing draft/clone reload after the profile guard fix, detail network failure by browser request blocking and explicit retry after unblocking, signed-out detail/new/F5, B denied A's detail and cross-tab sign-out/account switching clearing unsent form metadata. Increment2 is complete for this metadata entry. Static Nginx, natural expiry, backend500/timeouts and W2 ingestion/confirmation are not covered. The pending author retest below is historical; TASK103 remains incomplete for other destinations. Dashboard now checks fresh detail before open; entry still loads its own detail independently.

Protected route: `/session/:sessionId/stage1`. Literal `new` shows a metadata form; it never calls detail or creates a session on mount/reload. Explicit submit uses the existing create service, then replaces the entry history item with the returned ID route. Defaults Toán/12 are editable; subject and grade follow the backend contract.

Existing IDs are read through the shared detail service with loading, safe errors, retry and a Dashboard link. A draft displays its saved metadata and source/version counts. A session whose latest status is no longer draft displays a notice and does not start processing or redirect to an unimplemented Stage. Upload, extraction, source preview/confirmation and Stage2 are not implemented by this increment. This entry does not complete TASK201 or TASK103.

Reload regression fix,27/10: ProtectedRoute now retains the requested URL while the restored session's profile is pending and blocks the outlet until verification succeeds. Profile failures offer retry at that URL or an explicit return to Login for sign-out; unauthenticated sessions still redirect to Login. A separate browser regression using the real App bootstrap/profile hook reproduced the previous redirect-to-Dashboard and passed after the fix, including delayed/error/retry/logout cases. The original increment-C fixture initialized an already verified profile and did not cover that transition.146tests/lint/build passed after the fix; author retest on Docker is still required.

`sessionEntry.js` owns transient request state. It prevents concurrent create submissions, aborts on route/account cleanup and ignores late results. Account/login-version and route-ID changes remount the entry, clearing private form/detail data. Uncertain create failures block another submission in that entry and ask the user to check Dashboard first; this is not server idempotency. Existing shared client 401 handling remains unchanged.

Checks on26/10/2026 before the first entry commit:146 frontend tests passed (13 new controller tests), lint and build passed. Browser fixture checks exercise the real React route, ProtectedRoute, services and API client with a local Auth substitute and intercepted HTTP responses: new/F5 causes no POST, invalid input, one explicit create, replace navigation, detail/F5,404/retry, changed status, signed-out redirect, account reset and375px layout. No real OAuth/cloud or Docker/Nginx route acceptance is claimed for this new entry. Live create/detail and A/B ownership checks from increment B remain separate evidence.
# Requested-changes recovery contract — TASK-204

Ordinary GET reload hands off confirmed states through the same guarded callback
as confirmation recovery. Definitive confirm400/422 releases the operation for
source repair on first attempt and retry; unknown outcomes retain the original key.

Invalid intent JSON/UUID and inaccessible storage are distinct. Recovery first
reads server state and retries reading storage. A valid intent retains its key.
If the key cannot be recovered, an explicit action persists a `replace-required`
marker in the same account/session slot. Confirm stays locked through F5 until
explicit ingestion succeeds and GET returns a new source revision. This uses the
existing atomic replace/revision/freeze contract, never a new confirm key on the
old revision. Inaccessible storage remains safely blocked with a retry action.
