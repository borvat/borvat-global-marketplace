"""Loopback-only orchestration for the pinned WMS proportional batch operations.

The native order is locked by api.dispatch before calling this module. Every
effect uses original WMS and ERPNext writers in the enclosing transaction.
"""
from hashlib import sha256

import frappe
from surooh_accounting.native_lab import api as wms, shipping

from . import delivery as charges, parcels
from .parcels import require


def batch_key(order, payload, batch):
    identity = "/".join((order.company, order.name, payload["orderId"], payload["sellerId"]))
    return "borvat-" + sha256(identity.encode()).hexdigest() + "-%d-of-%d" % (batch["parcel"], batch["parcels"])


def validate(order, payload, steps):
    refs = payload["references"]
    plan = refs.get("dispatch", {})
    rows = plan.get("batches", [])
    require(isinstance(rows, list) and len(rows) <= len(steps)
            and (not plan or (rows and plan.get("parcels") == len(steps))), "Invalid shipment history")
    observed = shipping.batches(order.name)
    picks = {x["pick_list"]: x for x in observed}
    require(len(rows) == len(observed) == len(picks), "Pick list history changed")
    sent = []
    previous = []
    for i, row in enumerate(rows):
        batch = steps[i]
        pick = row["pick"]["pick_list"]
        actual = picks.pop(pick, None)
        require(actual and not actual["cancelled"], "Missing or cancelled native pick")
        amounts = parcels.quantities(payload["lines"], batch)
        require(sorted((x["item"], x["quantity"]) for x in actual["lines"]) == sorted(amounts.items()),
                "Unexpected physical pick contents")
        marker = shipping.marker(order.company, order.name, pick=pick)
        require(marker and marker == row["pick"] and marker["batch_id"] == batch_key(order, payload, batch),
                "Mismatched original shipment command")
        previous.append(pick)
        fields = {"pick": "pick_list"}
        if actual["delivery_note"] or actual["packing_slip"]:
            require(actual["delivery_note"] and actual["packing_slip"], "Packing proof incomplete")
            fields["pack"] = "packing_slip"
            note = wms._document("Delivery Note", actual["delivery_note"], order.company)
            parcels.check_shipment(order, note, pick, amounts, actual["shipped"])
            if actual["shipped"]:
                fields["ship"] = "delivery_note"
                sent.append(note)
        require(set(row) == set(fields) and (actual["shipped"] or i + 1 == len(rows)),
                "An earlier package is still open")
        for op, field in fields.items():
            result = row[op]
            parcels.check_batch(result.get("batch"), batch)
            require(result.get("step") == op and result.get("pick_list") == pick
                    and result.get("order_id") == order.name
                    and result.get("reference") == result.get(field) == actual[field]
                    and (op == "pick" or result.get("delivery_note") == actual["delivery_note"]),
                    "Package receipt differs from its WMS documents")
    return rows, sent, sorted(previous)


def advance(operation, order, payload):
    batch = payload["batch"]
    require(isinstance(batch, dict), "A warehouse allocation is required")
    steps = parcels.plan(payload["lines"], batch.get("parcels"))
    rows, sent, picks = validate(order, payload, steps)
    require(len(sent) < len(steps) and not any(op in payload["references"] for op in ("pick", "pack", "ship")),
            "Already shipped")
    parcels.check_batch(batch, steps[len(sent)])
    key = batch_key(order, payload, batch)
    if len(rows) == len(sent):
        require(operation == "pick", "Next parcel needs a pick")
        request = {"order_id": order.name, "batch_id": key,
                   "units": batch["bundles"], "expected_picks": picks}
    else:
        require(operation == ("ship" if "pack" in rows[-1] else "pack"), "Wrong shipment step")
        request = {"order_id": order.name, "pick_list": rows[-1]["pick"]["pick_list"]}
    result = wms._native("batch_" + operation, request, order.company)
    pick = result["pick_list"]
    amounts = parcels.quantities(payload["lines"], batch)
    if operation == "pick":
        doc = wms._document("Pick List", pick, order.company)
        require(doc.docstatus == 1 and result["shipment_batch"] and result["batch_id"] == key
                and all(x.sales_order == order.name for x in doc.locations)
                and sorted((x.item_code, x.picked_qty) for x in doc.locations) == sorted(amounts.items()),
                "Native pick differs from the assigned quantities")
    else:
        note = wms._document("Delivery Note", result["delivery_note"], order.company)
        require(pick == request["pick_list"], "Pick changed during dispatch")
        parcels.check_shipment(order, note, pick, amounts, operation == "ship")
        if operation == "pack":
            require(shipping.packing_slip(note.name) == result.get("packing_slip"), "Missing packing slip")
        else:
            require(note.name == rows[-1]["pack"]["delivery_note"], "Unexpected delivery note")
    reference = result[{"pick": "pick_list", "pack": "packing_slip", "ship": "delivery_note"}[operation]]
    # Keep the upstream pick marker at the top level for later pack/ship.
    return {**result, "batch": batch, "step": operation, "reference": reference}


