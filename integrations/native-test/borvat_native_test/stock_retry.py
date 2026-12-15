"""Observe a real stale checkout in the disposable two-site rehearsal.

The original WMS suite must have restored its dedicated last component.
Run after B01, outside any timing window or experimental database index.
Use the runner's short-lived actor and the same approved command writer.
"""
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import re
import sys

from .read_index import _DB, _SITE, _scope

_ITEM = "TEST-LAST-UNIT"
_WON, _STALE, _CANCEL, _PICK = ("borvat-retry-" + suffix for suffix in ("winner", "stale", "cancel", "pick"))


def require(condition):
    if not condition:
        raise RuntimeError("Unexpected isolated reservation result")


def _remote(token, command):
    # Fixed port and path. Never log the token, headers or returned envelope.
    connection = HTTPConnection("127.0.0.1", 18080, timeout=30)
    try:
        connection.request("POST", "/api/method/surooh_accounting.native_lab.api.command",
                           json.dumps({"envelope": command}),
                           {"Content-Type": "application/json", "X-Frappe-Site-Name": _SITE,
                            "X-Surooh-Synthetic-JWT": token})
        reply = connection.getresponse()
        require(reply.status == 200)
        return json.loads(reply.read())["message"]
    finally:
        connection.close()


def _command(key, order=None):
    require((order is None and key in (_WON, _STALE)) or (bool(order) and key in (_CANCEL, _PICK)))
    return {"company": "TEST-A", "source": "lab-manual", "request_id": key,
            "operation": "pick" if key == _PICK else "cancel" if order else "order",
            "payload": {"order_id": order} if order else {"lines": [{"product_id": _ITEM, "quantity": 1}]}}


def _state(db, warehouse):
    balance = db.sql("SELECT actual_qty,reserved_stock,stock_value FROM `tabBin` "
                     "WHERE item_code=%s AND warehouse=%s", (_ITEM, warehouse))
    require(len(balance) == 1)
    sales = db.sql("SELECT DISTINCT s.name FROM `tabSales Order` s JOIN `tabSales Order Item` i "
                   "ON s.name=i.parent WHERE s.docstatus=1 AND i.item_code=%s", _ITEM)
    holds = db.sql("SELECT voucher_no,reserved_qty,delivered_qty FROM `tabStock Reservation Entry` "
                   "WHERE item_code=%s AND docstatus=1", _ITEM)
    movements = db.sql("SELECT count(*),sum(actual_qty),sum(stock_value_difference) "
                       "FROM `tabStock Ledger Entry` WHERE item_code=%s AND is_cancelled=0", _ITEM)
    writes = db.sql("SELECT request_id FROM `tabSurooh Native Command` WHERE "
                    "request_id IN (%s,%s,%s,%s) ORDER BY request_id", (_WON, _STALE, _CANCEL, _PICK))
    return (balance[0], tuple(sales), tuple(holds), movements[0], tuple(row[0] for row in writes))


def _verify(state, order=None, cancelled=False):
    expected = ((1, 1 if order else 0, 10), ((order,),) if order else (),
                ((order, 1, 0),) if order else (), (1, 1, 10),
                (_CANCEL, _WON) if cancelled else (_WON,) if order else ())
    require(state == expected)
    return {"physicalUnits": 1, "activeOrders": len(state[1]), "activeReservations": len(state[2]),
            "stockValueEUR": 10, "stockLedgerEntries": 1, "committedCommands": len(state[4])}


def _database_signal(lines, connection, table="tabBin"):
    # This file stays private. Match the precise connection and exact handler
    # diagnostic only. Store neither the log line nor the database session id.
    require(table in ("tabBin", "tabSales@0020Order"))
    pattern = rf"\s{int(connection)} \[ERROR\] Got error 123 when reading table '(?:[^']*/)?{table}'$"
    return sum(bool(re.search(pattern, line)) for line in lines)


def _rollback_code(error, category):
    if isinstance(error, category):
        args = getattr(error.__cause__, "args", ())
        if args and args[0] in (1020, 1213):
            return args[0]
    return None


def _require_site(frappe):
    require(frappe.conf.surooh_native_lab and frappe.conf.surooh_lab_company == "TEST-A"
            and frappe.conf.db_host == "127.0.0.1" and int(frappe.conf.db_port) == 14306
            and frappe.conf.db_name == _DB)


def _stale(frappe, command, token, message):
    """Observe the original transaction handler. The callback never logs exception text."""
    from surooh_accounting.native_lab.api import _execute
    rollbacks = []
    frappe.db.after_rollback.add(
        lambda: rollbacks.append(_rollback_code(sys.exception(), frappe.QueryDeadlockError)))
    try:
        _execute(command, token)
    except frappe.ValidationError as exc:
        rejected = bool(re.search(message, str(exc), re.I))
    else:
        rejected = False
    observed = rollbacks.copy()
    frappe.db.rollback()  # Discard the failed request, like the HTTP error boundary.
    return observed, rejected


