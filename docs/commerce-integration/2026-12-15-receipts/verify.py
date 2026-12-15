"""Offline consistency checks for the 15 December 2026 review.

With no argument this reads only the checked-in record. With a ZIP or its
extracted directory it also compares every private byte, without executing
or extracting anything. This checks a historical observation. It neither
reruns a browser nor signs, approves or releases an application.
"""
from argparse import ArgumentParser
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile
import json
import re


HERE = Path(__file__).resolve().parent
DATA = HERE / "evidence"
LAB = "BORVAT-Team-Lab.zip"
KIT = "BORVAT-Review-V2"
PLANNER = "BORVAT-13W"
BUILD = "5d02d53fd4a9e08912921f2433ec04f8db7ba73a"
HANDOUT = "2ce958cd3edda6b5661382ec8163e7d16531cdb87eeb5f208c57a4bea3283a96"
PLANNING_ARCHIVE = "2bbc5929a0c51c8932f67e306b0501079abf7f5b6343c5f29f1cbf5e6600e242"


def check(ok, label):
    if not ok:
        raise ValueError(f"Mismatch in {label}")


def read(name):
    return json.loads((DATA / f"{name}.json").read_text(encoding="utf-8"))


def digest(body):
    return sha256(body).hexdigest()


def match(body, record, name):
    check(len(body) == record["bytes"] and digest(body) == record["sha256"], name)


def verify_listing(files):
    for name in files:
        check(re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9.-]*", name), "flat handout names")
    listing = "".join(
        f"{files[k]['sha256']}  {k}\n" for k in sorted(files) if k != "SHA256SUMS"
    )
    match(listing.encode(), files["SHA256SUMS"], "inner checksum list")


def inventory():
    kit = read("kit-v2")
    outer = kit["reviewArchive"][KIT + ".zip"]
    check(outer["sha256"] == HANDOUT, "delivered ZIP digest")
    files = kit["contents"]
    check(len(files) == 25 and LAB in files, "inventory")
    verify_listing(files)
    return files, outer


def verify_files(path, files, outer, root=KIT):
    check(not path.is_symlink(), "regular handout or directory")
    if path.is_dir():
        check({p.name for p in path.iterdir()} == set(files), "directory entries")
        for name, info in files.items():
            item = path / name
            check(not item.is_symlink() and item.is_file(), name)
            check(item.stat().st_size == info["bytes"], name)
            match(item.read_bytes(), info, name)
    else:
        check(path.is_file() and path.stat().st_size == outer["bytes"], "archive size")
        with path.open("rb") as stream:
            match(stream.read(), outer, root + " ZIP")
            with ZipFile(stream) as archive:
                names = archive.namelist()
                check(len(names) == len(files), "member count")
                check(set(names) == {root + "/" + k for k in files}, "member paths")
                for name, info in files.items():
                    entry = archive.getinfo(root + "/" + name)
                    check(entry.file_size == info["bytes"], name)
                    match(archive.read(entry), info, name)
    print(f"Matched {len(files)} private files in {root}, including the checksum list.")


def commands(package):
    log = read("commands")
    check(log["baseline"]["gate"]["eligible"] is False, "initial release hold")
    runs = log["runs"]
    for key, row in runs.items():
        check(re.fullmatch("[0-9a-f]{64}", row["outputSHA256"]), key)
        if key in ("buyer-red", "buyer-green"):
            check(row["observations"]["fail"] == int(key == "buyer-red"), key)
            continue
        source = log["sources"][row["source"]]
        check(row["start"] <= row["end"], key)
        if key.startswith("v5-") and key != "v5-kit-internal":
            check(all(source[k] == v for k, v in package["build"]["source"].items()), key)
            check(source["dirtyPathCount"] == 0 and row["exit"] == 0, key)
        if row["exit"]:
            check(row.get("open") or runs[row["followedBy"]]["exit"] == 0, key)
    for k in ("final-gate", "final-parity", "final-original",
              "closed-gate", "closed-parity", "closed-original"):
        check(runs[k]["exit"] != 0 and runs[k]["open"], k)
    review = runs["closed-source-review"]["observations"]
    check((review["unchanged"], review["reviewedChanges"], review["total"],
           review["unresolvedOriginalAssets"]) == (334, 165, 499, 69), "source review")
    check(runs["closed-gate"]["observations"]["eligible"] is False, "closed release gate")
    check(runs["closed-foundation"]["observations"]["execution"] == "ON_HOLD", "execution")
    for k in ("final-foundation", "final-source-review", "v5-lint", "v5-default",
              "v5-isobuild", "v5-kit-internal", "v5-cv-types", "closed-foundation",
              "closed-source-review", "closed-links", "book5-print", "book5-pack", "book5-retake"):
        check(runs[k]["exit"] == 0, k)
    for k, n in {"v5-service": 305, "v5-unit": 156, "v5-delivery": 39,
                 "price-model4": 8, "v5-account": 3, "closed-fees": 24}.items():
        tests = runs[k]["observations"]
        check(tests["tests"] == n and runs[k]["exit"] == 0, k)
        check(tests.get("pass") == n or tests.get("ok") is True, k)
    print(f"Reviewed {len(runs)} historical command records including failures and holds.")
    return runs


