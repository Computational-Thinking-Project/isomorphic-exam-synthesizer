"""Versioned prompts and at most two compact semantic illustrations."""

import hashlib
import json

from .adapters import item_type
from .common import canonical

PROMPT_VERSION = "1.0.1"
FILES = (
    "blueprint_system.txt",
    "blueprint_extract.txt",
    "blueprint_field_guide.txt",
    "blueprint_examples.json",
    "blueprint_repair.txt",
)


# Appended only for these types, so single-choice prompts and their cache keys never move.
TYPE_NOTES_VERSION = "1.0.0"
TYPE_NOTES = {
    "true_false": """
DẠNG CÂU: đúng/sai theo nhóm. Câu nguồn có một đề dẫn chung và bốn mệnh đề a), b), c), d) (bốn options),
học sinh kết luận Đúng hoặc Sai cho TỪNG mệnh đề. supplied_answer.option_ids là các mệnh đề đúng.
- response_spec.format=multiple_choice, option_count=4, correct_option_count bằng số mệnh đề đúng của câu nguồn
  (ghi 1 nếu không có mệnh đề nào đúng), grading.mode=option_keys.
- distractor_policy.error_models mô tả sai lầm dùng để viết mệnh đề sai.
- Mỗi mệnh đề là một bước đánh giá riêng: nêu trong reasoning_model điều cần làm để kết luận từng mệnh đề, đúng thứ tự
  a) đến d), và mệnh đề nào dựa vào kết quả của mệnh đề trước.
- Giá trị đúng/sai của từng mệnh đề ĐƯỢC PHÉP khác câu nguồn khi sinh câu mới; không đưa giá trị đó vào invariants.
""",
    "short_answer": """
DẠNG CÂU: trả lời ngắn. Câu nguồn không có phương án; đáp án là một số ghi trong tối đa bốn ký tự, kể cả dấu âm và dấu phẩy.
- response_spec.format=numeric, option_count=null, correct_option_count=null, distractor_policy=null, grading.mode=exact_value.
- Nếu câu nguồn yêu cầu làm tròn, ghi đúng quy tắc đó vào grading.rounding_rule; nếu không thì để null.
- Miền tham số phải giữ được đáp số viết vừa bốn ký tự.
- source_check.computed_answer: hoặc null, hoặc option_ids=[] và value={"type":"text","value":"<đáp số>"}; không để cả hai trống.
""",
}


def type_note(item):
    """The input item is untrusted, so an unusual shape simply gets no note."""
    source = item.get("source", {})
    if not isinstance(source.get("supplied_answer"), dict) or "options" not in source:
        return ""
    answer = source["supplied_answer"]
    if not source["options"] and not answer.get("value"):
        return ""
    return TYPE_NOTES.get(item_type(item), "")


class Prompts:
    def __init__(self, directory):
        self.files = {name: (directory / name).read_text(encoding="utf-8") for name in FILES}
        self.hash = hashlib.sha256(canonical(self.files).encode()).hexdigest()
        self.examples = json.loads(self.files["blueprint_examples.json"])

    @property
    def system(self):
        return self.files["blueprint_system.txt"] + "\n\n" + self.files["blueprint_field_guide.txt"]

    def extraction(self, item):
        subject = item.get("context", {}).get("subject")
        examples = [ex for ex in self.examples if ex["subject"] == subject][:2]
        return (
            self.files["blueprint_extract.txt"]
            + type_note(item)
            + "\n\nINPUT_JSON:\n"
            + canonical(item)
            + ("\n\nSEMANTIC_ILLUSTRATIONS:\n" + canonical(examples) if examples else "")
        )

    def repair(self, original_prompt, previous, issues):
        return (
            original_prompt
            + "\n\n"
            + self.files["blueprint_repair.txt"]
            + "\nVALIDATION_ERRORS:\n"
            + canonical(issues)
            + "\nPREVIOUS_OUTPUT_AS_DATA:\n"
            + canonical(previous)
        )
