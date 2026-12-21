/** The two fresh ERPNext merchant sites only. Their single included-delivery
 * exercise has one SKU, one invoice and at most one physical return per sale.
 * Never choose this adapter based on an HTTP field or on a document prefix. */
import { CREDIT_RULE } from "../markets/test-credit.mjs";
import { fail } from "./commerce-errors.mjs";
import { canonical, hash } from "./store.mjs";

const bindings = new WeakSet();
function requireMatch(ok) {
  if (!ok) fail("INVOICE_ROUTE_REQUIRED", 409);
}
const name = (s) =>
  typeof s === "string" && /^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(s);
const positive = (n) => Number.isSafeInteger(n) && n > 0;
const same = (left, right) => canonical(left) === canonical(right);

function identify(action, id, payload, doc) {
  const {
    orderId: order,
    sellerId: seller,
    invoiceSource,
    lines,
    references: refs,
  } = payload;
  const credit = action === "credit";
  requireMatch(credit || action === "invoice");
  const source =
    seller === "merchant-a"
      ? { seller, company: "TEST-A", order, route: "delegated", version: 1 }
      : { seller, company: "TEST-B", order, route: "seller", version: 0 };
  requireMatch(
    ["merchant-a", "merchant-b"].includes(seller) &&
      /^BVT-TEST-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(order) &&
      same(invoiceSource, source) &&
      hash(
        canonical([
          source.company,
          "borvat-test",
          action,
          [order, seller, action].join(":"),
        ]),
      ) === id,
  );
  const line = lines[0],
    sale = refs.reserve.sales_order,
    delivery = refs.ship.delivery_note;
  requireMatch(
    lines.length === 1 &&
      line.sellerId === seller &&
      line.company === source.company &&
      line.skuId === "TEST-C1" &&
      line.packQuantity === 1 &&
      line.unitPriceCents === 2000 &&
      positive(line.quantity) &&
      line.quantity <= 10 &&
      name(sale) &&
      name(delivery) &&
      refs.ship.reference === delivery &&
      !refs.dispatch,
  );
  const original = refs.invoice,
    returned = refs.return;
  const quantity = credit ? returned.quantity : line.quantity;
  const note = credit ? returned.return_note : delivery;
  const reference = doc.reference;
  requireMatch(
    name(reference) &&
      name(note) &&
      positive(quantity) &&
      quantity <= line.quantity,
  );
  if (credit) {
    requireMatch(
      name(original.invoice) &&
        original.reference === original.invoice &&
        same(original.testIssuer, source) &&
        original.delivery_note === delivery &&
        reference !== original.invoice &&
        returned.reference === note &&
        note !== delivery &&
        returned.delivery_note === delivery &&
        returned.lineId === line.skuId &&
        returned.disposition === "quarantine" &&
        (payload.returnRound ?? 1) === 1,
    );
  } else {
    requireMatch(
      positive(doc.testIssuedAt) &&
        !original &&
        (payload.deliveryCharge?.shippingCents ?? 0) === 0,
    );
  }
  const amount = quantity * line.unitPriceCents;
  const basis = payload.deliveryCharge?.shippingBasis;
  requireMatch(
    same(doc, {
      reference,
      currency: "EUR",
      gross_minor: amount,
      itemsCents: amount,
      shippingCents: 0,
      totalCents: amount,
      testIssuer: source,
      ...(credit
        ? {
            credit_note: reference,
            invoice: original.invoice,
            invoiceReference: original.invoice,
            return_note: note,
            returnReference: note,
            rule: CREDIT_RULE,
            lineId: line.skuId,
            quantity,
          }
        : {
            invoice: reference,
            delivery_note: note,
            testIssuedAt: doc.testIssuedAt,
            ...(basis !== undefined && { shippingBasis: basis }),
          }),
    }),
  );
  return {
    company: source.company,
    sale,
    reference,
    note,
    delivery,
    credit,
    quantity,
    original: credit ? original.invoice : reference,
    units: line.quantity,
    sku: line.skuId,
  };
}

