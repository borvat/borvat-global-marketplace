"""Check this review snapshot offline with Python 3.10+ and its standard library.

Usage: python3 verify.py [directory-containing-the-six-distributions]
If START.html is present, the directory should contain the entire extracted kit.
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
HEAD = "2c70e6186761d7ae4394c29da5dd2372685c5152"
PACKAGES = ("BORVAT-Demo.html", "BORVAT-Local-Shop.zip", "BORVAT-Team-Lab.zip",
            "BORVAT-Merchants.html", "BORVAT-Merchants-AR.html", "BORVAT-Basket.html")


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


def browser_attempts():
    d = record("browser-retries")
    require(d["source"] == record("source")["source"] and not d["remaining"], "Browser replay origin")
    traces = {}
    for item in d["attempts"]:
        key = item["name"]
        prior = item["prior"]
        if key in traces:
            require(item["initialExecution"] == "serial" and traces[key] == prior, "Browser replay sequence")
        else:
            require(item["initialExecution"] == "two workers", "Browser schedule")
        replay = item["repeat"]
        require(prior["exit"] != 0 and prior["end"] <= replay["start"] and item["observedTimeouts"],
                "Earlier browser waits")
        require(all(int(sample["limitMs"]) > 0 for sample in item["observedTimeouts"]), key)
        traces[key] = replay
    successful = {r["check"]: r for runs in record("commands").values() for r in runs}
    for key, final in traces.items():
        require(final["exit"] == 0 and all(successful[key][k] == v for k, v in final.items()),
                "Full command receipt for " + key)
    require(len(traces) == d["repeatedChecks"], "Retry scope")
    print(f"{len(d['attempts'])} prior browser tries retained across {len(traces)} repeated commands.")


def commands():
    src = record("source")
    trace = record("snapshot-check")
    require(src["source"]["head"] == HEAD and not src["dirty_paths"], "Source identity")
    require(trace["source"] == src["source"] and trace["cleanBefore"] and trace["cleanAfter"], "Source snapshot")
    require(trace["beforeSha256"] == trace["afterSha256"] == trace["earlySha256"] ==
            sha(EVIDENCE / "source.json"), "Clean source digests")
    require(record("gate")["eligible"] is False, "Release hold")
    groups = record("commands")
    require({k: len(v) for k, v in groups.items()} == {
        "root": 14, "audit": 6, "lint": 2, "services": 6, "build": 11, "standalone": 12, "lab": 10
    }, "Command groups")
    holds = {"release-hold", "historic", "completeness"}
    logs = {}
    for items in groups.values():
        for result in items:
            key = result["check"]
            require(key not in logs and result["end"] >= result["start"], key)
            require(result["exit"] == result["expected_exit"] == int(key in holds), f"Exit code for {key}")
            p = (EVIDENCE / result["log"]).resolve()
            require(p.parent == EVIDENCE / "logs" and sha(p) == result["log_sha256"], key)
            data = gzip.decompress(p.read_bytes()) if p.suffix == ".gz" else p.read_bytes()
            logs[key] = data.decode("utf-8")
    require(holds <= logs.keys() and len(logs) == 61, "Command count")
    for key, count in (("types-unit", 144), ("service", 251), ("prototype", 124),
                       ("foundation", 9), ("money", 10), ("journal", 7)):
        for field, n in (("pass", count), ("fail", 0), ("skipped", 0)):
            require(re.search(rf"\b{field}\s+{n}\b", logs[key]), f"{field} in {key}")
    require("Ran 28 tests" in logs["native-fee"] and "3 pass" in logs["buyer"], "Additional test results")
    for key, files in (("app", 409), ("targeted", 173)):
        lint = record("lint")[key]
        require(lint["files"] == files and not lint["errors"] and not lint["warnings"], "ESLint")
    hosted = record("hosted")
    require(hosted["source"] == HEAD and hosted["conclusion"] == "failure" and
            len(hosted["jobs"]) == 4 and all(job["steps"] == 0 for job in hosted["jobs"]), "Hosted hold")
    print("58 successful commands and three nonzero holds. Four hosted jobs had zero steps.")


def browser(folder):
    packages = record("packages")
    require(set(packages) == set(PACKAGES), "Expected six application distributions")
    if folder:
        for name in PACKAGES:
            p = folder / name
            require(p.is_file() and p.stat().st_size == packages[name]["bytes"] and
                    sha(p) == packages[name]["sha256"], f"Distribution mismatch on {name}")
        print("All six application distributions match.")
    else:
        print("Distribution files not supplied. Checking recorded relationships.")
    coverage = record("coverage")
    layout = record("layout")
    require(layout["sha256"] == packages[PACKAGES[3]]["sha256"] and
            not layout["errors"] and not layout["outbound"] and not layout["problems"], "Seller layout run")
    widths = [320, 360, 375, 390, 393, 410, 430, 456, 520, 681, 780, 890, 900, 1024, 1440]
    expected_layouts = [[language, section, width, 0]
                        for language in ("nl", "nl-be", "fr-be", "de", "fr", "en", "ar")
                        for section in ("normal", "overview", "orders", "payments", "products", "picking", "invoices", "split")
                        for width in (widths if section == "normal" else [320, 390, 428, 768, 1024, 1440])]
    require(len(layout["stats"]) == 399 and layout["stats"] == expected_layouts, "Seller layout samples")
    scans = checkpoints = offline = 0
    for engine in ("chromium", "firefox", "webkit"):
        run = record("portable-" + engine)
        require(run["sha256"] == packages[PACKAGES[0]]["sha256"] and run["engine"] == engine, engine)
        rows = run["results"]
        require(len(rows) == 4 and sum(len(r["screens"]) for r in rows) == 108, engine)
        require(all(r["status"] == "PASS" and not r["errors"] and not r["externalRequests"] for r in rows), engine)
        offline += sum(len(r["screens"]) for r in rows)
        for label, files, count, cases in (("merchants", PACKAGES[3:5], 51, 6), ("basket", PACKAGES[5:], 21, 8)):
            key = f"{label}-{engine}"
            data = record(key)
            require(data["engine"] == engine and data["status"] == "PASS" and not data["outbound"]
                    and not data["errors"] and len(data["checks"]) == cases, key)
            require(len(data["screens"]) == count and len(data["files"]) == len(files), key)
            require(all(entry["sha256"] == packages[name]["sha256"] and entry["bytes"] == packages[name]["bytes"]
                        for entry, name in zip(data["files"], files)), f"HTML bytes {key}")
            require(all(not view["issues"] for view in data["accessibility"]), key)
            require(len(data["accessibility"]) == coverage[key]["axe"], key)
            scans += len(data["accessibility"])
            offline += len(data["screens"])
    require(scans == 71 and offline == 540, "Standalone coverage")
    for label in ("local", "isolated", "markets"):
        data = record(label)
        if label == "local":
            require(data["sha256"] == packages[PACKAGES[1]]["sha256"], "Local archive identity")
        require(len(data["results"]) == (7 if label == "markets" else 6)
                and all(r["status"] == "PASS" for r in data["results"]), label)
    markets = [check for row in data["results"] for check in row["checks"]]
    require(len(markets) == 245 and all(not c["axe"] for c in markets), "Market scans")
    scans += len(markets)
    for name in ("connected", "lab", "merchants", "day", "recovery", "shortfall",
                 "matching", "prices", "annual", "late", "transfer"):
        run = record(name)
        require(run["status"] == "PASS" and not run["errors"] and not run["outbound"], name)
        if name != "connected":
            require(run["sha256"] == packages[PACKAGES[2]]["sha256"], f"Team archive for {name}")
        checks = len(run["checks"])
        checkpoints += checks
        require(checks == coverage[name]["checks"] and len(run["accessibility"]) == coverage[name]["axe"], name)
        require(all(not sample["issues"] for sample in run["accessibility"]), f"Scans in {name}")
        scans += len(run["accessibility"])
    require(len(record("merchants")["checks"]) == 14 and len(record("merchants")["accessibility"]) == 54, "Desk")
    for name, metadata in record("screens").items():
        require(sha(EVIDENCE / "screens" / name) == metadata["sha256"], name)
    print(f"{offline} standalone captures, {checkpoints} connected checkpoints, {scans} automated scans.")


def companion(folder):
    kit = record("review-kit")
    files = kit["files"]
    guides = kit["guides"]
    require(len(files) == 27 and len(guides) == 5 and sum(guides.values()) == 24, "Review package")
    require(set(kit["readers"]) == {"chromium", "firefox", "webkit"}, "Review browsers")
    for item in kit["readers"].values():
        require(item["sha256"] == files["START.html"]["sha256"] and len(set(item["checks"])) == 49
                and len(set(item["links"])) == 17 and not item["errors"] and not item["outbound"]
                and all(name in files for name in item["links"]), "Portal links and language selection")
    for name in PACKAGES:
        expected = record("packages")[name]
        require(files[name] == {"bytes": expected["bytes"], "sha256": expected["sha256"]}, name)
    examples = [name for name in files if name.startswith("Voorbeelden/")]
    require(len(examples) == 7 and all(sha(EVIDENCE / Path(f).name) == files[f]["sha256"]
                                       for f in examples), "Included example statements")
    require(len(kit["films"]) == 5 and {m["lang"] for m in kit["films"]} == {"nl", "de", "fr", "en", "ar"},
            "Film languages")
    for film in kit["films"]:
        require(film["name"] in files and film["frames"] == 1515 and film["seconds"] == 50.5
                and len(film["chapterFrames"]) == 9 and film["frameSize"] == [1080, 1920]
                and film["renderedFromSha256"] == files[film["renderedFrom"]]["sha256"]
                and film["expectedCents"] == [10000, 5000, 5000, 0, 2500, 0, 5000, 0], "Video exercise")
    require(kit["spreadsheet"]["emptyTrialRows"] == 24, "Session results are blank")
    if folder and (folder / "START.html").exists():
        for name, result in files.items():
            require(re.fullmatch(r"(Voorbeelden/)?[a-zA-Z0-9_.-]+", name), name)
            file = folder / name
            require(file.is_file() and not file.is_symlink() and sha(file) == result["sha256"] and
                    file.stat().st_size == result["bytes"], "Trial file " + name)
        archive = folder / "BORVAT-Pilot.zip"
        if archive.exists():
            require(archive.is_file() and sha(archive) == kit["archive"]["sha256"] and
                    archive.stat().st_size == kit["archive"]["bytes"], "Review ZIP")
        print("Extracted review files agree with the recorded package.")
    print("The guide, workbook, portal and video records agree with the six builds.")


def wednesdays(folder):
    model = record("wednesdays")
    expected = model["nl"]["sha256"]
    require(model["ar"]["bytes"] == model["nl"]["bytes"] > 300000 and model["ar"]["sha256"] != expected,
            "Dutch and Arabic file identities")
    require(model["settlement"] == "272fd0639eb904b61370c8012fe5f0e6b117921143c8a3292c4ff6d0dc10711c",
            "Shared receipt calculation")
    scenarios = [
        ("base", "2026-12-16", [5000, 0, 5000, 0]),
        ("late", "2026-12-23", [0, 10000, 5000, 5000]),
        ("release", "2027-01-06", [0, 10000, 0, 0]),
        ("over", "2026-12-16", [0, 0, 12500, 2500]),
    ]
    require(len(model["reports"]) == 8, "Finance report count")
    for lang, suffix in [("nl", ""), ("ar", "-AR")]:
        sheet = model[lang]
        require(sheet["name"] == "BORVAT-Finance" + suffix + ".html" and
                sheet["pdf"]["name"] == "BORVAT-Finance-" + lang.upper() + ".pdf" and
                sheet["pdf"]["pages"] == 4, "Finance document names")
        rows = [(r["case"], r["day"], r["expected"]) for r in model["reports"] if r["lang"] == lang]
        require(rows == scenarios, "Finance report amounts in " + lang)
        for item in (sheet, sheet["pdf"]):
            if folder is None:
                continue
            local = folder / item["name"]
            if local.exists() or local.is_symlink():
                require(local.is_file() and not local.is_symlink() and sha(local) == item["sha256"] and
                        local.stat().st_size == item["bytes"], "Finance file " + item["name"])
    for key in ("chromium", "firefox", "webkit"):
        item = record("wednesdays-" + key)
        require(item["status"] == "PASS" and item["engine"] == key and
                item["cases"] == 992 and item["dates"] == 3968 and
                item["sha256"] == expected and item["settlement"] == model["settlement"] and
                not item["errors"] and not item["issues"] and not item["outbound"], "Finance grid " + key)
        require(item["pages"] == [f"{language}-{width}"
                for language in ("nl", "ar", "fr", "de", "en")
                for width in (1440, 1024, 920, 768, 390, 320)], "Finance layouts")
    print("Four-Wednesday arithmetic and independent shop balances agree in three browsers.")


def six_shops():
    kit = record("review-kit")["files"]
    before = [500, 2095, 505, 525, 545, 565]
    after = [535, 1995, 510, 530, 545, 565]
    for key in ("chromium", "firefox", "webkit"):
        run = record("six-" + key)
        require(run["engine"] == key and run["status"] == "PASS" and not run["failures"], key)
        require(run["archive"] == kit["BORVAT-Team-Lab.zip"]["sha256"] and
                run["workbook"] == kit["BORVAT-Werkblad.xlsx"]["sha256"], "Trial file identity")
        require(run["code"] == "02098406000050" and run["unchangedPicksAndStock"] and
                run["unchangedReceiptsAndProceeds"] and run["catalogueReads"] == 9, "Shop balances")
        rows = run["markets"]
        require(len({r["company"] for r in rows}) == 6 and
                [r["seller"] for r in rows] == ["demo-" + n for n in "abcdef"] and
                [r["units"] for r in rows] == [28, 12, 6, 7, 8, 9], "Independent owners and quantities")
        require([r["decision"] for r in rows] == ["approve"] * 4 + ["decline", "withdraw"] and
                [r["proposal"] for r in rows] == [535, 1995, 510, 530, 550, 570] and
                [r["before"] for r in rows] == run["beforePrices"] == before and
                [r["final"] for r in rows] == after, "Prices and proposal outcomes")
        require(run["workbookRows"] == {"range": "Prijzen!A8:B9",
                "secondItem": {"before": 6995, "after": 7199}}, "Workbook second row")
        require(run["buyers"] == {market: after for market in ("nl-NL", "fr-BE", "nl-BE", "de-DE", "fr-FR")},
                "Buyer-visible offer prices")
    print("Six shops, one product, five buyer settings and three browser engines agree.")


def device_clocks():
    from datetime import date, timedelta

    record_clock = record("device-clock")
    require(not record_clock["errors"] and not record_clock["outbound"], "Offline device check")
    require(record_clock["fileSha256"] == record("packages")[PACKAGES[3]]["sha256"], "Device check file")
    require(record_clock["languages"] == ["nl-NL", "nl-BE", "fr-BE", "de-DE", "fr-FR", "en-NL", "ar"],
            "Device languages")
    expected = []
    for day in ["2000-01-01", "2024-02-29", "2026-03-29", "2026-10-25",
                "2026-12-06", "2026-12-07", "2026-12-31", "2099-12-31"]:
        d = date.fromisoformat(day)
        sunday = d + timedelta(days=6 - d.weekday())
        expected.append({"receipt": day, "sunday": sunday.isoformat(),
                         "due": (sunday + timedelta(days=10)).isoformat()})
    require(record_clock["expected"] == expected, "Device date reference")
    zones = {"Europe/Amsterdam": [-60, -120], "Pacific/Honolulu": [600, 600],
             "Pacific/Kiritimati": [-840, -840]}
    devices = record_clock["devices"]
    require(len(devices) == len(zones) and {r["timezoneId"]: r["offsets"] for r in devices} == zones,
            "Actual browser time zones")
    require(len({d["visibleSha256"] for d in devices}) == 1 and
            all(d["receiptViews"] == 56 and d["uncollectedZero"] == 7 and d["amountCents"] == 5000
                for d in devices), "A device changed the seller's payout")
    print("Three device clocks agree for 168 receipt views and 21 uncollected parcels.")


def calculations():
    s = record("settlement")
    require(s["timeZone"] == "Europe/Amsterdam" and s["status"] == "PASS", "Settlement run")
    d = s["stats"]
    require(d["calendarBoundaries"] == d["deadlines"] == 2 * d["days"] == 73050 and
            (d["statements"], d["parcels"], d["shortfalls"]) == (5000, 65248, 1187), "Settlement counts")
    replay = record("combinations")
    parts = replay["metrics"]
    require(replay["status"] == "PASS" and parts["assignments"] == 916352 and parts["earlier"] == 3942 and
            parts["together"] == 13546 and parts["combinedGoals"] == 4727 and
            parts["unchanged"] + parts["single"] + parts["multiple"] == parts["baskets"] == 20000, "Basket replay")
    for row in record("capacity").values():
        require(row["status"] == "PASS" and row["testReceiptCents"] == 125975 and
                row["buyers"] == row["reservations"] == row["ordersAfterReplay"] == row["intents"] == 50,
                "Order replay")
    restore = record("restore")
    require(restore["status"] == "PASS" and restore["equalTotalWrongCompanyBlocked"] and
            restore["cut"]["unknown"] == restore["interruptedAfter"] + restore["second"]["recovered"] == 24 and
            not restore["second"]["redispatches"] and not restore["final"]["reviewQueueAtEnd"], "Restore")
    print("Receipt boundaries, return holds, basket comparison, load exercise and restore agree.")


def statements():
    from csv import DictReader
    from datetime import date, datetime, timedelta
    from zoneinfo import ZoneInfo
    zone = ZoneInfo("Europe/Amsterdam")
    expected = {
        "sunday": (5000, 0, 5000, 0, 1),
        "monday": (5000, 0, 5000, 0, 1),
        "split": (2500, 2500, 5000, 0, 1),
        "pickup": (0, 0, 5000, 0, 21),
        "release": (5000, 0, 0, 0, 1),
        "transit": (0, 0, 5000, 0, 1),
        "credit": (5000, 0, 0, 5000, 1),
    }
    for label, totals in expected.items():
        p = EVIDENCE / ("example-" + label + ".csv")
        with p.open(encoding="utf-8", newline="") as f:
            data = list(DictReader(f))
        require(all(len(r) == 18 and r["shop"] == "demo-a" and r["company"] == "company-demo-a"
                    for r in data), label)
        require(len(data) == len({row["reference"] for row in data}), "Duplicate reference")
        deliveries = [r for r in data if r["BORVAT_TEST_EUR"] == "delivery"]
        claims = [r for r in data if r["BORVAT_TEST_EUR"] == "claim"]
        require((len(deliveries), len(claims)) == (22, 1), "Parcel and claim counts")
        require(claims[0]["hold_deadline_utc"] == "2026-12-30T11:00:00.000Z", "Claim maturity")
        held = sum(int(r["held_cents"]) for r in data)
        credited = sum(int(r["credited_cents"]) for r in data)
        paid = sum(int(r["paid_cents"]) for r in data)
        due = {}
        waiting = 0
        for row in deliveries:
            if row["state"] == "awaiting":
                require(not row["due_day"] and not row["timestamp_utc"] and
                        not row["customer_receipt_amsterdam"], "Awaiting receipt")
                waiting += 1
                continue
            stamp = datetime.fromisoformat(row["timestamp_utc"].replace("Z", "+00:00"))
            day = stamp.astimezone(zone).date()
            payment = day + timedelta(days=16 - day.weekday())
            require(day.isoformat() == row["customer_receipt_amsterdam"] and payment.weekday() == 2 and
                    payment.isoformat() == row["due_day"], "Independent date calculation")
            due[payment] = due.get(payment, 0) + int(row["gross_cents"]) - int(row["fee_cents"])
        debits = paid + held + credited - sum(int(r["restored_fee_cents"]) for r in data)
        next_day = date(2026, 12, 30 if label in ("release", "transit") else 23 if label == "monday" else 16)
        current = future = 0
        for payment, amount in sorted(due.items()):
            used = min(amount, debits)
            debits -= used
            if payment <= next_day:
                current += amount - used
            else:
                future += amount - used
        require((current, future, held, credited, waiting) == totals, label)
        require(debits == (5000 if label == "pickup" else 0), "Uncovered hold")
    print("Seven itemised seller exports agree with the independent receipt-week calculation.")


def packaged_native(folder):
    from datetime import datetime
    from zipfile import ZipFile

    run = record("headless")
    snapshot = run["marketplace"]
    kit = record("packages")["BORVAT-Team-Lab.zip"]
    require(snapshot["source"] == record("source")["source"] and not snapshot["dirty_paths"]
            and snapshot["branch"] == "DETACHED", "Packaged server run identity")
    require(run["teamArchiveSha256"] == kit["sha256"] and
            run["serverEntrySha256"] == kit["serverEntrySha256"] and
            run["archiveFilesVerified"] == 340, "Packaged content identity")
    if folder is not None:
        with ZipFile(folder / "BORVAT-Team-Lab.zip") as package:
            files = [n for n in package.namelist() if n.startswith(("BORVAT/server/", "BORVAT/public/"))]
            require(len(files) == len(set(files)) == run["archiveFilesVerified"], "Team archive contents")
            require(hashlib.sha256(package.read("BORVAT/server/index.mjs")).hexdigest() ==
                    run["serverEntrySha256"], "Packaged server entry")
    b = run["bootstrap"]
    require(b["reportedCounts"] == {"PASS": 55} and b["upstreamSummary"] is None and
            b["twoSitesFlag"] is None and b["status"] == "BLOCKED" and b["exit"] == 2 and
            b["installerDeadlineSeconds"] == 900 and b["os_identity_isolation"] == "BLOCKED" and
            b["fresh_database"] and not any(b[k] for k in
              ("fresh_install_succeeded", "seed_restore_used", "upstream_patched", "phase_complete",
               "deploy_authorized", "merge_authorized")), "Combined installer deadline")
    require(b["source_after"] == record("comparison")["upstream"] and
            b["private_runtime_removed"] and b["shutdown"] == [0, 0] and
            b["cleanup"]["separateHttpShutdown"] and b["cleanup"]["scratchRemoved"] and
            b["cleanup"]["remaining"] == 0, "Upstream revisions and private cleanup")
    interval = b["httpWindow"]
    elapsed = datetime.fromisoformat(b["finished_at_utc"]) - datetime.fromisoformat(interval["from"])
    require(abs(elapsed.total_seconds() - interval["seconds"]) < .002 and
            interval["commandCompletions"] == {"200": 149} and
            interval["prefixBytes"] < interval["retainedBytes"] and
            interval["prefixSha256"] != run["sourceRecordHashes"]["frappe-http.log"],
            "Completion window and excluded late HTTP output")
    require(b["databaseMessages"] == {"errorEntries": 6, "code123": 6,
            "tables": {"tabBin": 3, "tabSales Order": 3}}, "Database observations")
    app = run["borvat"]
    m = app["merchant"]
    base = record("native-compiled")["merchantReceipts"]
    require(app["native"] == {"status": "PASS", "cases": {"PASS": 12}} and
            app["compiled"] == {"status": "PASS", "cases": {"PASS": 13}} and
            app["mobile"] == {"status": "PASS", "checks": 7}, "Packaged run cases")
    require(m["status"] == "PASS" and m["vouchers"] == 12 and
            m["observations"] == base["settledIllustration"] and
            m["companies"] == [{k: row[k] for k in
            ("company", "quantity", "issuer", "balancedVouchers", "creditCents")}
            for row in base["documents"]], "Packaged accounting replay")
    flow = base["handover"]
    require(m["timeZone"] == flow["zone"] and m["reportedAt"] == flow["reportedAt"] and
            m["handover"] == [{k: flow[day][k] for k in ("at", "due")} for day in ("sunday", "monday")],
            "Packaged handover and reporting dates")
    print("Packaged server reconciliation agrees. The additional combined installer timed out.")


def native():
    data = record("native")
    cycle = record("native-cycle")
    journey = record("native-compiled")
    require(data["source"] == record("source")["source"] and
            cycle["sourceCommit"] == journey["sourceCommit"] == HEAD, "Native identity")
    require(data["fresh_database"] and data["fresh_two_sites_installed"] is None and
            data["fresh_install_succeeded"] and data["private_runtime_removed"] and
            not data["phase_complete"] and data["os_identity_isolation"] == "BLOCKED" and
            not data["seed_restore_used"] and not data["upstream_patched"], "Native boundaries")
    require(data["status"] == "BLOCKED" and data["bootstrapExit"] == 2 and
            data["native_summary"] is None and data["reportedUpstreamIssue"] == "browser-timeout" and
            data["reportedUpstreamCaseCounts"] == {"PASS": 55, "FAIL": 1}, "Preserve blocked warehouse result")
    cases = data["wmsCheckList"]
    require(len(cases) == 56 and all(v["status"] == "PASS" for v in cases[:55]) and
            cases[-1] == {"status": "FAIL", "id": "B01_rendered_existing_React_full_native_cycle"},
            "Unresolved warehouse browser test")
    require(data["artifactHashes"]["borvat-native-cycle.json"] == sha(EVIDENCE / "native-cycle.json") and
            data["artifactHashes"]["borvat-compiled-http.json"] == sha(EVIDENCE / "native-compiled.json"),
            "Raw receipts")
    require(cycle["status"] == journey["status"] == journey["browser"]["status"] == "PASS" and
            len(cycle["cases"]) == 12 and len(journey["cases"]) == 13 and len(journey["browser"]["checks"]) == 7
            and all(c["status"] == "PASS" for c in cycle["cases"] + journey["cases"]), "Native subcases")
    require(data["entrySha256"] == journey["compiledEntrySHA256"] ==
            record("packages")["BORVAT-Team-Lab.zip"]["serverEntrySha256"], "Connected entry identity")
    for f in journey["browser"]["captures"]:
        require(data["artifactHashes"][f] == sha(EVIDENCE / "screens" / f.replace("borvat-", "")), f)
    recap = record("attempts")
    require(recap["tracking"]["failure"]["exit"] == 1 and recap["tracking"]["retest"]["exit"] == 0,
            "Tracking correction history")
    primary = recap["native"][-1]
    require(primary["attempt"] == 9 and primary["entrySha256"] == data["entrySha256"] and
            primary["timeoutMs"] == 10000 and primary["nativePageErrors"] == 0 and
            primary["scenariosCompleted"] == 6 and primary["case"] == cases[-1]["id"] and
            primary["storage"]["mode"] == "tmpfs" and primary["storage"]["hashAndTimeChecked"] and
            primary["warehouse"] == data["reportedUpstreamCaseCounts"], "Current browser observation")
    require(len(recap["native"]) == 9 and sum(
        attempt.get("merchant", {}).get("status") == "PASS" for attempt in recap["native"]
    ) == 7, "Preserve every attempted run")
    require(primary["exit"] == 2 and primary["status"] == "BLOCKED" and primary["source"]["head"] == HEAD and
            primary["compiled"]["sha256"] == sha(EVIDENCE / "native-compiled.json") and
            primary["bootstrapSha256"] == data["artifactHashes"]["bootstrap-results.json"], "Native attempts")
    require(all(attempt["privateRuntimeRemoved"] for attempt in recap["native"]), "Disposable cleanup")
    require(all(a["exit"] == 2 and a["timeoutMs"] == 10000 and a["warehouse"] == {"PASS": 55, "FAIL": 1}
                and a["merchant"]["status"] == "PASS" for a in recap["native"][:4]), "Original timeouts")
    interrupted = recap["native"][4]
    require(interrupted["status"] == "INTERRUPTED" and interrupted["exit"] is None and
            interrupted["manuallyRemovedAfterInterruption"] and interrupted["initialSnapshotMatchedOnResume"],
            "Interrupted exercise has no exit code")
    windows = {row["attempt"]: row for row in record("timing")["attempts"]}
    require(5 not in windows and all(windows[k]["warehouseBrowserStatus"] == "FAIL" for k in range(1, 5)),
            "Keep prior failures distinct from interrupted runs")
    require(len(windows[3]["caseWindows"]) == 6 and
            all(x["code"] == 123 and x["status"] == "PASS" and x["contiguous"] and
                x["previousReceipt"] < x["logWrite"] < x["caseReceipt"] for x in windows[3]["caseWindows"]),
            "Sampled case windows")
    limited, preflight = recap["native"][5:7]
    require(limited["exit"] == 2 and limited["status"] == "BLOCKED" and
            limited["timeoutMs"] == 900000 and limited["warehouse"] == {"PASS": 55} and
            limited["merchant"]["status"] == "PASS" and limited["entrySha256"] == data["entrySha256"],
            "Installer timeout before final warehouse receipt")
    require(preflight["stage"] == "preflight" and preflight["exit"] == 2 and
            not preflight["shutdownCodes"] and "warehouse" not in preflight, "Failed port check")
    require(windows[6]["warehouseBrowserStatus"] == "NO_REPORT" and 7 not in windows,
            "Do not attribute a receipt to an unreported test")
    require([r["case"].split("_")[0] for r in windows[6]["caseWindows"]]
            == ["O06", "P07", "P08", "P11", "C01", "C02"], "Time windows on the current source")
    require(all(r["code"] == 123 and r["status"] == "PASS" and r["contiguous"] and
                r["previousReceipt"] < r["logWrite"] < r["caseReceipt"]
                for r in windows[6]["caseWindows"]), "Observed diagnostic timestamps")
    comparison = record("comparison")
    require(comparison["upstream"] == data["source_after"], "Pinned upstream versions")
    previous, observations = comparison["rows"][:3], comparison["rows"][3:]
    require([d["run"] for d in previous] == [24, 25, 26] and
            [d["elapsedFromFirstCompletionSeconds"]["150"] for d in previous] == [97, 93, 93] and
            all(d["browser"] == "PASS" and not d["sameMerchantTrial"] for d in previous),
            "Earlier comparison counts")
    require([d["elapsedFromFirstCompletionSeconds"]["150"] for d in observations[:4]] ==
            [129, 118, 149, 132], "First four timing observations")
    require([d["run"] for d in observations] == list(windows), "Timing windows")
    for item in observations:
        observed = windows[item["run"]]
        require(item["logSha256"] == observed["httpLogSha256"] and
                item["statusCounts"] == observed["postCompletionsByStatus"] and
                item["browser"] == observed["warehouseBrowserStatus"] and
                item["sameMerchantTrial"], "Pilot comparison counts")
    standalone = recap["native"][7]
    require(standalone["attempt"] == 8 and standalone["entrySha256"] == data["entrySha256"]
            and standalone["exit"] == 2 and standalone["timeoutMs"] == 10000 and
            standalone["warehouse"] == {"PASS": 55, "FAIL": 1} and standalone["scenariosCompleted"] == 10
            and standalone["merchant"]["status"] == "PASS" and
            windows[8]["postCompletionsByStatus"] == {"200": 106}, "Independent scheduling observation")
    require(windows[9]["postCompletionsByStatus"] == {"200": 59} and
            windows[9]["warehouseBrowserStatus"] == "FAIL", "Memory-backed run observation")
    control = record("control")
    require(control["source_after"] == comparison["upstream"] and
            control["storage"]["mode"] == primary["storage"]["mode"] and
            control["storage"]["hashAndTimeChecked"] and control["cpuList"] == primary["cpuAffinity"] and
            control["fresh_database"] and control["private_runtime_removed"] and
            not control["seed_restore_used"] and not control["upstream_patched"] and
            [v["exit_code"] for v in control["service_shutdown"]] == [0, 0], "Independent upstream control")
    independent = control["caseEvidence"]
    require(control["exit"] == 2 and control["status"] == "BLOCKED" and
            not control["phase_complete"] and control["os_identity_isolation"] == "BLOCKED" and
            independent["browser"] == "FAIL" and independent["counts"] == {"PASS": 55, "FAIL": 1} and
            independent["timeoutMs"] == 10000 and independent["pageErrors"] == 0 and
            len(independent["scenarioResults"]) == 11 and
            all(r["status"] == "PASS" for r in independent["scenarioResults"]) and
            independent["scenarioResults"][-1]["name"] == "cancel_picked_reload_reservations_released" and
            control["warehouseWindow"]["postCompletionsByStatus"] == {"200": 140} and
            control["warehouseWindow"]["secondsFromFirstCompletion"]["100"] == 114,
            "Independent control browser result")
    m = journey["merchantReceipts"]
    require(m["status"] == "PASS" and m["stage"] == "complete", "Merchant acceptance exercise")
    h = m["handover"]
    require(h["zone"] == "Europe/Amsterdam" and h["reportedAt"] == h["monday"]["at"] and
            h["sunday"]["at"] == "2026-12-06T22:59:30.000Z" and h["monday"]["at"] == "2026-12-06T23:01:00.000Z"
            and [h[day]["due"] for day in ("sunday", "monday")] == ["2026-12-16", "2026-12-23"],
            "Delivery week must use customer receipt including late reports")
    documents = m["documents"]
    require([(r["company"], r["issuer"], r["quantity"], r["creditCents"], r["balancedVouchers"]) for r in documents]
            == [("TEST-A", "delegated", 1, 2000, 6), ("TEST-A", "delegated", 5, 0, 3),
                ("TEST-B", "seller", 2, 0, 3)], "Company, routing, credit and general ledger")
    require([documents[i]["order"] for i in [1, 2]] == [h[day]["order"] for day in ("sunday", "monday")]
            and documents[0]["quarantineUnits"] == 1, "Order and inventory links")
    require([(r["company"], r["amountCents"]) for r in m["transfers"]] ==
            [("TEST-A", 2000), ("TEST-A", 8000), ("TEST-B", 1600), ("TEST-B", 2000)],
            "Simulated prior payments")
    receipts = m["settledIllustration"]
    a, b = receipts["delegated"], receipts["seller"]
    require(a["matchedCents"] - a["olderPayoutCents"] - a["creditedCents"] == a["remainingCents"] == 8000 and
            b["matchedCents"] == b["paidWhileHeldCents"] + b["releasedCents"] == 3600 and b["feeCents"] == 400,
            "Reconciliation")
    print("Two local accounting sites, 12 balanced merchant vouchers and separate receipt weeks agree.")
    print("Attempt 9 warehouse browser FAILED. Bootstrap and OS identity isolation remain BLOCKED.")
    print("No live transfer or deployment is verified.")


if __name__ == "__main__":
    require(len(sys.argv) <= 2, "Usage: python3 verify.py [distribution-directory]")
    inventory()
    commands()
    browser_attempts()
    folder = Path(sys.argv[1]) if len(sys.argv) == 2 else None
    browser(folder)
    companion(folder)
    six_shops()
    device_clocks()
    wednesdays(folder)
    calculations()
    statements()
    packaged_native(folder)
    native()
