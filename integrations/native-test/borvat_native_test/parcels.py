"""Reconstruct a proportional shipment and its credits from posted ERP documents.

Only the local fixture with integer EUR20 stock units is supported. No calculated
stock or returned quantity is persisted by the marketplace bridge.
"""
from math import gcd
from html import escape

from . import delivery as charge


def require(value, message):
    if not value:
        raise charge.DeliveryMismatch(message)


def plan(lines, count):
    amounts = [line["quantity"] for line in lines]
    require(lines and len({x["skuId"] for x in lines}) == len(lines)
            and all(type(n) is int and 1 <= n <= 10 for n in amounts)
            and all(x["packQuantity"] == 1 for x in lines), "Whole distinct native stock units required")
    total = gcd(*amounts)
    require(type(count) is int and 2 <= count <= total, "Incompatible proportional shipment count")
    each, extra = divmod(total, count)
    return [
        {"parcel": i, "parcels": count, "bundles": size, "packs": [n // total * size for n in amounts]}
        for i in range(1, count + 1) for size in [each + int(i <= extra)]
    ]


def check_batch(value, expected):
    require(isinstance(value, dict) and value == expected
            and all(type(value[k]) is int for k in ("parcel", "parcels", "bundles"))
            and all(type(n) is int for n in value["packs"]), "Unexpected shipment allocation")


def quantities(lines, batch):
    return {x["skuId"]: n for x, n in zip(lines, batch["packs"], strict=True)}


def check_shipment(order, note, pick, amounts, submitted):
    expected = sorted((x.name, x.item_code, x.warehouse, amounts[x.item_code]) for x in order.items)
    actual = sorted((x.so_detail or "", x.item_code, x.warehouse, x.stock_qty) for x in note.items)
    require(note.company == order.company and note.docstatus == int(submitted) and not note.is_return
            and expected == actual and expected and len({x.name for x in note.items}) == len(expected)
            and all(x.against_pick_list == pick and x.against_sales_order == order.name
                    and x.qty == x.stock_qty and charge.cents(x.rate) == 2000 for x in note.items),
            "Physical rows differ from submitted pick")


def goods(document):
    return [x for x in document.items if x.item_code not in charge.SERVICES]


def label_rows(doc, notes):
    """Put the actual delivery number on each line of a grouped invoice.

    ERP calls two same-SKU rows with the same order, description and warehouse
    duplicates. A buyer and bookkeeper need the physical origin of each line.
    A repeated row for the *same* note is always invalid.
    """
    source = {(note.name, row.name): row for note in notes for row in note.items}
    require(source and len(source) == sum(len(d.items) for d in notes), "Repeated delivery detail")
    seen = set()
    for row in goods(doc):
        identity = (row.delivery_note, row.dn_detail)
        require(identity in source and source[identity].item_code == row.item_code
                and identity not in seen, "Unexpected or duplicate delivery mapping")
        seen.add(identity)
        label = escape(row.delivery_note)
        row.description = (row.description or escape(row.item_code)) + f"<p>Delivery Note · {label}</p>"
    require(seen == source.keys(), "Incomplete grouped invoice")


def check_invoice(notes, invoice, original=None):
    """Two identical item codes must still refer to two distinct delivery rows."""
    expected = sorted((d.name, x.name, x.item_code, x.qty) for d in notes for x in d.items)
    rows = goods(invoice)
    actual = sorted((x.delivery_note or "", x.dn_detail or "", x.item_code, x.qty) for x in rows)
    require(notes and expected == actual and expected and len({x[1] for x in expected}) == len(expected)
            and len({d.name for d in notes}) == len(notes)
            and all(d.company == invoice.company and d.docstatus == 1
                    and bool(d.is_return) == bool(invoice.is_return) for d in notes)
            and invoice.docstatus == 1 and invoice.currency == "EUR" and not invoice.update_stock
            and bool(invoice.is_return) == bool(original)
            and all(charge.cents(x.rate) == 2000 and charge.cents(x.net_amount) == 2000 * x.qty
                    and charge.cents(x.amount) == 2000 * x.qty for x in rows),
            "A delivery or its invoiced goods are missing or counted twice")
    if original:
        pairs = {x.dn_detail: x.name for x in goods(original)}
        links = {x.name: pairs.get(x.dn_detail) for d in notes for x in d.items}
        require(original.name == invoice.return_against and original.company == invoice.company
                and len(pairs) == len(goods(original)) and all(links.values())
                and all(x.sales_invoice_item == links[x.dn_detail] for x in rows),
                "Credit row lost its original invoice link")


def availability(notes, received, quarantine):
    """Indexed by original delivery *row*, never just price, return round or SKU."""
    sent = {d.name: d for d in notes}
    rows = {x.name: x for d in notes for x in d.items}
    remaining = {name: x.qty for name, x in rows.items()}
    require(notes and len(sent) == len(notes) and len(rows) == sum(len(d.items) for d in notes)
            and len({d.name for d in received}) == len(received), "Repeated delivery row or physical return")
    for d in received:
        note = sent.get(d.return_against)
        require(note, "Return for another delivery")
        charge.check_quarantine(d, note, quarantine)
        x = d.items[0]
        require(any(item.name == x.dn_detail and item.item_code == x.item_code and item.so_detail == x.so_detail
                    for item in note.items), "Wrong original delivery row")
        remaining[x.dn_detail] += x.qty
        require(remaining[x.dn_detail] >= 0, "Return exceeds one of the dispatched quantities")
    return remaining


def allocate(deliveries, remaining, sku, quantity):
    """Oldest dispatch first. One order request can span several deliveries."""
    require(type(quantity) is int and quantity > 0, "Positive return required")
    choices = []
    for d in deliveries:
        for x in d.items:
            if x.item_code != sku:
                continue
            n = min(quantity, remaining[x.name])
            if n:
                choices.append((d, x.name, int(n)))
                quantity -= n
    require(not quantity and choices, "Requested pieces exceed earlier dispatches")
    return choices


def check_notice(current, proof):
    names = [d.name for d in current]
    require(current and names == proof.get("return_notes") and proof.get("return_note") == names[0]
            and proof.get("reference") == names[0] and proof.get("disposition") == "quarantine"
            and all(len(d.items) == 1 and d.items[0].item_code == proof.get("lineId") for d in current)
            and sum(-d.items[0].qty for d in current) == proof.get("quantity"),
            "Unmatched return across deliveries")


def matched_groups(credits, received, invoice, payments):
    charge.check_paid(invoice, payments.get(invoice.name, ()))
    pool = {d.name: d for d in received}
    require(len(pool) == len(received) and len({c.name for c in credits}) == len(credits),
            "Repeated return or credit")
    for credit in credits:
        group = []
        for row in goods(credit):
            note = pool.pop(row.delivery_note, None)
            require(note, "Credit does not refer to a unique quarantine receipt")
            group.append(note)
        check_invoice(group, credit, invoice)
        require(not charge.service_rows(credit) and charge.cents(credit.grand_total) == sum(
            2000 * d.items[0].qty for d in group), "Earlier credit included a delivery fee")
        charge.check_paid(credit, payments.get(credit.name, ()))
    return [d for d in received if d.name in pool]


def check_round(payload, credits):
    number = payload.get("returnRound", 1)
    require(type(number) is int and number == len(credits) + 1
            and (payload.get("previousCreditReference") == credits[-1].name if credits
                 else "previousCreditReference" not in payload), "Changed return history")
    if not credits:
        return {"rule": charge.CREDIT_RULE}
    return {"rule": charge.RETURN_SERIES, "round": number, "previousCreditReference": credits[-1].name}


def credit_rows(doc, invoice, current, complete):
    original = {x.dn_detail: x.name for x in goods(invoice)}
    mapped = {x.sales_invoice_item: x for x in goods(doc)}
    require(len(mapped) == len(goods(doc)) and len(original) == len(goods(invoice)), "Duplicate mapped line")
    selected = []
    amount = 0
    for note in current:
        physical = note.items[0]
        source = original.get(physical.dn_detail)
        row = mapped.pop(source, None)
        require(source and row and row.item_code == physical.item_code and row.qty <= physical.qty < 0,
                "Missing or insufficient creditable quantity")
        row.qty = physical.qty
        row.delivery_note = note.name
        row.dn_detail = physical.name
        amount -= int(row.qty) * 2000
        selected.append(row)
    expected = {}
    services = charge.service_rows(invoice)
    if complete and charge.STANDARD in services:
        standard = [x for x in doc.items if x.item_code == charge.STANDARD]
        require(len(standard) == 1, "Original delivery charge is missing")
        expected[charge.STANDARD] = services[charge.STANDARD]
        selected.extend(standard)
    doc.set("items", selected)
    doc.update_stock = 0
    return amount, expected
