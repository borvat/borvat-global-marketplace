"""Version 0.1 lab bridge, deliberately not a production or fiscal API.

Uses the existing Surooh JWT/current-role guard and command metadata. Every stock,
reservation, invoice and credit mutation goes through native ERPNext documents.
No alternate stock/financial ledger is created. Test catalogue prices are EUR20,
tax is zero. Only the local, explicitly provisioned service lines may carry delivery.
"""
import hashlib
import json
import re
import time

import frappe
from . import delivery as charges, split_native, issuer
from surooh_accounting.native_lab import api as wms


def identity(company):
    if company not in ("TEST-A", "TEST-B"):
        frappe.throw("Synthetic company required", frappe.PermissionError)
    return wms._identity(
        frappe.get_request_header("X-Surooh-Synthetic-JWT") or "", company, "lab-manual"
    )


def bind(envelope):
    if isinstance(envelope, str):
        envelope = json.loads(envelope)
    if not isinstance(envelope, dict) or set(envelope) != {"company", "source", "request_id", "operation", "payload"}:
        frappe.throw("Invalid envelope")
    actor = identity(envelope["company"])
    if envelope["source"] != "lab-manual" or not re.fullmatch(r"[a-f0-9]{64}", envelope["request_id"]):
        frappe.throw("Invalid test command identity")
    digest = hashlib.sha256(json.dumps(
        {"operation": envelope["operation"], "payload": envelope["payload"]},
        sort_keys=True, separators=(",", ":"), allow_nan=False,
    ).encode()).hexdigest()
    key = hashlib.sha256(json.dumps([envelope["company"], "lab-manual", envelope["request_id"]], separators=(",", ":")).encode()).hexdigest()
    return envelope, actor, digest, key


@frappe.whitelist(allow_guest=True, methods=["POST"])
def lookup(envelope):
    _, _, digest, key = bind(envelope)
    row = frappe.db.sql("SELECT payload_hash,result FROM `tabSurooh Native Command` WHERE name=%s FOR UPDATE", key, as_dict=True)
    if row and row[0].payload_hash != digest:
        frappe.throw("Idempotency payload conflict")
    return {"found": bool(row and row[0].result), "result": json.loads(row[0].result) if row and row[0].result else None}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def availability(company):
    identity(company)
    warehouse = frappe.conf.surooh_lab_warehouse
    bins = frappe.get_all("Bin", filters={"warehouse": warehouse}, fields=["item_code", "actual_qty", "reserved_stock"])
    # Advisory read. Native reserve locks Bin and revalidates availability before success.
    return {"available": {x.item_code: max(0, float(x.actual_qty) - float(x.reserved_stock)) for x in bins}}


def recorded_invoice(company, key):
    rows = frappe.db.sql(
        """SELECT result FROM `tabSurooh Native Command`
           WHERE name=%s AND company=%s AND source='lab-manual' FOR UPDATE""",
        (key, company),
    )
    return json.loads(rows[0][0]) if rows and rows[0][0] else None


@frappe.whitelist(allow_guest=True, methods=["POST"])
def command(envelope):
    e, actor, digest, key = bind(envelope)
    frappe.db.sql("INSERT IGNORE INTO `tabSurooh Native Command` (name,company,source,request_id,payload_hash,actor) VALUES (%s,%s,%s,%s,%s,%s)",
                  (key,e["company"],"lab-manual",e["request_id"],digest,actor))
    row = frappe.db.sql("SELECT payload_hash,result FROM `tabSurooh Native Command` WHERE name=%s FOR UPDATE", key, as_dict=True)[0]
    if row.payload_hash != digest:
        frappe.throw("Idempotency payload conflict")
    if row.result:
        return json.loads(row.result)
    old = frappe.session.user
    frappe.set_user("Administrator")
    frappe.local.surooh_native_command = True
    frappe.local.surooh_actor = actor
    frappe.db.savepoint("borvat_native_operation")
    try:
        try:
            source = issuer.assignment(e, recorded_invoice)
            result = dispatch(e["operation"], e["payload"], e["company"])
            if source:
                result["testIssuer"] = source
                if e["operation"] == "invoice":
                    # The disposable issuer observed successful submission.
                    # Persist it with the original reply, never on a lookup.
                    result["testIssuedAt"] = time.time_ns() // 1_000_000
        except (frappe.ValidationError, charges.DeliveryMismatch, issuer.IssuerMismatch):
            # Only transaction-local native validation: roll back every document/stock effect
            # before persisting a definite rejection. Transport/deadlock errors stay uncertain.
            frappe.db.rollback(save_point="borvat_native_operation")
            frappe.clear_messages()
            result = {"rejected": True, "reason": "NATIVE_VALIDATION_REJECTED"}
        result = json.loads(frappe.as_json(result))
        frappe.db.set_value("Surooh Native Command", key, "result", json.dumps(result), update_modified=False)
        return result
    finally:
        frappe.local.surooh_native_command = False
        frappe.local.surooh_actor = None
        frappe.set_user(old)


