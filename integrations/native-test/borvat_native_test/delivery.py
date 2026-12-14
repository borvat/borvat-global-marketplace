"""Test-only, zero-tax EUR delivery lines for a single seller's native documents.

Stock items always flow through the WMS delivery. These two explicit service
items carry the delivery amount on Sales Invoices only, with no stock movement.
"""
from decimal import Decimal

STANDARD = "BORVAT-TEST-STANDARD"
UPGRADE = "BORVAT-TEST-EXPRESS"
SERVICES = (STANDARD, UPGRADE)
CREDIT_RULE = "borvat-demo-credit-eur-v1"

# Independent native check. The order service cannot send arbitrary service prices.
# Published test profiles are immutable. Changes require new identifiers.
PROFILES = {
    # original standard shipping, free threshold, express total
    "base": (495, 5000, 795),
    "light": (295, 3500, 695),
    "regional": (645, 7500, 995),
    "large": (1295, None, None),
    "included": (0, None, 495),
}


class DeliveryMismatch(ValueError):
    """Abort the entire native operation before acknowledging a mismatched charge."""


def cents(amount):
    value = Decimal(str(amount)) * 100
    if not value.is_finite() or value != value.to_integral_value():
        raise DeliveryMismatch("Non-integral amount in the EUR test catalogue")
    return int(value)


def check_order(order, lines, warehouse):
    """Match the whole physical test order, even when two SKUs have the same price."""
    expected = sorted((x["skuId"], x["quantity"], x["unitPriceCents"]) for x in lines)
    actual = sorted((x.item_code, x.qty, cents(x.rate)) for x in order.items)
    if (order.docstatus != 1 or order.currency != "EUR" or not expected or actual != expected
            or any(x.warehouse != warehouse or x.stock_qty != x.qty for x in order.items)
            or len({x.name for x in order.items}) != len(expected)):
        raise DeliveryMismatch("Frozen merchandise differs from the native sales order")


def check_reservations(order, entries):
    """The native lab uses one active reservation per sales order row."""
    expected = sorted((x.name, x.item_code, x.warehouse, x.stock_qty) for x in order.items)
    actual = sorted((x.voucher_detail_no or "", x.item_code, x.warehouse, x.reserved_qty) for x in entries)
    if (not expected or actual != expected
            or any(x.company != order.company or x.voucher_type != "Sales Order"
                   or x.voucher_no != order.name or x.delivered_qty or x.docstatus != 1
                   for x in entries)
            or len({x.name for x in entries}) != len(entries)):
        raise DeliveryMismatch("Each order line requires its own complete native reservation")


def check_delivery(order, delivery):
    expected = sorted((x.name, x.item_code, x.warehouse, x.stock_qty) for x in order.items)
    actual = sorted((x.so_detail or "", x.item_code, x.warehouse, x.stock_qty) for x in delivery.items)
    if (delivery.docstatus != 1 or delivery.is_return or delivery.company != order.company
            or not expected or actual != expected
            or any(x.against_sales_order != order.name or x.qty != x.stock_qty for x in delivery.items)):
        raise DeliveryMismatch("Submitted delivery differs from the reserved order")


def check_invoice(delivery, invoice):
    """Each stock line must come from its own delivery or quarantine return."""
    expected = sorted((x.name, x.item_code, x.qty) for x in delivery.items)
    goods = [x for x in invoice.items if x.item_code not in SERVICES]
    actual = sorted((x.dn_detail or "", x.item_code, x.qty) for x in goods)
    if (not expected or expected != actual or invoice.company != delivery.company
            or invoice.docstatus != 1 or delivery.docstatus != 1
            or bool(invoice.is_return) != bool(delivery.is_return)
            or invoice.currency != "EUR" or invoice.update_stock
            or any(x.delivery_note != delivery.name or cents(x.rate) != 2000
                   or cents(x.net_amount) != 2000 * x.qty or cents(x.amount) != 2000 * x.qty for x in goods)):
        raise DeliveryMismatch("Native invoice stock rows must match the submitted delivery")


