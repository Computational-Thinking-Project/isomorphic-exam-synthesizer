"""Mini benchmark, step 2: build the inputs for the blind solver and the rubric judge.

    python prepare_eval.py data/seeds.json RUN_DIR

Writes RUN_DIR/to_solve.json (variants and seeds, shuffled, without keys) and
RUN_DIR/to_judge.json (each variant next to its source, with keys and solution).
"""

import json
import random
import sys
from pathlib import Path


def main(seeds_path: str, run_dir: str) -> None:
    run = Path(run_dir)
    generation = json.loads((run / "generation.json").read_text(encoding="utf-8"))
    seeds = {s["id"]: s for s in json.loads(Path(seeds_path).read_text(encoding="utf-8"))}
    blind, judge = [], []
    for result in generation["runs"]:
        seed = seeds[result["seed_id"]]
        for variant in result.get("variants", []):
            candidate = variant["candidate"]
            if not candidate:
                continue
            item = f"{result['seed_id']}-v{variant['version']}"
            options = dict(zip("ABCD", candidate["options"]))
            blind.append({"item": item, "question": candidate["question_text"], "options": options})
            judge.append({
                "item": item,
                "source": {"question": seed["content"], "options": dict(zip("ABCD", seed["options"])),
                           "key": seed["correct_key"]},
                "variant": {"question": candidate["question_text"], "options": options,
                            "key": candidate["correct_key"], "solution": candidate.get("solution_md", "")},
            })
    # Seeds go in as a control: the solver must also get the official keys right.
    for seed in seeds.values():
        blind.append({"item": seed["id"], "question": seed["content"],
                      "options": dict(zip("ABCD", seed["options"]))})
    random.Random(7).shuffle(blind)
    (run / "to_solve.json").write_text(json.dumps(blind, ensure_ascii=False, indent=1), encoding="utf-8")
    (run / "to_judge.json").write_text(json.dumps(judge, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"to_solve: {len(blind)} items, to_judge: {len(judge)} items")


if __name__ == "__main__":
    main(*sys.argv[1:3])
