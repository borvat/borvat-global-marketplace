"""Aggregate read_probe.py evidence. No request bodies, identifiers or raw logs."""
import argparse
from collections import Counter
import json
import math
from pathlib import Path


def metric(values):
    if not values:
        return None
    values = sorted(values)
    return {
        "n": len(values),
        "min": values[0],
        "p50": values[math.ceil(0.5 * len(values)) - 1],
        "p95": values[math.ceil(0.95 * len(values)) - 1],
        "max": values[-1],
    }


def group(rows):
    finished = [r for r in rows if "endNs" in r]
    spans = [round((r["endNs"] - r["startNs"]) / 1e6, 2) for r in finished]
    commands = [r["questions"] for r in finished if r["questions"] is not None]
    return {
        "started": len(rows),
        "finished": len(finished),
        "outstanding": len(rows) - len(finished),
        "http": dict(Counter(str(row["status"]) for row in finished)),
        "ms": metric(spans),
        "questions": metric(commands),
        "totalQuestions": sum(commands) if len(commands) == len(finished) else None,
    }


def summarize(lines):
    pairs = {}
    for line in lines:
        item = json.loads(line)
        number = item["seq"]
        if type(number) is not int or number < 1:
            raise ValueError("Invalid probe sequence")
        current = pairs.setdefault(number, {})
        if "startNs" in item:
            if (set(item) != {"seq", "snapshot", "startNs"} or "startNs" in current
                    or type(item["snapshot"]) is not bool or type(item["startNs"]) is not int):
                raise ValueError("Unexpected start")
        else:
            if (set(item) - {"grouped"} != {"seq", "status", "questions", "orders", "endNs"}
                    or "endNs" in current or type(item["endNs"]) is not int):
                raise ValueError("Unexpected finish")
            for key in ["questions", "orders", "status"]:
                if item[key] is not None and (type(item[key]) is not int or item[key] < 0):
                    raise ValueError("Invalid observation")
        current.update(item)
    rows = list(pairs.values())
    if not rows or any("startNs" not in r or r.get("endNs", math.inf) < r["startNs"] for r in rows):
        raise ValueError("Missing or inconsistent observations")
    snapshots = [r for r in rows if r["snapshot"]]
    profile = {}
    if any("grouped" in r for r in rows):
        # A partial or mixed profile must not appear as the original read path.
        if (any(("grouped" in r) != r["snapshot"] for r in rows)
                or any(type(r["grouped"]) is not int or r["status"] != 200
                       or not r["orders"] or not r["questions"]
                       or r["grouped"] != (r["orders"] + 63) // 64 for r in snapshots)):
            raise ValueError("Missing or inconsistent grouped readings")
        profile = {"profile": "alternate-unindexed-grouped-reader",
                   "groupedStatements": sum(r["grouped"] for r in snapshots)}
    boundaries = [(r["startNs"], 1) for r in rows] + [(r["endNs"], -1) for r in rows if "endNs" in r]
    concurrent = peak = 0
    for _, change in sorted(boundaries):
        concurrent += change
        peak = max(peak, concurrent)
    sizes = sorted({r["orders"] for r in snapshots if r.get("orders") is not None})
    return {
        **profile,
        "scope": "B01 isolated HTTP command hook window. Elapsed time includes two session probes. Questions excludes probes.",
        "percentiles": "nearest rank; completed commands only",
        "all": group(rows),
        "peakConcurrent": peak,
        "snapshots": group(snapshots),
        "other": group([r for r in rows if not r["snapshot"]]),
        "byOrderCount": {str(n): group([r for r in snapshots if r.get("orders") == n]) for n in sizes},
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sample", type=Path)
    args = parser.parse_args()
    print(json.dumps(summarize(args.sample.read_text().splitlines()), indent=2))