def reservations(order):
    return frappe.get_all(
        "Stock Reservation Entry",
        filters={"voucher_no": order.name, "docstatus": 1},
        fields=["name", "company", "voucher_type", "voucher_no", "voucher_detail_no", "warehouse",
                "item_code", "reserved_qty", "delivered_qty", "docstatus"],
        order_by="name asc",
    )


def payment_rows(invoice, credits):
    company = invoice.company
    rows = frappe.db.sql(
        """SELECT r.reference_name, r.allocated_amount, p.payment_type, p.paid_amount
           FROM `tabPayment Entry` p JOIN `tabPayment Entry Reference` r ON r.parent=p.name
           WHERE r.reference_doctype='Sales Invoice' AND r.reference_name IN %(names)s
             AND p.company=%(company)s AND p.docstatus=1 FOR UPDATE""",
        {"names": [invoice.name] + [d.name for d in credits], "company": company}, as_dict=True,
    )
    payments = {}
    for row in rows:
        payments.setdefault(row.reference_name, []).append(row)
    return payments


def cash_entry(target, payload):
    from erpnext.accounts.doctype.payment_entry.payment_entry import get_payment_entry
    company = target.company
    cash = frappe.db.get_value("Account", {"company": company, "account_type": "Cash", "is_group": 0}, "name")
    if not cash:
        frappe.throw("Synthetic cash clearing account required")
    payment = get_payment_entry("Sales Invoice", target.name, bank_account=cash)
    payment.reference_no = "BORVAT-SIMULATOR-" + payload["orderId"]
    payment.reference_date = target.posting_date
    payment.insert()
    payment.submit()
    target.reload()
    if abs(target.outstanding_amount) > 0.001:
        frappe.throw("Native payment did not reconcile the document")
    return {"payment_entry": payment.name, "invoice": target.name, "amount_minor": int(round(abs(payment.paid_amount) * 100)), "provider": "SIMULATOR-NO-PROVIDER"}


def prior_returns(payload, delivery, invoice, current=None):
    """The original order, delivery and invoice are already locked by _document."""
    company = delivery.company
    quarantine = frappe.db.get_value(
        "Warehouse",
        {"company": company, "warehouse_name": "BORVAT Return Quarantine",
         "is_rejected_warehouse": 1, "is_group": 0}, "name",
    )
    if not quarantine:
        frappe.throw("Native quarantine binding required")
    deliveries = frappe.db.sql(
        """SELECT name FROM `tabDelivery Note`
           WHERE return_against=%s AND company=%s AND docstatus=1
           ORDER BY creation, name FOR UPDATE""", (delivery.name, company),
    )
    credit_notes = frappe.db.sql(
        """SELECT name FROM `tabSales Invoice`
           WHERE return_against=%s AND company=%s AND docstatus=1
           ORDER BY creation, name FOR UPDATE""", (invoice.name, company),
    )
    if current:
        if not deliveries or deliveries[-1][0] != current.name:
            frappe.throw("Credit must settle the current return")
        charges.check_quarantine(current, delivery, quarantine)
        deliveries = deliveries[:-1]
    received = [wms._document("Delivery Note", name, company) for name, in deliveries]
    credits = [wms._document("Sales Invoice", name, company) for name, in credit_notes]
    payments = payment_rows(invoice, credits)
    link = charges.check_history(payload, delivery, invoice, quarantine, received, credits, payments)
    return received, quarantine, link


