"""Integration gate over the C01 real single-worker HTTP benchmark harness."""

from scripts.perf.benchmark_p0 import check_nonblocking_sla, run_controlled_benchmarks


def test_confirmed_p0_paths_leave_health_responsive():
    report = run_controlled_benchmarks(
        samples=2, delay_ms=50, concurrency=3, stagger_ms=15,
    )
    assert check_nonblocking_sla(report, threshold_ms=50) == []
    assert sum("health_during_load" in case for case in report["scenarios"].values()) >= 7
    for scenario in report["scenarios"].values():
        summaries = [scenario] + [value for value in scenario.values() if isinstance(value, dict)]
        for summary in summaries:
            if "error_rate" in summary:
                assert summary["error_rate"] == 0
