"""Check internal consistency of this historical review. No network or extraction."""

import argparse
import hashlib
import json
from pathlib import Path
import re
from statistics import median
import zipfile


HERE = Path(__file__).resolve().parent
BROWSERS = ("chromium", "firefox", "webkit")


def read(key):
    return json.loads((HERE / "evidence" / (key + ".json")).read_bytes())


def check(value, context):
    if not value:
        raise ValueError(f"Evidence mismatch in {context}")


def matched(row, **expected):
    for k, v in expected.items():
        check(row.get(k) == v and type(row.get(k)) is type(v), k)


def verify_kit(path):
    report = read("review")
    archive = report["archive"]
    members = archive["contents"]
    matched(archive, name="BORVAT-Review-V3.1.zip", entries=21)
    repeat = read("rebuild")["result"]
    matched(repeat, review=archive["sha256"], reviewLab=members["BORVAT-Team-Lab.zip"],
            identicalStandalone=19, members=426, identicalLabMembers=422, generatedNamePairs=2,
            assetMetadataExcludingMtime=169, ssrHandlerNamesCompared=True)
    check(len(members) == archive["entries"], "kit size")
    check(all(re.fullmatch(r"[a-zA-Z0-9._-]+", n) for n in members), "names")
    for browser in BROWSERS:
        rows = report["index"][browser]
        check(len(rows) == 4, "guide breakpoints")
        for r in rows:
            matched(r, links=13, errors=0, engine=browser, direct=browser != "chromium")
        check({r["lang"] for r in rows if r["visits"] == 13} == {"nl", "ar"}, "guide visits")
    if path:
        check(path.stat().st_size == archive["bytes"], "archive length")
        check(hashlib.sha256(path.read_bytes()).hexdigest() == archive["sha256"], "kit identity")
        prefix = Path(archive["name"]).stem + "/"
        with zipfile.ZipFile(path) as book:
            names = book.namelist()
            check(len(names) == len(members) and set(names) == {prefix + f for f in members}, "ZIP")
            for f, sha in members.items():
                check(hashlib.sha256(book.read(prefix + f)).hexdigest() == sha, f)
            sums = book.read(prefix + "SHA256SUMS").decode().splitlines()
            check(len(sums) == 20 and set(sums) == {
                f"{sha}  {f}" for f, sha in members.items() if f != "SHA256SUMS"
            }, "member list")
    return members


def shopper(members):
    results = read("buyer")
    matched(results["plugin"], sha256=members["BORVAT-Shopping.zip"], exactLinks=680, toolTests=7)
    matched(results["desktop"], sha256=members["BORVAT-Kompas.mcpb"], signature="absent")
    check(len(results["pair"]) == 4, "paired items")
    for r in results["pair"]:
        matched(r, total=83800, errors=[], network=[])
        check("828" in r["after"] and r["dims"][0] == r["dims"][1], "reprice")
    site = results["siteTools"]["observations"]
    check(len(site) == 7, "site cases")
    for r in site:
        matched(r, bottleCents=2490, tools=4, privateRoutes=5, requests=0)
    for browser in BROWSERS:
        guide = results["conversation"][browser]
        matched(guide, engine=browser, files=browser != "chromium")
        check(len(guide["output"]) == 7, "conversation")
        for r in guide["output"]:
            matched(r, exactSeller=True, sharedOnlyWhenPicked=True, centBoundary=True,
                    otherPresets=3, network=0, errors=0)
        card = results["card"][browser]
        matched(card, engine=browser, client="2.5.0", bridge="2.0.4")
        check(len(card["facts"]) == 7, "card")
        for r in card["facts"]:
            matched(r, explicitSelection=1, preventedHandoffs=4, badReplies=5, deniedLink=1)
        identity = results["identity"][browser]["results"]
        check(len(identity) == 6, "identity")
        for r in identity:
            matched(r, exactOffer=True, cart=True, noCredentials=True, noExternalRequests=True)
            check(not r["issues"], "identity issues")
        results_by_locale = results["kompas"][browser]["results"]
        check(len([r for r in results_by_locale if r.get("country")]) == 6, "Kompas")
        for r in results_by_locale:
            if "file" in r:
                matched(r, failCount=0)
            else:
                matched(r, noUnexpectedNetwork=True)
                check(not r["issues"] and "invalid" in r["codeChecks"], "customer code")


