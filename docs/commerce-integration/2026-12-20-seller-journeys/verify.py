"""Verify published relationships offline. No external commands or access to private logs."""
from collections import Counter
from datetime import datetime
import hashlib
import json
from pathlib import Path
import re
import statistics
import sys
import zipfile


HERE = Path(__file__).resolve().parent
DATA = HERE / "evidence"
ROOT = HERE.parents[2]
BASE = "a340188f6dc388e544617d32ee021e04325f251e"
FIRST = "c3244b96db6df4a4ac7731a921a0e7cda37f6f14"
PATCH = "26ba85357242b4f1811e4cb317a9e568cdc46130"
PUBLISHED = "a4dbc7aa13b3d78b864d542663e4939b02213967"


def fields(pairs):
    result = dict(pairs)
    assert len(result) == len(pairs), "Duplicate key in report"
    return result


def read(name):
    return json.loads((DATA / (name + ".json")).read_bytes(), object_pairs_hook=fields)


def digest(body):
    return hashlib.sha256(body).hexdigest()


def hex_id(value, size=64):
    assert isinstance(value, str) and len(value) == size and re.fullmatch("[0-9a-f]+", value)


def commands():
    log = read("commands")
    sources, runs = log["sources"], log["runs"]
    assert {v["source"] for v in runs.values()} == set(sources)
    for key, src in sources.items():
        hex_id(src["head"], 40)
        hex_id(src["content_sha256"])
        assert key.startswith(src["head"][:12] + "-" + src["content_sha256"][:12])
        assert src["dirtyPathCount"] >= 0
    links = {}
    for key, note in log["reviews"].items():
        assert key == note["earlier"][0] and note["finding"].strip()
        assert note["category"] in {
            "test", "repair", "format", "fixture", "intermittent", "open", "separate"
        }
        assert note["compare"] or note["category"] in {"open", "separate"}
        for k in note["compare"]:
            assert runs[k]["exit"] == 0, k
        for k in note["earlier"]:
            assert k not in links
            links[k] = key
    assert {k for k, r in runs.items() if r["exit"]} == set(links)
    for k, r in runs.items():
        assert r.get("review") == links.get(k), k
        assert datetime.fromisoformat(r["start"]) <= datetime.fromisoformat(r["end"])
        assert r["command"].strip() and "/workspace/" not in r["command"]
        hex_id(r["outputSHA256"])
    for k, count in [
        ("uploaded-commerce-service", 417), ("erp-contract-fixtures", 7),
        ("erp-contract-complete", 95), ("fixed-commerce-service", 424),
        ("ready-uploaded-commerce-service", 424), ("ready-uploaded-seller-center", 43),
        ("posted-financial-figures", 10), ("posted-release-holds", 9),
        ("restored-ready-uploaded-commerce-service", 424), ("restored-ready-uploaded-seller-center", 43),
    ]:
        r = runs[k]
        totals = r["observations"]["nodeReports"]
        assert not r["exit"] and totals["tests"] == totals["pass"] == [count], k
        assert all(totals[f] == [0] for f in ("fail", "skipped", "cancelled", "todo"))
    for name in ("current", "source-review", "lint", "types", "base-foundation",
                 "base-original", "base-parity", "base-gate", "commerce-service", "seller-center"):
        row = runs["ready-uploaded-" + name]
        assert bool(row["exit"]) == (name in {"base-original", "base-parity", "base-gate"})
        source = sources[row["source"]]
        assert not source["dirtyPathCount"] and source["head"] == PATCH
    restored = sources[runs["restored-issuer-volume"]["source"]]
    assert restored["head"] == PUBLISHED and not restored["dirtyPathCount"]
    assert restored["branch"] == "DETACHED"
    for k in ("restored-ready-uploaded-commerce-service", "restored-ready-uploaded-seller-center",
              "restored-posted-reviewed-source", "restored-posted-current-assets", "posted-financial-figures",
              "posted-release-holds", "posted-verification", "posted-archive-proof"):
        checked = sources[runs[k]["source"]]
        assert checked["head"] == PUBLISHED and not checked["dirtyPathCount"]
        assert checked["content_sha256"] == restored["content_sha256"] and runs[k]["exit"] == 0
    return runs, sources


