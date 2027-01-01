"""Hand check: compare the system's answer keys with two people, and compute their agreement.

    python hand_check.py RUN_DIR

Reads generation.json, answers.csv and ratings.csv in RUN_DIR; writes metrics.json and items.csv there.
Standard library only, no API calls.
"""

import csv
import json
import sys
from collections import Counter
from pathlib import Path

from metrics import percentile, wilson

GRADERS = ("1", "2")
CRITERIA = ("goal", "method", "workload", "distractors")
LEVELS = ("PASS", "MINOR", "MAJOR", "CRITICAL")
TYPES = {"I": "single_choice", "II": "true_false", "III": "short_answer"}


def kappa(first: list[str], second: list[str]) -> float | None:
    """Cohen's kappa, unweighted. None when both people used one and the same level throughout."""
    n = len(first)
    if not n:
        return None
    observed = sum(a == b for a, b in zip(first, second)) / n
    expected = sum(first.count(v) * second.count(v) for v in set(first) | set(second)) / (n * n)
    return None if expected == 1 else round((observed - expected) / (1 - expected), 2)


def part(correct: int, total: int) -> dict:
    return {"correct": correct, "total": total, "ci95": wilson(correct, total)}


def read_csv(path: Path) -> list[dict]:
    with path.open(encoding="utf-8", newline="") as handle:
        return list(csv.DictReader(handle))


def read_answers(rows: list[dict]) -> dict[str, dict]:
    """One entry per question; the four statements of a true/false question are joined into one key like TFTT."""
    questions: dict[str, dict] = {}
    for row in rows:
        number, statement = row["question"], ""
        if number.startswith("II."):
            number, statement = number[:-1], number[-1]
        entry = questions.setdefault(number, {"source": row["source"], "1": "", "2": "", "statements": ""})
        entry["statements"] += statement
        for grader in GRADERS:
            if not row[f"answer_{grader}"]:
                raise ValueError(f"{row['question']}: grader {grader} left it blank")
            entry[grader] += row[f"answer_{grader}"]
    for number, entry in questions.items():
        if number.startswith("II.") and entry["statements"] != "abcd":
            raise ValueError(f"{number}: expected statements a-d in order")
    return questions


def self_checked(variant: dict) -> bool:
    """True when the app recomputed the answer by itself."""
    return any(c["name"] in ("answer_recomputed", "answer_verified") and c["status"] == "verified" for c in variant["checks"])


def main(run_dir: str) -> dict:
    run = Path(run_dir)
    runs = json.loads((run / "generation.json").read_text(encoding="utf-8"))["runs"]
    variants = {r["seed_id"]: r["variants"][0] for r in runs}
    questions = read_answers(read_csv(run / "answers.csv"))
    ratings = {(r["question"], r["grader"]): r for r in read_csv(run / "ratings.csv")}
    if sorted(q["source"] for q in questions.values()) != sorted(variants):
        raise ValueError("answers.csv and generation.json do not cover the same source questions")

    items = []
    for number, entry in questions.items():
        variant = variants[entry["source"]]
        key = variant["candidate"]["correct_key"]
        item = {"question": number, "source": entry["source"], "type": TYPES[number.split(".")[0]], "system_key": key,
                "answer_1": entry["1"], "answer_2": entry["2"], "correct_1": entry["1"] == key, "correct_2": entry["2"] == key,
                "self_checked": self_checked(variant)}
        used = []
        for grader in GRADERS:
            for criterion in CRITERIA:
                level = ratings[number, grader][criterion]
                applies = criterion != "distractors" or item["type"] == "single_choice"
                if (level not in LEVELS) if applies else level:
                    raise ValueError(f"{number}, grader {grader}: bad {criterion} rating {level!r}")
                item[f"{criterion}_{grader}"] = level
                used += [level] if applies else []
        item["worst"] = max(used, key=LEVELS.index)
        items.append(item)

    def score(rows):
        return {f"grader_{g}": part(sum(r[f"correct_{g}"] for r in rows), len(rows)) for g in GRADERS}

    pooled: tuple[list[str], list[str]] = ([], [])
    similarity = {}
    for criterion in CRITERIA:
        first, second = ([r[f"{criterion}_{g}"] for r in items if r[f"{criterion}_{g}"]] for g in GRADERS)
        pooled[0].extend(first)
        pooled[1].extend(second)
        similarity[criterion] = {
            "levels_1": {v: first.count(v) for v in LEVELS}, "levels_2": {v: second.count(v) for v in LEVELS},
            "same": sum(a == b for a, b in zip(first, second)), "total": len(first), "kappa": kappa(first, second)}
    seconds = [r["total_seconds"] for r in runs if r.get("total_seconds") is not None]
    single = [r for r in items if r["type"] == "single_choice"]
    metrics = {
        "questions": len(items),
        "key_accuracy": {"all": score(items)} | {t: score([r for r in items if r["type"] == t]) for t in TYPES.values()},
        "graders_same_answer": sum(r["answer_1"] == r["answer_2"] for r in items),
        "similarity": similarity,
        "similarity_all": {"same": sum(a == b for a, b in zip(*pooled)), "total": len(pooled[0]), "kappa": kappa(*pooled)},
        "worst_level_per_question": {v: sum(r["worst"] == v for r in items) for v in LEVELS},
        "key_distribution": {
            "single_choice": dict(sorted(Counter(r["system_key"] for r in single).items())),
            "true_false": dict(Counter(r["system_key"] for r in items if r["type"] == "true_false"))},
        "answers_recomputed_by_app": sum(r["self_checked"] for r in items),
        "first_attempt": sum(v["attempts"] == 1 for v in variants.values()),
        "seconds_per_question": {"n": len(seconds), "p50": percentile(seconds, 0.5), "p95": percentile(seconds, 0.95)},
    }
    (run / "metrics.json").write_text(json.dumps(metrics, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    with (run / "items.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(items[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(items)
    return metrics


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    print(json.dumps(main(sys.argv[1]), ensure_ascii=False, indent=2))