def browser(files, runs):
    record = read("browser")
    cases = record["checks"]
    for name, row in cases.items():
        check(runs[name]["exit"] == 0 and row["status"] == "PASS", name)
        check(not row.get("errors") and not row.get("outbound"), name)
        check(not row["violations"], name)
    for name, pic in record["screens"].items():
        check(pic["run"] in cases and Path(name).name == name, name)
        check(digest((DATA / "screens" / name).read_bytes()) == pic["sha256"], name)
    check(len(record["print"]) == 13, "guide count")
    for name, pdf in record["print"].items():
        check(pdf["pages"] == 2 and "A4" in pdf["size"], name)
        check(pdf["sha256"] == files[name]["sha256"], name)
    expected_pages = {k for k in files if k.endswith(".html")}
    for engine, suffix in (("chromium", "ch"), ("firefox", "ff"), ("webkit", "wk")):
        pages = {}
        for profile, page in (("merchants", "Merchants"), ("direct", "Receipts"),
                              ("cv", "Conversations"), ("path", "Merchants")):
            proof = cases[f"v5-{profile}-{suffix}"]
            check(proof["engine"] == engine, profile)
            for doc in proof["files"]:
                ext = "-AR.html" if doc["language"] == "ar" else ".html"
                name = "BORVAT-" + page + ext
                check(files[name]["sha256"] == doc["sha256"], name)
                pages[name] = doc["sha256"]
        for run in (f"price-{engine}4", f"menu-{engine}3"):
            proof = cases[run]
            check(proof["engine"] == engine, run)
            pages.update(proof["files"])
        check(pages == {k: files[k]["sha256"] for k in expected_pages}, engine)
    for label in ("support", "questions", "switch", "connected", "lab", "shops", "review",
                  "loss", "recovery-ui", "day", "year", "short", "local", "browser", "markets"):
        row = cases["v5-" + label]
        if label not in ("connected", "local", "browser", "markets"):
            check(row["sha256"] == files[LAB]["sha256"], label)
    q = cases["v5-questions"]["questions"]
    check((q["buyer"], q["shop"], q["platform"], q["competingShop"], q["orders"])
          == (2, 2, 4, 0, 0), "private offer consultation")
    for name in ("review", "loss"):
        x = cases["v5-" + name]["receiptReview"]
        check(x["lostReceipt"] == (name == "loss") and x["staleStatus"] == 409, name)
        check(x["originalOperatorWrites"] == 1 and x["upcomingCents"] == 4500, name)
    print("Matched the ten offline HTML files across three engines and 13 two-page guides.")

