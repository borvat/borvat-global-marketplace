"""Reversible MariaDB 11.8 diagnostic. Only during the disposable B01 case.

The extra column is virtual, and the original query text, locks, UI, data, and
assertions stay in place. A separate control run must omit this flag.
"""
from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path

_SITE = "wms-native-a.invalid"
_DB = "surooh_fresh_wms_a"
_TABLE = "`tabSurooh Native Command`"
_COLUMN = "bv_test_order_key"
_INDEX = "bv_test_batch_lookup"
_EXPR = "JSON_UNQUOTE(JSON_EXTRACT(result,'$.order_id'))"
ADD = (f"ALTER TABLE {_TABLE} ADD COLUMN {_COLUMN} LONGTEXT COLLATE utf8mb4_bin "
       f"AS ({_EXPR}) VIRTUAL, ADD INDEX {_INDEX} ({_COLUMN}(140))")
REMOVE = f"ALTER TABLE {_TABLE} DROP INDEX {_INDEX}, DROP COLUMN {_COLUMN}"
_READ = (f"SELECT name FROM {_TABLE} WHERE company=%s AND source=%s AND {_EXPR}=%s "
         "AND JSON_EXTRACT(result,'$.shipment_batch')=true LIMIT 1 FOR UPDATE")


def _scope(bench, output):
    if not (os.getenv("WMS_TEST_ISOLATED") == "true"
            and os.getenv("SUROOH_NATIVE_INTEGRATION") == "true"
            and os.getenv("BORVAT_TEST_TIMING") == "1"
            and bench.name == "bench" and bench.parent.name.startswith("surooh-new-native-")
            and bench.resolve() == bench and (bench / "sites") == Path.cwd()
            and bench.parent.parent == output.resolve().parent
            and not bench.parent.stat().st_mode & 0o077):
        raise RuntimeError("Index trial only in this private, disposable native runner")


def _fingerprint(db):
    # Compare every original column, including payloads, only in memory.
    cols = db.sql(f"SHOW COLUMNS FROM {_TABLE}")
    fields = [r[0] for r in cols if r[0] != _COLUMN]
    digest = hashlib.sha256()
    projection = ",".join("`" + k.replace("`", "``") + "`" for k in fields)
    rows = db.sql(f"SELECT {projection} FROM {_TABLE} ORDER BY name")
    for row in rows:
        digest.update(json.dumps(row, default=str, separators=(",", ":")).encode())
        digest.update(b"\n")
    return fields, len(rows), digest.digest()


def _plan(db):
    row = db.sql("EXPLAIN " + _READ, ("TEST-A", "lab-manual", "TEST-MISSING"), as_dict=True)[0]
    return {"access": row["type"], "indexed": row["key"] == _INDEX, "estimatedRows": int(row["rows"])}


def _change(install):
    import frappe
    frappe.destroy()
    frappe.init(_SITE)
    try:
        if not (frappe.conf.surooh_native_lab and frappe.conf.surooh_lab_company == "TEST-A" and
                frappe.conf.db_host == "127.0.0.1" and int(frappe.conf.db_port) == 14306 and
                frappe.conf.db_name == _DB):
            raise RuntimeError("Wrong test site")
        frappe.connect()
        db = frappe.db
        database, version = db.sql("SELECT DATABASE(),VERSION()")[0]
        if database != _DB or not version.startswith("11.8.9-MariaDB"):
            raise RuntimeError("Unreviewed MariaDB configuration")
        existing = [r[0] for r in db.sql(f"SHOW COLUMNS FROM {_TABLE}")]
        if (_COLUMN in existing) == install:
            raise RuntimeError("Unexpected index trial state")
        before = _fingerprint(db)
        first = _plan(db)
        db.commit()
        db.sql(ADD if install else REMOVE)
        db.commit()
        after = _fingerprint(db)
        second = _plan(db)
        if before != after or first["indexed"] == install or second["indexed"] != install:
            raise RuntimeError("Unexpected digest or query plan in the index trial")
        return {"rows": after[1], "originalColumnsAndValuesUnchanged": True,
                "before": first, "after": second}
    finally:
        frappe.destroy()


@contextmanager
def trial(output):
    _scope(Path(os.environ["FRAPPE_BENCH_ROOT"]), output)
    file = output / "borvat-index-trial.json"
    if file.exists():
        raise RuntimeError("Choose a fresh diagnostic directory")
    result = {"scope": "Disposable test database A, B01 only", "install": _change(True)}
    file.write_text(json.dumps(result, indent=2) + "\n")
    try:
        yield
    finally:
        result["remove"] = _change(False)
        file.write_text(json.dumps(result, indent=2) + "\n")
