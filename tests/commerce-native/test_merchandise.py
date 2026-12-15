"""Check row identity independently of equal-price order totals."""
import importlib.util
import unittest
from copy import deepcopy
from pathlib import Path
from types import SimpleNamespace as Record

module = Path(__file__).resolve().parents[2] / "integrations/native-test/borvat_native_test/delivery.py"
spec = importlib.util.spec_from_file_location("borvat_test_delivery", module)
rules = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rules)


class NativeMerchandise(unittest.TestCase):
    def setUp(self):
        self.lines = [
            {"skuId": "TEST-C1", "quantity": 1, "unitPriceCents": 2000},
            {"skuId": "TEST-C2", "quantity": 2, "unitPriceCents": 2000},
        ]
        self.order = Record(name="SO-1", company="TEST-B", currency="EUR", docstatus=1, items=[])
        self.entries = []
        self.delivery = Record(name="DN-1", company="TEST-B", docstatus=1, is_return=0, items=[])
        self.invoice = Record(company="TEST-B", currency="EUR", docstatus=1, is_return=0, update_stock=0, items=[])
        for i, line in enumerate(self.lines):
            sku, qty = line["skuId"], line["quantity"]
            item = Record(name=f"SO-L{i}", item_code=sku, qty=qty, stock_qty=qty, rate=20, warehouse="WH")
            self.order.items.append(item)
            self.entries.append(Record(
                name=f"R-{i}", voucher_type="Sales Order", voucher_no="SO-1", voucher_detail_no=item.name,
                company="TEST-B", docstatus=1, item_code=sku, reserved_qty=qty, delivered_qty=0, warehouse="WH",
            ))
            sent = Record(name=f"DN-L{i}", so_detail=item.name, against_sales_order="SO-1",
                          warehouse="WH", item_code=sku, stock_qty=qty, qty=qty)
            self.delivery.items.append(sent)
            self.invoice.items.append(Record(
                dn_detail=sent.name, delivery_note="DN-1", item_code=sku, qty=qty, rate=20,
                amount=qty * 20, net_amount=qty * 20,
            ))

    def test_equal_totals_do_not_make_skus_interchangeable(self):
        rules.check_order(self.order, self.lines[::-1], "WH")
        for field, a, b in (("qty", 2, 1), ("stock_qty", 2, 1),
                            ("item_code", "TEST-C2", "TEST-C1"), ("rate", 10, 25)):
            copy = deepcopy(self.order)
            setattr(copy.items[0], field, a)
            setattr(copy.items[1], field, b)
            with self.subTest(field=field), self.assertRaises(rules.DeliveryMismatch):
                rules.check_order(copy, self.lines, "WH")
        with self.assertRaises(rules.DeliveryMismatch):
            rules.check_order(self.order, self.lines, "QUARANTINE")

    def test_reservations_cannot_trade_quantity_between_rows(self):
        rules.check_reservations(self.order, self.entries[::-1])
        for bad in ([], self.entries[:1], self.entries + [self.entries[1]]):
            with self.assertRaises(rules.DeliveryMismatch):
                rules.check_reservations(self.order, bad)
        for key, value in (("docstatus", 2), ("voucher_no", "SO-2"), ("company", "TEST-A"),
                           ("voucher_detail_no", "SO-L0"), ("name", "R-0"), ("delivered_qty", 1),
                           ("item_code", "TEST-C1"), ("warehouse", "WH2")):
            copy = deepcopy(self.entries)
            setattr(copy[1], key, value)
            with self.subTest(field=key), self.assertRaises(rules.DeliveryMismatch):
                rules.check_reservations(self.order, copy)
        self.entries[0].reserved_qty, self.entries[1].reserved_qty = 2, 1
        with self.assertRaises(rules.DeliveryMismatch):
            rules.check_reservations(self.order, self.entries)

    def test_delivery_matches_the_source_detail(self):
        rules.check_delivery(self.order, self.delivery)
        for key, value in (("so_detail", "SO-L0"), ("item_code", "TEST-C1"), ("against_sales_order", "SO-2"),
                           ("stock_qty", 1), ("qty", 1), ("warehouse", "QUARANTINE")):
            copy = deepcopy(self.delivery)
            setattr(copy.items[1], key, value)
            with self.subTest(field=key), self.assertRaises(rules.DeliveryMismatch):
                rules.check_delivery(self.order, copy)

    def test_charge_requires_its_own_submitted_delivery(self):
        self.invoice.items.append(Record(item_code=rules.STANDARD))
        rules.check_invoice(self.delivery, self.invoice)
        for key, value in (("dn_detail", "DN-L0"), ("item_code", "TEST-C1"), ("delivery_note", "DN-2"),
                           ("net_amount", 20), ("qty", 1), ("rate", 19.99), ("amount", 39.99)):
            copy = deepcopy(self.invoice)
            setattr(copy.items[1], key, value)
            with self.subTest(field=key), self.assertRaises(rules.DeliveryMismatch):
                rules.check_invoice(self.delivery, copy)

    def test_c2_credit_does_not_restore_c1_or_delivery_charges(self):
        self.invoice.items.extend([
            Record(item_code=sku, qty=1, delivery_note=None, amount=cost, net_amount=cost)
            for sku, cost in ((rules.STANDARD, 6.45), (rules.UPGRADE, 3.50))
        ])
        self.invoice.grand_total = 69.95
        basis = {"rate": {"id": "regional", "revision": 2}, "method": "express"}
        for qty in (1, 2):
            returned = Record(name="RT-1", is_return=1, docstatus=1, company="TEST-B",
                              items=[Record(name="RT-L1", item_code="TEST-C2", qty=-qty)])
            note = deepcopy(self.invoice)
            note.is_return = 1
            note.set = lambda key, value: setattr(note, key, value)
            self.assertEqual(rules.credit_rows(note, self.invoice, returned, basis), (2000 * qty, {}))
            self.assertEqual([x.item_code for x in note.items], ["TEST-C2"])
            item = note.items[0]
            self.assertEqual((item.dn_detail, item.delivery_note, item.qty), ("RT-L1", "RT-1", -qty))
            item.net_amount = item.amount = -20 * qty
            rules.check_invoice(returned, note)
            item.delivery_note = "DN-1"
            with self.assertRaises(rules.DeliveryMismatch):
                rules.check_invoice(returned, note)