def commercial():
    runs = read("volume")["runs"]
    for name in ("volume-first", "volume-slim", "v3-volume", "v5-volume"):
        result = runs[name]
        check(result["status"] == "PASS", name)
        check([p["count"] for p in result["checkpoints"]] ==
              [1, 10, 11, 20, 25, 26, 125, 126, 250, 251, 1000, 1001], name)
        check([p["cents"] for p in result["checkpoints"]] ==
              [0, 0, 7, 70, 105, 110, 605, 609, 1105, 1108, 3355, 3357], name)
        check(result["creditCount"] == 1 and result["afterCreditCents"] == 3357, name)
        check(not any(result[k] for k in ("duplicates", "readEffects", "otherCompany")), name)
        check(len(result["reads"]) == 5 and sorted(result["reads"])[2] == result["medianReadMs"], name)
        check([w["quantity"] for w in result["afterMidnight"]] == [0, 1001], name)
    check(runs["v5-volume"]["exported"] == {
        "rows": 1001, "cents": 3357, "unchangedAfterCredit": True,
    }, "weekly reconciliation")
    replay = read("settlement")
    calendar = replay["calendarReplay"]
    check(calendar["status"] == "PASS" and calendar["timeZone"] == "Europe/Amsterdam", "calendar")
    check(calendar["stats"]["days"] == 36525 and calendar["stats"]["statements"] == 5000,
          "settlement replay")
    cases = replay["reviewReplay"]["cases"]
    check([(x["verdict"], x["effectiveDue"], x["upcomingCents"], x["laterCents"])
           for x in cases] == [("keep", "2026-12-16", 5000, 0),
                               ("approve", "2026-12-23", 4500, 500)], "correction outcomes")
    check(all(x["heldCents"] == 5000 and x["unreceivedCents"] == 1000 for x in cases), "hold")
    local = read("isolated")
    check(all(row["status"] == "PASS" for row in local.values()), "isolated exercises")
    recovery = local["v5-recovery"]
    check(recovery["equalTotalWrongCompanyBlocked"] and recovery["result"]["unknown"] == 0,
          "restored company boundary")
    print("Matched the invoice tiers, export, weekly cutoff, receipt review and recovery.")


def workbooks(runs):
    p = read("portfolio")
    kit = read("planner-kit")
    outer = kit["archive"][PLANNER + ".zip"]
    check(kit["status"] == "PASS" and outer["sha256"] == PLANNING_ARCHIVE, "planner ZIP")
    check(runs["book5-pack"]["outputSHA256"] == digest((DATA / "planner-kit.json").read_bytes()),
          "planner record digest")
    members = kit["members"]
    check(len(members) == 11, "planner member count")
    verify_listing(members)
    check(p["status"] == "PASS" and runs["book5-audit"]["exit"] == 0, "workbook audit")
    check(runs["book5-audit"]["outputSHA256"] == digest((DATA / "portfolio.json").read_bytes()),
          "audit record digest")
    groups = p["generatedCases"]
    check(len(groups) == 14 and len(set(p["invalidSuppressed"])) == 10, "workbook scenarios")
    for lang in ("NL", "DE", "FR", "EN", "AR"):
        name = f"{PLANNER}-{lang}.xlsx"
        row = p["files"][name]
        check(members[name] == {k: row[k] for k in ("sha256", "bytes")}, name)
        layout = kit["layouts"][lang]
        check(f"{PLANNER}-{lang}.pdf" in members and layout["pages"] == 6 and
              layout["dates"] == [13, 1, 26, 26, 26, 26] and
              layout["summaryAfterCents"] == p["initial"]["afterCents"], lang)
        check(row["inputs"] == 167 and row["formulas"] == 1294, lang)
        check(groups[lang] == p["initial"], lang)
    for group in groups.values():
        check(group["feeCents"] - group["costCents"] == group["afterCents"], "weekly contribution")
    check(p["initial"]["feeCents"] == 68674 and p["initial"]["afterCents"] == 39834, "example")
    check(groups["mergedOutlets"]["feeCents"] == 69080, "shared allowance")
    check(groups["sellerManaged"]["feeCents"] == 0, "own issue")
    check(groups["extrasOnly"]["feeCents"] == 0, "other documents")
    check(groups["below"]["atRiskCompanyWeeks"] == 0 and
          groups["atRisk"]["atRiskCompanyWeeks"] == 78, "incremental cost")
    print("Matched 14 planning scenarios and ten invalid inputs in the separate analysis.")
    return members, outer


