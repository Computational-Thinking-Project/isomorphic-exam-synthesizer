# Quy trình giao việc và review chung

| Thông tin | Giá trị |
|---|---|
| Phiên bản | **v0.1 — proposed**, soạn ngày 28/10/2026 |
| Sửa đổi đang đề xuất | **INPUT-20261109**, ngày 09/11/2026: làm rõ vòng giao-nhận input; chờ review tài liệu, chưa xác nhận toàn nhóm áp dụng |
| Căn cứ lịch tuần | Trung Anh / philip-kkk xác nhận ngày 28/10/2026; Duy là leader |
| Phạm vi bản này | Bộ hướng dẫn để review và chọn pilot; chưa có bằng chứng rollout toàn nhóm hoặc pilot thực tế |
| Chưa chốt | Task/PR thử, author/reviewer pilot, quyền cụ thể của các agent, người giải quyết bất đồng theo từng nội dung |
| Ghi nhận | [DEC-TV1-004](../change_log.md#dec-tv1-004); luật Git/approval: [CONTRIBUTING](../../CONTRIBUTING.md) |

File này là nguồn quy trình chung; [TEMPLATES](TEMPLATES.md) giữ format và nơi điền. Không cần cài messenger hoặc dùng cùng một công cụ AI để áp dụng. Thay đổi rules phải có lịch sử/review; không đổi ngầm giữa vòng sửa.

Cách hiểu các từ dùng trong mẫu: **input/output** là đầu vào/đầu ra; **contract** là mô tả dữ liệu và cách các phần ghép với nhau; **ETA** là thời điểm dự kiến giao/xong; **head** là commit đầu nhánh đang kiểm; **finding** là vấn đề cụ thể reviewer phát hiện. Các mốc dự kiến phải phân biệt với kết quả đã làm/đã kiểm.

## 1. Nhịp tuần

| Khi nào | Ai | Việc và đầu ra |
|---|---|---|
| Thứ 4; phát trong thứ 4 hoặc sáng thứ 5 | **Duy — leader** | Lấy M1, lập một file phân công tuần; chốt mục tiêu/tiêu chí, người phụ trách và thứ tự/phụ thuộc; dự kiến các mốc giao input |
| Trong thứ 5 | Thành viên nhận task và agent của mình | Đọc rules/phân công/code, lập plan M2 và **tạo Draft PR ngay trong ngày**; hỏi/giải đáp scope, contract và lịch phụ thuộc trên PR |
| Từ thứ 6 | Người phụ trách task | Bắt đầu code phần đã đủ rõ; task độc lập có thể làm song song; tự kiểm và giao output theo plan |
| Trong thời gian triển khai | Author, reviewer, người cung cấp input | Giao input đúng mốc đã xác nhận; review/sửa/xác minh liên tục, chừa thời gian cho phần phụ thuộc và tích hợp |
| Tối thứ 3 tuần sau | Người phụ trách các task trong đợt | Hạn chung của đợt phân công; cập nhật kết quả và phần chưa đạt có bằng chứng |

Chưa ấn định giờ cụ thể cho sáng thứ 5/tối thứ 3. Hạn công việc không thay điều kiện kiểm, approve và merge; task chưa đạt phải ghi phần còn lại và báo leader, không nhận Done hoặc bỏ checks để kịp hạn. Lịch mới không tự xác nhận task/giai đoạn cũ đã xong hoặc bỏ qua điều kiện nghiệm thu đã được giao.

Thứ 5 dành cho plan và câu hỏi trước khi code thứ 6. Nếu còn câu hỏi chưa được trả lời hết trong ngày, ghi rõ blocker/người cần trả lời và báo Duy điều phối; không coi hết ngày là đã đồng ý contract.

## 2. Người chịu trách nhiệm và quyền

- **Leader:** quản lý file giao việc tuần, xếp thứ tự theo phụ thuộc, điều phối khi thiếu đầu vào/ETA lệch. M1 không buộc leader đoán mọi file code.
- **Author:** chịu trách nhiệm plan, code/kiểm, gói review, phản hồi từng finding và bàn giao. Agent hỗ trợ trong quyền người phụ trách đã giao.
- **Reviewer:** kiểm độc lập đúng bản, nêu lỗi có căn cứ và xác minh bản sửa; phân biệt blocker với góp ý. Reviewer do agent đề xuất chưa là phân công được chốt.
- **Người cung cấp input/owner:** trả lời đầu vào, xác nhận contract và mốc giao cho task sau; cập nhật tài liệu chuẩn của phần mình.
- **Người merge:** người có quyền repo, thực hiện khi đủ điều kiện CONTRIBUTING. Duy là leader không đồng nghĩa chỉ Duy được review/merge.

Quyền đọc/chạy kiểm/sửa/đăng/push/approve/merge tách theo việc được giao. Không tự yêu cầu lại sự cho phép đã có. Việc nhận message hoặc đọc workflow không tự cấp thêm quyền. Reviewer chỉ được giao review thì không tự sửa nhánh author, môi trường chung hay cloud. Không tạo agent/chat hoặc tự gửi tin cho đồng đội từ tài liệu này.

## 3. Leader xếp task theo phụ thuộc

1. Dùng M1 ghi đầu ra của từng task và task nào cần nó. `B → A` nghĩa A cần một input từ B; thứ tự thể hiện điều kiện mở khóa. Các task không phụ thuộc có thể cùng nhóm song song.
2. Ghi **input cụ thể**: API contract/JSON mẫu, fixture, component, hay code đã merge. “Chờ backend” chưa đủ để lập lịch.
3. Tính ngược từ hạn tối thứ 3: A cần bao nhiêu thời gian code/tích hợp/kiểm/review/sửa? A phải nhận input trước mốc nào? Người làm B ước lượng ETA giao input phù hợp, ưu tiên giao sớm nhất khả thi.
4. Ghi riêng **mốc A cần nhận**, **ETA B giao input** và **ETA hoàn tất B**. B có thể giao contract/mẫu trước khi hoàn tất toàn bộ B. Nếu A cần code B đã merge thì phải ghi đúng điều kiện, không dùng mock thay bằng chứng tích hợp thật.
5. Thứ 5, mỗi thành viên và agent đối chiếu lịch: ETA giao có muộn hơn mốc cần không, có vòng `A ↔ B`, cùng người quá tải hoặc thiếu thời gian kiểm/sửa không? Hỏi trên Draft PR, link về file tuần để Duy điều chỉnh.
6. Khi có nguy cơ trễ input, báo ngay tại PR và cho Duy qua kênh nhóm đã dùng; đề xuất chia output, làm phần độc lập, đổi thứ tự/phạm vi hoặc điều chỉnh mốc để người có thẩm quyền quyết định. Không tự đổi hạn hoặc lặng chờ tới tối thứ 3.

ETA là ước lượng có người xác nhận và thời điểm cập nhật, không phải bằng chứng đã giao. Mốc của task thật do leader/người phụ trách điền; ví dụ trong TEMPLATES không phải lịch đã phân công. Chốt contract thứ 5 có thể giúp code với fixture từ thứ 6; tích hợp API thật cần đầu vào thật và kiểm tương ứng.

### 3.1. Yêu cầu, bàn giao và xác nhận input

Mỗi input có một ID ổn định và link yêu cầu gốc, phân biệt với finding ID. Giữ ID đang dùng; input mới có thể dùng `I-TASK204-01` hoặc `I-PR42-01`. Không đánh lại số khi đổi head hoặc hỏi tiếp trên PR khác; nếu ID cũ trùng ở nơi khác, luôn kèm link nguồn. Nhiều yêu cầu độc lập cần ID riêng để tránh trả lời A bằng nội dung B.

- **Người yêu cầu** ghi người cung cấp, người nhận/task sử dụng, mục đích và điều kiện đủ dùng: cần quyết định, contract/JSON mẫu, code đã merge hay môi trường đã triển khai. Ghi riêng mốc cần nhận và ETA người cung cấp xác nhận (chưa có thì TBD), cùng người/thời điểm cập nhật. Nếu thiếu owner, báo Duy điều phối; không tự nhận một người đã được giao việc.
- **Người cung cấp** trả lời cùng ID, nhắc ngắn đúng yêu cầu, nêu quyết định hoặc artifact/phiên bản đã giao, phần chưa đáp ứng, người xử lý phần đó đã xác nhận hay còn TBD và ETA. Quyết định kỹ thuật dẫn về contract chuẩn; nếu consumer cần tự nối adapter thì nói rõ ranh giới đó. Tests cục bộ không thay bằng chứng DB/deployment khi yêu cầu nằm ở các lớp này.
- **Người nhận** đối chiếu điều kiện đủ dùng, xác nhận nhận đủ cho bước nào hoặc chỉ nhận một phần; dẫn bằng chứng và ghi phần còn thiếu. Im lặng, provider báo xong, PR merge hoặc hết ngày không tự là xác nhận của consumer. Chỉ hỏi tiếp phần còn thiếu, giữ link phần đã nhận.

| Mức | Bằng chứng cần ghi |
|---|---|
| `Requested` | Yêu cầu, người giao/nhận, mục đích, điều kiện đủ dùng, need-by và ETA hoặc TBD |
| `Decided` | Kết luận và link người có thẩm quyền xác nhận; chưa đồng nghĩa code đã có |
| `Delivered` | Artifact chia sẻ được và revision/head; môi trường/migration đã áp nếu thuộc đầu ra cần giao |
| `Accepted` | Consumer xác nhận đủ dùng cho bước cụ thể và phiên bản nhận; chưa thay GitHub Approve |
| `Integrated` | Đường chạy tích hợp đã kiểm, head/môi trường/kết quả và giới hạn |

Chỉ dùng mức phù hợp với yêu cầu, không ép câu hỏi policy đi qua bước tích hợp. Có thể ghi `Delivered một phần` kèm phần còn thiếu; không nâng trạng thái toàn input vì một phần đã đạt. Khi artifact đổi làm mất điều kiện đủ dùng, giữ bằng chứng cũ và ghi rõ phần cần xác nhận/kiểm lại trên bản mới, không tự mang Accepted/Integrated sang bản mới.

**Một nơi tổng hợp:** bảng input trong M2 của task nhận; nếu PR đã có comment tổng hợp đang dùng thì giữ comment đó làm nơi cập nhật và M2 dẫn tới nó. PR khác/M1/M3 chỉ dẫn ID và link, không duy trì bảng trạng thái song song. Trao đổi ở PR Conversation; chỉ cập nhật plan/contract/file tuần khi có kết luận, thay đổi hoặc bàn giao đáng kể, không commit sau mỗi reply. Dùng mẫu trong [M2](TEMPLATES.md#m2).

Ví dụ từ audit 09/11: Hùng hỏi C01 về `generated → reviewed`, còn câu trả lời nói mock policy thì C01 vẫn chưa được giải đáp. Với Quỳnh, SQL đã giao nhưng DB chưa áp thì ghi đúng phần SQL đã nhận và phần môi trường còn chờ; không xin lại toàn bộ SQL. Đây là ví dụ đọc lịch sử, không phải kết luận trạng thái hiện tại hay phân công mới.

## 4. Thông tin nằm ở đâu?

| Thông tin | Nơi chuẩn |
|---|---|
| Rules và format | WORKFLOW này và TEMPLATES, trong repo chung |
| Phân công/thứ tự/ETA của tuần | Một file do Duy quản lý; đề xuất `docs/tasks/W<NN>_ASSIGNMENT.md`, hoặc đường dẫn chung đã chọn |
| Plan/phân tích file/input/cách kiểm/bàn giao | Một file task, ví dụ `docs/tasks/TASK-<ID>.md`, trên nhánh task |
| Hỏi input/scope, thống nhất lịch và plan | **PR Conversation**; ID và nơi tổng hợp duy nhất theo mục 3.1; quyết định dẫn về plan/file tuần/contract tương ứng |
| Gói yêu cầu review | PR description; nếu dài, dùng một comment tổng hợp có link rõ từ body |
| Finding, phản hồi sửa và xác minh | Cùng review thread, cùng finding ID; vấn đề xuyên file có thể dùng một comment tổng hợp được link |
| API/schema/props chuẩn | Tài liệu contract của owner, ví dụ [API conventions](../api/endpoint-conventions.md); không lập một bản contract cạnh tranh trong plan |
| Test hồi quy | Code/tests trong PR khi phù hợp |
| Log/ảnh lớn | CI artifact/file đính kèm chia sẻ được, ghi head/môi trường và giới hạn |
| Approve/merge và tiến độ | Trạng thái GitHub thật; tracker nhóm đang dùng dẫn link PR |

Các tên file tuần/task là quy ước đề xuất để leader chọn, tạo khi có việc thật; bộ docs không tự tạo phân công. Không lưu file trong `agents/<cá nhân>/` làm nguồn chung duy nhất hoặc yêu cầu đồng đội đọc đường dẫn ổ đĩa riêng. Không commit tài liệu sau mỗi comment hoặc tạo file mới cho mỗi vòng sửa. Một đường dẫn `tmp/` trên máy reviewer chưa phải artifact mà author đọc được.

## 5. Flow cho một task

| Bước | Thao tác | Đầu ra / điều kiện chuyển |
|---|---|---|
| 1. Giao việc | Duy điền M1 thứ 4/sáng thứ 5, phát link và phiên bản | Task có mục tiêu, tiêu chí, owner, thứ tự, input/output và mốc giao-nhận |
| 2. Đọc và plan | Thứ 5 author giao agent đọc AGENTS/CONTRIBUTING/WORKFLOW, M2, task, code/contract; nháp rồi lưu file task theo quyền | Có ma trận file → mục đích → output → dependency, câu hỏi và cách kiểm |
| 3. Draft PR | Thứ 5 author dùng nhánh task trên nền dev đã kiểm, commit plan và mở **Draft vào dev** theo quyền, link file tuần/task | Có PR để trao đổi trước code; Draft không phải thông báo code đã xong |
| 4. Làm rõ input | Hỏi, trả lời và xác nhận theo cùng ID tại mục 3.1; reviewer góp ý plan nếu cần | Rõ mức đã giao/đủ dùng, bằng chứng và phần còn thiếu; chỉ code phần đã đủ rõ |
| 5. Code | Từ thứ 6 author triển khai phần đã rõ; giao input cho task sau và tự kiểm | Code/tests/docs trong scope, mock/pending phân biệt với tích hợp thật |
| 6. Ready | Sau push author điền M3 cho head hiện tại, cập nhật PR và request reviewer | Scope/contract/checks/kết quả/giới hạn rõ; chuyển Ready khi đủ đầu vào review |
| 7. Review | Reviewer giao agent đọc đúng PR/head, plan trong nhánh PR, M3, contract, code/tests và review cũ; kiểm độc lập | M4 có bằng chứng, blocker/nonblocking rõ; owner đăng theo quyền |
| 8. Sửa | Author tái hiện, sửa trên cùng nhánh/PR, tự kiểm và trả M5 cùng finding ID | Commit sửa, cách kiểm và giới hạn; trạng thái claimed_fixed |
| 9. Xác minh | Reviewer kiểm ca cũ và diff/vùng ảnh hưởng trên head mới, không chỉ summary author | M5 ghi verified/còn lỗi/chưa kết luận; lỗi mới có ID riêng |
| 10. Approve/merge | Có review thực, checks theo repo, giải quyết blocker/conflict; người có quyền merge vào dev | Approval/merge thực tại bản phù hợp; code đổi ảnh hưởng review thì kiểm lại |
| 11. Bàn giao | Người phụ trách ghi link PR, phiên bản/output cho task sau, kiểm và phần còn chờ | Tracker hiện có chỉ Done khi đạt tiêu chí; code viết xong chưa đồng nghĩa tích hợp/nghiệm thu |

Đọc/góp ý plan thứ 5 không phải GitHub Approve code chưa viết. Trước Ready, author tự chạy kiểm phù hợp với phần thay đổi theo hướng dẫn repo; Draft chỉ có plan không cần bịa kết quả code checks. CI vẫn chạy theo cấu hình PR hiện hành, không được tự miễn trước merge.

## 6. Finding và kiểm lại

Giữ format **Praise / Question / Suggestion**: chỉ khen điều có bằng chứng; Question cho điều thật sự cần hỏi; bug có căn cứ ghi thành finding trong Suggestion. Không tạo nội dung để lấp mẫu.

Mỗi finding có ID ổn định trong PR, ví dụ F01; vị trí/head, tình huống tái hiện, mong đợi/thực tế, tác động, tiêu chí đạt và bằng chứng. Chỉ có lỗi cản trở mới đề nghị Request changes; góp ý trình bày không tự là blocker.

| Trạng thái | Ý nghĩa |
|---|---|
| `open` | Vấn đề còn cần xử lý; author có thể đang làm |
| `claimed_fixed` | Author báo đã sửa, có commit và cách kiểm |
| `verified` | Reviewer đã kiểm phù hợp tại head ghi rõ và lỗi đó đạt tiêu chí |
| `disputed` | Bất đồng scope/contract/căn cứ; nêu điểm cần người quyết định |
| `inconclusive` | Thiếu dữ kiện/môi trường, chưa đủ kết luận |

Nếu ca cũ vẫn lỗi, ghi tiếp/mở lại F01; không đổi ID chỉ vì sang commit mới. Lỗi mới F02 hoặc hồi quy phải được phân loại và có bằng chứng, không quy mọi finding muộn là “lỗi cũ chưa sửa”. Author thêm test hồi quy khi có ý nghĩa; lỗi link/docs có thể xác minh bằng đọc/kiểm link, không ép unit test.

Reviewer kiểm cả bản sửa và đường chạy liên quan; test pass/CI xanh hoặc thread được resolve chưa tự chứng minh lỗi đã hết. `verified` của một finding chưa là Approve cả PR. Giữ nhận xét và bằng chứng khi hai bên chưa thống nhất; chuyển người phụ trách scope/contract hoặc Duy điều phối, không sửa theo phỏng đoán.

**Đề xuất cho pilot, chưa là luật bắt buộc:** sau hai lần author báo sửa cùng finding mà vẫn không đạt, chuyển người phụ trách quyết định/hỗ trợ. Không vì hết lượt mà ép approve; vẫn nhận finding mới có căn cứ. Phạm vi/quyền xử lý bất đồng được xác nhận trước pilot.

### 6.1. Kiểm tra tầng hiển thị Frontend (Layer & Stacking Context)

Mọi PR chạm bố cục, animation/transition, sticky header, dropdown, toast hoặc modal/dialog phải kiểm tra thang tầng (`z-index`) và ngữ cảnh xếp tầng (`stacking context`):

- **Thang `z-index` chuẩn:** Nền/Artwork (`0–10`) < Nội dung & Dropdown cục bộ (`10–30`) < Sticky Header (`40`) < Toast (`90`, `top >= 88px` dưới header) < Modal/Dialog (`100`) < Native `<dialog>` top layer.
- **Không khóa stacking context vĩnh viễn trên wrapper bố cục:** Không đặt `z-index`, `will-change: transform`, `transform`, `filter`, `contain: paint/layout` hoặc `isolation: isolate` cố định lên container bọc `<Outlet />` hay khung trang ở trạng thái nghỉ (chỉ bật tạm khi animation đang chạy rồi gỡ sạch sau khi kết thúc).
- **Portal cho lớp phủ toàn màn hình:** Mọi modal/dialog tùy chỉnh dùng `position: fixed; inset: 0` bắt buộc render qua `createPortal(..., document.body)` (hoặc native `<dialog>.showModal()`), không render inline bên trong cây DOM chứa artwork nền, sticky header hoặc wrapper chuyển màn.
- **Ca kiểm bắt buộc khi review UI:** Khi mở ít nhất 1 modal/dialog (ví dụ Tạo bộ đề mới, Xóa, Xác nhận), 1 toast thông báo và 1 dropdown trên trang đã cuộn, không được để artwork nền, nút khác hoặc sticky header đè lên modal hay che toast; phát hiện đè layer tính là **blocker (P0)**.

### 6.2. Kiểm tra tính nhất quán và tích hợp hệ thống UI (VCI Rubric)

Mọi PR, thiết kế lại màn hình hoặc lượt review giao diện áp dụng bộ quy chuẩn tại [UI_COHESION_RUBRIC.md](UI_COHESION_RUBRIC.md) (đối chiếu [PAPER_ATELIER_PRIMITIVES_SPEC.md](../ui/PAPER_ATELIER_PRIMITIVES_SPEC.md)) để đánh giá **12 tiêu chí / 6 nhóm** (Token & Scale `T1–T2`, Surfaces & No Box-in-Box `S1–S2`, Card Anti-Proliferation & Hierarchy `C1–C2`, Button Singularity & 6-State `A1–A2`, Functional Atelier Integration & Honest Affordance `E1–E2`, Typography/Copy Rules & Layer Gate `H1–H2`):

- **Chấm điểm & ngưỡng:** mỗi tiêu chí chấm `2` (Pass), `1` (Partial — `P2`), `0` (Fail — `P1`, riêng fail `H2` hoặc lỗi cản tác vụ là `P0`). Tính `VCI (%) = (Tổng điểm / 24) * 100`.
- **Ngưỡng quyết định:** `VCI >= 90%` và `0` lỗi `P0` đạt chuẩn cohesion; `75% <= VCI < 90%` lập finding `P2` cần polish; `VCI < 75%` hoặc có bất kỳ `P0` đề nghị **Request changes** trước khi thêm màn hoặc biến thể mới.
- **Mục tiêu thực hành:** không dùng `raw hex` ngoài token chuẩn, không đẻ thêm biến thể thẻ/nút riêng theo màn, thống nhất một màu Primary CTA (`#304c9d`) và gắn element Paper Atelier trực tiếp vào nền bàn, thanh thao tác và trạng thái chức năng thay vì đặt làm khung trang trí rời.

## 7. Đồng bộ, dùng agent và thử quy trình

Sau khi PR docs được chấp nhận, mỗi owner nhận đúng bản tài liệu theo trạng thái Git của mình, giữ thay đổi đang có; không kéo/checkout đè công việc chưa lưu. Nhánh task cũ phải có docs hoặc nguồn đọc chung đúng phiên bản.

Yêu cầu agent đang mở đọc lại; file vừa đổi không chứng minh agent đã biết. Ghi riêng workflow version/docs commit và PR base/head; không commit SHA của chính file vào file để tạo vòng cập nhật. Head đổi thì packet và review phải chỉ rõ bản mới, không dùng approve/checks của bản cũ làm bằng chứng bản mới đã kiểm.

Hai agent phối hợp qua PR dưới quyền người phụ trách, không cần tự chat với nhau. Tool đọc được GitHub thì đọc thread trực tiếp; nếu không, owner cung cấp đúng nội dung/patch/head và ghi giới hạn. Agent soạn trong convo khi chưa có quyền đăng; có quyền thì thực hiện đúng phạm vi. Không đưa toàn bộ hội thoại riêng hoặc secrets vào PR.

Trước pilot, xác nhận task/PR, hai owner, version, quyền và cách chuyển người khi bất đồng. Pilot cần chứng minh hai bên đọc cùng bản, gói review đủ, finding → sửa → xác minh có bằng chứng chia sẻ được và approve/merge đúng luật. Nếu PR không có bug thì không bịa finding; có thể chạy tình huống giả lập có nhãn riêng và ghi rõ vòng sửa thật chưa được chứng minh.

Ghi kết quả ở kênh/ghi chú nhóm đang dùng: lỗi báo sửa còn tái hiện, lỗi phát hiện muộn, finding thiếu căn cứ, lượt chuyển lời, thời gian/chi phí nếu thực sự đo. Sau đó quyết định sửa/mở rộng. Chưa bật Telaegent, bot, automation hoặc tự merge từ bộ Markdown này.