def invoicing(runs):
    data = read("invoices")
    for key, interrupted in data["interrupted"].items():
        assert key not in runs and interrupted["exit"] is None
        assert runs[interrupted["rerun"]]["exit"] == 0

    def marginal(n):
        return 0 if n <= 10 else 7 if n <= 25 else 5 if n <= 125 else 4 if n <= 250 else 3 if n <= 1000 else 2

    total = [0]
    for i in range(1, 5001):
        total.append(total[-1] + marginal(i))
    checkpoints = data["issuer-volume-a"]["checkpoints"]
    assert [row["count"] for row in checkpoints] == [1, 10, 11, 20, 25, 26, 125, 126, 250, 251, 1000, 1001]
    for row in checkpoints:
        assert row["cents"] == total[row["count"]]
    assert runs["resumed-issuer-volume"]["command"] == runs["restored-issuer-volume"]["command"]
    for key in ("resumed-issuer-volume", "restored-issuer-volume"):
        assert runs[key]["exit"] == 0
        report = data[key]
        assert [m["n"] for m in report["measurements"]] == [1, 50, 51, 1001, 1999, 2000, 2001, 5000]
        for m in report["measurements"]:
            assert len(m["observations"]) == 3
            for x in m["observations"]:
                assert x["rows"] == min(m["n"], 50) and x["cents"] == total[m["n"]]
        export = report["export"]
        assert export["csvRows"] == export["documents"] == 5000
        assert export["pages"] == 100 and export["csvPages"] == 20
        assert not export["otherSeller"] and export["paid"] == 4990
        assert export["cents"] == total[5000] == 11355
        assert export["lookup"] == 1


