# Kiểm định LaTeX và đáp số của biến thể AI

- Phụ trách đề xuất: Quỳnh. Reviewer đề xuất: Tâm cho bộ kiểm và Đạt cho pipeline AI.
- Nhánh: `fix/generation-latex-answer-validation` → `dev`. Base `f52a396`. Quy trình [v0.1 proposed](../review/WORKFLOW.md) và [mẫu M2](../review/TEMPLATES.md#m2).
- Đầu vào: báo lỗi 10/12/2026 và ca tái hiện trên Review trước shuffle. Mã 101, câu 1 chọn `B = 2` với `a + b = 4`, trong khi lời giải kết luận GTNN là `1`. Ảnh và payload gốc giữ trong trao đổi của nhóm.

| Lỗi | Đầu vào và phạm vi | Đầu ra cần kiểm |
|---|---|---|
| Bug 1 | Candidate AI có lệnh LaTeX thiếu dấu bọc. [PR #162](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/162) đã thêm fallback hiển thị. Kiểm thân câu, phương án và lời giải trong backend. | Thân câu hoặc phương án lỗi kích hoạt retry sinh candidate. Lỗi chỉ ở lời giải dùng `solution_latex` để sửa lời giải. Cú pháp đã bọc và văn bản thường vẫn hợp lệ. |
| Bug 2 | Dạng GTNN của `1/x + 1/y` với hai biến dương và tổng là số nguyên dương. Report hiện kiểm key khớp nội dung option nhưng dạng này rơi vào fallback. | Đối chiếu đáp số với `4/S` bằng số hữu tỉ. Kết quả sai phát sinh `answer_verified` thất bại và retry hiện có. Dạng chưa xác minh được giữ cảnh báo cho giáo viên. |

Hai commit đi theo thứ tự Bug 1 và Bug 2. Kiểm hồi quy bằng Gemini giả lập với bộ kiểm thật. Phạm vi PR là backend validator và các test liên quan. Các câu hỏi về phạm vi hoặc input bổ sung sẽ trao đổi trong Conversation của PR.