// inspect_order reads submitted documents by sales order and company, after
// commit. Checking both links catches a valid number from an unrelated sale.
function corroborate(books, expected) {
  const {
    company,
    sale,
    reference,
    note,
    delivery,
    credit,
    quantity,
    original,
    units,
    sku,
  } = expected;
  const count = credit ? 2 : 1;
  requireMatch(
    books.company === company &&
      books.sales_order === sale &&
      [books.invoices, books.deliveries, books.goods_lines].every(
        (rows) => Array.isArray(rows) && rows.length === count,
      ) &&
      Array.isArray(books.service_lines) &&
      books.service_lines.length === 0,
  );
  function submitted(id, dn, qty, isReturn) {
    const bill = books.invoices.find((x) => x.name === id);
    const sent = books.deliveries.find((x) => x.name === dn);
    const line = books.goods_lines.find((x) => x.parent === id);
    requireMatch(
      bill?.is_return === isReturn &&
        sent?.is_return === isReturn &&
        (isReturn
          ? bill.return_against === original && sent.return_against === delivery
          : !bill.return_against && !sent.return_against) &&
        line?.item_code === sku &&
        line.delivery_note === dn &&
        name(line.dn_detail) &&
        line.qty === qty &&
        line.amount === qty * 20 &&
        bill.grand_total === line.amount,
    );
  }
  submitted(original, delivery, units, 0);
  if (credit) submitted(reference, note, -quantity, 1);
}

// Detect accidental changes across journal replay. The database and the
// local test operator remain trusted. This digest is not a signature.
const digest = (action, id, payload, doc, at) =>
  hash(canonical([action, id, payload, doc, at]));
function bind(receiver, company) {
  requireMatch(
    receiver.mode === "test" &&
      receiver.durableIdempotency === true &&
      receiver.shippingContract === "single-seller-test-v1" &&
      receiver.creditContract === CREDIT_RULE &&
      ["execute", "lookup", "inspect"].every(
        (key) => typeof receiver[key] === "function",
      ),
  );
  async function observe(event, result) {
    const { operation: action, command_id: id, payload } = event;
    if (!payload.invoiceSource || result.status === "rejected") return result;
    const doc = result.native;
    const expected = identify(action, id, payload, doc);
    requireMatch(
      expected.company === company &&
        event.company_id === company &&
        event.mode === "test" &&
        event.source === "borvat-test" &&
        result.status === "completed" &&
        result.company === company &&
        result.commandId === id &&
        same(
          result.references,
          Object.values(doc).filter((x) => typeof x === "string"),
        ),
    );
    corroborate(await receiver.inspect(expected.sale), expected);
    const at = Date.now();
    requireMatch(expected.credit || doc.testIssuedAt <= at);
    // Keep the original reply byte-for-value for ERPNext's credit lookup.
    // The marketplace audit records only the primary submitted document.
    return {
      ...result,
      references: [expected.reference],
      submitted: { at, digest: digest(action, id, payload, doc, at) },
    };
  }
  return Object.freeze({
    ...receiver,
    execute: async (e) => observe(e, await receiver.execute(e)),
    lookup: async (e) => {
      const found = await receiver.lookup(e);
      return found.kind === "found"
        ? { ...found, evidence: await observe(e, found.evidence) }
        : found;
    },
  });
}
export function nativeTestDocuments(receivers) {
  requireMatch(Object.keys(receivers).sort().join(",") === "TEST-A,TEST-B");
  const pair = Object.freeze(
    Object.fromEntries(
      Object.entries(receivers).map(([company, receiver]) => [
        company,
        bind(receiver, company),
      ]),
    ),
  );
  bindings.add(pair);
  return pair;
}
export function nativeDocumentProof(receivers, action, id, payload, result) {
  if (!bindings.has(receivers)) return null;
  try {
    const { submitted, native } = result;
    const expected = identify(action, id, payload, native);
    requireMatch(
      positive(submitted?.at) &&
        submitted.at <= Date.now() &&
        submitted.digest === digest(action, id, payload, native, submitted.at),
    );
    return { reference: expected.reference, observedAt: submitted.at };
  } catch {
    fail("INVOICE_ROUTE_REQUIRED", 409);
  }
}