def confirmed(order, payload):
    refs = payload["references"]
    steps = parcels.plan(payload["lines"], refs["dispatch"]["parcels"])
    rows, sent, _ = validate(order, payload, steps)
    require(len(sent) == len(steps)
            and refs.get("pick") == rows[-1]["pick"] and refs.get("pack") == rows[-1]["pack"]
            and refs.get("ship") == {**rows[-1]["ship"], "deliveries": [d.name for d in sent]},
            "Every parcel must have its own submitted delivery")
    return sent


def invoice_for(sent, payload):
    from erpnext.stock.doctype.delivery_note.delivery_note import make_sales_invoice
    doc = None
    for note in sent:
        doc = make_sales_invoice(note.name, target_doc=doc)
    parcels.label_rows(doc, sent)
    merchandise, services = charges.append_delivery(doc, payload["lines"], payload.get("deliveryCharge"))
    doc.insert()
    doc.submit()
    amounts = charges.document_amounts(doc, merchandise, services)
    parcels.check_invoice(sent, doc)
    charge = payload.get("deliveryCharge") or {}
    if "shippingBasis" in charge:
        amounts["shippingBasis"] = charge["shippingBasis"]
    return {"invoice": doc.name, "delivery_notes": [d.name for d in sent], **amounts}


def check_original(sent, invoice, payload):
    parcels.check_invoice(sent, invoice)
    mark = payload["references"]["invoice"]
    require(mark["reference"] == invoice.name and mark["delivery_notes"] == [d.name for d in sent],
            "Invoice deliveries changed")
    fee = {k: mark[k] for k in ("totalCents", "shippingCents", "currency", "shippingBasis") if k in mark}
    subtotal = sum(2000 * line["quantity"] for line in payload["lines"])
    services = charges.split_delivery(subtotal, fee if fee["shippingCents"] or "shippingBasis" in fee else None)
    require(charges.service_rows(invoice) == services
            and charges.cents(invoice.grand_total) == mark["totalCents"] == subtotal + sum(services.values()),
            "Order and invoice total changed")


