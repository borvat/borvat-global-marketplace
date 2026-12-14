"""Check native round reconstruction independently from the channel or provider."""
import importlib.util
import unittest
from copy import deepcopy
from pathlib import Path
from types import SimpleNamespace as Record

module = Path(__file__).resolve().parents[2] / "integrations/native-test/borvat_native_test/delivery.py"
spec = importlib.util.spec_from_file_location("borvat_test_delivery", module)
rules = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rules)


class NativeReturnSeries(unittest.TestCase):
    def setUp(self):
        items = [Record(item_code=code, qty=qty, rate=20, amount=qty * 20, so_detail=code)
                 for code, qty in (("TEST-C1", 1), ("TEST-C2", 2))]
        common = dict(company="TEST-B", currency="EUR", docstatus=1, outstanding_amount=0, update_stock=0)
        self.delivery = Record(name="DN", is_return=0, items=items, **common)
        self.invoice = Record(name="INV", grand_total=69.95, is_return=0, items=items + [
            Record(item_code=code, qty=1, rate=cost, amount=cost, net_amount=cost, delivery_note=None)
            for code, cost in ((rules.STANDARD, 6.45), (rules.UPGRADE, 3.50))
        ], **common)
        self.paid = {"INV": [Record(reference_name="INV", payment_type="Receive",
                                    paid_amount=69.95, allocated_amount=69.95)]}
        self.received = []
        self.credits = []
        for i, sku in enumerate(("TEST-C2", "TEST-C1", "TEST-C2"), 1):
            row = Record(name=f"L-{i}", item_code=sku, qty=-1, stock_qty=-1, warehouse="Q", so_detail=sku)
            note = Record(name=f"RT-{i}", items=[row], is_return=1, return_against="DN", **common)
            self.received.append(note)
            line = Record(item_code=sku, qty=-1, rate=20, net_amount=-20, amount=-20,
                          delivery_note=note.name, dn_detail=row.name)
            credit = Record(name=f"CR-{i}", items=[line], is_return=1, return_against="INV",
                            grand_total=-20, **common)
            self.credits.append(credit)
            self.paid[credit.name] = [Record(reference_name=credit.name, payment_type="Pay",
                                             paid_amount=20, allocated_amount=-20)]

    def history(self, terms, count=2, credits=None, received=None, paid=None):
        return rules.check_history(
            terms, self.delivery, self.invoice, "Q",
            self.received[:count] if received is None else received,
            self.credits[:count] if credits is None else credits,
            self.paid if paid is None else paid,
        )

    def test_predecessor_cannot_be_chosen_by_caller(self):
        self.assertEqual(self.history({}, 0), {"rule": rules.CREDIT_RULE})
        terms = {"returnRound": 3, "previousCreditReference": "CR-2"}
        self.assertEqual(self.history(terms),
                         {"rule": rules.RETURN_SERIES, "round": 3, "previousCreditReference": "CR-2"})
        for bad in [{}, dict(terms, returnRound=True), dict(terms, returnRound=2),
                    dict(terms, previousCreditReference="CR-1"), dict(terms, previousCreditReference=None)]:
            with self.subTest(bad=bad), self.assertRaises(rules.DeliveryMismatch):
                self.history(bad)
        for notes in [[], self.received[1:], self.received[:1] * 2, self.received[1::-1]]:
            with self.assertRaises(rules.DeliveryMismatch):
                self.history(terms, received=notes)
        for credits in [[], self.credits[1:], self.credits[:1] * 2, self.credits[1::-1]]:
            with self.assertRaises(rules.DeliveryMismatch):
                self.history(terms, credits=credits)

    def test_missing_payment_and_write_off_do_not_start_a_new_return(self):
        terms = {"returnRound": 3, "previousCreditReference": "CR-2"}
        for doc in ["INV", "CR-1", "CR-2"]:
            for key, value in [("allocated_amount", -19.99), ("paid_amount", 21),
                               ("reference_name", "CR-X"), ("payment_type", "Transfer")]:
                paid = deepcopy(self.paid)
                setattr(paid[doc][0], key, value)
                with self.subTest(doc=doc, key=key), self.assertRaises(rules.DeliveryMismatch):
                    self.history(terms, paid=paid)
            for repeat in (0, 2):
                with self.assertRaises(rules.DeliveryMismatch):
                    self.history(terms, paid={**self.paid, doc: self.paid[doc] * repeat})
        self.credits[0].outstanding_amount = -0.01
        with self.assertRaises(rules.DeliveryMismatch):
            self.history(terms)

    def test_mismatch_in_stock_or_quarantine_blocks_credit(self):
        terms = {"returnRound": 3, "previousCreditReference": "CR-2"}
        for field, value in [("warehouse", "WH"), ("stock_qty", -2), ("qty", 1),
                             ("so_detail", "TEST-C1"), ("item_code", "TEST-C1")]:
            notes = deepcopy(self.received[:2])
            setattr(notes[0].items[0], field, value)
            with self.subTest(field=field), self.assertRaises(rules.DeliveryMismatch):
                self.history(terms, received=notes)
        for field, value in [("outstanding_amount", -1), ("grand_total", -19.99),
                             ("return_against", "INV-2"), ("company", "TEST-A")]:
            credits = deepcopy(self.credits[:2])
            setattr(credits[0], field, value)
            with self.subTest(field=field), self.assertRaises(rules.DeliveryMismatch):
                self.history(terms, credits=credits)
        self.credits[0].items.append(Record(item_code=rules.STANDARD, qty=-1, amount=-6.45,
                                            net_amount=-6.45, delivery_note=None))
        with self.assertRaises(rules.DeliveryMismatch):
            self.history(terms)

    def test_aggregate_is_capped_for_each_individual_product(self):
        self.assertFalse(rules.received_totals(self.invoice, self.received[:1], "TEST-C2", 1))
        self.assertTrue(rules.received_totals(self.invoice, self.received[:2], "TEST-C2", 1))
        for sku, qty in [("TEST-C2", 2), ("TEST-C1", 1), ("TEST-C3", 1),
                         ("TEST-C2", 0), ("TEST-C2", 0.1)]:
            with self.subTest(sku=sku, qty=qty), self.assertRaises(rules.DeliveryMismatch):
                rules.received_totals(self.invoice, self.received[:2], sku, qty)

    def test_only_final_physical_piece_returns_original_standard_cost(self):
        basis = {"rate": {"id": "regional", "revision": 2}, "method": "express"}
        for i, received in enumerate(self.received):
            doc = deepcopy(self.invoice)
            doc.set = lambda key, value: setattr(doc, key, value)
            self.assertEqual(rules.credit_rows(doc, self.invoice, received, basis, self.received[:i]),
                             (2000, {rules.STANDARD: 645} if i == 2 else {}))
            self.assertEqual(doc.items[0].delivery_note, received.name)
            self.assertNotIn(rules.UPGRADE, {row.item_code for row in doc.items})
            with self.assertRaises(rules.DeliveryMismatch):
                rules.credit_rows(doc, self.invoice, received, basis, self.received[:i + 1])
