"""Check this review snapshot offline with Python 3.10+ and its standard library.

Usage: python3 verify.py [directory-containing-the-three-distributions]
The inventory can detect changes relative to a known copy. Authenticate the
Git revision independently. These checks do not run the store or approve a sale.
"""
from __future__ import annotations

import gzip
import hashlib
import json
from pathlib import Path
import re
import sys


ROOT = Path(__file__).resolve().parent
EVIDENCE = ROOT / "evidence"
HEAD = "f6655c2ba1a562e123725fe989a6098dc2b84d9d"
PACKAGES = ("BORVAT-Demo.html", "BORVAT-Local-Shop.zip", "BORVAT-Team-Lab.zip")


def require(ok, label):
    if not ok:
        raise ValueError(label)


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def record(name):
    return json.loads((EVIDENCE / (name + ".json")).read_text(encoding="utf-8"))


def inventory():
    expected = {}
    for line in (ROOT / "SHA256SUMS").read_text(encoding="utf-8").splitlines():
        entry = re.fullmatch(r"([a-f0-9]{64})  ([a-zA-Z0-9_./-]+)", line)
        require(entry, "Malformed SHA256SUMS record")
        digest, name = entry.groups()
        require(name not in expected, f"Duplicate entry {name}")
        expected[name] = digest
    paths = {}
    for item in ROOT.rglob("*"):
        require(not item.is_symlink(), "Unexpected symlink")
        if item.is_file() and item != ROOT / "SHA256SUMS":
            paths[item.relative_to(ROOT).as_posix()] = item
    require(set(paths) == set(expected), "Inventory difference " + str(sorted(set(paths) ^ set(expected))))
    for name, path in paths.items():
        require(sha(path) == expected[name], f"Digest mismatch on {name}")
    print(f"{len(paths)} files match the recorded inventory.")


def commands():
    source = record("source")
    require(source["source"]["head"] == HEAD and source["cleanBefore"] and source["cleanAfter"], "Source")
    groups = record("commands")
    require({k: len(v) for k, v in groups.items()} == {
        "root": 15, "audit": 6, "lint": 2, "services": 4, "build": 19, "portable": 5
    }, "Command groups")
    holds = {"release-hold", "historic", "completeness"}
    by_name = {}
    for results in groups.values():
        for result in results:
            name = result["check"]
            require(name not in by_name, f"Duplicate result for {name}")
            require(result["exit"] == (1 if name in holds else 0), f"Exit code for {name}")
            file = (EVIDENCE / result["log"]).resolve()
            require(file.parent == EVIDENCE / "logs" and sha(file) == result["log_sha256"], name)
            data = gzip.decompress(file.read_bytes()) if file.suffix == ".gz" else file.read_bytes()
            by_name[name] = data.decode("utf-8")
    require(holds <= by_name.keys(), "All three holds must be present")
    for name, count in (("types-unit", 136), ("service", 224)):
        for field, n in (("pass", count), ("fail", 0), ("skipped", 0)):
            require(re.search(rf"\b{field}\s+{n}\b", by_name[name]), f"{field} in {name}")
    for name, files in (("current", 387), ("targeted", 151)):
        lint = record("lint")[name]
        require(lint["files"] == files and not lint["errors"] and not lint["warnings"], "ESLint")
    held = record("hosted")
    require(held["source"] == HEAD and held["conclusion"] == "failure" and
            len(held["jobs"]) == 4 and all(job["steps"] == 0 for job in held["jobs"]), "Hosted hold")
    print("48 successful commands and three nonzero holds. Four hosted jobs had zero steps.")


def storefront(folder):
    packages = record("packages")
    require(set(packages) == set(PACKAGES), "Expected three distributions")
    if folder:
        for name in PACKAGES:
            file = folder / name
            require(file.is_file() and file.stat().st_size == packages[name]["bytes"] and
                    sha(file) == packages[name]["sha256"], f"Distribution mismatch on {name}")
        print("All three distributions match.")
    else:
        print("Distribution files not supplied. Checking relationships between receipts.")
    coverage = record("coverage")
    for engine in ("chromium", "firefox", "webkit"):
        run = record("portable-" + engine)
        require(run["sha256"] == packages[PACKAGES[0]]["sha256"] and run["engine"] == engine, engine)
        rows = run["results"]
        require(len(rows) == 4 and sum(len(r["screens"]) for r in rows) == 108, engine)
        require(all(r["status"] == "PASS" and not r["errors"] and not r["externalRequests"] for r in rows), engine)
    for name in ("local", "isolated", "markets"):
        run = record(name)
        if name == "local":
            require(run["sha256"] == packages[PACKAGES[1]]["sha256"], "Local ZIP")
        require(len(run["results"]) == (7 if name == "markets" else 6) and
                all(r["status"] == "PASS" for r in run["results"]), name)
    scans = [check for row in run["results"] for check in row["checks"]]
    require(len(scans) == 245 and all(not c["axe"] for c in scans), "Market scans")
    checkpoints = 0
    for name in ("connected", "lab", "day", "recovery", "shortfall", "matching",
                 "prices", "annual", "late", "transfer"):
        run = record(name)
        require(run["status"] == "PASS" and not run["errors"] and not run["outbound"], name)
        if name != "connected":
            require(run["sha256"] == packages[PACKAGES[2]]["sha256"], f"Lab ZIP for {name}")
        checks = len(run["checks"])
        checkpoints += checks
        require(checks == coverage[name]["checks"] and len(run["accessibility"]) == coverage[name]["axe"], name)
        require(all(not sample["issues"] for sample in run["accessibility"]), f"Scans in {name}")
        scans.extend(run["accessibility"])
    require(len(scans) == 425 and checkpoints == 82, "Coverage totals")
    print("Portable engine runs, local package, 82 connected checkpoints and 425 automated scans agree.")

