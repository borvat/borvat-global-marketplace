"""Independent checks of ERP document row identity without importing Frappe."""
import sys
import unittest
from copy import deepcopy
from pathlib import Path
from types import SimpleNamespace as Record

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "integrations/native-test"))
from borvat_native_test import delivery as charges, parcels


def line(name, sku, qty, **values):
    return Record(name=name, item_code=sku, qty=qty, stock_qty=qty, rate=20,
                  net_amount=20 * qty, amount=20 * qty, **values)


def doc(name, rows, against=None):
    return Record(name=name, company="TEST-B", docstatus=1, is_return=bool(against), items=rows,
                  return_against=against, currency="EUR", update_stock=0, outstanding_amount=0,
                  grand_total=sum(x.amount for x in rows))


class ParcelRules(unittest.TestCase):
    def setUp(self):
        self.order = doc("SO", [line("a", "A", 4, warehouse="wh"), line("b", "B", 2, warehouse="wh")])
        self.sent = []
        self.held = []
        billed, credit = [], []
        for i in range(2):
            rows = [line(sku + str(i), sku, n, so_detail=sku.lower(), against_sales_order="SO",
                         warehouse="wh", against_pick_list="PL" + str(i)) for sku, n in (("A", 2), ("B", 1))]
            sent = doc("DN" + str(i), rows)
            self.sent.append(sent)
            for item in rows:
                billed.append(line("b" + item.name, item.item_code, item.qty,
                                   delivery_note=sent.name, dn_detail=item.name))
            x = line("x" + str(i), "A", i - 2, so_detail="a", warehouse="held", dn_detail=rows[0].name)
            returned = doc("R" + str(i), [x], sent.name)
            self.held.append(returned)
            credit.append(line("z" + str(i), "A", x.qty, delivery_note=returned.name,
                               dn_detail=x.name, sales_invoice_item="b" + rows[0].name))
        self.bill = doc("SI", billed)
        self.credit = doc("CR", credit, "SI")

    def test_plan_integers_and_boundaries(self):
        lines = [{"skuId": sku, "quantity": q, "packQuantity": 1} for sku, q in (("A", 10), ("B", 5))]
        plan = parcels.plan(lines, 3)
        self.assertEqual([x["packs"] for x in plan], [[4, 2], [4, 2], [2, 1]])
        for invalid in (True, 1, 0, 3.0, 6, "3"):
            with self.assertRaises(charges.DeliveryMismatch):
                parcels.plan(lines, invalid)
        for fields in ({"packs": [2, 4]}, {"bundles": 2.0}, {"parcel": True}, {"packs": [4, 2.0]}):
            with self.assertRaises(charges.DeliveryMismatch):
                parcels.check_batch({**plan[0], **fields}, plan[0])
        with self.assertRaises(charges.DeliveryMismatch):
            parcels.plan(lines * 2, 2)

    def test_pick_and_sales_order_links(self):
        check = lambda row: parcels.check_shipment(self.order, row, "PL0", {"A": 2, "B": 1}, True)
        check(self.sent[0])
        for field, value in (("against_pick_list", "PL1"), ("against_sales_order", "SO2"),
                             ("so_detail", "b"), ("qty", 1), ("stock_qty", 3), ("warehouse", "elsewhere")):
            note = deepcopy(self.sent[0])
            setattr(note.items[0], field, value)
            with self.assertRaises(charges.DeliveryMismatch):
                check(note)

    def test_line_descriptions_identify_each_delivery_but_repeated_links_are_rejected(self):
        for x in self.bill.items:
            x.description = "Identical description"
        parcels.label_rows(self.bill, self.sent)
        self.assertIn("DN0", self.bill.items[0].description)
        self.assertIn("DN1", self.bill.items[2].description)
        self.assertNotEqual(self.bill.items[0].description, self.bill.items[2].description)
        for items in (self.bill.items[:-1], self.bill.items + self.bill.items[:1]):
            with self.assertRaises(charges.DeliveryMismatch):
                parcels.label_rows(doc("X", deepcopy(items)), self.sent)

    def test_invoice_resolves_distinct_deliveries_even_when_the_same_sku_repeats(self):
        parcels.check_invoice(self.sent, self.bill)
        for field, value in (("delivery_note", "DN1"), ("dn_detail", "A1"), ("rate", 19.99),
                             ("amount", 20), ("net_amount", 20), ("item_code", "B")):
            invoice = deepcopy(self.bill)
            setattr(invoice.items[0], field, value)
            with self.assertRaises(charges.DeliveryMismatch):
                parcels.check_invoice(self.sent, invoice)
        with self.assertRaises(charges.DeliveryMismatch):
            parcels.check_invoice(self.sent[:1] * 2, self.bill)

    def test_cumulative_stock_is_bounded_by_the_original_delivery_row(self):
        remaining = parcels.availability(self.sent, [], "held")
        self.assertEqual([(d.name, n) for d, _, n in parcels.allocate(self.sent, remaining, "A", 3)],
                         [("DN0", 2), ("DN1", 1)])
        current = parcels.availability(self.sent, self.held, "held")
        self.assertEqual(current, {"A0": 0, "A1": 1, "B0": 1, "B1": 1})
        self.assertEqual(parcels.allocate(self.sent, current, "A", 1), [(self.sent[1], "A1", 1)])
        for n in (2, -1, True, 1.0):
            with self.assertRaises(charges.DeliveryMismatch):
                parcels.allocate(self.sent, current, "A", n)
        for field, value in (("dn_detail", "A1"), ("so_detail", "b"), ("warehouse", "wh")):
            wrong = deepcopy(self.held)
            setattr(wrong[0].items[0], field, value)
            with self.assertRaises(charges.DeliveryMismatch):
                parcels.availability(self.sent, wrong, "held")
        extra = deepcopy(self.held[0])
        extra.name = "R-extra"
        with self.assertRaises(charges.DeliveryMismatch):
            parcels.availability(self.sent, self.held + [extra], "held")

    def test_one_credit_requires_both_quarantine_receipts_and_both_original_invoice_rows(self):
        parcels.check_invoice(self.held, self.credit, self.bill)
        payments = {"SI": [Record(payment_type="Receive", paid_amount=120, allocated_amount=120,
                                   reference_name="SI")],
                    "CR": [Record(payment_type="Pay", paid_amount=60, allocated_amount=-60,
                                   reference_name="CR")]}
        self.assertEqual(parcels.matched_groups([self.credit], self.held, self.bill, payments), [])
        for field, value in (("sales_invoice_item", "bA1"), ("dn_detail", "x1"), ("delivery_note", "R1")):
            credit = deepcopy(self.credit)
            setattr(credit.items[0], field, value)
            with self.assertRaises(charges.DeliveryMismatch):
                parcels.matched_groups([credit], self.held, self.bill, payments)
        payments["CR"][0].paid_amount = 59.99
        with self.assertRaises(charges.DeliveryMismatch):
            parcels.matched_groups([self.credit], self.held, self.bill, payments)
        with self.assertRaises(charges.DeliveryMismatch):
            parcels.check_round({"returnRound": 2, "previousCreditReference": "different"}, [self.credit])

    def test_service_fee_only_selected_when_all_quantities_have_arrived(self):
        standard = line("shipping", charges.STANDARD, 1, delivery_note=None)
        express = line("extra", charges.UPGRADE, 1, delivery_note=None)
        self.bill.items.extend([standard, express])
        for complete in (False, True):
            target = deepcopy(self.credit)
            for x in target.items:
                x.qty = -2
            target.items.extend([standard, express])
            target.set = lambda key, value: setattr(target, key, value)
            amount, fees = parcels.credit_rows(target, self.bill, self.held, complete)
            self.assertEqual(amount, 6000)
            self.assertEqual(fees, {charges.STANDARD: 2000} if complete else {})
            self.assertEqual([x.item_code for x in target.items],
                             ["A", "A", charges.STANDARD] if complete else ["A", "A"])
