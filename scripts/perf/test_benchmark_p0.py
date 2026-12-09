"""Unit tests for P0 performance benchmark statistics and safety rules."""

from __future__ import annotations

import os
import unittest
from unittest.mock import patch

from scripts.perf.benchmark_p0 import (
    SampleResult,
    check_nonblocking_sla,
    percentile,
    run_live_benchmarks,
    summarize_samples,
)


class BenchmarkP0UnitTests(unittest.TestCase):
    def test_percentile_nearest_rank(self) -> None:
        values = [float(i) for i in range(1, 21)]  # 1..20
        self.assertEqual(percentile(values, 50), 10.0)
        self.assertEqual(percentile(values, 95), 19.0)
        self.assertEqual(percentile(values, 100), 20.0)

    def test_summarize_separates_expected_401_from_unexpected_errors(self) -> None:
        samples = [
            SampleResult(status=401, latency_ms=10.0),
            SampleResult(status=401, latency_ms=20.0),
            SampleResult(status=503, latency_ms=30.0),
            SampleResult(status=None, latency_ms=40.0, error="TimeoutError"),
        ]
        summary = summarize_samples(samples, expected_statuses=(401,))
        self.assertEqual(summary["samples"], 4)
        self.assertEqual(summary["expected_count"], 2)
        self.assertEqual(summary["expected_401_count"], 2)
        self.assertEqual(summary["unexpected_401_count"], 0)
        self.assertEqual(summary["unexpected_error_count"], 2)
        self.assertEqual(summary["error_rate"], 0.5)
        self.assertEqual(summary["status_counts"], {"401": 2, "503": 1, "exc:TimeoutError": 1})

    def test_valid_token_benchmark_blocked_when_env_absent(self) -> None:
        with (
            patch.dict(os.environ, {}, clear=True),
            patch(
                "scripts.perf.benchmark_p0.measure_sequential",
                return_value={"samples": 1, "median_ms": 1.0, "p95_ms": 1.0},
            ),
            patch(
                "scripts.perf.benchmark_p0.measure_concurrent_with_health",
                return_value={"rounds": 1},
            ),
        ):
            report = run_live_benchmarks(
                base_url="http://127.0.0.1:8000",
                health_samples=5,
                samples=3,
                concurrency=3,
                stagger_ms=10.0,
                token_env="PERF_AUTH_TOKEN",
            )
        self.assertEqual(report["scenarios"]["auth_valid_single"]["status"], "BLOCKED")
        self.assertEqual(
            report["scenarios"]["auth_valid_concurrent_plus_health"]["status"], "BLOCKED"
        )
        self.assertEqual(report["scenarios"]["p0_02_live_authenticated"]["status"], "BLOCKED")

    def test_check_nonblocking_sla_ignores_control_and_flags_blocking(self) -> None:
        report = {
            "scenarios": {
                "control_offloaded_def": {"health_during_load": {"p95_ms": 5.0}},
                "p0_01_auth": {"health_during_load": {"p95_ms": 420.5}},
                "p0_02a_detail": {"health_during_load": {"p95_ms": 12.0}},
            }
        }
        violations = check_nonblocking_sla(report, threshold_ms=50.0)
        self.assertEqual(len(violations), 1)
        self.assertIn("p0_01_auth", violations[0])


if __name__ == "__main__":
    unittest.main()
