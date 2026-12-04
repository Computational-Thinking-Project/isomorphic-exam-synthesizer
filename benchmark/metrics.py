"""Mini benchmark, step 3: compute metrics from generation, solver and judge outputs.

    python metrics.py seeds.json generation.json solver.json judge.json OUT_DIR

solver.json: [{"item": "S01" | "S01-v2", "choice": "A".."D" | null}] (blind solver)
judge.json:  [{"item": "S01-v2", "objective": "PASS|MINOR|MAJOR|CRITICAL", "method": ...,
               "burden": ..., "distractors": ...}]
"""

import json
import math
import re
import statistics
import sys
from collections import Counter
from pathlib import Path

LEVELS = ["PASS", "MINOR", "MAJOR", "CRITICAL"]
CHOICES = frozenset("ABCD")
STRUCTURAL = ("four_options", "one_correct", "no_duplicates", "latex_syntax", "solution_latex")


def tokens(text: str) -> list[str]:
    return re.findall(r"\d+(?:[.,]\d+)?|[A-Za-zÀ-ỹ]+|\\[A-Za-z]+|[^\sA-Za-zÀ-ỹ\d]", text.lower())


def ngrams(seq, n):
    return Counter(tuple(seq[i:i + n]) for i in range(len(seq) - n + 1))


def bleu(candidate: list[str], references: list[list[str]], max_n: int = 4) -> float:
    """Sentence BLEU-4 with add-one smoothing (Lin & Och 2004), as used for Self-BLEU."""
    if not candidate:
        return 0.0
    logs = []
    for n in range(1, max_n + 1):
        cand = ngrams(candidate, n)
        best: Counter = Counter()
        for ref in references:
            best |= ngrams(ref, n)
        overlap = sum(min(c, best[g]) for g, c in cand.items())
        total = max(sum(cand.values()), 0)
        logs.append(math.log((overlap + 1) / (total + 1)))
    ref_len = min((len(r) for r in references), key=lambda length: (abs(length - len(candidate)), length))
    bp = 1.0 if len(candidate) > ref_len else math.exp(1 - ref_len / max(len(candidate), 1))
    return bp * math.exp(sum(logs) / max_n)


def distinct(texts: list[list[str]], n: int) -> float:
    grams = [g for t in texts for g in ngrams(t, n).elements()]
    return len(set(grams)) / len(grams) if grams else 0.0


def numbers(text: str) -> list[str]:
    return re.findall(r"\d+(?:[.,]\d+)?", text)


def norm(text: str) -> str:
    """Compare math text ignoring formatting: left/right sizing, $, braces and spaces."""
    return re.sub(r"\\left|\\right|[\s${}]", "", text)


def choice(value) -> str | None:
    """A solver answer if it is exactly one of A-D; null, "AB" or anything else counts as no answer."""
    return value if isinstance(value, str) and value in CHOICES else None


def latency(seed_rows: list[dict]) -> dict:
    """Per-seed processing time (Blueprint + generation + validation), for all seeds and for successful ones."""
    every = [s["seconds"] for s in seed_rows if s["seconds"] is not None]
    ok = [s["seconds"] for s in seed_rows if s["seconds"] is not None and s["ok_variants"]]
    return {
        "D_latency_per_seed_all_n": len(every),
        "D_latency_per_seed_all_p50_s": percentile(every, 0.5),
        "D_latency_per_seed_all_p95_s": percentile(every, 0.95),
        "D_latency_per_seed_success_n": len(ok),
        "D_latency_per_seed_success_p50_s": percentile(ok, 0.5),
        "D_latency_per_seed_success_p95_s": percentile(ok, 0.95),
    }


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