def dispatch(operation, payload, company):
    lines = payload.get("lines")
    if not isinstance(lines, list) or not lines:
        frappe.throw("Server-bound order lines required")
    for line in lines:
        if (line.get("company") != company or line.get("sellerId") != payload.get("sellerId")
            or line.get("skuId") not in ("TEST-C1", "TEST-C2", "BORVAT-LAST")
            or type(line.get("quantity")) is not int or not 1 <= line["quantity"] <= 10
            or line.get("unitPriceCents") != 2000 or line.get("packQuantity") != 1):
            frappe.throw("Only explicit EUR20 native synthetic SKU bindings supported")
    refs = payload.get("references", {})
    if operation == "reserve":
        result = wms._native("order", {"lines": [{"product_id": x["skuId"], "quantity": x["quantity"]} for x in lines]}, company)
        order = wms._document("Sales Order", result["order_id"], company)
        charges.check_order(order, lines, frappe.conf.surooh_lab_warehouse)
        holds = reservations(order)
        charges.check_reservations(order, holds)
        return {"sales_order": order.name, "reservation": ",".join(x.name for x in holds)}
    order = wms._document("Sales Order", refs.get("reserve", {}).get("sales_order"), company)
    charges.check_order(order, lines, frappe.conf.surooh_lab_warehouse)
    if "batch" in payload:
        if operation not in ("pick", "pack", "ship"):
            frappe.throw("Unexpected batch")
        return split_native.advance(operation, order, payload)
    if "dispatch" in refs:
        return split_native.settle(operation, order, payload, cash_entry, payment_rows)
    if operation in ("pick", "pack", "ship", "cancel"):
        if operation != "cancel":
            charges.check_reservations(order, reservations(order))
        result = wms._native(operation, {"order_id": order.name}, company)
        if operation == "pick":
            charges.check_reservations(order, reservations(order))
        if operation == "ship":
            sent = wms._document("Delivery Note", result["delivery_note"], company)
            charges.check_delivery(order, sent)
            result = {**result, 'reference': sent.name}
        return result
    delivery = wms._document("Delivery Note", refs.get("ship", {}).get("delivery_note"), company)
    charges.check_delivery(order, delivery)
    if operation == "invoice":
        from erpnext.stock.doctype.delivery_note.delivery_note import make_sales_invoice
        doc = make_sales_invoice(delivery.name)
        merchandise, services = charges.append_delivery(doc, lines, payload.get("deliveryCharge"))
        doc.insert()
        doc.submit()
        amounts = charges.document_amounts(doc, merchandise, services)
        charges.check_invoice(delivery, doc)
        charge = payload.get("deliveryCharge") or {}
        if "shippingBasis" in charge:
            amounts["shippingBasis"] = charge["shippingBasis"]
        return {"invoice": doc.name, "delivery_note": delivery.name, **amounts}
    invoice = wms._document("Sales Invoice", refs.get("invoice", {}).get("invoice"), company)
    charges.check_invoice(delivery, invoice)
    if operation in ("receipt", "refund"):
        target = invoice
        if operation == "refund":
            target = wms._document("Sales Invoice", refs.get("credit", {}).get("credit_note"), company)
            if not target.is_return or target.return_against != invoice.name or target.docstatus != 1:
                frappe.throw("Submitted linked credit required")
            returned = wms._document("Delivery Note", refs["return"]["return_note"], company)
            if returned.return_against != delivery.name or not returned.is_return:
                frappe.throw("Original delivery and credit must be linked")
            charges.check_invoice(returned, target)
        return cash_entry(target, payload)
    if operation == "return":
        from erpnext.stock.doctype.delivery_note.delivery_note import make_sales_return
        qty, sku = payload.get("quantity"), payload.get("lineId")
        if type(qty) is not int or qty <= 0 or sku not in {x["skuId"] for x in lines}:
            frappe.throw("Explicit partial return line/quantity required")
        earlier, quarantine, _ = prior_returns(payload, delivery, invoice)
        charges.received_totals(invoice, earlier, sku, qty)
        # Native validation also enforces cumulative delivery limits.
        doc = make_sales_return(delivery.name)
        selected = [x for x in doc.items if x.item_code == sku]
        if len(selected) != 1 or qty > abs(selected[0].qty):
            frappe.throw("Return exceeds native remaining delivered quantity")
        doc.set("items", [selected[0]])
        doc.items[0].qty = -qty
        wms._stock_locks([sku], quarantine)
        doc.items[0].warehouse = quarantine
        doc.remarks = "BORVAT synthetic partial return; quarantine pending inspection; actor: " + frappe.local.surooh_actor
        doc.insert()
        doc.submit()
        return {"return_note": doc.name, "delivery_note": delivery.name, "warehouse": quarantine,
                "reference": doc.name, "lineId": sku, "quantity": qty, "disposition": "quarantine"}
    if operation == "credit":
        from erpnext.accounts.doctype.sales_invoice.sales_invoice import make_sales_return
        returned = wms._document("Delivery Note", refs.get("return", {}).get("return_note"), company)
        if returned.return_against != delivery.name or returned.docstatus != 1 or not returned.is_return:
            frappe.throw("Native return evidence mismatch")
        earlier, _, link = prior_returns(payload, delivery, invoice, returned)
        doc = make_sales_return(invoice.name)
        merchandise, services = charges.credit_rows(
            doc, invoice, returned, refs["invoice"].get("shippingBasis"), earlier
        )
        doc.insert()
        doc.submit()
        amounts = charges.document_amounts(doc, merchandise, services)
        charges.check_invoice(returned, doc)
        return {
            "credit_note": doc.name, "invoice": invoice.name, "return_note": returned.name,
            "invoiceReference": invoice.name, "returnReference": returned.name,
            **link, "lineId": returned.items[0].item_code,
            "quantity": int(-returned.items[0].qty), **amounts,
        }
    frappe.throw("Unsupported native action")


