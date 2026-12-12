"""Offline benchmark. Run python -m scripts.benchmark_validator inside backend."""

import argparse
import json
import math
import statistics
import time
from concurrent.futures import ThreadPoolExecutor

from app.services.validator.process_runner import IsolatedWorkerPool
from app.services.validator.worker import _validate_four_tiers

CASES = {
    "linear": ("x+1=3", ["2", "3", "4", "5"]),
    "fraction": ("2x=1", [r"\frac{1}{2}", "2", "3", "4"]),
    "duplicate": ("2x=1", ["1/2", "0.5", "3", "4"]),
    "multiple": ("x^2-4=0", ["2", "-2", "3", "4"]),
    "wrong": ("x+1=3", ["1", "2", "3", "4"]),
    "domain": ("1/(x-1)=1", ["2", "1", "0", "-1"]),
}


def run(pool, case):
    start = time.perf_counter()
    stem, options = CASES[case]
    stem = f"Tìm một nghiệm của phương trình ${stem}$"
    result = pool.run(_validate_four_tiers, args=(stem, options, "A", None, 5), timeout=10)
    elapsed = round((time.perf_counter() - start) * 1000)
    if not result.success and not result.timed_out:
        raise RuntimeError("Worker failed")
    if result.success:
        expected = "passed" if case in {"linear", "fraction", "domain"} else "failed"
        if result.data.status != expected:
            raise AssertionError(f"{case}: expected {expected}, got {result.data.status}")
    return dict(case=case, elapsed=elapsed, status="timeout" if result.timed_out else result.data.status,
                **result.metadata["timing"])


def benchmark(count, concurrency, cold):
    pool = IsolatedWorkerPool(max_workers=3, start_method="spawn")
    rows = []
    try:
        with ThreadPoolExecutor(max_workers=concurrency) as threads:
            if not cold:
                list(threads.map(lambda _: run(pool, "linear"), range(min(3, concurrency))))
            for i in range(0, count, concurrency):
                cases = [list(CASES)[j % len(CASES)] for j in range(i, min(i + concurrency, count))]
                rows.extend(threads.map(lambda case: run(pool, case), cases))
                if cold:
                    pool.close(force=True)
                    pool = IsolatedWorkerPool(max_workers=3, start_method="spawn")
    finally:
        pool.close(force=True)
    completed = [row for row in rows if row["status"] != "timeout"]
    times = sorted(row["elapsed"] for row in completed)
    print(json.dumps(dict(cold=cold, concurrency=concurrency, n=count, timeout=count-len(times),
                          p50=statistics.median(times) if times else None,
                          p95=times[math.ceil(len(times)*.95)-1] if times else None,
                          stages={key: round(statistics.mean(row.get(key, 0) for row in completed))
                                  for key in ("slot_ms", "dispatch_ms", "logic_ms", "answer_ms", "rules_ms")}
                          if completed else {},
                          outcomes=sorted({(row["case"], row["status"]) for row in rows}))), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--count", type=int, default=30)
    args = parser.parse_args()
    if args.count < 1:
        parser.error("--count must be positive")
    for concurrency in (1, 3, 4):
        for cold in (False, True):
            benchmark(args.count, concurrency, cold)