def split_delivery(subtotal, charge):
    """Independent check of the order server's single-seller allocation."""
    if type(subtotal) is not int or subtotal <= 0:
        raise DeliveryMismatch("Positive item subtotal required")
    if charge is None:
        # A combined order can legitimately have no fee allocated to either portion.
        return {}
    if (
        not isinstance(charge, dict)
        or set(charge) not in (
            {"currency", "shippingCents", "totalCents"},
            {"currency", "shippingCents", "totalCents", "shippingBasis"},
        )
        or charge["currency"] != "EUR"
        or type(charge["shippingCents"]) is not int
        or type(charge["totalCents"]) is not int
    ):
        raise DeliveryMismatch("Explicit EUR delivery binding required")
    shipping = charge["shippingCents"]
    if charge["totalCents"] != subtotal + shipping:
        raise DeliveryMismatch("Mismatch with the charged total")
    if "shippingBasis" in charge:
        terms = charge["shippingBasis"]
        if not isinstance(terms, dict) or set(terms) != {"rate", "method"}:
            raise DeliveryMismatch("A single delivery rate is required")
        rate = terms["rate"]
        if (not isinstance(rate, dict) or set(rate) != {"id", "revision"}
                or type(rate["revision"]) is not int or not 1 <= rate["revision"] <= 2**53 - 1
                or type(rate["id"]) is not str or rate["id"] not in PROFILES
                or terms["method"] not in ("standaard", "express")):
            raise DeliveryMismatch("Invalid profile or method")
        basic, threshold, upgrade = PROFILES[rate["id"]]
        if threshold is not None and subtotal >= threshold:
            basic = 0
        expected = basic if terms["method"] == "standaard" else upgrade
        if expected is None or shipping != expected:
            raise DeliveryMismatch("Mismatch with the approved profile")
    else:
        basic = 495 if subtotal < 5000 else 0
        if shipping <= 0 or shipping not in (basic, 795):
            raise DeliveryMismatch("Mismatch with the synthetic delivery tariff")
    return {sku: cost for sku, cost in ((STANDARD, basic), (UPGRADE, shipping - basic)) if cost}


def service_rows(doc):
    values = {}
    for item in doc.items:
        if item.item_code not in SERVICES:
            continue
        if (
            item.item_code in values
            or item.qty != (-1 if doc.is_return else 1)
            or item.delivery_note
            or cents(item.amount) != cents(item.net_amount)
        ):
            raise DeliveryMismatch("Unexpected service item on native document")
        values[item.item_code] = abs(cents(item.amount))
    return values


def append_delivery(doc, lines, charge):
    subtotal = sum(x["unitPriceCents"] * x["quantity"] for x in lines)
    if service_rows(doc) or doc.currency != "EUR" or cents(doc.grand_total) != subtotal:
        raise DeliveryMismatch("Native merchandise differs from the frozen order")
    services = split_delivery(subtotal, charge)
    for code, amount in services.items():
        doc.append("items", {
            "item_code": code, "qty": 1, "uom": "Nos", "stock_uom": "Nos",
            "conversion_factor": 1, "price_list_rate": amount / 100, "rate": amount / 100,
        })
    if services:
        doc.set_missing_values()
        doc.calculate_taxes_and_totals()
    return subtotal, services


def credit_rows(doc, invoice, returned, original_basis=None):
    """Select the returned SKU. Only a full return carries standard delivery."""
    returned_items = returned.items
    if len(returned_items) != 1 or returned_items[0].qty >= 0:
        raise DeliveryMismatch("One native return SKU required")
    row = returned_items[0]
    sku = row.item_code
    goods = [x for x in invoice.items if x.item_code not in SERVICES]
    matches = [x for x in goods if x.item_code == sku]
    if len(matches) != 1 or -row.qty > matches[0].qty or cents(matches[0].rate) != 2000:
        raise DeliveryMismatch("Credit quantity or price does not match the invoice")
    selected = [x for x in doc.items if x.item_code == sku]
    if len(selected) != 1:
        raise DeliveryMismatch("Credit must identify exactly one merchandise line")
    selected[0].qty = row.qty
    selected[0].delivery_note = returned.name
    selected[0].dn_detail = row.name
    services = service_rows(invoice)
    if original_basis is not None:
        subtotal = sum(cents(item.amount) for item in goods)
        expected_services = split_delivery(subtotal, {
            "shippingBasis": original_basis,
            "currency": invoice.currency,
            "shippingCents": sum(services.values()),
            "totalCents": cents(invoice.grand_total),
        })
        if services != expected_services:
            raise DeliveryMismatch("Original delivery services differ from the frozen tariff")
    expected = {}
    if len(goods) == 1 and -row.qty == matches[0].qty and STANDARD in services:
        basic = [x for x in doc.items if x.item_code == STANDARD]
        if len(basic) != 1 or (original_basis is None and services[STANDARD] != 495):
            raise DeliveryMismatch("Original standard delivery missing")
        selected.append(basic[0])
        expected[STANDARD] = services[STANDARD]
    doc.set("items", selected)
    doc.update_stock = 0
    return cents(-row.qty * matches[0].rate), expected


def document_amounts(doc, merchandise, expected_services):
    """Confirm totals and links from the posted native document in the same transaction."""
    doc.reload()
    delivery = sum(expected_services.values())
    gross = merchandise + delivery
    if (
        doc.docstatus != 1 or doc.update_stock or doc.currency != "EUR"
        or cents(doc.grand_total) != (-gross if doc.is_return else gross)
        or service_rows(doc) != expected_services
    ):
        raise DeliveryMismatch("Native invoice or credit does not match the order")
    return {
        "reference": doc.name, "currency": doc.currency, "gross_minor": gross,
        "itemsCents": merchandise, "shippingCents": delivery, "totalCents": gross,
    }
