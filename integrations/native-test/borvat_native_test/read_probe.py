"""Opt-in B01 measurement for our disposable Frappe extension.

Two read-only session counters per observed HTTP command. No SQL text, request
identifiers, documents, credentials, response bodies or user data go to disk.
The uninstrumented acceptance path does not install these hooks.
"""
from contextlib import contextmanager
import itertools
import json
import os
from pathlib import Path
import time

_sequence = itertools.count(1)
_endpoint = "/api/method/surooh_accounting.native_lab.api.command"


def _file():
    if (os.getenv("WMS_TEST_ISOLATED") != "true" or
            os.getenv("SUROOH_NATIVE_INTEGRATION") != "true" or
            os.getenv("BORVAT_TEST_TIMING") != "1"):
        return None
    return Path(os.environ["FRAPPE_BENCH_ROOT"]) / ".borvat-read-window"


@contextmanager
def window(directory):
    probe = _file()
    if probe is None:
        raise RuntimeError("Only instrument a disposable test run")
    probe.touch(mode=0o600, exist_ok=False)
    try:
        yield
    finally:
        probe.rename(directory / "borvat-read-window.jsonl")


def _emit(probe, row):
    # A single append from each request thread. Never recreate the marker after
    # closing the window. An unfinished command will have only a start record.
    try:
        fd = os.open(probe, os.O_APPEND | os.O_WRONLY | os.O_NOFOLLOW)
    except FileNotFoundError:
        return
    try:
        os.write(fd, (json.dumps(row, separators=(",", ":")) + "\n").encode())
    finally:
        os.close(fd)


def _counter(db):
    result = db.sql("SHOW SESSION STATUS LIKE 'Questions'")
    return int(result[0][1])


def start():
    import frappe
    probe = _file()
    if (probe is None or not probe.is_file() or
            frappe.local.site not in ("wms-native-a.invalid", "wms-native-b.invalid") or
            frappe.request.path != _endpoint or frappe.request.method != "POST"):
        return
    token = next(_sequence)
    started = time.monotonic_ns()
    body = frappe.form_dict.get("envelope")
    if isinstance(body, str):
        try:
            body = json.loads(body)
        except (ValueError, RecursionError):
            body = None
    snapshot = isinstance(body, dict) and body.get("operation") == "snapshot"
    _emit(probe, {"seq": token, "startNs": started, "snapshot": snapshot})
    count = _counter(frappe.db)
    frappe.local.borvat_read_sample = (token, count, frappe.db._conn)


def finish(request, response):
    import frappe
    data = getattr(frappe.local, "borvat_read_sample", None)
    if not data:
        return
    probe = _file()
    if probe is None:
        return
    token, count, connection = data
    # The second SHOW counts itself. A reconnect invalidates the interval.
    difference = _counter(frappe.db) - count - 1
    message = frappe.local.response.get("message")
    orders = message.get("orders") if isinstance(message, dict) else None
    grouped = getattr(frappe.local, "borvat_grouped_reads", None)
    _emit(probe, {
        "seq": token, "endNs": time.monotonic_ns(),
        "status": response.status_code if response is not None else None,
        "questions": difference if difference >= 0 and frappe.db._conn is connection else None,
        "orders": len(orders) if isinstance(orders, list) else None,
        **({"grouped": grouped} if grouped is not None else {}),
    })
