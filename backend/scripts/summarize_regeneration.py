"""Summarize one experiment's backend logs from stdin without printing payloads."""

import json
import math
import re
import sys
from collections.abc import Iterable

_EVENT = re.compile(r"\bregenerate request=([0-9a-f]{16}) operation=\S+ event=(\w+)\s*(.*)")
_FIELD = re.compile(r"(?:^|\s)(\w+)=(\S+)")


def summarize(lines: Iterable[str]) -> dict[str, int | float | None]:
    """Compare runs with identical fixtures. Count only settled generation requests with budget evidence."""
    pending: dict[str, dict[str, int]] = {}
    durations = []
    successes = first = warnings = permits = fallbacks = 0
    for line in lines:
        match = _EVENT.search(line)
        if not match:
            continue
        key, event, rest = match.groups()
        fields = dict(_FIELD.findall(rest))
        if event == "reserved":
            pending[key] = {}
        record = pending.get(key)
        if record is None:
            continue
        if event in {"validation_warning", "provider_fallback"}:
            record[event] = 1
        if event == "budget" and fields.get("permits", "").isdigit():
            record["permits"] = int(fields["permits"])
        if event != "response":
            continue
        pending.pop(key)
        if "permits" not in record or not fields.get("elapsed_ms", "").isdigit():
            continue
        durations.append(int(fields["elapsed_ms"]))
        permits += record["permits"]
        fallbacks += record.get("provider_fallback", 0)
        if fields.get("status") == "200":
            successes += 1
            warnings += record.get("validation_warning", 0)
            first += int(record["permits"] == 1 and not record.get("validation_warning"))
    durations.sort()
    total = len(durations)
    return {
        "requests": total, "successes": successes, "single_permit_success_without_soft_fallback": first,
        "soft_fallback_successes": warnings, "provider_fallbacks": fallbacks, "permits": permits,
        "permits_per_success_including_failures": round(permits / successes, 3) if successes else None,
        "p50_ms": durations[math.ceil(total * 0.50) - 1] if total else None,
        "p95_ms": durations[math.ceil(total * 0.95) - 1] if total else None,
    }


if __name__ == "__main__":
    print(json.dumps(summarize(sys.stdin), indent=2))
