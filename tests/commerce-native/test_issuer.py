"""Pure fixture checks. The disposable WMS runner separately posts documents."""
from copy import deepcopy
import importlib.util
from pathlib import Path
import unittest

module = Path(__file__).resolve().parents[2] / "integrations/native-test/borvat_native_test/issuer.py"
spec = importlib.util.spec_from_file_location("borvat_issuer", module)
issuer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(issuer)


def command(suffix="a"):
    seller = "merchant-" + suffix
    order = "BVT-TEST-9c58f28b-17da-498a-9b48-f672a4904efa"
    company = "TEST-" + suffix.upper()
    source = dict(company=company, seller=seller, order=order, version=1 if suffix == "a" else 0,
                  route="delegated" if suffix == "a" else "seller")
    return dict(company=company, operation="invoice",
                request_id=issuer.invoice_request(company, order, seller),
                payload=dict(sellerId=seller, orderId=order, invoiceSource=source, references={}))


class TestIssuer(unittest.TestCase):
    def test_only_the_two_bound_orders_can_use_the_assigned_native_paths(self):
        for suffix in ("a", "b"):
            event = command(suffix)
            self.assertEqual(issuer.assignment(event, None), event["payload"]["invoiceSource"])
            for key, value in (("order", "x"), ("company", "x"), ("route", "x"),
                               ("seller", "x"), ("version", suffix == "a"), ("extra", True)):
                invalid = deepcopy(event)
                invalid["payload"]["invoiceSource"][key] = value
                with self.assertRaises(issuer.IssuerMismatch):
                    issuer.assignment(invalid, None)
            del event["payload"]["invoiceSource"]
            with self.assertRaises(issuer.IssuerMismatch):
                issuer.assignment(event, None)

    def test_an_alternate_invoice_identity_and_unbound_seller_cannot_select_a_source(self):
        event = command()
        event["request_id"] = "0"*64
        with self.assertRaises(issuer.IssuerMismatch):
            issuer.assignment(event, None)
        event["payload"]["sellerId"] = "seller-a"
        with self.assertRaises(issuer.IssuerMismatch):
            issuer.assignment(event, None)
        del event["payload"]["invoiceSource"]
        self.assertIsNone(issuer.assignment(event, None))

    def test_correction_reads_the_original_company_and_native_invoice_command(self):
        event = command()
        original = dict(invoice="TEST-001", reference="TEST-001", totalCents=2000,
                        testIssuer=issuer.assignment(event, None))
        key = issuer.digest(["TEST-A", "lab-manual", event["request_id"]])
        event.update(operation="credit", request_id="3"*64)
        event["payload"]["references"]["invoice"] = deepcopy(original)
        def read(company, lookup):
            self.assertEqual((company, lookup), ("TEST-A", key))
            return original
        self.assertEqual(issuer.assignment(event, read), original["testIssuer"])
        with self.assertRaises(issuer.IssuerMismatch):
            issuer.assignment(event, lambda company, lookup: None)
        for key_name in ("reference", "invoice", "testIssuer", "totalCents"):
            invalid = deepcopy(event)
            invalid["payload"]["references"]["invoice"][key_name] = "changed"
            with self.assertRaises(issuer.IssuerMismatch):
                issuer.assignment(invalid, read)
