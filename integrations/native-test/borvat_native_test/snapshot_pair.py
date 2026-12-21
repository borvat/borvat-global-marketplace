"""Opt-in post-browser comparison on fresh TEST-A and TEST-B only.

Keep the upstream command, authorisation and browser unchanged. A private copy
of the exact reviewed projection reads flags in groups for comparison only.
It cannot serve requests. Snapshots and their identifiers never leave memory.
"""
import hashlib
import inspect
import json
import os
from pathlib import Path
import time

from .batch_reads import _batch, _contended, _SITES, _WINDOW, _SOURCE
from .read_index import _COLUMN, _INDEX, _TABLE, _READ, _scope, _fingerprint
from .read_probe import _counter

# Accounting a2ba7f8, surooh_accounting/native_lab/api.py lines 480-635
_PROJECTION = "8551b78c0271c9e686a5b604447101f01e9f9e9ca88723b9ce2a9a94b2f43ae4"
_API = "a497476c534c403b0c72be0bba60af7fe1dc78f6ea8f7132cab307535c81af49"
_SHIPPING = "6c2d3e8b41a014827208b16c7fcd0f46f6c4e3660fed4772ade2047745242a97"
_SERIES = ("original", "grouped", "grouped", "original", "original", "grouped")


def _require(ok):
    if not ok:
        raise RuntimeError("Unexpected result in the paired synthetic snapshot check")


def _orders(db, company, rows):
    names = [row.name for row in rows]
    flags = _batch(db, company, names)
    return [(row, flags[row.name]) for row in rows]


def _comparison(original, *, order_reader=_orders):
    """Compile only the pinned function with two substitutions in a private namespace."""
    body = inspect.getsource(original)
    _require(hashlib.sha256(body.encode()).hexdigest() == _PROJECTION)
    loop = '''    for row in frappe.get_all(
        "Sales Order",
        filters={"company": company},
        fields=["name", "docstatus", "per_delivered", "creation"],
        order_by="creation desc",
    ):'''
    modified = loop.replace("for row in ", "for row, has_batch in _orders(frappe.db, company, ")[:-1] + "):"
    check = "if shipping.has_batches(company, row.name)"
    _require(body.count(loop) == body.count(check) == 1)
    source = body.replace(loop, modified).replace(check, "if has_batch")
    namespace = {**original.__globals__, "_orders": order_reader}
    exec(compile(source, "<disposable-snapshot-comparison>", "exec"), namespace)
    return namespace["_snapshot"]


def _canonical(snapshot):
    return json.dumps(snapshot, sort_keys=True, allow_nan=False, default=str, separators=(",", ":"))


def _counts(snapshot, company, warehouse):
    _require(isinstance(snapshot, dict) and snapshot.get("company") == company
             and warehouse and snapshot.get("warehouse") == warehouse)
    counts = {}
    for key in ("orders", "items", "movements", "general_ledger"):
        rows = snapshot.get(key)
        _require(isinstance(rows, list) and rows)
        counts[key] = len(rows)
    names = [row["id"] for row in snapshot["orders"]]
    _require(all(names) and len(names) == len(set(names)))
    return counts


def _measure(db, company, warehouse, report):
    from surooh_accounting.native_lab import api, shipping
    for module, digest in ((api, _API), (shipping, _SHIPPING)):
        _require(hashlib.sha256(Path(module.__file__).read_bytes()).hexdigest() == digest)
    api._guard()
    _require(_COLUMN not in [r[0] for r in db.sql(f"SHOW COLUMNS FROM {_TABLE}")])
    _require(_INDEX not in [r[2] for r in db.sql(f"SHOW INDEX FROM {_TABLE}")])
    before = _fingerprint(db)
    original = api._snapshot
    paired = _comparison(original)
    db.rollback()
    expected = None
    target = None
    for index, name in enumerate(_SERIES):
        reader = original if name == "original" else paired
        start_count = _counter(db)
        try:
            start = time.monotonic_ns()
            answer = reader(company, warehouse)
            elapsed = time.monotonic_ns() - start
            questions = _counter(db) - start_count - 1
            _require(questions > 0)
            totals = _counts(answer, company, warehouse)
            comparable = _canonical(answer)
            if expected is None:
                expected = comparable
                report["rows"] = totals
                # A known existing batch, using the original lookup, outside timing.
                order = next((r["id"] for r in answer["orders"] if r["shipment_batches"]), None)
                _require(order)
                target = db.sql(_READ, (company, _SOURCE, order))[0][0]
            _require(expected == comparable)
            probe = index in (1, 3)
            if probe:
                _require(_contended(db, target))
        finally:
            db.rollback()
        if probe:
            _require(not _contended(db, target))
        report["runs"].append({"method": name, "milliseconds": round(elapsed / 1e6, 3),
                               "questions": questions, "checkedLockAndRelease": probe})
    _require(before == _fingerprint(db) and api._snapshot is original)
    db.rollback()
    report.update(commandRows=before[1], allFieldsAndOrderEqual=True,
                  originalCommandTableUnchanged=True, trialIndexPresent=False)


def _site(frappe, code, report):
    site, database, company = _SITES[code]
    frappe.destroy()
    frappe.init(site)
    try:
        _require(frappe.conf.surooh_native_lab and frappe.conf.surooh_lab_company == company
                 and frappe.conf.db_host == "127.0.0.1" and int(frappe.conf.db_port) == 14306
                 and frappe.conf.db_name == database)
        frappe.connect()
        db = frappe.db
        active, version, autocommit = db.sql("SELECT DATABASE(),VERSION(),@@autocommit")[0]
        _require(active == database and version.startswith("11.8.9-MariaDB") and not autocommit)
        _measure(db, company, frappe.conf.surooh_lab_warehouse, report)
    finally:
        frappe.destroy()


def run(directory):
    _scope(Path(os.environ["FRAPPE_BENCH_ROOT"]), directory)
    file = directory / "borvat-snapshot-pair.json"
    _require(not file.exists())
    import frappe
    report = {"scope": "Full synthetic projection after the browser, no trial index",
              "status": "FAILED", "chunk": _WINDOW, "projection": _PROJECTION, "sites": {}}
    try:
        for code in _SITES:
            report["sites"][code] = {"runs": []}
            _site(frappe, code, report["sites"][code])
        report["status"] = "PASS"
    except Exception as exc:
        trace = exc.__traceback__
        while trace.tb_next and trace.tb_next.tb_frame.f_code.co_filename == __file__:
            trace = trace.tb_next
        report.update(line=trace.tb_lineno, failure="assertion" if isinstance(exc, RuntimeError) else "fixture")
    finally:
        with file.open("x") as stream:
            json.dump(report, stream, indent=2)
            stream.write("\n")
    return report["status"] == "PASS"