def native(runs, sources):
    report = read("native")
    for key in ("warehouse", "accounting"):
        hex_id(report[key], 40)
    trials = report["runs"]
    assert report["warehouse"] == "582469d37d4ff3f920e009bdd9cfe9ce5a5fe2f0"
    assert report["accounting"] == "a2ba7f813561147ef6ea61c4cf3dc93e70ce0714"
    assert trials["erp-uploaded-control"]["merchant"]["status"] == "FAIL"
    assert trials["erp-uploaded-control"]["B01"]["status"] == "NOT_RUN"
    for name in ("erp-first-control", "erp-fixed-control"):
        original = trials[name]
        assert original["profile"] == "original" and original["exit"] != 0
        assert original["merchant"]["status"] == "PASS"
        assert original["nativeCases"] == {"PASS": 55, "FAIL": 1}
        assert original["B01"] == {"status": "FAIL", "scenarios": {"PASS": 14},
                                   "pageErrors": 0, "timeoutMilliseconds": 10000}
    assert trials["erp-uploaded-control"]["application"] == FIRST
    for name in ("erp-second-measured", "erp-group-reader-a"):
        assert not trials[name]["exit"] and trials[name]["merchant"]["status"] == "PASS"
    fixed = {
        "erp-fixed-control": "original",
        "erp-fixed-measured": "temporary index",
        "erp-fixed-grouped": "alternate grouped read",
    }
    for name, profile in fixed.items():
        trial = trials[name]
        assert trial["profile"] == profile
        assert bool(trial["exit"]) == (profile == "original")
        assert trial["application"] == "219470b448c6c3a2af402bac46d15f2903ffdd1b"
        assert trial["serverSHA256"] == "d46d8ebb4e7f88ff1bc4961ef156f075369d6db2d71b56e0dd5c2af6876f250d"
        assert trial["browserSHA256"] == "2c8d32d29dc6781c35ae196ea83299d507ac88fc339301abe74672feda299779"
        assert trial["compiledBrowser"] == trial["merchant"]["status"] == "PASS"
        assert trial["merchant"]["zone"] == "Europe/Amsterdam"
        docs = trial["merchant"]["documents"]
        assert sorted((d["company"], d["issuer"], d["amountCents"], d["creditCents"]) for d in docs) == [
            ("TEST-A", "delegated", 2000, 2000),
            ("TEST-A", "delegated", 10000, 0),
            ("TEST-B", "seller", 4000, 0),
        ]
        for doc in docs:
            assert doc["balancedVouchers"] > 0
    pair = trials["erp-fixed-grouped"]
    assert pair["grouped"]["requests"] == pair["grouped"]["groups"] == 133
    assert pair["snapshot"]["A"]["medianMilliseconds"] == {"original": 4510.117, "grouped": 625.163}
    assert pair["snapshot"]["B"]["medianMilliseconds"] == {"original": 81.541, "grouped": 106.158}
    for key, r in trials.items():
        src = sources[runs[key]["source"]]
        assert r["application"] == src["head"] and not src["dirtyPathCount"], key
        assert r["exit"] == runs[key]["exit"]
        assert r["isolation"] == "BLOCKED" and r["runtimeRemoved"] is True
        assert r["serviceCases"] == {"PASS": 12}
        for checksum in [r["browserSHA256"], r["serverSHA256"], *r["reports"].values()]:
            hex_id(checksum)
        if r["merchant"]["status"] == "PASS":
            m = r["merchant"]
            assert r["compiled"] == "PASS" and r["compiledCases"] == {"PASS": 13}
            assert m["possession"]["sunday"]["due"] == "2026-12-16"
            assert m["possession"]["monday"]["due"] == "2026-12-23"
            assert len(m["documents"]) == 3 and sum(x["creditCents"] for x in m["documents"]) == 2000
            assert m["issue"]["reconciledReferences"] == 2
            for kind, expected in (("delegated", 2), ("own", 0)):
                usage = m["issue"][kind]
                assert usage["state"] == "ready"
                assert sum(x["quantity"] for x in usage["weeks"]) == expected
                assert all(x["feeCents"] == 0 for x in usage["weeks"])
        if r["exit"]:
            assert r["bootstrap"] == "BLOCKED" and r["B01"]["status"] in {"NOT_RUN", "FAIL"}
            continue
        assert r["nativeCases"] == {"PASS": 56} and r["B01"]["status"] == "PASS"
        assert r["B01"]["scenarios"] == {"PASS": 20} and not r["B01"]["pageErrors"]
        if r["profile"] == "original":
            continue
        assert ("index" in r) != ("grouped" in r)
        if "index" in r:
            assert r["index"]["install"]["after"]["indexed"]
            assert not r["index"]["remove"]["after"]["indexed"]
        if "grouped" in r:
            assert r["grouped"]["originalBrowser"] and not r["grouped"]["originalProjection"]
            assert not r["grouped"]["nativeAcceptance"] and not r["grouped"]["trialIndex"]
        for flag in ["winnerReplayIdentical", "stockRejected", "cancelledPickRejected", "cancellationReplayIdentical"]:
            assert r["lastUnit"][flag]
        unit = r["lastUnit"]
        assert unit["status"] == "PASS" and unit["pickListItems"] == 0
        assert unit["before"]["physicalUnits"] == unit["reserved"]["physicalUnits"] == unit["after"]["physicalUnits"] == 1
        for field in ("activeOrders", "activeReservations"):
            assert unit["before"][field] == unit["after"][field] == 0 and unit["reserved"][field] == 1
        for kind in ("batches", "snapshot"):
            assert set(r[kind]) == {"A", "B"}
            for site, data in r[kind].items():
                assert not data["trialIndexPresent"]
                assert r["batches"][site]["commandRows"] == r["snapshot"][site]["commandRows"]
                if kind == "batches":
                    assert data["matchesEveryOrder"] and data["originalColumnsAndValuesUnchanged"]
                else:
                    assert data["allFieldsAndOrderEqual"] and data["originalCommandTableUnchanged"]
                for method in ("original", "grouped"):
                    values = [v["milliseconds"] for v in data["runs"] if v["method"] == method]
                    assert len(values) == 3 and min(values) > 0
                    assert statistics.median(values) == data["medianMilliseconds"][method]