def discovery(members):
    d = read("discovery")
    matched(d["before"]["initial"], exactTotal=False, namedTitle=False, namedHeading=False)
    matched(d["current"], sha256=members["BORVAT-Team-Lab.zip"])
    x = d["current"]["shopping"]
    matched(x, oldTotalCents=3490, newTotalCents=3620, publicOnly=6,
            pluginSha256=members["BORVAT-Shopping.zip"], anonymousCodeLookups=4,
            exactHandoff=True, expiredBudgetRejected=True, separatePriceConfirmation=True)
    check(len(x["documents"]) == 7, "documents")
    for row in x["documents"]:
        matched(row, namedTitle=True, exactTotal=True, namedSeller=True, hydrated=True,
                exactPack=True, noIndex=True, noStorage=True, scripts=False, linkedData=0)
    matched(d["review"], sha256=members["BORVAT-Discovery-AR.html"])
    check(len(d["review"]["markets"]) == 5, "languages")
    for row in d["review"]["markets"]:
        matched(row, published=29, offers=36, available=34, sold=1, unpublished=1, exported=0)
    matched(d["catalogFormat"], checked_documents=72, validated=285, search_catalog=25,
            lookup_catalog=15, get_product=55, not_found=5, rejected=60, exports=0,
            public_profile=False)
    for browser in BROWSERS:
        matched(d["inMemorySearchPages"][browser], documents=25, offers=45, packs=30,
                groups=5, alternateLinks=125, offline=True, scripts=False, exported=0)


def invoices():
    register = read("register")
    last = register["before"]["data"][-1]
    check(last["n"] == 2001 and len(last["observations"]) == 3, "prior volume")
    for row in last["observations"]:
        matched(row, status=409, error="INVOICE_ROUTE_REQUIRED")
    for sample in register["after"].values():
        matched(sample["export"], documents=5000, pages=100, otherSeller=0, paid=4990,
                cents=11355, lookup=1, csvRows=5000, csvPages=20)
        counts = {r["n"]: r["observations"] for r in sample["checkpoints"]}
        for number, cents in [(2000, 5355), (2001, 5357), (5000, 11355)]:
            check(len(counts[number]) == 3, "register reads")
            for row in counts[number]:
                matched(row, rows=50, cents=cents)
    for browser in BROWSERS:
        rows = register["browsers"][browser]["data"]
        check(len(rows) == 5, "merchant locales")
        for row in rows:
            matched(row, csvOriginals=263, cents=1144, interrupted=True, cancelled=True, downloads=1)


