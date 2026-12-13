"""Mini benchmark, step 3: compute metrics from the generation output and the blind solver.

    python metrics.py seeds.json generation.json solver.json OUT_DIR

solver.json: [{"item": "S01" | "S01-v2", "choice": "A".."D" | null}] (blind solver)

Only metrics with a fixed, countable definition are reported: no LLM-judged rubric,
no text-similarity scores and no heuristics.
"""

import json
import math
import re
import sys
from pathlib import Path

CHOICES = frozenset("ABCD")
STRUCTURAL = ("four_options", "one_correct", "no_duplicates", "latex_syntax", "solution_latex")


def numbers(text: str) -> list[str]:
    return re.findall(r"\d+(?:[.,]\d+)?", text)


def norm(text: str) -> str:
    """Compare math text ignoring formatting: left/right sizing, $, braces and spaces."""
    return re.sub(r"\\left|\\right|[\s${}]", "", text)


def choice(value) -> str | None:
    """A solver answer if it is exactly one of A-D; null, "AB" or anything else counts as no answer."""
    return value if isinstance(value, str) and value in CHOICES else None


def pct(part: float, whole: float) -> float | None:
    return round(100 * part / whole, 1) if whole else None


def percentile(values: list[float], q: float) -> float | None:
    if not values:
        return None
    values = sorted(values)
    k = (len(values) - 1) * q
    lo, hi = math.floor(k), math.ceil(k)
    return round(values[lo] + (values[hi] - values[lo]) * (k - lo), 2)


def wilson(part: int, whole: int) -> list[float] | None:
    if not whole:
        return None
    z, p = 1.96, part / whole
    centre = (p + z * z / (2 * whole)) / (1 + z * z / whole)
    half = z * math.sqrt(p * (1 - p) / whole + z * z / (4 * whole * whole)) / (1 + z * z / whole)
    return [round(100 * (centre - half), 1), round(100 * (centre + half), 1)]


def latency(seed_rows: list[dict]) -> dict:
    """Per-seed processing time (Blueprint + generation + validation), for all seeds and for successful ones."""
    every = [s["seconds"] for s in seed_rows if s["seconds"] is not None]
    ok = [s["seconds"] for s in seed_rows if s["seconds"] is not None and s["ok_variants"]]
    return {
        "latency_per_seed_all_n": len(every),
        "latency_per_seed_all_p50_s": percentile(every, 0.5),
        "latency_per_seed_all_p95_s": percentile(every, 0.95),
        "latency_per_seed_success_n": len(ok),
        "latency_per_seed_success_p50_s": percentile(ok, 0.5),
        "latency_per_seed_success_p95_s": percentile(ok, 0.95),
    }


def main(seeds_path, gen_path, solver_path, out_dir):
    seeds = {s["id"]: s for s in json.loads(Path(seeds_path).read_text(encoding="utf-8"))}
    gen = json.loads(Path(gen_path).read_text(encoding="utf-8"))
    solver = {r["item"]: choice(r.get("choice")) for r in json.loads(Path(solver_path).read_text(encoding="utf-8"))}
    n_versions = gen["versions"]

    rows, seed_rows = [], []
    for run in gen["runs"]:
        seed = seeds[run["seed_id"]]
        variants = [v for v in run.get("variants", []) if v.get("candidate")]
        seed_rows.append({
            "seed": run["seed_id"], "topic": run.get("topic"), "status": run["status"],
            "seconds": run.get("total_seconds"), "requests": run.get("requests"),
            "ok_variants": len(variants),
        })
        seed_text = seed["content"] + " " + " ".join(seed["options"])
        for v in variants:
            c = v["candidate"]
            checks = {k["name"]: k for k in v["checks"]}
            item = f"{run['seed_id']}-v{v['version']}"
            text = c["question_text"] + " " + " ".join(c["options"])
            rows.append({
                "item": item, "seed": run["seed_id"], "topic": run.get("topic"),
                "key": c["correct_key"], "solver": solver.get(item),
                "structural_ok": all(checks.get(name, {}).get("passed", False) for name in STRUCTURAL),
                "answer_verified": checks.get("answer_verified", {}).get("status") == "verified",
                "same_as_seed": norm(c["question_text"]) == norm(seed["content"])
                and sorted(map(norm, c["options"])) == sorted(map(norm, seed["options"])),
                "numbers_changed": numbers(text) != numbers(seed_text),
                "attempts": v.get("attempts"),
            })

    requested = len(gen["runs"]) * n_versions
    solved = [r for r in rows if r["solver"] is not None]
    correct = sum(r["solver"] is not None and r["solver"] == r["key"] for r in rows)
    seed_correct = sum(solver.get(sid) is not None and solver.get(sid) == s["correct_key"] for sid, s in seeds.items())
    seed_solved = sum(1 for sid in seeds if solver.get(sid) is not None)

    metrics = {
        "model": gen["model"],
        "seeds": len(seeds), "versions_per_seed": n_versions,
        "variants_requested": requested, "variants_generated": len(rows),
        "generation_success_rate_%": pct(len(rows), requested),
        "first_attempt_rate_%": pct(sum(r["attempts"] == 1 for r in rows), len(rows)),
        "structural_validity_%": pct(sum(r["structural_ok"] for r in rows), len(rows)),
        "solver_exact_match_%": pct(correct, len(rows)),
        "solver_exact_match_count": [correct, len(rows)],
        "solver_exact_match_CI95": wilson(correct, len(rows)),
        "solver_coverage_%": pct(len(solved), len(rows)),
        "control_seed_exact_match_%": pct(seed_correct, len(seeds)),
        "control_seed_solved": seed_solved,
        "app_answer_verified_%": pct(sum(r["answer_verified"] for r in rows), len(rows)),
        "copy_of_seed_%": pct(sum(r["same_as_seed"] for r in rows), len(rows)),
        "numbers_changed_%": pct(sum(r["numbers_changed"] for r in rows), len(rows)),
        **latency(seed_rows),
        "gemini_requests_total": sum(s["requests"] or 0 for s in seed_rows),
    }
    topics: dict[str, dict] = {}
    for s in seed_rows:
        t = topics.setdefault(s["topic"], {"seeds": 0, "generated": 0, "correct": 0})
        t["seeds"] += 1
        t["generated"] += s["ok_variants"]
    for r in rows:
        topics[r["topic"]]["correct"] += r["solver"] == r["key"]
    metrics["by_topic"] = {
        name: {
            "seeds": t["seeds"],
            "generation_success_rate_%": pct(t["generated"], t["seeds"] * n_versions),
            "solver_exact_match_%": pct(t["correct"], t["generated"]),
        }
        for name, t in sorted(topics.items())
    }

    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    (out / "metrics.json").write_text(
        json.dumps(metrics, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n"
    )
    with (out / "items.csv").open("w", encoding="utf-8", newline="") as f:
        f.write("item,topic,key,solver,match,structural_ok,answer_verified,same_as_seed,numbers_changed,attempts\n")
        for r in rows:
            f.write(f"{r['item']},{r['topic']},{r['key']},{r['solver'] or ''},{int(r['solver'] == r['key'])},"
                    f"{int(r['structural_ok'])},{int(r['answer_verified'])},{int(r['same_as_seed'])},"
                    f"{int(r['numbers_changed'])},{r['attempts']}\n")
    print(json.dumps(metrics, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main(*sys.argv[1:5])