def history(sent, invoice, payload, operation, payment_rows):
    """Lock every receipt for this set of deliveries. A submitted credit groups
    its original return notes by exact row, independently of request order."""
    company = invoice.company
    warehouse = frappe.db.get_value(
        "Warehouse",
        {"company": company, "warehouse_name": "BORVAT Return Quarantine",
         "is_rejected_warehouse": 1, "is_group": 0}, "name",
    )
    require(warehouse, "Native quarantine binding required")
    returns = frappe.db.sql(
        """SELECT name FROM `tabDelivery Note`
           WHERE return_against IN %(names)s AND company=%(company)s AND docstatus=1
           ORDER BY creation, name FOR UPDATE""", {"names": [d.name for d in sent], "company": company},
    )
    invoices = frappe.db.sql(
        """SELECT name FROM `tabSales Invoice`
           WHERE return_against=%s AND company=%s AND docstatus=1
           ORDER BY creation, name FOR UPDATE""", (invoice.name, company),
    )
    received = [wms._document("Delivery Note", name, company) for name, in returns]
    credits = [wms._document("Sales Invoice", name, company) for name, in invoices]
    target = None
    refs = payload["references"]
    if operation == "refund":
        require(credits and credits[-1].name == refs["credit"]["credit_note"], "Wrong credit settlement")
        target = credits.pop()
    link = parcels.check_round(payload, credits)
    remaining = parcels.availability(sent, received, warehouse)
    payments = payment_rows(invoice, credits)
    current = parcels.matched_groups(credits, received, invoice, payments)
    if operation == "return":
        require(not current, "Previous return still awaits a credit")
    else:
        proof = refs["return"]
        parcels.check_notice(current, proof)
        require(current == received[-len(current):], "Credit must use the last group of receipts")
        previous = parcels.availability(sent, received[:-len(current)], warehouse)
        expected = parcels.allocate(sent, previous, proof["lineId"], proof["quantity"])
        require([(d.name, row, n) for d, row, n in expected] == [
            (d.return_against, d.items[0].dn_detail, -d.items[0].qty) for d in current
        ], "Reversed deliveries do not match the physical request")
    if target:
        parcels.check_invoice(current, target, invoice)
        services = charges.service_rows(invoice)
        basic = charges.STANDARD
        fee = {basic: services[basic]} if basic in services and not any(remaining.values()) else {}
        require(charges.service_rows(target) == fee and charges.cents(-target.grand_total)
                == refs["credit"]["totalCents"] == proof["quantity"] * 2000 + sum(fee.values()),
                "Invalid settlement for grouped return")
    return remaining, warehouse, current, target, link


def accept_return(sent, payload, remaining, warehouse):
    from erpnext.stock.doctype.delivery_note.delivery_note import make_sales_return
    sku, qty = payload.get("lineId"), payload.get("quantity")
    chosen = parcels.allocate(sent, remaining, sku, qty)
    wms._stock_locks([sku], warehouse)
    notes = []
    for delivery, original, units in chosen:
        doc = make_sales_return(delivery.name)
        selected = [x for x in doc.items if x.item_code == sku and x.dn_detail == original]
        require(len(selected) == 1 and selected[0].qty <= -units, "Insufficient delivered pieces")
        doc.set("items", selected)
        doc.items[0].qty = -units
        doc.items[0].warehouse = warehouse
        doc.remarks = "BORVAT synthetic split order return to quarantine"
        doc.insert()
        doc.submit()
        doc.reload()
        charges.check_quarantine(doc, delivery, warehouse)
        require(doc.items[0].dn_detail == original and doc.items[0].qty == -units,
                "Unexpected physical return quantity")
        notes.append(doc.name)
    return {"return_note": notes[0], "return_notes": notes, "delivery_notes": [d.name for d, _, _ in chosen],
            "reference": notes[0], "warehouse": warehouse, "lineId": sku, "quantity": qty,
            "disposition": "quarantine"}


def settle(operation, order, payload, cash_entry, payment_rows):
    sent = confirmed(order, payload)
    if operation == "invoice":
        return invoice_for(sent, payload)
    refs = payload["references"]
    invoice = wms._document("Sales Invoice", refs["invoice"]["invoice"], order.company)
    check_original(sent, invoice, payload)
    if operation == "receipt":
        return cash_entry(invoice, payload)
    require(operation in ("return", "credit", "refund"), "Unknown post-shipment operation")
    remaining, warehouse, current, target, link = history(sent, invoice, payload, operation, payment_rows)
    if operation == "return":
        return accept_return(sent, payload, remaining, warehouse)
    if operation == "refund":
        return cash_entry(target, payload)
    from erpnext.accounts.doctype.sales_invoice.sales_invoice import make_sales_return
    doc = make_sales_return(invoice.name)
    amount, fee = parcels.credit_rows(doc, invoice, current, not any(remaining.values()))
    parcels.label_rows(doc, current)
    doc.insert()
    doc.submit()
    amounts = charges.document_amounts(doc, amount, fee)
    parcels.check_invoice(current, doc, invoice)
    proof = refs["return"]
    return {
        "credit_note": doc.name, "invoice": invoice.name, "return_note": current[0].name,
        "return_notes": [d.name for d in current],
        "invoiceReference": invoice.name, "returnReference": current[0].name,
        **link, "lineId": proof["lineId"], "quantity": proof["quantity"], **amounts,
    }