def owner_guide(runs, screenshots):
    assert runs["brief-b"]["exit"] == 0
    assert runs["brief-a"]["exit"] != 0
    html = (HERE / "REVIEW-AR.html").read_bytes()
    assert digest(html) == "f50dc1d2a89e3146329b3d6ad03cac045e7450966c59946c9d71ca649f2ac813"
    pdf = (HERE / "BORVAT-AR.pdf").read_bytes()
    assert digest(pdf) == "2a8d39482eeea2a3575f4daaec911bd5d2ccfca6eb9eeb3cc4f5392cffca5c18"
    page = html.decode("utf-8")
    assert page.count("<article>") == page.count("</article>") == 6
    assert sorted(re.findall('src="evidence/screens/([a-z0-9-]+[.]jpg)"', page)) == sorted(screenshots)
    assert re.findall('href="([^"]+)"', page) == ["https://github.com/borvat/borvat-global-marketplace/pull/54"] * 6
    fonts = re.findall('url\\("([^"]+)"\\)', page)
    assert len(fonts) == 2
    for font in fonts:
        path = (HERE / font).resolve()
        assert path.is_relative_to(ROOT) and path.is_file()


def evidence(runs, sources):
    lineage = read("lineage")
    assert lineage["start"] == BASE and lineage["headsUnchangedAtRecheck"]
    hosted = read("hosted")
    prior = hosted["branchCheck"]
    assert prior["prior"] == prior["priorUnchanged"] == lineage["branchCount"] == 51
    assert prior["observed"] == prior["prior"] + 1
    assert prior["base"] == BASE and prior["main"] == lineage["default"]
    assert prior["added"] == "integration/borvat-seller-journeys-20261220"
    assert prior["addedHead"] == PUBLISHED
    observations = hosted["observations"]
    assert {BASE, FIRST, PATCH, PUBLISHED} <= {o["requestedCommit"] for o in observations}
    for observation in observations:
        assert observation["pr"] in (50, 54)
        assert observation["conclusion"] == "failure"
        jobs = {j["name"]: j for j in observation["jobs"]}
        assert jobs["app-checks"]["conclusion"] == jobs["prototype-regressions"]["conclusion"] == "success"
        assert jobs["foundation"]["failedSteps"] == [{"number": 6, "name": "Run npm run source:check"}]
        if observation["requestedCommit"] == PUBLISHED:
            assert jobs["foundation"]["skippedSteps"][:2] == [
                {"number": 7, "name": "Run npm run test:core-money"},
                {"number": 8, "name": "Verify owner hold rejects advancement"},
            ]
        assert jobs["recovery-completeness"]["failedSteps"] == [
            {"number": 4, "name": "Run npm run source:require-complete"}
        ]
    manifest = json.loads((ROOT / "docs/source-recovery/manifest.json").read_bytes())
    missing = Counter(Path(x["source"]).suffix.lower() for x in manifest["records"]
                      if x["status"] == "BINARY_NOT_RECOVERED")
    assert missing == {".jpg": 47, ".png": 21, ".webm": 1}
    media = read("media")
    names = sorted(x["source"] for x in manifest["records"] if x["status"] == "BINARY_NOT_RECOVERED")
    assert media["missingFromOriginalRecovery"] == names
    assert media["original"] == manifest["source_commit"]
    assert not media["presentAtExpectedPath"] and not media["sameFilenameInHistory"]
    assert not media["shallow"] and media["trackingRefs"] == 51
    assert media["manifestSHA256"] == digest((ROOT / "docs/source-recovery/manifest.json").read_bytes())
    assert digest((DATA / "media.json").read_bytes()) == runs["source-media-history"]["outputSHA256"]
    research = read("sources")
    for item in research["public"].values():
        assert item["url"].startswith("https://") and item["resolved"].startswith("https://")
        hex_id(item["sha256"])
    entries = research["notice"]["entries"]
    assert set(entries) == {"de", "fr", "nl"}
    for language, item in entries.items():
        assert item["file"] == "apps/marketplace/public/guarantees/eu-" + language + ".png"
        assert item["sha256"] == digest((ROOT / item["file"]).read_bytes())
    reports = read("browsers")["reports"]
    for k, item in reports.items():
        assert not runs[k]["exit"] and item["checks"] >= 0
        hex_id(item["reportSHA256"])
    for suffix in ("ch", "ff", "wk"):
        key = "wrap-a-work-walk-b-" + suffix
        assert reports[key]["checks"] == 18
    screenshots = read("screens")["files"]
    assert set(screenshots) == {p.name for p in (DATA / "screens").iterdir()}
    for name, item in screenshots.items():
        assert re.fullmatch(r"[a-z0-9-]+[.]jpg", name)
        assert digest((DATA / "screens" / name).read_bytes()) == item["sha256"]
        assert item["command"] in reports and not runs[item["command"]]["exit"]
    owner_guide(runs, screenshots)
    assert (HERE / "REPORT.md").is_file()
    for note in [ROOT / "README.md", *HERE.glob("*.md")]:
        for ref in re.findall(r"\]\(([^)]+)\)", note.read_text(encoding="utf-8")):
            if ref.startswith(("https://", "http://", "#")):
                continue
            path = (note.parent / ref.split("#")[0]).resolve()
            assert path.is_relative_to(ROOT) and path.exists(), (note.name, ref)
    return len(reports), len(screenshots)


