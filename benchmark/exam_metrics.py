"""Metrics of a standard-form exam run (12 multiple-choice, 4 true/false, 6 short-answer), by question type.

    python exam_metrics.py SEEDS_JSON RUN_DIR

Reads generation.json in RUN_DIR (from run_generation.py); writes metrics.json and items.csv there.
Standard library only, no API calls. It does not judge whether a key is right: see hand_check.py for that.
"""

import csv
import json
import sys
from collections import Counter
from pathlib import Path

from hand_check import self_checked
from metrics import norm, numbers, pct, percentile, wilson

TYPES = ("single_choice", "true_false", "short_answer")


def question_type(seed: dict) -> str:
    if not seed["options"]:
        return "short_answer"
    return "single_choice" if seed["correct_key"] in tuple("ABCD") else "true_false"


def summary(rows: list[dict], runs: list[dict], versions: int) -> dict:
    requested, made = len(runs) * versions, len(rows)
    seconds = [r["total_seconds"] for r in runs]
    return {
        "source_questions": len(runs), "requested": requested, "generated": made,
        "generated_%": pct(made, requested), "generated_ci95": wilson(made, requested),
        "first_attempt": sum(r["attempts"] == 1 for r in rows),
        "first_attempt_%": pct(sum(r["attempts"] == 1 for r in rows), made),
        "recomputed_by_app": sum(r["recomputed_by_app"] for r in rows),
        "copy_of_source": sum(r["copy_of_source"] for r in rows),
        "duplicate_in_source": sum(r["duplicate_in_source"] for r in rows),
        "numbers_changed": sum(r["numbers_changed"] for r in rows),
        "keys": dict(sorted(Counter(r["key"] for r in rows).items())) if rows and rows[0]["type"] != "short_answer" else None,
        "seconds_per_source_p50": percentile(seconds, 0.5), "seconds_per_source_p95": percentile(seconds, 0.95),
        "requests": sum(r["requests"] or 0 for r in runs),
    }


def main(seeds_path: str, run_dir: str) -> dict:
    run = Path(run_dir)
    seeds = {s["id"]: s for s in json.loads(Path(seeds_path).read_text(encoding="utf-8"))}
    generation = json.loads((run / "generation.json").read_text(encoding="utf-8"))
    runs, versions = generation["runs"], generation["versions"]
    if sorted(r["seed_id"] for r in runs) != sorted(seeds):
        raise ValueError("generation.json and the seed file do not cover the same questions")
    order = {seed_id: i for i, seed_id in enumerate(seeds)}
    runs.sort(key=lambda r: order[r["seed_id"]])

    rows, failures = [], []
    for r in runs:
        seed = seeds[r["seed_id"]]
        source = (norm(seed["content"]), sorted(map(norm, seed["options"] or [])))
        source_numbers = numbers(" ".join([seed["content"], *(seed["options"] or [])]))
        seen = []
        variants = {v["version"]: v for v in r.get("variants", [])}
        for version in range(1, versions + 1):
            variant = variants.get(version)
            if not variant or not variant["candidate"]:
                failures.append({"item": f"{r['seed_id']}-v{version}", "type": question_type(seed),
                                 "error": (variant or {}).get("error_code") or r["status"]})
                continue
            candidate = variant["candidate"]
            options = candidate["options"] or []
            text = (norm(candidate["question_text"]), sorted(map(norm, options)))
            rows.append({
                "item": f"{r['seed_id']}-v{version}", "type": question_type(seed), "version": version,
                "key": candidate["correct_key"], "attempts": variant["attempts"],
                "recomputed_by_app": self_checked(variant), "copy_of_source": text == source,
                "duplicate_in_source": text in seen,
                "numbers_changed": numbers(" ".join([candidate["question_text"], *options])) != source_numbers,
            })
            seen.append(text)

    metrics = {"model": generation["model"], "versions": versions, "all": summary(rows, runs, versions)}
    metrics["all"]["keys"] = None
    for kind in TYPES:
        metrics[kind] = summary([r for r in rows if r["type"] == kind],
                                [r for r in runs if question_type(seeds[r["seed_id"]]) == kind], versions)
    metrics["complete_exams"] = sum(sum(r["version"] == v for r in rows) == len(seeds) for v in range(1, versions + 1))
    metrics["total_seconds"] = round(sum(r["total_seconds"] for r in runs), 1)
    metrics["failures"] = failures
    (run / "metrics.json").write_text(json.dumps(metrics, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    with (run / "items.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    return metrics


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    print(json.dumps(main(*sys.argv[1:]), ensure_ascii=False, indent=2))