def operations():
    replay = record("combinations")
    parts = replay["metrics"]
    require(replay["status"] == "PASS" and parts["assignments"] == 916352 and
            parts["unchanged"] + parts["single"] + parts["multiple"] == parts["baskets"] == 20000, "Basket replay")
    for row in record("capacity").values():
        require(row["status"] == "PASS" and row["testReceiptCents"] == 125975 and
                row["buyers"] == row["reservations"] == row["ordersAfterReplay"] == row["intents"] == 50,
                "Order replay")
    restore = record("restore")
    require(restore["status"] == "PASS" and restore["equalTotalWrongCompanyBlocked"] and
            restore["cut"]["unknown"] == restore["interruptedAfter"] + restore["second"]["recovered"] == 24 and
            not restore["second"]["redispatches"] and not restore["final"]["reviewQueueAtEnd"], "Restore")
    print("Basket replay, capacity and interrupted three-file restore agree.")


def native():
    data = record("native")
    require(data["source"] == record("source")["source"] and data["currentRun"] == 24, "Primary native source")
    require(data["fresh_database"] and data["fresh_two_sites_installed"] and data["private_runtime_removed"] and
            not data["seed_restore_used"] and not data["upstream_patched"], "Fresh sites")
    require(data["os_identity_isolation"] == "BLOCKED" and data["diagnostics"]["code123"] == 6, "Native limits")
    require(data["native_summary"] == {"PASS": 56, "FAIL": 0, "BLOCKED": 0}, "Upstream totals")
    require(len(data["wmsCheckList"]) == 56 and all(r["status"] == "PASS" for r in data["wmsCheckList"]), "WMS")
    for name, expected in (("native-cycle", 12), ("native-compiled", 13)):
        journey = record(name)
        require(journey["sourceCommit"] == HEAD and journey["status"] == "PASS" and
                len(journey["cases"]) == expected and all(r["status"] == "PASS" for r in journey["cases"]), name)
    browser = journey["browser"]
    require(browser["status"] == "PASS" and len(browser["checks"]) == 7, "Native mobile checks")
    timeline = record("warehouse-timing")
    require(timeline["source"] == data["source"] and timeline["upstream"] == data["source_after"], "Observation pins")
    observe = timeline["observer"]
    windows = timeline["windows"]
    require(timeline["primary"] == 24 and windows[-1]["run"] == observe["run"] and
            windows[-1]["head"] == windows[-2]["head"] == HEAD and
            all(x["lastDiagnostic"] < x["firstCompletedCall"] for x in windows), "Observed timestamps")
    require(observe["repeat"]["compiledEntrySha256"] == journey["compiledEntrySHA256"], "Compiled repeat")
    require(len(observe["caseWindows"]) == 6 and all(entry["code"] == 123 and
            entry["previousReceipt"] < entry["logWrite"] < entry["caseReceipt"] and
            entry["case"] == data["wmsCheckList"][entry["sequence"] - 1]["id"]
            for entry in observe["caseWindows"]), "Observed case boundaries")
    builds = record("build-comparison")
    original, rebuilt, copied = (builds[key] for key in ("primary", "freshRebuild", "exactReplay"))
    require(builds["source"] == data["source"] and
            original["entrySha256"] == journey["compiledEntrySHA256"] == copied["entrySha256"] and
            original["files"] == rebuilt["files"] == copied["files"] == 339 and
            original["treeDigest"] == copied["treeDigest"] != rebuilt["treeDigest"] and
            original["entrySha256"] != rebuilt["entrySha256"], "Build identities")
    require(original["receiptSha256"] == sha(EVIDENCE / "native-compiled.json") and
            builds["comparison"]["unchanged"] == 334 and len(builds["comparison"]["changed"]) == 5,
            "Rebuild differences")
    other = timeline["observedRebuild"]
    require(observe["run"] == 26 and other["run"] == 25 and len(other["caseWindows"]) == 6,
            "Repeat identities")
    for attempt, output in ((observe, copied), (other, rebuilt)):
        repeat = attempt["repeat"]
        require(repeat["wms"] == data["native_summary"] and repeat["cycle"] == 12 and
                repeat["compiled"] == 13 and repeat["mobile"] == 7 and repeat["privateRuntimeRemoved"] and
                repeat["compiledSha256"] == output["receiptSha256"] and
                repeat["compiledEntrySha256"] == output["entrySha256"], "Repeat verification")
        require(all(case["previousReceipt"] < case["logWrite"] < case["caseReceipt"] and
                    case["sequence"] in attempt["observedCases"] and case["status"] == "PASS"
                    for case in attempt["caseWindows"]), "Case windows")
    print("56 upstream, 12 service, 13 compiled and seven mobile checks. Fresh build and exact replay recorded.")


def main():
    require(len(sys.argv) <= 2, "Use python3 verify.py [distribution-folder]")
    inventory()
    commands()
    storefront(Path(sys.argv[1]) if len(sys.argv) == 2 else None)
    operations()
    native()
    print("Recorded relationships verified. Formal acceptance and release remain on hold.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, KeyError, IndexError, ValueError, TypeError) as error:
        raise SystemExit(f"Verification failed: {error}") from None