def native(package):
    attempts = read("native")["attempts"]
    check([x["number"] for x in attempts] == list(range(1, 12)), "native attempt history")
    for row in attempts:
        n = row["number"]
        label = f"native {n}"
        setup = row["bootstrap"]
        check(setup["phase_complete"] is False and setup["os_identity_isolation"] == "BLOCKED", label)
        check(setup["fresh_database"] and setup["private_runtime_removed"], label)
        check(all(s["exit_code"] == 0 for s in setup["service_shutdown"]), label)
        check(not any(setup["source_after"][k] for k in ("wms_dirty", "accounting_dirty")), label)
        app = row["borvat"]
        check(app["compiled"] == {"PASS": 13} and app["service"] == {"PASS": 12}, label)
        check(app["browser"] == "PASS" and app["merchant"] == "PASS", label)
        if n <= 2:
            check(row["exit"] != 0 and row["B01"]["status"] == "FAIL" and "index" not in row, label)
            check(row["observedCaseStatus"] == {"PASS": 55, "FAIL": 1}, label)
            continue
        check(row["observedCaseStatus"] == {"PASS": 56}, label)
        if n == 10:
            check(row["exit"] == 2 and setup["status"] == "BLOCKED", label)
            check("900 second" in setup["observedFailure"] and not setup["fresh_install_succeeded"],
                  "installer timeout")
        else:
            check(row["exit"] == 0 and setup["status"] == "NATIVE_CANDIDATE_EXECUTED", label)
            check(setup["native_summary"] == {"PASS": 56, "FAIL": 0, "BLOCKED": 0}, label)
        check(row["B01"]["status"] == "PASS" and row["B01"]["scenarios"] == 20, label)
        check("--trial-index" in row["flags"], label)
        for k, start, end in (("install", "ALL", "ref"), ("remove", "ref", "ALL")):
            trial = row["index"][k]
            check(trial["originalColumnsAndValuesUnchanged"] is True, label)
            check((trial["before"]["access"], trial["after"]["access"]) == (start, end), label)
        if n >= 5:
            tx = row["retry"]
            check(tx["status"] == "PASS" and tx["rollbackCauses"] == [1020], label)
            check(tx["winnerReplayIdentical"] and tx["cancellationReplayIdentical"], label)
            check(tx["stockRejected"] and tx["after"]["activeReservations"] == 0, label)
        if n >= 6:
            check(tx["pickRollbackCauses"] == [1020] and tx["cancelledPickRejected"], label)
            check(tx["pickListItems"] == 0 and tx["sameConnectionSalesOrder123"] == 1, label)
    last = attempts[-1]
    check(last["source"] == package["build"]["source"] and last["server"] == package["server"],
          "tested compiled server")
    check(last["labSHA256"] == package["zip"], "last native archive")
    evidence = read("native-cases")
    check(evidence["attempt"] == 11 and len(evidence["upstream"]) == 56, "last case list")
    check(all(x["status"] == "PASS" for k in ("service", "compiled", "warehouseBrowser", "upstream")
              for x in evidence[k]), "individual case outcomes")
    shop = evidence["merchant"]
    times = shop["handover"]
    check([times[k]["due"] for k in ("sunday", "monday")] == ["2026-12-16", "2026-12-23"],
          "receipt dates")
    fees = shop["invoiceService"]
    check(fees["reconciledReferences"] == 2 and len(fees["issuerTimes"]) == 2, "issued references")
    for kind, count in (("delegated", 2), ("own", 0)):
        weeks = fees[kind]["weeks"]
        check(sum(w["quantity"] for w in weeks) == count and not any(w["feeCents"] for w in weeks), kind)
    print("Preserved two failed controls and the timeout during trial 10. OS identity isolation remains BLOCKED.")


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("handout", nargs="?", type=Path)
    parser.add_argument("--planner", type=Path, help="Optional 13-week ZIP or its extracted directory")
    args = parser.parse_args()
    files, outer = inventory()
    if args.handout:
        verify_files(args.handout, files, outer)
    package = read("package-v5")
    check(package["build"]["source"]["head"] == BUILD and not package["build"]["dirty_paths"],
          "package build")
    check(package["zip"] == files[LAB]["sha256"], "lab in handout")
    runs = commands(package)
    browser(files, runs)
    commercial()
    members, planner = workbooks(runs)
    if args.planner:
        verify_files(args.planner, members, planner, PLANNER)
    native(package)
    print("Consistent historical review. Default release remains on hold.")


if __name__ == "__main__":
    main()
