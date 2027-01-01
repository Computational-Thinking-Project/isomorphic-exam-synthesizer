"""Build repair guidance from typed worker evidence, never from log text."""

from app.models.generation import ValidationReport

Feedback = list[dict[str, str]]


def schema_feedback(code: str) -> Feedback:
    if code == "ANSWER_FORMAT_INVALID":
        return [{"check": "answer_format", "code": code,
                 "message": "answer phải là số tối đa bốn ký tự, tính cả dấu âm và dấu phẩy. "
                            "Đổi dữ kiện hoặc thêm quy tắc làm tròn vào đề."}]
    return [{"check": "output_schema", "code": code,
             "message": "Xuất đúng một JSON theo schema, đủ trường, đúng kiểu và escape LaTeX."}]


_TYPED_MESSAGES = {
    "no_duplicates": "Bốn mệnh đề phải khác nhau về nội dung. Viết lại mệnh đề bị trùng.",
    "answer_recomputed": "Hệ thống tính lại và thấy kết luận chưa đúng: {detail} Giải lại từ đầu rồi mới kết luận.",
    "solution_latex": "Trong explanation, bọc TOÀN BỘ công thức trong một cặp $...$, ví dụ $V(x)=x(12-2x)^2$. {detail}",
    "answer_consistency": "Bước giải cuối không dẫn tới đáp số đã ghi: {detail}",
    "solution_arithmetic": (
        "{detail} Tính lại bước này, sửa cả đáp số hoặc mệnh đề dựa vào nó. "
        "Với tích phân của trị tuyệt đối: tìm nghiệm của biểu thức bên trong thuộc đoạn, tách tích phân tại các "
        "nghiệm đó, tính từng phần rồi cộng lại; nên chọn dữ kiện để các nghiệm là số nguyên."
    ),
    "answer_rounding": "Đáp số không khớp giá trị chính xác hoặc quy tắc làm tròn: {detail}",
}


def validation_feedback(report: ValidationReport, previous: Feedback, duplicate: bool, typed: bool = False) -> Feedback:
    result: Feedback = []
    for check in report.failures:
        row = {"check": check.check_name, "code": check.status or "failed",
               "message": (check.detail or "")[:1000]}
        if check.check_name == "generated_math_delimiters":
            row.update(field=check._format_field, issue=check._format_issue,
                       message="Kiểm tra escape JSON, bọc công thức bằng cặp $ cân bằng, không lồng delimiter.")
            if check._format_issue == "drafting_note":
                row["message"] = (
                    "Chỉ ghi nội dung hoàn chỉnh của câu hỏi. Bỏ mọi ghi chú nháp, tên giữ chỗ và mũi tên ->; "
                    "chữ tiếng Việt trong công thức phải nằm trong \\text{...}."
                )
        elif check.check_name == "solution_notes":
            row["message"] = (
                (check.detail or "")[:300] + " Giải lại từ đầu trong draft cho tới khi đúng, rồi chỉ chép bản cuối "
                "vào lời giải. Đáp án phải theo đúng bản cuối đó."
            )
        elif (typed or check.check_name == "solution_arithmetic") and check.check_name in _TYPED_MESSAGES:
            row["message"] = _TYPED_MESSAGES[check.check_name].format(detail=(check.detail or "")[:300])
        elif check.check_name == "no_duplicates":
            row["message"] = "Thay phương án nhiễu trùng giá trị rồi kiểm tra lại cả sáu cặp và đáp án đúng."
        elif check.check_name in {"answer_consistency", "answer_recomputed"}:
            row["message"] = (
                "Đáp án được gán không khớp giá trị đúng: " + (check.detail or "")[:300]
                + " Giải lại từ đầu, chọn correct_key là phương án bằng đúng kết quả, "
                "và bảo đảm kết quả đúng có trong bốn phương án."
            )
        elif check.check_name == "parameter_bounds" and check.errors:
            row["message"] = (
                "Số liệu nằm ngoài miền Blueprint cho phép: " + "; ".join(check.errors)[:500]
                + " Chọn lại số trong miền đó rồi giải lại."
            )
        elif check.check_name == "answer_verified":
            row["message"] = "Giải lại theo miền đã cho, loại nghiệm ngoại lai rồi đối chiếu đáp án và lời giải."
        result.append(row)
    for blocker in report.checks:
        if not blocker._blocks_aggregate or blocker.check_name != "no_duplicates":
            continue
        pairs = sorted({"AB", "AC", "AD", "BC", "BD", "CD"}.intersection(blocker._unparsed_pairs))
        if not pairs:
            if set(blocker._pair_reasons) == {"relation"}:
                result.append({"check": "no_duplicates", "code": "relation",
                               "message": "Dùng cùng cách viết cho cả bốn phương án. Kiểm tra miền và đầu mút."})
            continue
        common = set("ABCD").intersection(*map(set, pairs))
        hint = {"check": "no_duplicates", "code": "unparsed", "pairs": ",".join(pairs)}
        if len(common) == 1:
            hint["suspected_option"] = common.pop()
        repeated = any(all(old.get(k) == v for k, v in hint.items()) for old in previous)
        hint["message"] = (
            "Cách viết cũ vẫn chưa xác minh được. Chọn phương án nhiễu khác nếu được phép, giữ nguyên mục tiêu."
            if repeated else
            "Kiểm tra các cặp chưa xác minh. Nếu có hiệu tập hợp, thử hợp khoảng tương đương trên đúng miền."
        )
        result.append(hint)
    if duplicate:
        result.append({"check": "duplicate_candidate", "code": "unchanged_question", "message": (
            "Câu này trùng câu nguồn hoặc trùng câu của mã đề khác; chỉ đổi phương án nhiễu hay cách viết công thức "
            "thì vẫn là trùng. Đổi ít nhất hai số liệu trong đề (hoặc ngữ cảnh, nếu Blueprint không cho đổi số), "
            "rồi giải lại từ đầu."
        )})
    return result
