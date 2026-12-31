"""Mini benchmark, step 1: run the real Blueprint + generation pipeline on the seed set.

    python run_generation.py CODE_BACKEND_DIR ENV_FILE SEEDS_JSON OUT_JSON [--versions 3] [--parallel 1]

Calls live Gemini through the app's own gateway. With --parallel 1 each source runs alone, so
its wall-clock time is the per-question latency (Blueprint + N variants + validation).
Never prints or stores credentials; the output holds only questions, timings and checks.
"""

import argparse
import asyncio
import json
import sys
import time
from pathlib import Path


async def main(args: argparse.Namespace) -> None:
    sys.path.insert(0, str(Path(args.code).resolve()))
    from app.core.config import Settings
    from app.models.schemas import SourceQuestion
    from app.services.ai.gateway import GeminiGateway, RequestBudget, RequestContext
    from app.services.blueprint.adapters import prepare_sources
    from app.services.blueprint.service import BlueprintService, source_fingerprint
    from app.services.generation.mode_mapper import BLUEPRINT_MAPPING_VERSION, question_policy
    from app.services.generation.service import GenerationService

    seeds = json.loads(Path(args.seeds).read_text(encoding="utf-8"))
    out_path = Path(args.out)
    done = {}
    if out_path.exists():
        done = {r["seed_id"]: r for r in json.loads(out_path.read_text(encoding="utf-8"))["runs"]
                if r.get("status") in ("generated", "partial_generated")}
    settings = Settings(_env_file=args.env)
    runs = []
    async with GeminiGateway(settings) as gateway:
        slots = asyncio.Semaphore(args.parallel)

        async def one(seed):
            if seed["id"] in done:
                runs.append(done[seed["id"]])
                return
            source = SourceQuestion(
                id=seed["id"], question_text=seed["content"], options=seed["options"],
                correct_answer=seed["correct_key"], solution=seed.get("solution_brief", ""),
                topic=seed.get("topic"),
            )
            budget = RequestBudget(16)
            context = RequestContext(time.monotonic() + 600, budget.reserve)
            confirmed = source_fingerprint(prepare_sources([source]))
            run = {"seed_id": seed["id"], "topic": seed.get("topic"), "level": seed.get("level")}
            started = time.perf_counter()
            try:
                results, _ = await BlueprintService(gateway).extract_sources(
                    [source], confirmed_source_hash=confirmed, context=context)
                run["blueprint_seconds"] = round(time.perf_counter() - started, 2)
                blueprint = results[0]["blueprint"]
                if blueprint is None:
                    run.update(status="blueprint_failed", error=str(results[0]["error"])[:500])
                else:
                    # Same variation policy as a job started on the web.
                    modes = question_policy(blueprint, BLUEPRINT_MAPPING_VERSION)["canonical_dimensions"]
                    run["variation_modes"] = modes
                    run["blueprint"] = blueprint
                    drafts = await GenerationService(gateway).generate_exam_drafts(
                        [source], {source.id: blueprint}, confirmed_source_hash=confirmed,
                        n_versions=args.versions, context=context,
                        source_variation_modes={source.id: tuple(modes)},
                        clone_source_ids=frozenset() if modes else frozenset({source.id}),
                        mapping_version=BLUEPRINT_MAPPING_VERSION)
                    run["status"] = drafts.status
                    run["variants"] = [
                        {
                            "version": r.version_index,
                            "error_code": r.error_code,
                            "attempts": r.attempts,
                            "candidate": r.candidate.model_dump(mode="json") if r.candidate else None,
                            "checks": [
                                {"name": c.check_name, "passed": c.passed, "status": c.status, "detail": c.detail}
                                for c in (r.validation.checks if r.validation else [])
                            ],
                        }
                        for r in drafts.results
                    ]
            except Exception as error:  # record and continue with the next seed
                run.update(status="error", error=f"{type(error).__name__}: {str(error)[:300]}")
            run["total_seconds"] = round(time.perf_counter() - started, 2)
            run["requests"] = budget.used
            runs.append(run)
            print(f"{seed['id']} {run['status']} {run['total_seconds']}s req={budget.used}", flush=True)
            out_path.write_text(json.dumps(
                {"model": settings.GEMINI_MODEL, "versions": args.versions, "runs": runs},
                ensure_ascii=False, indent=2), encoding="utf-8")

        async def limited(seed):
            async with slots:
                await one(seed)

        await asyncio.gather(*(limited(seed) for seed in seeds))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("code")
    parser.add_argument("env")
    parser.add_argument("seeds")
    parser.add_argument("out")
    parser.add_argument("--versions", type=int, default=3)
    parser.add_argument("--parallel", type=int, default=1)
    asyncio.run(main(parser.parse_args()))
