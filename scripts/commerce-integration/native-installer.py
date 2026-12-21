"""Compose the pinned WMS fresh installer with an additional BORVAT integration case.

No upstream file, assertion, guard or source archive is patched. Optional
observations and a temporary index are confined to the fresh synthetic site.
"""
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[2]
WMS = Path(os.environ["SUROOH_WMS_ROOT"])
sys.path.insert(0, str(WMS / "verification/native_integration"))
if os.environ.get("WMS_TEST_ISOLATED") != "true" or os.environ.get("SUROOH_NATIVE_INTEGRATION") != "true":
    raise RuntimeError("Run only through the disposable WMS native bootstrap")
index_trial = "--trial-index" in sys.argv
measure = "--measure-reads" in sys.argv
stock_retry = "--verify-stock-retry" in sys.argv
stock_verified = False
batch_check = "--compare-batch-reads" in sys.argv
batch_verified = False
snapshot_check = "--compare-snapshot-reads" in sys.argv
snapshot_verified = False
grouped = "--trial-grouped-projection" in sys.argv
grouped_verified = False
if grouped:
    sys.argv.remove("--trial-grouped-projection")
if snapshot_check:
    sys.argv.remove("--compare-snapshot-reads")
    if not measure or not batch_check:
        raise RuntimeError("Only compare snapshots after the isolated shipment read check")
if batch_check:
    sys.argv.remove("--compare-batch-reads")
    if not measure:
        raise RuntimeError("Batch comparison requires the diagnostic environment")
if stock_retry:
    sys.argv.remove("--verify-stock-retry")
    if not measure:
        raise RuntimeError("Stock verification requires the diagnostic environment")
if index_trial:
    sys.argv.remove("--trial-index")
    if not measure:
        raise RuntimeError("Index diagnostics require a measured run")
if measure:
    sys.argv.remove("--measure-reads")
    os.environ["BORVAT_TEST_TIMING"] = "1"
# Frappe's HTTP process and workers launch fresh Python interpreters. Keep the
# existing Accounting/guard paths and supply the same exact local app there.
test_app = str(ROOT / "integrations/native-test")
sys.path.insert(0, test_app)
os.environ["PYTHONPATH"] = os.pathsep.join(filter(None, [os.environ.get("PYTHONPATH"), test_app]))
os.environ.pop("BORVAT_GROUPED_TRIAL", None)
if grouped:
    from borvat_native_test.grouped_profile import require_profile
    require_profile(measure, index_trial, snapshot_check)
    os.environ["BORVAT_GROUPED_TRIAL"] = "1"
import native_cases

original_browser = native_cases.run_browser


