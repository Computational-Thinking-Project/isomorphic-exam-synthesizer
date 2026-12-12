from pathlib import Path
from runpy import run_path


def test_summary_does_not_count_replays_or_warnings_as_first_pass():
    summarize = run_path(str(Path(__file__).parents[2] / "scripts/summarize_regeneration.py"))["summarize"]
    lines = []
    for index, (status, permits) in enumerate([(200, 1), (200, 2), (502, 4), (409, 0)]):
        prefix = f"backend | regenerate request={index:016x} operation=abc event="
        if permits:
            lines.extend([prefix + "reserved", prefix + f"budget permits={permits}"])
        if index == 1:
            lines.extend([prefix + "provider_fallback", prefix + "validation_warning"])
        lines.append(prefix + f"response status={status} elapsed_ms={100 + index}")
    assert summarize(lines) == {
        "requests": 3, "successes": 2, "single_permit_success_without_soft_fallback": 1,
        "soft_fallback_successes": 1, "provider_fallbacks": 1, "permits": 7,
        "permits_per_success_including_failures": 3.5, "p50_ms": 101, "p95_ms": 102,
    }
    assert summarize([])["p95_ms"] is None
