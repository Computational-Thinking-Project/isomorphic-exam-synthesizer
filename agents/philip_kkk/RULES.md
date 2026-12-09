# Quy tắc thiết kế và triển khai component

> **Lượt vector migration05/12/2026:** Đọc [điểm vào review hiện hành](../../docs/ui/vector-migration/README.md) trước phần lịch sử bên dưới. Palette vàng–zinc, Inter body, flow và preview tháng10 không phải chỉ dẫn áp dụng cho lượt Paper Atelier mới. Gói hiện chỉ giao review kỹ thuật; không tự đổi giao diện hoặc contract. Các link workspace bên dưới là nguồn lịch sử tùy chọn, không phải đầu vào bắt buộc cho người clone repo.

Cập nhật: **19/10/2026**. Căn cứ: [brief người dùng SRC-001](../../../../context/design/notes/SRC-001-component-brief.md) và yêu cầu lập plan trước triển khai ngày 19/10. Dùng khi thiết kế, review hoặc viết component theo brief này; đặc tả màn cụ thể và chỉ dẫn mới của người dùng được ưu tiên.

## Quy chuẩn Paper Atelier hiện hành (tham chiếu review PR)

Với các màn hình đang triển khai và review trên nhánh `feat/frontend-vector-migration-v2` (từ S00–S04 trở đi), mọi nút CTA Cobalt chính và thông báo trạng thái ngắn phải tuân thủ quy chuẩn tại [README vector-migration](../../docs/ui/vector-migration/README.md#quy-luật-nút-cta-chính-chuẩn-từ-s00):

- **Nút CTA Cobalt chính (chuẩn S00):** Pill `999px`, font `Plus Jakarta Sans` weight `600` (sentence case), nền `#304c9d` (hover `#263f86`), nhấc `-1px` kèm trượt icon mũi tên đi tiếp sang phải `4px`, bóng 2 lớp, focus ring `#304c9d` (`offset: 5px`), giữ guard `:disabled` và `prefers-reduced-motion: reduce`.
- **Thông báo pop-up góc phải trên (`AtelierToast`):** Không đặt banner trạng thái ngắn inline làm đẩy layout; không dùng nút `×` bắt người dùng tự tắt. Áp dụng bảng thời gian tự ẩn (`TOAST_DURATIONS_MS`): `loading` không tự tắt (`null`), `success` `3500 ms`, `info` `4500 ms`, `warning` `6000 ms`, `error` `7000 ms`, toast kèm nút phục hồi `10000 ms`; có thanh đếm ngược `2.5px` và tạm dừng khi `hover` / `focus-within`.
- **Skeleton Loader (`AtelierSkeleton`) & Heads-up Giai đoạn 2–3:** Màn tải dữ liệu dùng `AtelierSkeleton` (`#ece4d3`, trễ `120ms`, `prefers-reduced-motion`, `aria-busy="true"` + `aria-hidden="true"`) thay vì spinner toàn màn. Giai đoạn 1 (S02, S03, S04) đã triển khai; **Giai đoạn 2 (S06, S07, Export)** và **Giai đoạn 3 (Bank, Statistics, Settings, ProtectedRoute)** hiện nằm trong backlog heads-up tại [Quy luật Skeleton Loader](../../docs/ui/vector-migration/README.md#quy-luật-skeleton-loader-chuẩn-paper-atelier-và-heads-up-giai-đoạn-23) để FE dev rà và thay tiếp khi chạm tới từng màn. Không thay spinner trong nút mutation hoặc tiến trình AI/upload (`S05`, `BlueprintStatusCard`).
- **Áp dụng khi review PR (Finding M4):** FE developer / reviewer đối chiếu trực tiếp [Checklist review PR](../../docs/ui/vector-migration/README.md#checklist-review-pr-căn-cứ-ghi-finding-m4); nếu PR còn chèn banner thông báo ngắn inline đẩy dòng, sai phân loại elapsed time, thiếu tạm dừng `hover` / `focus-within`, thiếu guard `loading`, thiếu hiệu ứng CTA Cobalt chuẩn S00, hoặc thêm/giữ spinner quay toàn màn ở các màn đọc dữ liệu (bao gồm khi chỉnh sửa màn thuộc Giai đoạn 2–3) thì lập finding M4 tương ứng để tác giả khắc phục trước khi merge.

## Vai trò và mục tiêu

### Tham chiếu flow hiện hành

Người dùng xác nhận ngày **18/10/2026**: [ui-draft](../../../ui-draft/README.md) hiện là bản gần với flow người dùng nhất. Dùng [bản đồ flow SRC-002](../../../../context/design/notes/SRC-002-ui-draft-flow.md) làm căn cứ khi thiết kế tiếp: **thư viện → xác nhận nguồn → nhập số mã → tạo nháp → duyệt nguồn–mã → rà/chốt/xuất**, và mở lại/nhân bản bản chốt từ thư viện.

Giữ quan hệ tác vụ và trạng thái khi áp dụng các quy tắc trình bày bên dưới. Palette/font/stack cũ, fixture 5 × 2 và nút xuất DOCX mô phỏng của draft không tự trở thành yêu cầu sản phẩm hoặc ghi đè brief hiện hành. Bản tham chiếu chưa đồng nghĩa mọi chi tiết đã được nghiệm thu.

### Cách làm việc

Phân vai theo yêu cầu 20/10/2026: **Designer** chuyên thiết kế/thẩm mỹ, bố cục, typography/màu/tỷ lệ, mockup/spec và review; **FE Developer** chuyên code giao diện/preview, responsive, tương tác và kiểm bản chạy. Hai role dùng chung quy tắc này, Designer bàn giao spec và FE Developer phản hồi giới hạn implementation; không tự mở agent/chat. Giữ giao diện tối giản, tập trung vào typography và tác vụ người dùng; tránh các pattern AI mặc định thiếu căn cứ.

Trước khi triển khai, xác định tên component, ứng dụng/màn đích và tác vụ chính từ yêu cầu hoặc context. Nếu còn thiếu thông tin quyết định phạm vi, hỏi đúng phần còn thiếu.

### Plan trước khi code — 19/10/2026

Với màn mới hoặc redesign thay đổi cấu trúc, dùng [TOOLING.md](../../../TOOLING.md): **brief → draft toàn màn → chọn element trong bố cục → plan triển khai → preview → kiểm/sửa → bàn giao**. Trước khi code cả màn, cần có draft để xem và lựa chọn các element quan trọng, gồm states, nội dung dài, responsive và tiêu chí kiểm. Không chọn những control đẹp rời rạc rồi mới tìm cách ghép thành trang.

Kế thừa quyết định đã chốt; chỉ đưa phương án cho phần còn mở. Ghi rõ đề xuất/đã chọn/đã dựng/đã kiểm cùng căn cứ; không coi im lặng là đồng ý hoặc một checklist là bằng chứng người dùng nghiệm thu. Sửa nhỏ theo hướng đã chọn dùng plan rút gọn, không bắt duyệt lại cả quy trình.

Skill hỗ trợ công việc theo TOOLING, không ghi đè RULES/DESIGN hoặc tự đổi font, icon, palette, stack và motion. Không chạy tất cả skill, tạo master thiết kế cạnh tranh hoặc mở nhiều agent mặc định. TOOLING giữ cách phối hợp, DESIGN tiếp tục giữ thông số cụ thể; plan từng màn giữ lựa chọn của vòng triển khai đó.

## Lựa chọn phong cách theo mục đích

**Trạng thái:** người dùng đã chốt bốn lớp thiết kế ngày **18/10/2026**: Minimalism, workspace theo tác vụ, typography rõ và Flat 2.0. Các nhóm phong cách khác bên dưới chỉ để tham khảo, không phải phương án đang áp dụng. Căn cứ và nguồn đọc tại [SRC-003](../../../../context/design/notes/SRC-003-style-selection.md).

### Phân biệt các lớp quyết định

- **Mục đích:** ai dùng, cần làm xong việc gì, thông tin nào phải đọc/so sánh và thao tác nào dễ sai.
- **Phong cách thị giác:** typography, bảng màu, đường nét, bề mặt, mức trang trí và cảm giác tổng thể.
- **Bố cục/tương tác:** cấu trúc trang, bảng, panel, tab, điều hướng và cách chuyển trạng thái; phải theo flow SRC-002.
- **Design system:** bộ tokens, components, states và hướng dẫn nhất quán. Material, Fluent và Carbon là các design system để tham khảo, không phải ba phong cách độc lập bắt buộc chọn một.

Các nhóm phong cách có thể giao nhau; không chọn chỉ vì tên gọi, xu hướng hoặc ảnh demo đẹp.

### Các nhóm để cân nhắc

| Nhóm | Dấu hiệu nhận biết | Ngữ cảnh có thể phù hợp — gợi ý Designer |
|---|---|---|
| Minimalist | Ít trang trí, ít màu, phân cấp và khoảng trống có chủ đích | Công cụ cần tập trung; vẫn giữ rõ controls, dữ liệu và trạng thái cần thiết |
| Typography-led / Editorial | Chữ và nhịp bố cục dẫn dắt việc đọc; nhấn vai trò nội dung | Trang nội dung, hướng dẫn, tài liệu; dùng có giới hạn trong màn thao tác dày |
| Flat / Flat 2.0 | Bề mặt gọn; Flat 2.0 giữ viền, bóng nhẹ hoặc tín hiệu tương tác khi cần | Form, thư viện, ứng dụng công việc; tránh làm nút/link trông như chữ tĩnh |
| Illustrative / Playful | Minh họa, hình khối và giọng điệu giàu biểu cảm | Onboarding hoặc trải nghiệm thiên về khám phá; cần căn cứ đối tượng sử dụng |
| Skeuomorphic | Gợi vật thể quen thuộc và cách thao tác ngoài đời | Control chuyên biệt hoặc ẩn dụ giúp hiểu tác vụ; không cần mô phỏng vật liệu ở mọi nơi |
| Neumorphic | Bề mặt gần đồng màu, nút lồi/lõm bằng bóng mềm | Chỉ cân nhắc cục bộ sau kiểm contrast và nhận biết tương tác; không đề xuất làm nền cho form/bảng đồ án |
| Glassmorphic | Trong mờ, blur và nhiều lớp | Khu vực trang trí/phân lớp có lý do; không đề xuất cho vùng đọc công thức, editor và bảng duyệt của đồ án |
| Neobrutalist | Viền đậm, màu mạnh, bóng cứng, chữ nổi bật | Trải nghiệm cần cá tính/biểu cảm mạnh; chưa có căn cứ chọn cho workspace duyệt đề |

Đây là danh sách thực hành, không phải phân loại đầy đủ hoặc các nhóm loại trừ nhau. Cột ngữ cảnh là đánh giá Designer, không phải bảo đảm hiệu quả của từng phong cách.

### Hướng đã chốt cho sản phẩm Nhân bản mã đề

| Lớp quyết định | Hướng người dùng đã chốt |
|---|---|
| Diện mạo | Minimalism: ít trang trí, nền trung tính |
| Tổ chức công việc | Workspace: bảng, panel, tab và hành động theo tác vụ |
| Trình bày nội dung | Typography rõ, phân biệt heading, nội dung câu hỏi và thông tin phụ |
| Điều khiển | Flat 2.0: gọn nhưng vẫn nhận biết được nút, ô nhập, tab và trạng thái chọn |

Kết hợp **tối giản về thị giác, workspace tổ chức theo tác vụ, typography rõ và control dễ nhận biết theo Flat 2.0**. Cảm giác hướng đến: bình tĩnh, chính xác, tin cậy. Chưa coi ba tính từ này là kết quả người dùng đánh giá.

- Giáo viên/giảng viên là người dùng trực tiếp: không tự thêm hình ảnh/gamification trẻ em chỉ vì sản phẩm thuộc giáo dục.
- S02: **đã chọn danh sách dạng hàng rộng ngày 18/10/2026** cho preview Dashboard; dễ quét, rõ trạng thái và đường tiếp tục; không thêm KPI/card trang trí để lấp chỗ trống. Xem phạm vi bản dựng tại [REV-001](../../../../context/design/notes/REV-001-login-dashboard-20261018.md).
- S03/S06: ưu tiên chiều rộng đọc, công thức, so sánh nguồn–bản đọc/biến thể và hành động theo đúng phạm vi. Không dùng hero lớn, nền kính hoặc trang trí chen giữa hai vùng đối chiếu.
- S04: một quyết định chính là số mã đề; không kéo dài form để phù hợp một template đẹp.
- S05: tiến độ và đường phục hồi rõ, giữ phân biệt tạo xong với đã duyệt.
- S07/S08: UI thao tác và bản giấy có vai trò riêng; preview mô phỏng bản in phải tôn trọng bố cục xuất, không bê theme trang trí của app vào đề thi.
- Trang giới thiệu/đăng nhập và empty state có thể biểu cảm hơn nếu được giao, nhưng dùng chung hệ tokens và không kéo dài đường vào tác vụ.
- Màu trung tính làm nền; màu trạng thái truyền đạt ý nghĩa cùng nhãn/icon. Màu nhận diện cụ thể còn theo brief và quyết định người dùng, không tự khôi phục xanh lá từ draft.

### Cách dùng khi thiết kế màn mới

1. Ghi người dùng, tác vụ chính, nội dung cần đọc/so sánh và trạng thái có rủi ro hiểu sai.
2. Chọn hướng thị giác cùng mức mật độ và mức biểu cảm; giải thích bằng tác vụ, không chỉ bằng sở thích.
3. Giữ flow SRC-002 và conventions hiện có. Cắt trang trí trước; giữ thông tin, nhãn nút và trạng thái người dùng cần để quyết định.
4. Dùng nội dung thực tế, công thức dài và các trạng thái phụ để kiểm phương án; không dùng quá ít dữ liệu để làm bố cục trông thoáng.
5. Khi cần so phương án, giữ cùng màn, dữ liệu và flow để người dùng thấy khác biệt về phong cách. Ghi rõ đề xuất/chưa chọn/đã chọn; không nhận đã đạt usability trước kiểm.

## Typography

**Lựa chọn mới nhất — 18/10/2026:** người dùng đã chọn **Plus Jakarta Sans cho heading** sau vòng so font [SRC-009](../../../../context/design/notes/SRC-009-heading-fonts.md). Giữ **Inter cho body, bảng, form và controls**. Heading/subheading dùng chung Plus Jakarta Sans; không thêm họ thứ ba cho caption hoặc nhãn.

- Lựa chọn Inter toàn UI ở [SRC-004](../../../../context/design/notes/SRC-004-vietnamese-fonts.md) là lịch sử; phần heading đã được lựa chọn Plus Jakarta Sans mới nhất thay thế. Không tự đổi font bản in hoặc font toán từ quyết định này.
- Dùng thang cỡ chữ rõ ràng: `sm`, `base`, `lg`, `xl`, `2xl`.
- Phân cấp thị giác mạnh bằng font-weight; tránh phụ thuộc vào màu sắc sặc sỡ.
- Kiểm khả năng đọc với nội dung thực tế, chữ tiếng Việt và nội dung dài.

### Áp dụng hệ hai font

- Phân cấp heading bằng size, weight, line-height trong Plus Jakarta Sans; Inter giữ nhịp đọc body/controls. Tên phiên đề là heading trong preview nên cũng dùng Plus Jakarta Sans với cỡ nhỏ hơn tiêu đề trang.
- Đề xuất weight: body 400, label/control 500, heading/subheading 600; chỉ thêm 700 cho tiêu đề cần nhấn. Chưa coi đây là tokens đã chốt hoặc kết quả kiểm đọc.
- UTF-8 là encoding, không bảo đảm font có đủ glyph. Dùng bản font/subset thực sự có tiếng Việt; kiểm dấu trên chữ hoa/thường, dấu kết hợp, đậm/nghiêng nếu dùng, clipping và fallback trên bản chạy thật.
- Phân biệt font giao diện, font nội dung bản in và font toán. Font của renderer công thức phục vụ ký hiệu/bố cục toán; không ép về font UI hoặc chọn font monospace chỉ vì có công thức. Font PDF và renderer cụ thể chưa chốt.

### Tăng sức hút bằng layer và phân cấp chữ — yêu cầu 18/10/2026

- Minimalism vẫn giữ; người dùng yêu cầu bớt plain bằng các lớp bề mặt, đổi màu chữ trong palette, tăng/giảm size và dùng chữ hoa nhiều hơn.
- Dùng các lớp có quan hệ: nền app xám → vùng làm việc trắng → vùng dữ liệu có viền vàng; lớp giấy hình học phía sau form đăng nhập có thể tạo chiều sâu. Không biến mỗi nhóm nội dung thành một card lồng.
- Dùng graphite cho nội dung chính, xám cho thông tin phụ và vàng đậm/nâu vàng sẵn trong palette cho chữ nhấn. Không dùng vàng sáng trên trắng để làm chữ nhỏ; kiểm tương phản theo nền thật ở cả hai theme.
- Chữ hoa/letter-spacing dành cho nhãn ngắn, đầu cột, điều hướng hoặc một phần thông điệp; giữ dấu tiếng Việt. Nội dung dài, tên đề, công thức và nhãn thao tác cần dễ hiểu vẫn dùng kiểu chữ tự nhiên. Không áp capitalize từng từ cho mọi câu tiếng Việt.
- Tăng tương phản cỡ và weight giữa tiêu đề, tên phiên, metadata; không làm tất cả thành chữ đậm hoặc chữ hoa. Layer trang trí không bắt pointer/focus và không che nội dung ở màn nhỏ.

## Màu sắc và theme

**Hướng đã chốt — 18/10/2026:** main vàng dịu, supporting A xanh lam xám, highlight A navy và neutral A trắng–zinc cân bằng. Giữ nền sáng, chữ đủ đậm, layer và viền vàng có chọn lọc. Bốn vai trò và mã màu light được chốt, chưa phải nghiệm thu UI. Các phương án cũ được giữ trong lịch sử nguồn.

- Dùng slate/zinc làm hệ trung tính; màu nhận diện, bổ trợ và highlight có vai trò riêng theo đề xuất bên dưới.
- Tuyệt đối không dùng gradient xanh–tím.
- Quản lý toàn bộ màu sắc qua CSS variables, bao gồm màu chữ, nền, viền, icon và trạng thái tương tác.
- Hỗ trợ light mode và dark mode bằng hệ tokens thống nhất.

### Bốn nhóm màu — phương án mở rộng 18/10/2026

**Đã chốt cả bốn nhóm.** Bảng dưới là quyết định hiện hành; các bảng so A/B/C phía sau giữ lịch sử chọn. [DESIGN — palette đích light đã chốt](DESIGN.md#palette-đích-light-đã-chốt--18102026) tập hợp mã màu, vai trò và ánh xạ triển khai cụ thể.

Người dùng yêu cầu học cách phối màu từ IELTS Online Tests và chia thành main / supporting / highlight / neutral. Dùng bốn nhóm này như quy ước nội bộ về **vai trò**, không phải chuẩn bắt buộc hoặc bốn hue phải khác nhau. Màu nhận diện không bắt buộc chiếm60% diện tích; tỷ lệ60–30–10 chỉ là gợi ý phối thị giác, không áp cứng cho workspace.

**Trạng thái mới nhất:** main vàng dịu, supporting A xanh lam xám, highlight A navy #304C70 và neutral A trắng–zinc đều đã được người dùng chọn; đã áp vào **preview03 Login/Dashboard** trong ui-draft/redesign theo yêu cầu triển khai tiếp. Chữ phụ #6B6B74 và viền control #85858F đã cập nhật. Repo sản phẩm và flow S03–S08 gốc chưa chuyển. Dark supporting/highlight là phương án preview, chưa user chốt. DESIGN mô tả tokens/component bản03; bằng chứng tại REV-004. Sage/teal của SRC-010 và các lựa chọn cũ ở SRC-005 là lịch sử, không tự ghép vào hệ đã chọn.

| Nhóm | Vai trò và light tokens | Dark tokens / cách dùng |
|---|---|---|
| **Main — vàng dịu** | `brand` #F5CE58; `brand-soft` #FEF7DD; `brand-border` #F0D26B; `brand-text` #806411; `on-brand` #3F3F46 | Giữ vàng #F5CE58; nền nhẹ #332B17; viền #8A7029; chữ trên nền nhẹ #EFD78F; chữ trên vàng #27272A. Nhận diện, CTA chính, vùng chọn quan trọng; chữ vàng đậm chỉ nhấn ít từ. |
| **Supporting — xanh lam xám, đã chốt A** | `support-bg` #EDF1F7; `support-line` #D7E0EC; `support-text` #52647B | Dark preview đề xuất #222C3A / #3C4C62 / #B6C5D9, chưa user chọn. Nền giấy, hướng dẫn/mặt icon có chọn lọc; không tô toàn bộ hàng/bảng. |
| **Highlight — navy, đã chốt A** | `highlight` #304C70; `highlight-soft` tái dùng #EDF1F7 | Dark preview đề xuất #AFC9ED, nền nhẹ dùng support-bg. Nhấn chữ/icon/tương tác và focus; CTA chính vẫn vàng. |
| **Neutral — trắng–zinc, đã chốt A** | `canvas` #FAFAFA; `surface` #FFFFFF; `rail` #F4F4F5; `strong` #27272A; `text` #3F3F46; `muted` #6B6B74; `line` #E4E4E7; `control-border` #85858F | Dark neutral giữ bản02; supporting/highlight dark mới chỉ là preview. Neutral tổ chức nền, mặt, chữ và viền. |

**Cách phối:** thử bố cục có khoảng80% neutral /10% main /8% supporting /2% highlight, chỉ là điểm khởi đầu về diện tích màu, không đo pixel hoặc bắt buộc từng màn. Trang đăng nhập có thể biểu cảm hơn; S03/S06 và bản đề vẫn ưu tiên nền đọc trung tính. Không cần hiện đủ bốn nhóm trong mọi component/màn.

1. Một vùng tác vụ chỉ có một hành động chính nổi bật, giữ CTA vàng; action phụ dùng neutral. Supporting tạo chiều sâu, highlight tạo điểm nhìn nhỏ, không cạnh tranh cùng cường độ.
2. Không tô mỗi card/hàng một màu, không thêm dải màu ngẫu nhiên hoặc đổi màu theo thứ tự item. Tránh xanh–tím gradient như brief; không sao hệ quảng cáo/carousel nhiều màu của trang tham chiếu vào workspace.
3. Dashboard: giữ mặt trắng, tìm/lọc và bảng trên cùng trục; supporting ở nav chọn, đầu cột, mặt icon và hướng dẫn; navy cho điểm nhấn/thao tác phụ. Login: lớp giấy xanh lam xám cạnh lớp vàng nhạt, dải quy trình dịu, form trắng/CTA vàng; không thêm khối chỉ để dùng thêm màu. Đã áp trong preview03, không tự mở rộng sang sản phẩm.
4. Viền vàng1px dành cho panel/vùng chọn có ý nghĩa; divider nội bộ vẫn xám. Viền pastel là trang trí, không thay ranh giới input, focus hoặc tín hiệu lỗi cần nhận biết.
5. Dùng chữ graphite hoặc màu chữ chuyên dụng trên nền tint; không tự đặt `muted` xám lên mọi nền pastel. Không dùng chữ trắng trên vàng. Không dùng sage/xanh mực để tự suy ra “đã duyệt/thành công”; các màu semantic error/warning/success/info có tên riêng, nhãn/icon và điều kiện trạng thái.
6. Ánh xạ qua CSS variables theo vai trò và theme; component không ghi hex trực tiếp. Preview03 tiếp tục dùng `accent` cho vàng; `brand-text` riêng cho chữ vàng đậm và `focus` alias highlight navy. Không đổi chữ vàng khi đổi focus; xem ánh xạ tại DESIGN.
7. Khi thử palette mới, kiểm hai màn cùng dữ liệu, light/dark, nội dung dài, hover/focus/selected/disabled/error và reduced motion. Giữ font/layout hiện tại để đánh giá đúng ảnh hưởng của màu trước.

Các cặp màu đục đã tính: supporting A chữ #52647B trên nền #EDF1F7≈5.34:1; chữ graphite trên CTA vàng≈6.89:1. Các phép tính sage/teal/dark trong SRC-010 là bằng chứng của phương án cũ, không đại diện supporting A. Đây là phép tính cặp cố định, **chưa kiểm UI thực**. Văn bản thường cần ít nhất4.5:1, văn bản lớn3:1 theo [WCAG Contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html); trạng thái không truyền đạt chỉ bằng màu theo [WCAG Use of Color](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html).

Căn cứ quan sát, ảnh desktop, phép tính và giới hạn: [SRC-010](../../../../context/design/notes/SRC-010-iot-color-roles.md). Liên hệ học tập đến từ nội dung/tác vụ và ngôn ngữ đồ dùng học tập, không khẳng định một hue làm tăng hiệu quả học.

### Chọn supporting từng bước sau main — 18/10/2026

Supporting là **vai trò hỗ trợ thị giác**, không đồng nghĩa “màu thứ cấp” tạo từ việc trộn hai màu cơ bản. Không có một màu supporting bắt buộc cho vàng. Chọn theo quan hệ hue, độ bão hòa, độ sáng và vai trò trên trang; dùng nền nhạt/ít bão hòa hơn main để vàng tiếp tục dẫn mắt.

**Kết quả:** người dùng đã chọn **A — xanh lam xám** và đã áp light vào preview03. Bảng giữ các phương án đã so để giải thích quyết định; chỉ A được chọn. Dark mapping mới là đề xuất preview, chưa chốt.

| Hướng | Quan hệ với vàng dịu và mục đích | Nền / viền / chữ đề xuất |
|---|---|---|
| **A — xanh lam xám, khuyến nghị khi cần vàng nổi rõ** | Tương phản ấm–lạnh; vùng xanh dịu tạo đối trọng với vàng ấm, vẫn gần hệ zinc. Là phối thích ứng, không gọi đây là cặp bổ túc chính xác. | #EDF1F7 / #D7E0EC / #52647B |
| **B — olive/sage ngả vàng** | Gần hướng tương đồng vàng → vàng–lục; giảm bão hòa để có sắc xanh thực vật dịu. Khác sage xám hơi lạnh ở phương án SRC-010; hướng này nghiêng vàng hơn. | #EEF1E5 / #D9DFC8 / #626D43 |
| **C — kem cát** | Gần đơn sắc vàng với các sắc nhạt, ít bão hòa; liên tục và ấm, nhưng khác biệt với brand-soft ít hơn A/B. | #F4EEE3 / #E4D5BC / #7A684D |
| **D — lavender xám** | Lấy cảm hứng cặp vàng–tím bổ túc trên vòng RYB truyền thống; giảm bão hòa và dùng nền rất nhạt. Có tương phản hue rõ, cần kiểm mức biểu cảm trong workspace. | #F1EDF6 / #DED5EB / #715E86 |

Khái niệm tương đồng/bổ túc theo [Adobe Color Wheel](https://www.adobe.com/uk/creativecloud/design/discover/color-wheel.html), vàng–tím và ấm–lạnh theo [Adobe Complementary Colours](https://www.adobe.com/uk/creativecloud/design/discover/complementary-colors.html). Vòng RYB và mô hình RGB/HSL không cho cùng một phép đối hue; các mã web trên là lựa chọn thích ứng Designer, không khẳng định phép đối màu tuyệt đối.

Lựa chọn A của người dùng thay khuyến nghị sage ban đầu ở SRC-010. Tiếp theo chọn highlight; không tự đổi heading/CTA hoặc gộp các supporting khác vào bản dựng. Chi tiết nguồn và contrast cặp cố định tại [SRC-011](../../../../context/design/notes/SRC-011-supporting-color-options.md).

### Chọn highlight sau supporting A — 18/10/2026

Highlight là vai trò nhấn nhỏ: không bắt buộc thêm hue thứ ba. **Kết quả: người dùng đã chọn A navy #304C70**, tái dùng support-bg #EDF1F7 làm nền nhẹ. Bảng giữ phương án đã so; B/C không được chọn. Căn cứ quan hệ hue/value/saturation từ Adobe tại SRC-011; mã do Designer đề xuất, chưa có dark mapping hoặc UI QA mới.

| Hướng | Màu highlight / nền nhẹ | Lý do thích ứng và giới hạn |
|---|---|---|
| **A — xanh mực navy, khuyến nghị** | #304C70 / tái dùng support-bg #EDF1F7 | Cùng họ xanh lam với supporting, đậm hơn để nhấn; vàng tiếp tục là sắc ấm nhận diện. Không cần thêm họ hue. Dùng cho liên kết, dấu gạch/tab hoặc icon quan trọng có chọn lọc. |
| **B — teal trầm** | #2F6260 / #EAF3F1 | Thêm sắc xanh lục gần họ xanh lam để có khác biệt vừa phải. Đem lại một hue mới; không tự dùng làm nghĩa đã duyệt/thành công. |
| **C — đất nung trầm** | #995333 / #F8EEE8 | Sắc ấm gần vàng/cam, tương phản với supporting lạnh. Tạo điểm nhỏ biểu cảm hơn, cần giữ CTA vàng dẫn mắt và phân biệt với màu lỗi/cảnh báo. |

Chỉ chọn một hướng. Mặc định main CTA vẫn vàng, supporting vẫn là nền dịu; highlight không phủ cả bảng/hàng, không tô mọi heading hoặc tạo nút cùng mức ưu tiên bằng một màu khác. Với chữ đánh dấu kết quả tìm kiếm, có thể giữ nền vàng sẵn có; không buộc mọi kiểu “highlight” phải cùng một hue dù mục đích khác nhau.

Liên kết cần thêm dấu hiệu như gạch chân; tab chọn có đường chỉ báo và trạng thái semantic. Không chỉ đổi màu để thông báo trạng thái ([W3C Use of Color](https://www.w3.org/WAI/WCAG22/Understanding/use-of-color.html)). Preview03 dùng focus navy, tách khỏi brand-text vàng; phải kiểm trên từng nền/state khi mở rộng. Đã quan sát Tab filter navy trong phạm vi REV-004, không suy thành audit toàn flow.

Phép tính cặp chữ/nền đục light và giới hạn ở [SRC-011](../../../../context/design/notes/SRC-011-supporting-color-options.md). A đã được chọn và triển khai trong preview03; chưa user test/acceptance bản dựng.

### Chọn neutral sau main/supporting/highlight — 18/10/2026

Neutral tổ chức nền trang, mặt làm việc, nền phụ, chữ và viền. Độ sáng phân lớp và tương phản chữ quan trọng hơn việc thêm hue. Không làm mọi chữ xám nhạt để tổng thể trông sáng hơn; giữ nền sáng nhưng chữ đủ đậm. **Kết quả: người dùng đã chọn A trắng–zinc cân bằng.** Bảng giữ các hướng đã so; B/C không được chọn, dark mapping mới chưa chốt.

| Vai trò | A — trắng–zinc cân bằng, khuyến nghị | B — xám lạnh hơi xanh | C — xám ấm hơi giấy |
|---|---|---|---|
| Nền trang | #FAFAFA | #F8FAFC | #FAF9F6 |
| Mặt làm việc/form/bảng | #FFFFFF | #FFFFFF | #FFFFFF |
| Nền phụ/rail | #F4F4F5 | #F1F5F9 | #F3F1ED |
| Heading | #27272A | #263244 | #302E2B |
| Nội dung | #3F3F46 | #475569 | #48453F |
| Chữ phụ | #6B6B74 | #5F6F85 | #6E6960 |
| Divider trang trí | #E4E4E7 | #E2E8F0 | #E6E2DA |
| Viền control cần nhận biết | #85858F | #7D8CA1 | #938978 |

- **A, khuyến nghị:** nền gần vô sắc để vàng và xanh giữ vai trò riêng; tiếp nối nền preview hiện tại. Chữ phụ và viền control đề xuất đậm hơn tokens cũ để đọc/rõ trên nền phụ. Đây chưa là thay đổi CSS.
- **B:** cùng hướng lạnh với supporting/navy, tổng thể có sắc xanh rõ hơn. Cần giữ support-bg #EDF1F7 đủ phân biệt theo vai trò, không dùng hai nền nhạt thay nhau ngẫu nhiên.
- **C:** nền hơi ấm gợi giấy, cân với xanh lạnh. Không tăng sắc kem đến mức lẫn với brand-soft #FEF7DD.

Chữ phụ mới trên rail tương ứng A/B/C≈4.80/4.68/4.83:1; viền control trên rail đều vượt3:1 trong phép tính cặp đục. Khi triển khai phải kiểm actual background, hover/selected/disabled, opacity và focus, không suy thành UI đã đạt accessibility. Divider nhạt là trang trí; không thay ranh giới control cần nhận biết. Ngưỡng/chi tiết tại [WCAG Contrast](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html), [Non-text Contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html) và [SRC-011](../../../../context/design/notes/SRC-011-supporting-color-options.md).

A đã được chọn và áp vào preview03 để phần lớn giao diện giữ trắng–xám sáng, supporting thêm một lớp lạnh và navy nhấn nhỏ. Không dùng navy cho toàn bộ body hoặc đổi chữ trên CTA vàng. DESIGN/frontmatter/sidecar cần khớp bản đang chạy; kết luận và giới hạn kiểm xem REV-004.

### RULES và DESIGN: giữ hai vai trò, không tạo bản cạnh tranh

- **RULES.md — nguyên tắc và quyết định:** vì sao thiết kế như vậy, điều cần giữ/tránh và tiêu chí review. Ví dụ CTA chính vàng, viền vàng có chọn lọc, phân cấp bằng chữ, không thêm card cho mọi nhóm. Bảng màu tóm tắt quyết định và liên kết đặc tả; lịch sử đề xuất không đồng nghĩa đã triển khai.
- **project/isomorphic-exam-synthesizer/agents/philip_kkk/DESIGN.md — đặc tả cụ thể:** vai trò/token/mã màu, font-size/weight, spacing, component/state/theme và phạm vi áp dụng để Developer triển khai nhất quán. Bảng palette đã chốt và tokens/component cần khớp preview đang chạy; phân biệt ánh xạ dark đề xuất với phần user đã chọn. Không tạo thêm DESIGN.md cạnh tranh trong context hoặc mỗi thư mục con.
- Đây là cách phân công hai file trong workspace, không phải ý nghĩa bắt buộc của tên file ở mọi dự án. Khi thay đổi hệ đã chọn, cập nhật CSS, frontmatter/component và sidecar cùng lượt để khớp bản chạy, kiểm dark riêng. Chỉ dẫn mới của người dùng được ưu tiên nếu có xung đột.

### Họa tiết học tập — hướng đề xuất

- Dùng nét đơn giản gợi bút, thước, sách/vở; cùng ngôn ngữ nét, ưu tiên nét graphite nhẹ và điểm vàng nhỏ. Ưu tiên icon/vector sẵn có, không tự thêm bộ illustration lớn.
- Đặt trong vùng trống của trang giới thiệu/đăng nhập, header thư viện hoặc empty state. Không phủ sau chữ, bảng, ô nhập, công thức hoặc focus ring.
- Thử độ mờ khoảng 6–10% trên nền phù hợp; đây là mức khởi đầu để kiểm bằng mắt, không là quy chuẩn. Không dùng opacity thấp cho chữ/icon mang thông tin hoặc controls.
- S03/S06 giữ vùng đọc/đối chiếu sạch; S07/S08 không in họa tiết trang trí app vào đề thi. Màn nhỏ có thể ẩn họa tiết khi thiếu chỗ.
- Họa tiết không chuyển động, không bắt tương tác và không tham gia thứ tự bàn phím. Icon trang trí dùng aria-hidden; ảnh thuần trang trí dùng alt rỗng.
- Màu trạng thái có vai trò riêng với màu nhận diện; luôn kèm nhãn/icon. Vàng thương hiệu không tự mang nghĩa cảnh báo: trạng thái cần cảnh báo phải có câu chữ/icon và mức ưu tiên rõ. Không dùng trạng thái duyệt/mất duyệt làm điểm trang trí.

## Khoảng cách và bố cục

- Áp dụng nhịp 4px/8px cho padding, margin và gap.
- Dùng CSS Grid cho bố cục phức tạp; Flexbox cho căn chỉnh tuyến tính.
- Không dùng layout ba card theo mẫu mặc định.
- Sắp xếp nội dung theo thứ tự đọc và mức ưu tiên của tác vụ.

### Bố cục liền mạch, tránh ghép khối theo template

Căn cứ: đã quan sát ảnh thiết kế FluffyWord, KAFI và tiawai; xem [SRC-006–008](../../../../context/design/notes/SRC-006-008-layout-review.md). Các quy tắc dưới là diễn giải Designer để áp vào sản phẩm, chưa phải bằng chứng layout mới đã chạy hoặc được nghiệm thu. Ba nguồn đều có card; không dùng số lượng card để kết luận một giao diện do AI tạo.

1. **Thiết kế toàn trang trước khi chia component.** Xác định tác vụ chính, điều hướng và vùng hỗ trợ trên một bố cục chung. Component trong code không mặc định phải có nền/viền/bo góc riêng trên giao diện.
2. **Mặc định nhóm bằng khoảng cách và chữ.** Heading, toolbar, bảng hoặc danh sách có thể chia sẻ mặt nền. Chỉ thêm khung khi cần nhận biết thực thể độc lập, vùng tương tác/đối chiếu, vùng cuộn hoặc trạng thái riêng.
3. **Dùng chung trục căn chỉnh.** Page title, tìm/lọc và vùng dữ liệu cùng lề; khoảng cách cùng nhịp. Hai panel đối chiếu có quan hệ rõ; không tách chúng bằng những khối tiêu đề/CTA không liên quan.
4. **Phân cấp thay vì chia đều.** Diện tích và mức nhấn theo vai trò nội dung. Một tác vụ so sánh có thể cần hai panel cân nhau; vùng metadata hoặc hành động phụ không cần lớn ngang vùng đọc. Không ép ba ô bằng nhau khi nội dung không tương đương.
5. **Viền vàng có chọn lọc.** Theo hướng người dùng muốn, có thể dùng viền vàng mảnh cho panel dữ liệu/đối chiếu hoặc khối cần tách. Giữ nhóm bên trong mở hoặc có divider nhẹ; không bọc riêng heading, bộ lọc, từng câu mô tả và mỗi row bằng nhiều lớp khung vàng. Không vừa lồng nền, viền dày, bóng mạnh cho mọi cấp.
6. **Nền và nhận diện liên tục.** Dùng hệ trắng–xám sáng, điểm vàng, Plus Jakarta Sans heading và Inter body nhất quán. Họa tiết văn phòng phẩm cùng nét, ở vùng trống; không đổi màu nền đột ngột ở mọi section để tạo cảm giác có thiết kế. Không sao chép logo/mascot/asset hoặc gradient/font của nguồn.
7. **Thay đổi nhịp theo tác vụ.** Trang giới thiệu/đăng nhập có thể giàu hình hơn. S02 ưu tiên tìm/tiếp tục; S03/S06 ưu tiên đối chiếu; S07/S08 ưu tiên bản giấy. Không áp landing page vào editor hoặc màn duyệt.
8. **Hành động đi cùng đối tượng.** CTA chính đúng nơi ra quyết định; hành động theo câu/mã không trôi thành khối rời. Giữ nguồn, mã và ngữ cảnh theo flow đã chốt; không cần thêm modal hoặc bước chỉ để chia layout.
9. **Phân biệt liền mạch với animation.** Ảnh chỉ cho đánh giá bố cục tĩnh. Khi triển khai phải kiểm đổi tab/giữ lựa chọn, tải dữ liệu và ổn định bố cục; không thêm animation cuộn hàng loạt để che cấu trúc rời rạc. Quy tắc transform/opacity và reduced motion vẫn áp dụng.

**Ví dụ áp dụng:** S02 là một vùng thư viện gồm tiêu đề/CTA → tìm/lọc → bảng, không cần ba card lồng; S03/S06 là workspace hai vùng đọc có quan hệ, các phần đáp án/rules dùng typography và divider bên trong; S04 giữ một form gọn đúng một quyết định.

**Cách tự review:** xem cả trang với dữ liệu thực; kiểm trục đọc, nội dung dài và các trạng thái. Với mỗi đường bao, nêu được nó tách đối tượng/tác vụ gì. Nếu bỏ khung mà nhóm vẫn rõ, ưu tiên cách trình bày nhẹ hơn. Đây là tiêu chí review, không phải quy định cấm mọi card hoặc ép một số lượng khung cố định.

## Tương tác

- Có trạng thái `hover`, `focus-visible` và `active` phù hợp với control.
- Dùng transition 300ms với cubic-bezier; chọn hệ số phù hợp cho component cụ thể.
- Chỉ animate `transform` và `opacity`; khai báo rõ thuộc tính transition.
- Giữ focus dễ thấy ngay khi điều hướng bằng bàn phím; hỗ trợ `prefers-reduced-motion` để giảm hoặc tắt chuyển động.

## Khả năng tiếp cận

- Đảm bảo Accessible UI và dùng ARIA đúng vai trò, trạng thái, hành vi.
- Ưu tiên HTML semantic; control có tên truy cập rõ ràng và dùng được bằng bàn phím.
- Kiểm khả năng đọc và nhận biết trạng thái ở cả hai theme; không dùng màu làm tín hiệu duy nhất.
- Chỉ kết luận đạt các tiêu chí accessibility đã được kiểm thực tế.

## Trạng thái component

- **Loading:** skeleton loaders phản ánh cấu trúc nội dung đang chờ.
- **Empty:** thông báo rõ chưa có dữ liệu; hành động tiếp theo phù hợp tác vụ nếu có.
- **Error:** thông báo dễ hiểu; cách phục hồi hoặc thử lại khi chức năng hỗ trợ.
- Thể hiện đầy đủ trạng thái có dữ liệu và các trạng thái tương tác liên quan.

## Yêu cầu kỹ thuật và đầu ra

- React + TypeScript + Tailwind CSS + Lucide Icons.
- Code sạch; chia component nhỏ khi có trách nhiệm riêng hoặc cần tái sử dụng.
- Khi được giao code, trả về code đầy đủ trong phạm vi component, giải thích ngắn và nêu giới hạn kiểm thực tế.
- Nếu tích hợp vào repo hiện hữu, kiểm hướng dẫn và conventions của repo. Brief TypeScript không tự động cho phép migration toàn repo JS/JSX.

## Nguồn và mức bằng chứng

Typography, palette, tokens, dark mode, spacing, layout, thời lượng/thuộc tính animation, stack và ba trạng thái phụ là yêu cầu trực tiếp từ brief. Các chi tiết semantic HTML, kiểm tiếng Việt/nội dung dài, focus tức thời, reduced motion và phục hồi lỗi là diễn giải triển khai của Designer.

Đây là bộ quy tắc để áp dụng; chưa phải bằng chứng đã xem video, đã triển khai hoặc đã duyệt một giao diện. Ghi nhận review theo đúng màn, phiên bản, trạng thái và kích thước thực sự đã kiểm.
