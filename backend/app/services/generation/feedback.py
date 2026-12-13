"""Build repair guidance from typed worker evidence, never from log text."""

from app.models.generation import ValidationReport

Feedback = list[dict[str, str]]


def schema_feedback(code: str) -> Feedback:
    return [{"check": "output_schema", "code": code,
             "message": "Xuất đúng một JSON theo schema, đủ trường, đúng kiểu và escape LaTeX."}]


def validation_feedback(report: ValidationReport, previous: Feedback, duplicate: bool) -> Feedback:
    result: Feedback = []
    for check in report.failures:
        row = {"check": check.check_name, "code": check.status or "failed",
               "message": (check.detail or "")[:1000]}
        if check.check_name == "generated_math_delimiters":
            row.update(field=check._format_field, issue=check._format_issue,
                       message="Kiểm tra escape JSON, bọc công thức bằng cặp $ cân bằng, không lồng delimiter.")
        elif check.check_name == "no_duplicates":
            row["message"] = "Thay phương án nhiễu trùng giá trị rồi kiểm tra lại cả sáu cặp và đáp án đúng."
        elif check.check_name in {"answer_consistency", "answer_recomputed"}:
            row["message"] = (
                "Đáp án được gán không khớp giá trị đúng: " + (check.detail or "")[:300]
                + " Giải lại từ đầu, chọn correct_key là phương án bằng đúng kết quả, "
                "và bảo đảm kết quả đúng có trong bốn phương án."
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
        result.append({"check": "duplicate_candidate", "code": "unchanged_question"})
    return result
