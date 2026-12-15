"""Pin two synthetic merchant profiles to the separate ERPNext review sites.

The marketplace chooses one test issuer for each order. Only the original
submitted invoice command can substantiate that choice on a credit. All
document numbers come from ERPNext. No fiscal delegation is implied.
"""
import hashlib
import json
import re

PROFILES = {
    "merchant-a": ("TEST-A", "delegated", 1),
    "merchant-b": ("TEST-B", "seller", 0),
}


class IssuerMismatch(ValueError):
    """The test command cannot be bound to the receiver's approved source."""


def digest(parts):
    return hashlib.sha256(json.dumps(parts, separators=(",", ":")).encode()).hexdigest()


def invoice_request(company, order, seller):
    return digest([company, "borvat-test", "invoice", f"{order}:{seller}:invoice"])


def assignment(envelope, read_invoice):
    payload = envelope["payload"]
    seller = payload.get("sellerId")
    operation = envelope["operation"]
    company = envelope["company"]
    kind = isinstance(seller, str) and seller in PROFILES
    if not kind or operation not in {"invoice", "credit"}:
        if "invoiceSource" in payload:
            raise IssuerMismatch("Unexpected invoice route")
        return None

    allowed, route, version = PROFILES[seller]
    order = payload.get("orderId")
    source = payload.get("invoiceSource")
    if (company != allowed or not isinstance(order, str)
            or not re.fullmatch(r"BVT-TEST-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}", order)):
        raise IssuerMismatch("Unknown fixture assignment")
    expected = dict(company=company, seller=seller, order=order, version=version, route=route)
    if type(source) is not dict or type(source.get("version")) is not int or source != expected:
        raise IssuerMismatch("Wrong invoice route for this company")

    request_id = invoice_request(company, order, seller)
    if operation == "invoice":
        if request_id != envelope["request_id"]:
            raise IssuerMismatch("Invoice identity changed")
        return expected

    # Read the earlier native acknowledgement by stable command ID. The
    # channel's copy alone cannot authorize an adjustment to another invoice.
    recorded = read_invoice(company, digest([company, "lab-manual", request_id]))
    original = payload.get("references", {}).get("invoice")
    if (not recorded or not isinstance(original, dict) or recorded != original
            or recorded.get("testIssuer") != expected
            or not recorded.get("invoice") or recorded["invoice"] != recorded.get("reference")):
        raise IssuerMismatch("A credit requires its original native acknowledgement")
    return expected