def package(runs, sources, path):
    review = read("review")
    key = review["command"]
    src = review["source"]
    assert src == sources[runs[key]["source"]] and src["head"] == PATCH
    assert not src["dirtyPathCount"] and not runs[key]["exit"]
    archive = review["archive"]
    entries = archive["contents"]
    assert len(entries) == archive["entries"] == 23
    assert {"START.html", "START-AR.html", "SHA256SUMS", "BORVAT-Team-Lab.zip"} <= set(entries)
    for checksum in [archive["sha256"], *entries.values()]:
        hex_id(checksum)
    for engine in ("chromium", "firefox", "webkit"):
        name = key + "-" + engine
        assert sources[runs[name]["source"]] == src and runs[name]["exit"] == 0
        checks = review["checks"][name]
        assert len(checks) == 4 and {c["width"] for c in checks} == {320, 390, 1366, 1440}
        assert sorted((c["lang"], c["visits"]) for c in checks) == [
            ("ar", 0), ("ar", 18), ("nl", 0), ("nl", 18)
        ]
        for c in checks:
            assert c["engine"] == engine and c["errors"] == 0 and c["links"] == 18
            assert c["direct"] == (engine != "chromium")
    reports = read("browsers")["reports"]
    measured = {
        "fixed-wallet-app-b-merchants": 19,
        "fixed-wallet-app-b-pages": 8,
        "fixed-hold-view-a-timely": 9,
        "fixed-hold-view-a-late": 9,
        "fixed-hold-view-a-support": 6,
    }
    for check, count in measured.items():
        assert sources[runs[check]["source"]] == src and runs[check]["exit"] == 0
        assert reports[check]["format"] == "lab-result.json"
        assert reports[check]["checks"] == count
        assert reports[check]["sha256"] == entries["BORVAT-Team-Lab.zip"]
    if path:
        assert path.stat().st_size == archive["bytes"]
        assert digest(path.read_bytes()) == archive["sha256"]
        with zipfile.ZipFile(path) as z:
            prefix = "BORVAT-Review-V4/"
            assert sorted(z.namelist()) == sorted(prefix + n for n in entries)
            for name, checksum in entries.items():
                assert Path(name).name == name and digest(z.read(prefix + name)) == checksum
            lines = z.read(prefix + "SHA256SUMS").decode().splitlines()
            assert sorted(lines) == sorted(h + "  " + n for n, h in entries.items() if n != "SHA256SUMS")
    return archive["sha256"]


def main():
    if not __debug__ or len(sys.argv) > 2:
        raise SystemExit("Use python3 -B verify.py [measured-archive.zip] with assertions enabled")
    runs, sources = commands()
    invoicing(runs)
    native(runs, sources)
    reports, screens = evidence(runs, sources)
    checksum = package(runs, sources, Path(sys.argv[1]) if len(sys.argv) == 2 else None)
    print(json.dumps({
        "evidenceRelationships": "consistent", "recordedCommands": len(runs),
        "nonzeroExits": sum(bool(r["exit"]) for r in runs.values()),
        "browserReports": reports, "screens": screens, "archiveSHA256": checksum,
        "archiveRead": len(sys.argv) == 2, "releaseApproved": False,
    }))


if __name__ == "__main__":
    main()