def commerce_then_browser(browser_config, output):
    global stock_verified, batch_verified, snapshot_verified, grouped_verified
    import frappe
    from frappe.installer import install_app
    bindings = {}
    for suffix in ("a", "b"):
        frappe.destroy()
        site = f"wms-native-{suffix}.invalid"
        frappe.init(site)
        frappe.connect()
        frappe.set_user("Administrator")
        frappe.flags.mute_emails = True
        if "borvat_native_test" not in frappe.get_installed_apps():
            # The extension's source is declared to the same disposable bench only.
            apps = Path("apps.txt")
            names = apps.read_text().splitlines()
            if "borvat_native_test" not in names:
                apps.write_text(apps.read_text() + "borvat_native_test\n")
            target = Path("../apps/borvat_native_test")
            if not target.exists():
                target.symlink_to(ROOT / "integrations/native-test", target_is_directory=True)
            install_app("borvat_native_test", verbose=False)
        company = "TEST-" + suffix.upper()
        if grouped:
            from borvat_native_test import grouped_profile
            grouped_profile.check_unindexed(frappe, company)
        # Create only missing synthetic fixture metadata on the second independent site.
        frappe.local.surooh_native_command = True
        if not frappe.db.exists("Fiscal Year", "BORVAT-2026"):
            if not frappe.db.exists("Fiscal Year", {"year_start_date": "2026-01-01"}):
                frappe.get_doc(dict(doctype="Fiscal Year",year="BORVAT-2026",year_start_date="2026-01-01",year_end_date="2026-12-31")).insert()
        for doctype, name, fields in [
            ("Customer Group","TEST-CUSTOMERS",dict(customer_group_name="TEST-CUSTOMERS",parent_customer_group="All Customer Groups",is_group=0)),
            ("Item Group","TEST-ITEMS",dict(item_group_name="TEST-ITEMS",parent_item_group="All Item Groups",is_group=0)),
            ("Customer","TEST-CUSTOMER",dict(customer_name="TEST-CUSTOMER",customer_type="Company",customer_group="TEST-CUSTOMERS",territory="All Territories")),
            ("Price List","TEST-EUR",dict(price_list_name="TEST-EUR",selling=1,currency="EUR",enabled=1)),
        ]:
            if not frappe.db.exists(doctype,name):
                frappe.get_doc(dict(doctype=doctype,**fields)).insert()
        for code in ("TEST-C1","TEST-C2","BORVAT-LAST"):
            if not frappe.db.exists("Item",code):
                frappe.get_doc(dict(doctype="Item",item_code=code,item_name=code,item_group="TEST-ITEMS",stock_uom="Nos",is_stock_item=1)).insert()
        from borvat_native_test.delivery import SERVICES
        for code in SERVICES:
            if not frappe.db.exists("Item", code):
                frappe.get_doc(dict(doctype="Item",item_code=code,item_name=code,item_group="TEST-ITEMS",
                                    stock_uom="Nos",is_stock_item=0,is_sales_item=1)).insert()
            if frappe.db.get_value("Item", code, "is_stock_item") != 0:
                raise RuntimeError("Demo delivery must not use a stock item")
        frappe.defaults.set_global_default("company",company)
        frappe.defaults.set_global_default("currency","EUR")
        frappe.db.set_single_value("System Settings","setup_complete",1)
        frappe.db.set_single_value("Stock Settings","enable_stock_reservation",1)
        frappe.db.set_single_value("Stock Settings","auto_reserve_stock",0)
        frappe.db.set_single_value("Stock Settings","allow_partial_reservation",0)
        actor = f"borvat-worker-{suffix}@example.invalid"
        if not frappe.db.exists("User",actor):
            frappe.get_doc(dict(doctype="User",email=actor,first_name="BORVAT TEST WORKER",send_welcome_email=0,roles=[{"role":"Surooh Lab Operator"}])).insert()
        # Fresh receipt through the approved WMS native writer, never direct Bin/SLE writes.
        from surooh_accounting.native_lab.api import _native
        _native("location_create",{"label":"BORVAT Return Quarantine","quarantine":True},company)
        # The two-site receipt exercise sells 1 + 5 units on A and 2 on B.
        # These extra units also go through the ordinary native receive writer.
        handover_units = 6 if company == "TEST-A" else 2
        stock = [{"item": "TEST-C1", "qty": 20 + handover_units, "rate": 10}, {"item": "BORVAT-LAST", "qty": 1, "rate": 10}]
        if company == "TEST-B":
            stock.append({"item": "TEST-C2", "qty": 6, "rate": 10})
        _native("receive", {"items": stock}, company)
        frappe.db.commit()
        frappe.clear_cache()
        cfg=json.loads(Path(site,"site_config.json").read_text())
        bindings[company]={"url":"http://127.0.0.1:18080/","site":site,"company":company,"actor":actor,"deliveryContract":"borvat-local-invoice-v1","rateContract":"borvat-test-seller-rates-v1",
                           "returnContract":"borvat-demo-returns-eur-v2","dispatchContract":"borvat-proportional-parcels-v1","signingKey":cfg["surooh_lab_jwt_key"]}
        frappe.local.surooh_native_command = False
        frappe.destroy()
    result = subprocess.run(
        [str(Path(os.environ['SUROOH_BROWSER_NODE'])),str(ROOT/'scripts/commerce-integration/native-cycle.mjs')],
        input=json.dumps({"bindings":bindings,"output":str(output.parent/'borvat-native-cycle.json')}),
        text=True,capture_output=True,timeout=240,
    )
    # Never forward stderr/config/keys. The safe structured report contains no credentials.
    if result.returncode:
        (output.parent/'borvat-native-process.txt').write_text('Node integration runner exit '+str(result.returncode)+'\n'+result.stdout[-3000:])
        raise RuntimeError('BORVAT native cycle failed; see borvat-native-cycle.json')
    compiled = subprocess.run(
        [str(Path(os.environ['SUROOH_BROWSER_NODE'])),str(ROOT/'scripts/commerce-integration/compiled-native-http.mjs')],
        input=json.dumps({
            "bindings":bindings,
            "output":str(output.parent/'borvat-compiled-http.json'),
            # Expose only explicit executable paths. The upstream browser fixture stays private.
            "browser":{k: browser_config.get(k) for k in ("executable", "playwright")},
        }),
        text=True,capture_output=True,timeout=300,
    )
    if compiled.returncode:
        raise RuntimeError('BORVAT compiled HTTP acceptance failed; see borvat-compiled-http.json')
    if not measure:
        return original_browser(browser_config,output)
    from borvat_native_test.read_probe import window
    from borvat_native_test.read_index import trial
    if index_trial:
        with trial(output.parent), window(output.parent):
            row = original_browser(browser_config, output)
    else:
        with window(output.parent):
            row = original_browser(browser_config, output)
    if grouped:
        grouped_verified = grouped_profile.verify(output.parent)
    if stock_retry:
        # Preserve the original browser result even if the added case fails.
        from borvat_native_test.stock_retry import run
        stock_verified = run(output.parent, browser_config["token"])
    if batch_check:
        # Both sessions are closed. No trial index remains at this point.
        from borvat_native_test import batch_reads
        batch_verified = batch_reads.run(output.parent)
    if snapshot_check and batch_verified:
        from borvat_native_test import snapshot_pair
        snapshot_verified = snapshot_pair.run(output.parent)
    return row


native_cases.run_browser = commerce_then_browser
spec=importlib.util.spec_from_file_location("wms_original_installer",WMS/"verification/native_integration/install_site.py")
module=importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
module.main()
if grouped and not grouped_verified:
    raise RuntimeError("The alternate grouped browser profile is unverified")
if stock_retry and not stock_verified:
    raise RuntimeError("Last-unit verification failed. Review borvat-stock-retry.json")
if batch_check and not batch_verified:
    raise RuntimeError("Shipment read comparison failed. Review borvat-batch-reads.json")
if snapshot_check and not snapshot_verified:
    raise RuntimeError("Projection comparison failed. Review borvat-snapshot-pair.json")
