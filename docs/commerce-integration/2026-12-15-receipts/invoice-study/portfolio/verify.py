"""Recalculate the fictional planner in a disposable copy using LibreOffice.

Do not open user workbooks here. The harness regenerates its input, checks
it against the supplied distribution, removes formula caches on copies and
compares Calc's results with an independent, integer-cent reference.
"""
from argparse import ArgumentParser
from datetime import datetime
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile
import json
import subprocess

from openpyxl import Workbook, load_workbook
from openpyxl.utils.datetime import to_excel
from build import (COSTS, EXTRA, LANGUAGES, MAPPING, ORIGINALS, SERIAL, create, quote)


def check(test, why):
    if not test:
        raise ValueError(why)


def tariff(n):
    bounds = [0, 10, 25, 125, 250, 1000, 1_000_000]
    counts = [max(0, min(n, end)-start) for start, end in zip(bounds, bounds[1:])]
    return counts, sum(c*p for c, p in zip(counts, [0, 7, 5, 4, 3, 2]))


def equal(cell, expected):
    value = cell.value
    if isinstance(value, datetime):
        value = to_excel(value)
    valid = (value == expected if not isinstance(expected, (int, float))
             else isinstance(value, (int, float)) and abs(value-expected) < 1e-7)
    check(valid, f"{cell.parent.title} {cell.coordinate} expected {expected}, found {value}")


def verify(sheets, mapping=MAPPING, originals=ORIGINALS, other=EXTRA, costs=COSTS, start=SERIAL):
    report, rate, vol, detail = sheets
    price, extra_price, fixed, shared = costs
    equal(report["H4"], 1)
    equal(vol["H39"], 1)
    equal(rate["B12"], 1)
    equal(rate["F21"], 33.57)
    totals = [0]*7
    for i, week in enumerate(originals):
        combined = [0, 0, 0, 0, shared, -shared, 0]
        for j in range(6):
            row = 5+13*j+i
            members = [k for k, code in enumerate(mapping) if code == j+1]
            n = sum(week[k] for k in members)
            extra = sum(other[i][k] for k in members)
            counts, fee = tariff(n)
            raw = n*price+extra*extra_price
            cost = (raw+50)//100 + (fixed if members else 0)
            risk = int(n > 0 and raw >= n*200)
            vals = [start+7*i, j+1, len(members), n, extra, *counts, fee/100, cost/100, (fee-cost)/100, risk]
            check(len(vals) == 15, "column layout")
            for c, val in enumerate(vals, 1):
                equal(detail.cell(row, c), val)
            x = [n, extra, counts[0], fee, cost, fee-cost, risk]
            combined = [u+v for u, v in zip(combined, x)]
        totals = [u+v for u, v in zip(totals, combined)]
        equal(report[f"A{i+10}"], start+7*i)
        for c, val in enumerate(combined, 2):
            equal(report.cell(i+10, c), val/100 if c in (5, 6, 7) else val)
    for c, val in enumerate(totals, 2):
        equal(report.cell(23, c), val/100 if c in (5, 6, 7) else val)
    for address, val in zip(["A7", "C7", "E7", "G7"], [totals[3]/100, totals[4]/100, totals[5]/100, totals[2]]):
        equal(report[address], val)
    return dict(zip(["originals", "other", "free", "feeCents", "costCents", "afterCents", "atRiskCompanyWeeks"], totals))


def edit(book, params):
    _, rate, vol, _ = book
    if "costs" in params:
        for i, v in enumerate(params["costs"]):
            rate.cell(i+6, 2, v/(10000 if i < 2 else 100))
    if "start" in params:
        rate["B10"] = params["start"]
    if "mapping" in params:
        for i, v in enumerate(params["mapping"]):
            vol.cell(7, i+2, v)
    for side, first in [("originals", 9), ("other", 25)]:
        if side in params:
            for i, row in enumerate(params[side]):
                for c, value in enumerate(row):
                    vol.cell(first+i, c+2, value)


def scenario(workbook, original, index):
    # Put independent cases in one recalculation job. All references target
    # only the four tabs of that case. No styles or cached results are copied.
    names = {tab.title: f"S{index}_{j}" for j, tab in enumerate(original)}
    result = []
    for tab in original:
        dest = workbook.create_sheet(names[tab.title])
        result.append(dest)
        for row in tab:
            for cell in row:
                if cell.value is None:
                    continue
                value = cell.value
                if isinstance(value, datetime):
                    value = to_excel(value)
                if cell.data_type == "f":
                    for before, after in names.items():
                        value = value.replace(f"'{before}'!", f"'{after}'!")
                dest[cell.coordinate] = value
    return result