@frappe.whitelist(allow_guest=True, methods=["POST"])
def document(company, invoice, line=None, creditNote=None):
    identity(company)
    doc = wms._document("Sales Invoice", creditNote or invoice, company)
    if doc.docstatus != 1 or (creditNote and (not doc.is_return or doc.return_against != invoice)):
        frappe.throw("Submitted native document required")
    rows = [x for x in doc.items if line is None or x.item_code == line]
    if len(rows) != 1:
        frappe.throw("One explicit native source line required")
    return {"company":company,"invoice":invoice,"line":rows[0].item_code,"customer":doc.customer,"submitted":True,
            "currency":doc.currency,"eligibleNetCents":int(round(abs(rows[0].net_amount)*100)),
            "eligibleCreditCents":int(round(abs(rows[0].net_amount)*100)),
            "paid":abs(doc.outstanding_amount)<0.001,
            "fulfilled":bool(rows[0].delivery_note),"creditNote":creditNote,
            "source":"native Sales Invoice/Payment Entry; synthetic zero-tax catalogue"}


@frappe.whitelist(allow_guest=True, methods=["POST"])
def inspect_order(company, sales_order):
    identity(company)
    order = wms._document("Sales Order", sales_order, company)
    deliveries = frappe.db.sql("SELECT DISTINCT d.name,d.is_return,d.return_against FROM `tabDelivery Note` d JOIN `tabDelivery Note Item` i ON i.parent=d.name WHERE i.against_sales_order=%s AND d.company=%s AND d.docstatus=1",(order.name,company),as_dict=True)
    names = [d.name for d in deliveries]
    invoices = []
    if names:
        invoices = frappe.db.sql("SELECT DISTINCT s.name,s.is_return,s.return_against,s.grand_total,s.outstanding_amount FROM `tabSales Invoice` s JOIN `tabSales Invoice Item` i ON i.parent=s.name WHERE i.delivery_note IN %(names)s AND s.company=%(company)s AND s.docstatus=1",dict(names=names,company=company),as_dict=True)
    documents = [s.name for s in invoices]
    holds = reservations(order)
    goods = frappe.get_all(
        "Sales Invoice Item",
        filters={"parent": ["in", documents], "item_code": ["not in", charges.SERVICES]},
        fields=["parent", "item_code", "qty", "amount", "delivery_note", "dn_detail"],
    ) if documents else []
    services = frappe.get_all(
        "Sales Invoice Item",
        filters={"parent": ["in", documents], "item_code": ["in", charges.SERVICES]},
        fields=["parent", "item_code", "qty", "amount", "delivery_note"],
    ) if documents else []
    payments = []
    if documents:
        payments = frappe.db.sql("SELECT DISTINCT p.name,p.payment_type,p.paid_amount FROM `tabPayment Entry` p JOIN `tabPayment Entry Reference` r ON r.parent=p.name WHERE r.reference_doctype='Sales Invoice' AND r.reference_name IN %(names)s AND p.company=%(company)s AND p.docstatus=1",dict(names=documents,company=company),as_dict=True)
    vouchers = names+documents+[p.name for p in payments]
    gl = frappe.get_all("GL Entry",filters={"company":company,"voucher_no":["in",vouchers],"is_cancelled":0},fields=["voucher_no","debit","credit"]) if vouchers else []
    stock = frappe.get_all("Stock Ledger Entry",filters={"company":company,"voucher_no":["in",names],"is_cancelled":0},fields=["voucher_no","item_code","warehouse","actual_qty"]) if names else []
    return {"company":company,"sales_order":order.name,"reservations":[x.name for x in holds],
            "reservation_lines":[dict(x) for x in holds],"goods_lines":[dict(x) for x in goods],
            "deliveries":[dict(x)for x in deliveries],"invoices":[dict(x)for x in invoices],"service_lines":[dict(x)for x in services],"payments":[dict(x)for x in payments],"general_ledger":[dict(x)for x in gl],"stock_ledger":[dict(x)for x in stock],"source":"native ERPNext submitted documents, SRE, SLE, GL; no marketplace ledger"}
