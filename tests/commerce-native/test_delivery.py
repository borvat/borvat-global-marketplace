"""No Frappe dependency here. The native harness separately posts and reads real test documents."""
import importlib.util
import unittest
from pathlib import Path
from types import SimpleNamespace

module = Path(__file__).resolve().parents[2] / "integrations/native-test/borvat_native_test/delivery.py"
spec = importlib.util.spec_from_file_location("borvat_test_delivery", module)
rules = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rules)


def charge(amount, subtotal=2000):
    return {"currency": "EUR", "shippingCents": amount, "totalCents": subtotal + amount}


def line(sku, quantity, amount):
    return SimpleNamespace(
        item_code=sku, qty=quantity, rate=amount / quantity, amount=amount,
        net_amount=amount, delivery_note=None, name="item-" + sku,
    )


class Delivery(unittest.TestCase):
    def test_exact_fee_split_at_boundary(self):
        for base, amount, wanted in [
            (4999, 495, {rules.STANDARD: 495}),
            (4000, 795, {rules.STANDARD: 495, rules.UPGRADE: 300}),
            (5000, 795, {rules.UPGRADE: 795}),
        ]:
            self.assertEqual(rules.split_delivery(base, charge(amount, base)), wanted)
        self.assertEqual(rules.split_delivery(4000, None), {})

    def test_bad_fee_rejected(self):
        for value in [
            charge(0), charge(494), charge(994), charge(495.0), charge(495, 1999),
            dict(charge(495), currency="USD"), dict(charge(495), reference="x"),
            dict(charge(495), totalCents=True), {},
        ]:
            with self.assertRaises(rules.DeliveryMismatch):
                rules.split_delivery(2000, value)
        with self.assertRaises(rules.DeliveryMismatch):
            rules.split_delivery(5000, charge(495, 5000))
        with self.assertRaises(rules.DeliveryMismatch):
            rules.cents("1.001")

    def test_reject_duplicate_and_stock_service_lines(self):
        item = line(rules.STANDARD, 1, 4.95)
        with self.assertRaises(rules.DeliveryMismatch):
            rules.service_rows(SimpleNamespace(is_return=0, items=[item, item]))
        item.delivery_note = "delivery"
        with self.assertRaises(rules.DeliveryMismatch):
            rules.service_rows(SimpleNamespace(is_return=0, items=[item]))

    def test_credit_selects_only_returned_goods_and_full_standard_delivery(self):
        for amount, full in [(1, False), (2, True)]:
            delivery = SimpleNamespace(name="return", items=[line("C1", -amount, -amount * 20)])
            goods = line("C1", 2, 40)
            service = line(rules.STANDARD, 1, 4.95)
            extra = line(rules.UPGRADE, 1, 3)
            invoice = SimpleNamespace(is_return=0, items=[goods, service, extra])
            doc = SimpleNamespace(items=[
                line("C1", -2, -40), line(rules.STANDARD, -1, -4.95), line(rules.UPGRADE, -1, -3),
            ], update_stock=1)
            doc.set = lambda key, value: setattr(doc, key, value)
            cents, fees = rules.credit_rows(doc, invoice, delivery)
            self.assertEqual(doc.update_stock, 0)
            self.assertEqual(cents, amount * 2000)
            self.assertEqual(fees, {rules.STANDARD: 495} if full else {})
            self.assertEqual(len(doc.items), 2 if full else 1)
            self.assertEqual(doc.items[0].delivery_note, "return")
            self.assertEqual(doc.items[0].qty, -amount)

    def test_reject_document_if_native_total_changed(self):
        doc = SimpleNamespace(
            docstatus=1, update_stock=0, currency="EUR", is_return=0, grand_total=24.95,
            items=[line("C1", 1, 20), line(rules.STANDARD, 1, 4.95)], name="invoice",
            reload=lambda: None,
        )
        self.assertEqual(rules.document_amounts(doc, 2000, {rules.STANDARD: 495})["totalCents"], 2495)
        for prop, value in [("docstatus", 0), ("update_stock", 1), ("currency", "USD"),
                            ("grand_total", 24.94), ("is_return", 1)]:
            before = getattr(doc, prop)
            setattr(doc, prop, value)
            with self.assertRaises(rules.DeliveryMismatch):
                rules.document_amounts(doc, 2000, {rules.STANDARD: 495})
            setattr(doc, prop, before)


if __name__ == "__main__":
    unittest.main()