def _signal_since(log, offset, connection, table):
    with log.open("rb") as stream:
        stream.seek(offset)
        return _database_signal(stream.read().decode("utf-8", "replace").splitlines(), connection, table)


def _exercise(frappe, token, directory, report):

    report["step"] = "validate_site"
    _require_site(frappe)
    frappe.connect()
    frappe.set_user("Guest")
    db, warehouse = frappe.db, frappe.conf.surooh_lab_warehouse
    database, version = db.sql("SELECT DATABASE(),VERSION()")[0]
    require(database == _DB and version.startswith("11.8.9-MariaDB"))
    require(not db.sql("SHOW COLUMNS FROM `tabSurooh Native Command` LIKE 'bv_test_order_key'"))
    report["step"] = "open_snapshot"
    db.sql("SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ")
    db.rollback()
    isolation, enabled, connection = db.sql(
        "SELECT @@tx_isolation,@@innodb_snapshot_isolation,CONNECTION_ID()")[0]
    require(isolation == "REPEATABLE-READ" and enabled == 1)
    report["before"] = _verify(_state(db, warehouse))
    log = directory / "mariadb.log"
    offset = log.stat().st_size
    report["step"] = "reserve_over_http"
    winner = _remote(token, _command(_WON))
    order = winner["order_id"]
    require(isinstance(order, str) and order and _remote(token, _command(_WON)) == winner)
    report["winnerReplayIdentical"] = True
    report["step"] = "confirm_stale_view"
    require(report["before"] == _verify(_state(db, warehouse)))
    report["step"] = "attempt_stale_order"
    codes, rejection = _stale(frappe, _command(_STALE), token, "reserv|available|stock")
    report.update(step="check_rollback", rollbackCauses=codes, stockRejected=rejection)
    report["sameConnectionBin123"] = _signal_since(log, offset, connection, "tabBin")
    report["reserved"] = _verify(_state(db, warehouse), order)
    # Keep a second repeatable read view, this time of a submitted order.
    # No locks are held while a separate HTTP transaction cancels it.
    def status():
        return db.sql("SELECT docstatus FROM `tabSales Order` WHERE name=%s", order)[0][0]
    require(status() == 1 and db.sql("SELECT CONNECTION_ID()")[0][0] == connection)
    offset = log.stat().st_size
    report["step"] = "cancel_winner"
    cancelled = _remote(token, _command(_CANCEL, order))
    require(_remote(token, _command(_CANCEL, order)) == cancelled)
    report["cancellationReplayIdentical"] = True
    report["step"] = "pick_after_cancellation"
    require(status() == 1)
    pick_codes, refused = _stale(frappe, _command(_PICK, order), token, "Order is not submitted")
    report.update(pickRollbackCauses=pick_codes, cancelledPickRejected=refused)
    report["sameConnectionSalesOrder123"] = _signal_since(log, offset, connection, "tabSales@0020Order")
    require(status() == 2 and not db.sql(
        "SELECT name FROM `tabPick List Item` WHERE sales_order=%s LIMIT 1", order))
    report["pickListItems"] = 0
    report["after"] = _verify(_state(db, warehouse), cancelled=True)
    report["step"] = "match_evidence"
    require(report["rollbackCauses"] == [1020] and report["sameConnectionBin123"] == 1 and rejection)
    require(pick_codes == [1020] and report["sameConnectionSalesOrder123"] == 1 and refused)


def run(directory, token):
    _scope(Path(os.environ["FRAPPE_BENCH_ROOT"]), directory)
    file = directory / "borvat-stock-retry.json"
    require(not file.exists())
    import frappe
    report = {"scope": "One actor, two genuine sessions, synthetic site A, after B01",
              "status": "FAILED", "step": "init"}
    try:
        frappe.destroy()
        frappe.init(_SITE)
        _exercise(frappe, token, directory, report)
        report.update(status="PASS", step="complete")
    except Exception as exc:
        # Report only a bounded category and a source line in this module.
        trace = exc.__traceback__
        while trace.tb_next and trace.tb_next.tb_frame.f_code.co_filename == __file__:
            trace = trace.tb_next
        report.update(line=trace.tb_lineno, failure="assertion" if isinstance(exc, RuntimeError) else "fixture")
    finally:
        frappe.destroy()
        with file.open("x") as stream:
            json.dump(report, stream, indent=2)
            stream.write("\n")
    return report["status"] == "PASS"
