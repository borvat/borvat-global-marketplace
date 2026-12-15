"""After B01, compare shipment lookups on the two fresh sites without an index.

No app method is replaced. Both reads use row locks and are rolled back. Only
counts, timings and verification flags leave the private bench. Matching one
contended row is useful evidence, not proof of identical lock order or ranges.
"""
import json
import os
from pathlib import Path
import time

from .read_index import _COLUMN, _INDEX, _TABLE, _EXPR, _READ, _fingerprint, _scope
from .read_probe import _counter

_SITES = {
    "A": ("wms-native-a.invalid", "surooh_fresh_wms_a", "TEST-A"),
    "B": ("wms-native-b.invalid", "surooh_fresh_wms_b", "TEST-B"),
}
_WINDOW = 64
_SOURCE = "lab-manual"


def _require(ok):
    if not ok:
        raise RuntimeError("Unexpected disposition in disposable batch comparison")


def _batch(db, company, orders):
    _require(company in ("TEST-A", "TEST-B") and len(orders) == len(set(orders)) and
             all(isinstance(order, str) and 0 < len(order) <= 140 for order in orders))
    found = dict.fromkeys(orders, False)
    for start in range(0, len(orders), _WINDOW):
        chunk = orders[start:start + _WINDOW]
        placeholders = ",".join(["%s"] * len(chunk))
        # Bind every business value. No grouping or DISTINCT that could
        # materialize the result without locking the original command rows.
        rows = db.sql(
            f"SELECT name,{_EXPR} FROM {_TABLE} WHERE company=%s AND source=%s "
            f"AND JSON_EXTRACT(result,'$.shipment_batch')=true "
            f"AND {_EXPR} IN ({placeholders}) FOR UPDATE",
            (company, _SOURCE, *chunk),
        )
        for _, name in rows:
            _require(name in chunk)
            found[name] = True
    return found


def _contended(db, key):
    # The observer also acquires a row lock only. No updates, inserts or DDL.
    other = db.get_connection()
    try:
        with other.cursor() as cursor:
            try:
                cursor.execute(f"SELECT name FROM {_TABLE} WHERE name=%s FOR UPDATE NOWAIT", (key,))
            except db.OperationalError as exc:
                _require(exc.args[0] == 1205)
                return True
            _require(cursor.fetchone()[0] == key)
            return False
    finally:
        other.rollback()
        other.close()


def _pair(db, company, warehouse_orders, report):
    from surooh_accounting.native_lab import shipping
    before = _fingerprint(db)
    _require(_COLUMN not in before[0] and before[1] > 0)
    _require(not any(row[2] == _INDEX for row in db.sql(f"SHOW INDEX FROM {_TABLE}")))
    db.rollback()
    expected = None
    target = None
    negative = None
    # AB / BA / AB gives each method a fresh transaction and repeated
    # read, without a change to the original browser, timeouts or the app.
    for index, method in enumerate(("original", "grouped", "grouped", "original", "original", "grouped")):
        baseline = _counter(db)
        start = time.monotonic_ns()
        try:
            if method == "original":
                result = {order: shipping.has_batches(company, order) for order in warehouse_orders}
                statements = len(warehouse_orders)
            else:
                result = _batch(db, company, warehouse_orders)
                statements = (len(warehouse_orders) + _WINDOW - 1) // _WINDOW
            elapsed = time.monotonic_ns() - start
            count = _counter(db) - baseline - 1
            _require(count == statements)
            if expected is None:
                expected = result
                target = next((name for name, value in result.items() if value), None)
                negative = sum(not hit for hit in result.values())
            _require(result == expected)
            probe = None
            if index == 0 and target:
                # The original lookup can match several parcel events. Probe
                # only one physical command selected by the original LIMIT 1.
                record = db.sql(_READ, (company, _SOURCE, target))[0][0]
            if target and index in (1, 3):
                _require(_contended(db, record))
                probe = True
        finally:
            db.rollback()
        if probe:
            _require(not _contended(db, record))
        report["runs"].append({"method": method, "questions": count,
                               "milliseconds": round(elapsed / 1e6, 3),
                               "contendedThenReleased": probe})
    _require(company != "TEST-A" or (negative and target))
    _require(before == _fingerprint(db))
    db.rollback()
    report.update(commandRows=before[1], orders=len(warehouse_orders),
                  withBatches=len(warehouse_orders) - negative, withoutBatches=negative,
                  originalColumnsAndValuesUnchanged=True, matchesEveryOrder=True, trialIndexPresent=False)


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
        orders = frappe.get_all("Sales Order", filters={"company": company},
                                pluck="name", order_by="creation desc")
        _require(orders and all(isinstance(o, str) for o in orders))
        _pair(db, company, orders, report)
    finally:
        frappe.destroy()


def run(directory):
    _scope(Path(os.environ["FRAPPE_BENCH_ROOT"]), directory)
    file = directory / "borvat-batch-reads.json"
    _require(not file.exists())
    import frappe
    report = {"scope": "Disposable sites A and B, after browser, read and rollback only",
              "status": "FAILED", "chunk": _WINDOW, "sites": {}}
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
        if exc.args and exc.args[0] in (1020, 1064, 1205, 1213):
            report["databaseCode"] = exc.args[0]
    finally:
        with file.open("x") as stream:
            json.dump(report, stream, indent=2)
            stream.write("\n")
    return report["status"] == "PASS"