def warehouse(members, runs):
    native = read("native")
    attempts = {r["number"]: r for r in native["attempts"]}
    check({1, 3, 4, 5} <= set(attempts), "attempts")
    check(attempts[1]["comparison"]["status"] == "FAILED", "diagnostic failure")
    check(runs["site-pair2"]["exit"] != 0, "preflight")
    check(attempts[5]["interruption"]["installerSeconds"] == 900, "timeout")
    matched(attempts[5]["B01"], status="NOT_RUN")
    check(attempts[5]["borvat"]["compiled"]["FAIL"] == 2, "interrupted checks")
    last = max(attempts)
    check(last > 5 and attempts[last]["labSHA256"] == members["BORVAT-Team-Lab.zip"], "last kit")
    for n, result in attempts.items():
        check(runs[f"site-pair{n}"]["exit"] == result["exit"], "native exit")
        matched(result["bootstrap"], os_identity_isolation="BLOCKED", phase_complete=False,
                private_runtime_removed=True)
        if result["exit"]:
            continue
        matched(result["bootstrap"], native_summary={"PASS": 56, "FAIL": 0, "BLOCKED": 0},
                fresh_two_sites_installed=True)
        matched(result["B01"], status="PASS", scenarios=20, pageErrors=0)
        matched(result["borvat"], service={"PASS": 12}, compiled={"PASS": 13},
                merchant="PASS", browser="PASS")
        matched(result["retry"], status="PASS", stockRejected=True, cancelledPickRejected=True)
        matched(result["retry"]["after"], activeOrders=0, activeReservations=0, physicalUnits=1)
        matched(result["comparison"], status="PASS", chunk=64)
        for key, orders, positive in [("A", 59, 15), ("B", 5, 1)]:
            site = result["comparison"]["sites"][key]
            matched(site, orders=orders, withBatches=positive, trialIndexPresent=False,
                    originalColumnsAndValuesUnchanged=True, matchesEveryOrder=True)
            for method, count in [("original", orders), ("grouped", 1)]:
                rows = [r for r in site["runs"] if r["method"] == method]
                check(len(rows) == 3 and all(r["questions"] == count for r in rows), "questions")
                check(any(r["contendedThenReleased"] for r in rows), "contention")
                check(median(r["milliseconds"] for r in rows) == site["medianMs"][method], "median")
    check(attempts[last]["exit"] == 0, "last complete diagnostic")


def verify_runs(members):
    log = read("commands")
    runs = log["runs"]
    for k, row in runs.items():
        check(row["source"] in log["sources"], k)
        check(re.fullmatch(r"[a-f0-9]{64}", row["outputSHA256"]), k)
        if row["exit"]:
            check("open" in row or runs[row["followedBy"]]["exit"] == 0, k)
    for k in ("qc-pack", "qc-reboot", "qb-fresh", "qb-confirm-offer", "qc-plugin",
              "qc-page-5000", "qc-transfer", "qa-ucp-v3", "qb-markets", "qa-service",
              "qa-unit", "qb-connected", "qd-build", "qd-compare2", "qd-compare-controls",
              "qd-lint", "qd-ts", "qd-tools-types", "qd-buyer", "qd-unit", "qd-issuer",
              "qd-auth", "qd-ucp-format", "qd-nat", "closed-review", "closed-foundation"):
        matched(runs[k], exit=0)
    for k in ("qb-fresh", "qc-pack", "qb-confirm-offer", "qc-page-5000"):
        matched(log["sources"][runs[k]["source"]], dirtyPathCount=0)
    matched(log["sources"][runs["qd-build"]["source"]], dirtyPathCount=0, **read("rebuild")["source"])
    matched(runs["closed-review"]["observations"], status="PASS", total=499, unresolvedOriginalAssets=69)
    matched(runs["closed-foundation"]["observations"], status="PASS", execution="ON_HOLD")
    matched(runs["closed-gate"]["observations"], eligible=False)
    for k in ("closed-gate", "closed-original", "closed-parity"):
        check(runs[k]["exit"] and "open" in runs[k], k)
    regression = read("regression")["runs"]
    check(len(regression) == 28, "regression selection")
    for name, result in regression.items():
        matched(result, status="PASS")
        check(not result.get("violations") and not result.get("errors"), name)
        matched(runs[name], exit=0)
        for f in result.get("files", []):
            check(f["sha256"] in members.values(), name)
    sources = read("sources")["pages"]
    check(len(sources) == 78, "source count")
    for key, source in sources.items():
        check(source["url"].startswith("https://") and source["status"] == 200 and
              re.fullmatch(r"[0-9a-f]{64}", source["sha256"]), key)
    warehouse(members, runs)
    print(f"Checked {len(runs)} historical command records, {len(regression)} browser groups, "
          f"{len(sources)} source fingerprints and the recorded warehouse trials.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", nargs="?", type=Path)
    args = parser.parse_args()
    members = verify_kit(args.archive)
    shopper(members)
    discovery(members)
    invoices()
    verify_runs(members)
    if args.archive:
        print("The supplied V3.1 archive matches all 21 recorded members.")
    print("Historical consistency only. Release gate stays closed.")


if __name__ == "__main__":
    main()