def main(seeds_path, gen_path, solver_path, judge_path, out_dir):
    seeds = {s["id"]: s for s in json.loads(Path(seeds_path).read_text(encoding="utf-8"))}
    gen = json.loads(Path(gen_path).read_text(encoding="utf-8"))
    solver = {r["item"]: choice(r.get("choice")) for r in json.loads(Path(solver_path).read_text(encoding="utf-8"))}
    judge_file = Path(judge_path)
    judge = {r["item"]: r for r in json.loads(judge_file.read_text(encoding="utf-8"))} if judge_file.exists() else {}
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
                "options_distinct": len({o.strip() for o in c["options"]}) == 4,
                # LaTeX outside $...$ is printed raw by the exporter (e.g. "\sqrt{5}").
                "math_delimited": all("\\" not in o or "$" in o for o in c["options"]),
                "same_as_seed": norm(c["question_text"]) == norm(seed["content"])
                and sorted(map(norm, c["options"])) == sorted(map(norm, seed["options"])),
                "numbers_changed": numbers(text) != numbers(seed["content"] + " " + " ".join(seed["options"])),
                "tokens": tokens(text),
                "seed_tokens": tokens(seed["content"] + " " + " ".join(seed["options"])),
                "attempts": v.get("attempts"),
                "judge": judge.get(item),
            })

    requested = len(gen["runs"]) * n_versions
    solved = [r for r in rows if r["solver"] is not None]
    correct = sum(r["solver"] is not None and r["solver"] == r["key"] for r in rows)
    seed_correct = sum(solver.get(sid) is not None and solver.get(sid) == s["correct_key"] for sid, s in seeds.items())
    seed_solved = sum(1 for sid in seeds if solver.get(sid) is not None)

    by_seed: dict[str, list] = {}
    for r in rows:
        by_seed.setdefault(r["seed"], []).append(r)
    self_bleu = [
        bleu(r["tokens"], [o["tokens"] for o in group if o is not r])
        for group in by_seed.values() if len(group) > 1 for r in group
    ]
    seed_bleu = [bleu(r["tokens"], [r["seed_tokens"]]) for r in rows]

    judged = [r for r in rows if r["judge"]]
    dims = ["objective", "method", "burden", "distractors"]
    worst = [max((LEVELS.index(r["judge"][d]) for d in dims), default=0) for r in judged]
    first_pass = [r for r in rows if r["attempts"] == 1]

    seconds = [s["seconds"] for s in seed_rows if s["seconds"] is not None and s["ok_variants"]]
    times = latency(seed_rows)
    metrics = {
        "model": gen["model"],
        "seeds": len(seeds), "versions_per_seed": n_versions,
        "variants_requested": requested, "variants_generated": len(rows),
        "A_generation_success_rate_%": pct(len(rows), requested),
        "A_structural_validity_%": pct(sum(r["structural_ok"] for r in rows), len(rows)),
        "A_render_ready_options_%": pct(sum(r["math_delimited"] for r in rows), len(rows)),
        "A_product_answer_verified_%": pct(sum(r["answer_verified"] for r in rows), len(rows)),
        "A_solver_exact_match_%": pct(correct, len(rows)),
        "A_solver_exact_match_CI95": wilson(correct, len(rows)),
        "A_solver_coverage_%": pct(len(solved), len(rows)),
        "control_seed_solver_exact_match_%": pct(seed_correct, len(seeds)),
        "control_seed_solved": seed_solved,
        "B_judge_items": len(judged),
        "B_isomorphism_pass_rate_%": pct(sum(w <= 1 for w in worst), len(judged)),
        "B_critical_rate_%": pct(sum(w == 3 for w in worst), len(judged)),
        "B_per_dimension_pass_or_minor_%": {
            d: pct(sum(LEVELS.index(r["judge"][d]) <= 1 for r in judged), len(judged)) for d in dims
        },
        "C_self_bleu4": round(statistics.mean(self_bleu), 3) if self_bleu else None,
        "C_bleu4_vs_seed": round(statistics.mean(seed_bleu), 3) if seed_bleu else None,
        "C_distinct_1": round(distinct([r["tokens"] for r in rows], 1), 3),
        "C_distinct_2": round(distinct([r["tokens"] for r in rows], 2), 3),
        "C_copy_of_seed_%": pct(sum(r["same_as_seed"] for r in rows), len(rows)),
        "C_numbers_changed_%": pct(sum(r["numbers_changed"] for r in rows), len(rows)),
        "D_first_attempt_rate_%": pct(len(first_pass), len(rows)),
        **times,
        "D_latency_per_variant_mean_s": round(sum(seconds) / max(len(rows), 1), 2) if seconds else None,
        "D_gemini_requests_total": sum(s["requests"] or 0 for s in seed_rows),
    }
    topics: dict[str, list] = {}
    for r in rows:
        topics.setdefault(r["topic"], []).append(r["solver"] == r["key"])
    metrics["A_solver_exact_match_by_topic_%"] = {t: pct(sum(v), len(v)) for t, v in sorted(topics.items())}

    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    (out / "metrics.json").write_text(
        json.dumps(metrics, ensure_ascii=False, indent=2), encoding="utf-8", newline="\n"
    )
    with (out / "items.csv").open("w", encoding="utf-8", newline="") as f:
        f.write("item,topic,key,solver,match,structural_ok,answer_verified,numbers_changed,attempts,judge_worst\n")
        for r in rows:
            j = r["judge"]
            jw = LEVELS[max(LEVELS.index(j[d]) for d in dims)] if j else ""
            f.write(f"{r['item']},{r['topic']},{r['key']},{r['solver'] or ''},{int(r['solver'] == r['key'])},"
                    f"{int(r['structural_ok'])},{int(r['answer_verified'])},{int(r['numbers_changed'])},"
                    f"{r['attempts']},{jw}\n")
    print(json.dumps(metrics, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main(*sys.argv[1:6])