def perform(folder):
    result = {"scope": "Fictional 13-week exercise. Six outlets. No ledger or service connection.",
              "engine": subprocess.check_output(["soffice", "--version"], text=True).strip(),
              "files": {}, "generatedCases": {}, "invalidSuppressed": []}
    q = quote()
    counts = [0, 1, 10, 11, 25, 26, 125, 126, 250, 251, 1000, 1001, 100000]
    bounds = [[n, 0, 0, 0, 0, 0] for n in counts]
    zero = [[0]*6 for _ in range(13)]
    ceiling = [[100000]*6 for _ in range(13)]
    exercises = {
        "mergedOutlets": {"mapping": [1, 1, 3, 4, 5, 6]},
        "ownAndCombined": {"mapping": [0, 0, 1, 2, 1, 2], "costs": [27, 119, 143, 251]},
        "sellerManaged": {"mapping": [0]*6, "costs": [100, 100, 100, 75]},
        "boundaries": {"originals": bounds, "other": zero, "mapping": [1, 0, 0, 0, 0, 0], "costs": [50, 0, 0, 0]},
        "atRisk": {"originals": [[120]*6 for _ in range(13)],
                   "other": [[12]*6 for _ in range(13)], "costs": [182, 182, 100, 0]},
        "below": {"originals": [[120]*6 for _ in range(13)],
                  "other": [[12]*6 for _ in range(13)], "costs": [181, 181, 100, 0]},
        "maximum": {"originals": ceiling, "other": ceiling, "costs": [50000, 50000, 10000000, 10000000]},
        "allCombined": {"originals": ceiling, "other": ceiling, "mapping": [1]*6},
        "extrasOnly": {"originals": zero, "costs": [0, 33, 87, 199], "start": SERIAL+112},
    }
    rejected = [(2, "B9", -1), (2, "G37", 1.5), (2, "C7", 7), (2, "G9", None),
                (2, "E25", "x"), (2, "F37", 100001), (1, "B10", SERIAL+1),
                (1, "B6", 0.00001), (1, "B7", 5.0001), (1, "B9", 0.001)]
    with TemporaryDirectory() as tmp:
        temp = Path(tmp)
        scenarios = Workbook()
        scenarios.remove(scenarios.active)
        tags = []
        for lang, words in LANGUAGES.items():
            filename = f"BORVAT-13W-{lang}.xlsx"
            src = temp / filename
            create(src, lang, words, q)
            body = src.read_bytes()
            check((folder/filename).read_bytes() == body, f"distributed bytes {lang}")
            with ZipFile(src) as z:
                check(z.testzip() is None, "workbook integrity")
                check(not any("vba" in k.lower() or "externalLinks" in k for k in z.namelist()), "active content")
                check(not any(b'TargetMode="External"' in z.read(k) for k in z.namelist() if k.endswith(".rels")),
                      "external reference")
            values = load_workbook(src, data_only=True)
            result["initial"] = verify(values.worksheets)
            values.close()
            original = load_workbook(src)
            cells = [x for tab in original for row in tab for x in row]
            unlocked = sum(not cell.protection.locked for cell in cells)
            check(unlocked == 167, "only 167 intended inputs")
            check(all(t.protection.sheet for t in original), "formula guard")
            check(all(bool(t.sheet_view.rightToLeft) == (lang == "AR") for t in original), "sheet direction")
            formulas = sum(cell.data_type == "f" for cell in cells)
            check(formulas == 1294, "formula count")
            result["files"][filename] = {"sha256": sha256(body).hexdigest(), "bytes": len(body),
                                         "inputs": unlocked, "formulas": formulas}
            scenario(scenarios, original.worksheets, len(tags))
            tags.append((lang, {}))
            original.close()
        for key, params in exercises.items():
            sheets = scenario(scenarios, original.worksheets, len(tags))
            edit(sheets, params)
            tags.append((key, params))
        for tab, address, value in rejected:
            sheets = scenario(scenarios, original.worksheets, len(tags))
            sheets[tab][address] = value
            tags.append((f"invalid-{tab}-{address}", None))
        inp = temp/"scenarios.xlsx"
        scenarios.save(inp)
        scenarios.close()
        out = temp/"calculated"
        out.mkdir()
        runner = ["soffice", "-env:UserInstallation="+(temp/"profile").as_uri(),
                  "--headless", "--convert-to", "xlsx:Calc MS Excel 2007 XML",
                  "--outdir", str(out), str(inp)]
        subprocess.run(runner, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        verified = load_workbook(out/inp.name, data_only=True)
        for i, (name, params) in enumerate(tags):
            sheets = verified.worksheets[4*i:4*i+4]
            check(len(sheets) == 4, name)
            if params is not None:
                result["generatedCases"][name] = verify(sheets, **params)
            else:
                equal(sheets[0]["H4"], 0)
                for tab, addr in [(0, "A7"), (0, "E23"), (0, "G11"), (3, "N82")]:
                    check(sheets[tab][addr].value in (None, ""), name)
                result["invalidSuppressed"].append(name)
            check(not any(cell.data_type == "e" for tab in sheets for row in tab for cell in row), name)
        verified.close()
    result["status"] = "PASS"
    return result


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    print(json.dumps(perform(parser.parse_args().folder), ensure_ascii=False, indent=2))
