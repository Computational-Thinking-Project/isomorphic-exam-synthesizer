# Bộ quy chuẩn đánh giá tính nhất quán UI (VCI Rubric)

| Thông tin | Giá trị |
|---|---|
| Phiên bản | **v1.0**, chốt ngày **14/12/2026** |
| Phạm vi áp dụng | Mọi PR, bản thiết kế và lượt review giao diện frontend Exam Mirror trên **Desktop-only** (`1440×915`, `1366×768`, `1280×720`) |
| Tài liệu liên kết | [WORKFLOW.md (§6.1–§6.2)](WORKFLOW.md) — [TEMPLATES.md (M4/M5)](TEMPLATES.md#m4) — [PAPER_ATELIER_PRIMITIVES_SPEC.md](../ui/PAPER_ATELIER_PRIMITIVES_SPEC.md) — [vector-migration README](../ui/vector-migration/README.md) |

Bộ quy chuẩn này dùng để phát hiện và chặn tình trạng **phân mảnh hệ thống (UI fragmentation / design drift)**: nhiều kiểu thẻ rời rạc, lạm phát CSS cục bộ, nút hành động chính tranh vai màu sắc, và element Paper Atelier đứng tách rời khỏi nền bàn và chức năng thật.

---

## 1. Nền tảng chuẩn quốc tế tham chiếu

Chốt đối chiếu từ 4 bộ quy chuẩn công nghiệp (ghi nhận tại `context/design/SOURCES.md` — `SRC-025`, 14/12/2026):

1. **Nielsen Norman Group (NN/g)** — *Heuristic #4 (Consistency & Standards — Internal vs. External)*, *Heuristic #8 (Aesthetic & Minimalist Design)*, *Visual Hierarchy*, *Card UI Guidelines*:
   - Cùng hành động phải thống nhất hình thái, màu và vị trí trên mọi màn (**Internal Consistency**).
   - Tránh "bức tường thẻ ngang hàng" (wall of equal tiles), giảm nhiễu viền/bóng thừa, phân rõ thẻ tương tác với khối chỉ hiển thị.
2. **Material Design 3 (Google M3)** — *Surfaces, Tonal Elevation & Containment*:
   - Phân tầng bề mặt bằng vai trò và sắc độ (**Tonal Surface Hierarchy**) thay vì đóng hộp trắng/viền bóng cho mọi khối thông tin.
   - Tách rõ 4 lớp vật liệu: *Canvas (nền bàn)* → *Band (dải phân khu/toolbar)* → *Sheet (tờ nội dung)* → *Inset (khối phụ lồng phẳng)*.
3. **Brad Frost** — *Interface Inventory (Atomic Design Audit)*:
   - Kiểm kê toàn bộ biến thể thẻ, nút, input, badge theo họ component và áp nguyên tắc **De-duplication / Pattern Reduction**: không tạo class cục bộ nếu chỉ lệch vài pixel bo góc, padding hoặc mã màu gần giống token sẵn có.
4. **ISO 9241-110** — *Interaction Principles (Conformity with User Expectations, Self-Descriptiveness, Suitability for Tasks)*:
   - Kiểm soát **Anti-Proliferation** (mở rộng qua slot/variant thay vì nhân bản thẻ mới cho từng màn) và **Affordance trung thực** (vật thể trang trí không được giả hiệu ứng nút bấm).

---

## 2. Thang chấm điểm & Ngưỡng quyết định (VCI — Visual Cohesion Index)

Mỗi tiêu chí trong 12 tiêu chí bên dưới được chấm theo thang **3 mức**:

| Mức chấm | Điểm | Ý nghĩa và phân loại finding |
|---|---:|---|
| **Pass** | **2** | Tuân thủ đúng token, primitive, vai trò màu, affordance và quy tắc dự án; không drift. |
| **Partial** | **1** | Lệch nhẹ cục bộ (`P2` — non-blocking, ví dụ sót 1–2 raw hex cũ hoặc lệch nhẹ spacing), chưa phá vỡ nhịp chung. |
| **Fail** | **0** | Vi phạm hệ thống (`P1` — hoặc **`P0` nếu fail `H2` hoặc cản tác vụ chính**): tạo họ thẻ/nút song song, sai màu Primary CTA, nền đứt gãy, trang trí giả bấm được. |

$$\text{VCI (\%)} = \frac{\sum \text{Điểm đạt được}}{12 \times 2} \times 100 = \frac{\sum \text{Điểm đạt được}}{24} \times 100$$

| Ngưỡng VCI & Blocker | Kết luận Reviewer | Hành động bắt buộc |
|---|---|---|
| **VCI >= 90%** (`>= 22/24`) và **0 lỗi `P0`** | **Đạt chuẩn Cohesion** | Được phép thông qua phần UI Cohesion (vẫn kèm các kiểm chứng chức năng/test khác theo quy trình). |
| **75% <= VCI < 90%** (`18–21/24`) và **0 lỗi `P0`** | **Drift nhẹ (Conditional)** | Lập finding cụ thể theo mã tiêu chí (`T1`, `A1`, ...) để tác giả polish trước mốc release hoặc trong cùng PR nếu phạm vi nhỏ. |
| **VCI < 75%** (`< 18/24`) hoặc **có bất kỳ lỗi `P0`** | **Đứt gãy hệ thống — Request changes** | Chặn merge. Không thêm màn/biến thể mới cho tới khi quy về bộ Token & Primitive chuẩn tại [PAPER_ATELIER_PRIMITIVES_SPEC.md](../ui/PAPER_ATELIER_PRIMITIVES_SPEC.md). |

---

## 3. Bảng kiểm 12 tiêu chí (6 nhóm)

| Mã | Nhóm | Tiêu chí kiểm tra bắt buộc (`Pass = 2` khi...) | Mức lỗi nếu `Fail` |
|---|---|---|---|
| **T1** | **Token Singularity** | 100% màu nền, chữ, viền, bóng trong phạm vi chạm dùng từ **1 bộ semantic token thống nhất** (`--atelier-*` hoặc alias chuẩn); không thêm raw hex tự chế hay hệ token song song. | `P1` |
| **T2** | **Radius & Spacing Scale** | Chỉ dùng **4 bậc bo góc** cố định (`12px` control/inset, `18px` paper sheet, `24px` stage/modal/band, `999px` pill) và nhịp khoảng cách 4/8pt. | `P2` |
| **S1** | **Canvas & Band Integration** | Màn hình tuân thủ kiến trúc **Nền bàn `#f7f3e8` → Dải phân khu (`linen`/`walnut` + seam `1px`) → Tờ nội dung**; không đột ngột đổi chất liệu nền giữa các route cùng workspace. | `P1` |
| **S2** | **No Box-in-Box (Containment)** | Không bọc thẻ nổi (viền + bóng) lồng trong thẻ nổi khác; tách nhóm phụ bằng khoảng trắng, đường seam, dải nền `linen` hoặc khối `inset` phẳng. | `P1` |
| **C1** | **Card Anti-Proliferation** | Không tạo class thẻ mới riêng theo màn nếu đã có một trong 4 Surface Primitives chuẩn (`AtelierCanvas`, `AtelierBand`, `AtelierSheet`, `AtelierRow` / `AtelierInset`). | `P1` |
| **C2** | **Internal Card Hierarchy** | Mỗi thẻ giữ thứ tự quét rõ (`Tiêu đề → Nội dung chính → Metadata/Action`); không nhồi dày badge/viền làm mọi phần tử tranh nhau sự chú ý. | `P2` |
| **A1** | **Button Role Singularity** | Toàn app thống nhất **1 màu và 1 hình thái** cho mỗi bậc nút: Cobalt (`#304c9d`) duy nhất cho Primary CTA trên nền sáng, tối đa 1 nút Primary khả dụng/vùng; Walnut (`#3d291a`) chỉ cho cấu trúc thứ cấp / active chrome. | `P1` |
| **A2** | **6-State Completeness** | Mọi control tương tác tái dùng component/class chuẩn có đủ 6 trạng thái (`Default`, `Hover`, `Active`, `Focus-visible`, `Loading`, `Disabled`) và tôn trọng `prefers-reduced-motion`. | `P1` |
| **E1** | **Functional Atelier Integration** | Element Atelier (dải linen/walnut, seam, crop-marks, medallion, seal, tờ giấy, thanh nhấn cạnh trái) gắn trực tiếp với **chức năng, điều hướng hoặc trạng thái thật**, không đứng rời làm khung trang trí. | `P1` |
| **E2** | **Honest Affordance & Zero Dead Style** | Vật thể trang trí tắt `pointer-events` / `cursor: default`, không có hiệu ứng nhấc giả bấm được (ISO 9241-110); không để lại CSS selector chết (`0` chỗ dùng) khi refactor. | `P2` |
| **H1** | **Typography & Project Rules** | Dùng chữ thẳng `Plus Jakarta Sans` trên màn chức năng (`S05–S08`), không italic trang trí; **`0` dấu chấm giữa `U+00B7` thêm mới**; chữ tiếng Việt có dấu và công thức KaTeX không vỡ dòng. | `P1` |
| **H2** | **Layer & Portal Gate** | Thỏa [WORKFLOW.md §6.1](WORKFLOW.md#61-kiểm-tra-tầng-hiển-thị-frontend-layer--stacking-context): kiểm mở >= 1 modal, 1 toast (`top >= 88px`), 1 dropdown khi cuộn; không đè layer. | **`P0`** |

---

## 4. Dấu hiệu kiểm nhanh trên code & trình duyệt (Reviewer Quick Audit)

Reviewer chạy các bước rà nhanh sau trên diff hoặc nhánh PR trước khi chấm VCI:

1. **Rà token & raw hex mới thêm:** tìm `#[0-9a-fA-F]{3,8}`, `bg-[#`, `border-[#`, `text-[#`, `bg-white` trong diff JSX/CSS mới. Nếu không thuộc token file chuẩn hoặc file print PDF chuyên biệt → trừ điểm `T1`.
2. **Rà lạm phát bo góc & họ thẻ mới:** kiểm tra có khai báo thêm class thẻ kiểu `*-card`, `*-panel`, `*-box`, `*-ticket` với `border-radius` ngoài 4 bậc `{12px, 18px, 24px, 999px}` không (`T2`, `C1`).
3. **Rà xung đột Primary CTA:** mở các màn chạm tới trong diff, đếm số nút nổi bật nền đặc trên cùng một khung nhìn/vùng tác vụ. Nếu có nút Primary dùng màu Walnut bên cạnh màn khác dùng Cobalt, hoặc có >= 2 nút Cobalt tranh nhau cùng vùng → `A1 = 0`.
4. **Rà box-in-box & element rời rạc:** quan sát viewport `1440×915`, `1366×768`, `1280×720`. Kiểm tra thanh filter/search/action đã ngồi trực tiếp trên dải nền/canvas hay bị nhốt thêm trong thẻ nổi phụ (`S1`, `S2`, `E1`), và rê chuột lên phần minh họa nền để chắc không có hover pop-out giả nút bấm (`E2`).
5. **Rà quy tắc chữ, `U+00B7` và Layer:** quét diff tìm ký tự `U+00B7`, `italic` ở `S05–S08` (`H1`), và mở modal + toast + dropdown khi trang đã cuộn để kiểm §6.1 (`H2`).
6. **Ghi chú migration theo lộ trình:** Nếu PR đang triển khai từng đợt trong [PAPER_ATELIER_PRIMITIVES_SPEC.md](../ui/PAPER_ATELIER_PRIMITIVES_SPEC.md), reviewer chấm VCI **trong phạm vi màn/component PR chạm vào**, đồng thời nêu rõ phần màn cũ chưa migrate là giới hạn ngoài phạm vi PR (trừ khi PR tự làm phát sinh phân mảnh mới).

---

## 5. Mẫu bảng chấm VCI gắn vào Review M4

Copy đoạn dưới đây vào cuối phần review theo mẫu `M4` tại [TEMPLATES.md](TEMPLATES.md#m4):

```markdown
### VCI Audit Summary (Head: <SHA>)
- Phạm vi màn / kích thước đã kiểm: <S02, Bank... @ 1440x915, 1366x768, 1280x720>
- Bằng chứng: <đọc tĩnh diff / live browser + screenshot / chưa kiểm runtime>

| Nhóm | Điểm (`Mã: điểm`) | Ghi chú ngắn / Finding liên quan |
|---|---|---|
| Token & Scale (`T1`, `T2`) | `<x>/4` (`T1: ?, T2: ?`) | |
| Surfaces (`S1`, `S2`) | `<x>/4` (`S1: ?, S2: ?`) | |
| Cards (`C1`, `C2`) | `<x>/4` (`C1: ?, C2: ?`) | |
| Actions (`A1`, `A2`) | `<x>/4` (`A1: ?, A2: ?`) | |
| Integration (`E1`, `E2`) | `<x>/4` (`E1: ?, E2: ?`) | |
| Rules & Layer (`H1`, `H2`) | `<x>/4` (`H1: ?, H2: ?`) | |
| **Tổng VCI** | **`<sum>/24 (<pct>%)`** | **Blocker P0:** `<0 / có Fxx>` — **Kết luận:** `<Đạt >=90% / Drift nhẹ / Request changes>` |
```
