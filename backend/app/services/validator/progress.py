"""Bounded progress markers shared with a single isolated worker, even on timeout."""

from time import perf_counter
from typing import Any

STAGES = ("dispatch", "entered", "syntax", "logic", "cas", "answer",
          "alternative_1", "alternative_2", "alternative_3", "alternative_4", "rules", "done")
_marks: Any = None


def attach(marks: Any) -> None:
    global _marks
    _marks = marks


def mark(stage: str) -> None:
    if _marks is not None:
        _marks[STAGES.index(stage)] = perf_counter()


def snapshot(marks: Any, end: float) -> dict[str, str | int]:
    previous = 0.0
    last = "unknown"
    fields: dict[str, str | int] = {}
    for stage, stamp in zip(STAGES, marks, strict=True):
        if not previous < stamp <= end:
            continue
        if previous:
            fields[last + "_ms"] = round((stamp - previous) * 1000)
        last, previous = stage, stamp
    if previous:
        fields[last + "_ms"] = round((end - previous) * 1000)
    fields["last_stage"] = last
    return fields
