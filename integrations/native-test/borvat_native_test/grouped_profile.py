"""Alternate unindexed read profile, only on the two fresh private test sites.

No live endpoint, new authority, change to upstream files or process-wide
function replacement. The diagnostic uses Frappe's documented method override
hook in this trial only. Ordinary commands, workers, identities, request
validation, command recording and retries still belong to Accounting.
"""
from functools import lru_cache
import hashlib
import json
import os
from pathlib import Path
from types import FunctionType

from .batch_reads import _SITES, _WINDOW
from .read_probe import _endpoint, _file
from .read_index import _COLUMN, _INDEX, _TABLE, _scope
from .snapshot_pair import _API, _SHIPPING, _comparison, _orders


def _check(condition):
    if not condition:
        raise RuntimeError("The unindexed synthetic projection trial could not be verified")


def require_profile(measure, index, paired):
    _check(measure and paired and not index)


def enabled():
    if (os.getenv("WMS_TEST_ISOLATED") != "true"
            or os.getenv("SUROOH_NATIVE_INTEGRATION") != "true"
            or os.getenv("BORVAT_TEST_TIMING") != "1"
            or os.getenv("BORVAT_GROUPED_TRIAL") != "1"):
        return False
    bench = Path(os.getenv("FRAPPE_BENCH_ROOT") or ".")
    try:
        return (bench.name == "bench" and bench.is_dir() and bench.is_absolute()
                and bench.resolve() == bench
                and bench.parent.name.startswith("surooh-new-native-")
                and bench.parent.stat().st_uid == os.getuid()
                and not bench.parent.stat().st_mode & 0o077)
    except OSError:
        return False


def admitted(frappe):
    conf = frappe.conf
    return (enabled() and frappe.request.method == "POST"
            and frappe.request.path == _endpoint and conf.surooh_native_lab
            and conf.db_host == "127.0.0.1" and str(conf.db_port) == "14306"
            and (frappe.local.site, conf.db_name, conf.surooh_lab_company) in _SITES.values())


def applies(frappe, envelope):
    # The probe is request-local and only set inside the original browser
    # window. No substitute for an invoice, shipment or stock mutation.
    marker = _file()
    return (admitted(frappe) and marker is not None and marker.is_file()
            and not marker.is_symlink() and marker.stat().st_uid == os.getuid()
            and not marker.stat().st_mode & 0o077
            and bool(getattr(frappe.local, "borvat_read_sample", None))
            and isinstance(envelope, dict)
            and set(envelope) == {"company", "operation", "payload", "source", "request_id"}
            and envelope["company"] == frappe.conf.surooh_lab_company
            and envelope["source"] == "lab-manual"
            and envelope["operation"] == "snapshot" and envelope["payload"] == {})


def _bind(fn, scope):
    # Use the exact same instructions with a private dependency namespace.
    # No upstream module global, identity function or form data is assigned.
    private = FunctionType(fn.__code__, scope, fn.__name__, fn.__defaults__, fn.__closure__)
    private.__kwdefaults__ = fn.__kwdefaults__
    return private


@lru_cache(maxsize=1)
def _dispatcher():
    import frappe
    from surooh_accounting.native_lab import api, shipping
    for module, digest in ((api, _API), (shipping, _SHIPPING)):
        _check(hashlib.sha256(Path(module.__file__).read_bytes()).hexdigest() == digest)
    class Recorder:
        def __init__(self, database):
            self.database = database
            self.groups = 0

        def sql(self, *args, **kw):
            rows = self.database.sql(*args, **kw)
            self.groups += 1
            return rows

    def counted(db, company, rows):
        recorder = Recorder(db)
        result = _orders(recorder, company, rows)
        _check(recorder.groups == (len(rows) + _WINDOW - 1) // _WINDOW)
        frappe.local.borvat_grouped_reads = recorder.groups
        return result

    projection = _comparison(api._snapshot, order_reader=counted)

    def measured(company, warehouse):
        _check(company == frappe.conf.surooh_lab_company
               and warehouse == frappe.conf.surooh_lab_warehouse)
        result = projection(company, warehouse)
        _check(result["company"] == company and result["warehouse"] == warehouse
               and isinstance(result["orders"], list))
        _check(frappe.local.borvat_grouped_reads == (len(result["orders"]) + _WINDOW - 1) // _WINDOW)
        return result

    private = {**vars(api), "_snapshot": measured}
    for name in ("_native", "_execute_once", "_execute"):
        fn = getattr(api, name)
        _check(fn.__globals__ is vars(api))
        private[name] = _bind(fn, private)
    _check(private["_identity"] is api._identity and private["_guard"] is api._guard)
    return private["_execute"]


if enabled():
    import frappe

    @frappe.whitelist(allow_guest=True, methods=["POST"])
    def command(envelope):
        # The same public-facing test route still requires the synthetic
        # identity check in _execute_once. Direct requests to this Python
        # name or to any other site are not accepted.
        if not admitted(frappe):
            raise frappe.PermissionError("Outside the isolated projection profile")
        from surooh_accounting.native_lab import api
        if isinstance(envelope, str):
            envelope = json.loads(envelope)
        if not applies(frappe, envelope):
            return api.command(envelope)
        api._guard()
        execute = _dispatcher()
        return execute(envelope, frappe.get_request_header("X-Surooh-Synthetic-JWT") or "")


def check_unindexed(frappe, company):
    _check(enabled() and (frappe.local.site, frappe.conf.db_name, company) in _SITES.values())
    db = frappe.db
    _check(_COLUMN not in [r[0] for r in db.sql(f"SHOW COLUMNS FROM {_TABLE}")])
    _check(_INDEX not in [r[2] for r in db.sql(f"SHOW INDEX FROM {_TABLE}")])


def summary(rows):
    pending, seen, portions, counts = {}, set(), [], []
    for row in rows:
        number = row.get("seq")
        _check(type(number) is int and number > 0)
        if "startNs" in row:
            _check(number not in seen and type(row.get("snapshot")) is bool and "grouped" not in row)
            seen.add(number)
            pending[number] = row
            continue
        start = pending.pop(number, None)
        _check(start is not None and type(row.get("endNs")) is int and row["endNs"] >= start["startNs"])
        if not start["snapshot"]:
            _check("grouped" not in row)
            continue
        size, grouped = row.get("orders"), row.get("grouped")
        _check(row.get("status") == 200 and type(size) is int and size > 0
               and type(row.get("questions")) is int and row["questions"] > 0
               and type(grouped) is int and grouped == (size + _WINDOW - 1) // _WINDOW)
        portions.append(grouped)
        counts.append(size)
    _check(not pending and counts)
    return {
        "profile": "alternate-unindexed-grouped-reader",
        "requests": len(portions), "groups": sum(portions),
        "minOrders": min(counts), "maxOrders": max(counts), "groupSize": _WINDOW,
        "originalBrowser": True, "originalProjection": False,
        "trialIndex": False, "nativeAcceptance": False,
    }


def verify(directory):
    _check(enabled())
    _scope(Path(os.environ["FRAPPE_BENCH_ROOT"]), directory)
    sample = directory / "borvat-read-window.jsonl"
    result = directory / "borvat-grouped-profile.json"
    _check(sample.is_file() and not sample.is_symlink() and not result.exists())
    report = summary(json.loads(line) for line in sample.read_text().splitlines())
    with result.open("x") as handle:
        json.dump(report, handle, indent=2)
        handle.write("\n")
    return True
