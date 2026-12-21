// A deterministic double of the two single-parcel ERPNext merchant sites.
// The independent native-cycle run still requires two fresh ERPNext databases.
import test from "node:test";
import assert from "node:assert/strict";
import { setupLab } from "../../scripts/commerce-integration/lab/setup.mjs";
import { checkout } from "./_payments-support.mjs";
import { installInvoiceRoutes } from "../../packages/commerce-server/test-invoicing.mjs";
import { reviewRate } from "../../packages/commerce-server/delivery-review.mjs";
import { canonical, hash } from "../../packages/commerce-server/store.mjs";
import { testCapture } from "../../packages/commerce-server/refunds.mjs";
import {
  nativeTestDocuments,
  nativeDocumentProof,
} from "../../packages/commerce-server/test-native-documents.mjs";
import { CREDIT_RULE } from "../../packages/markets/test-credit.mjs";

const seller = "merchant-a",
  company = "TEST-A",
  sku = "TEST-C1";
const so = "SO-777",
  dn = "DN-888",
  inv = "SINV-999";
const utc = Date.now() - 10_000;
const evidence = (event, native) => ({
  company: event.company_id,
  commandId: event.command_id,
  status: "completed",
  native,
  references: Object.values(native).filter((v) => typeof v === "string"),
});
const records = () => ({
  company,
  sales_order: so,
  deliveries: [{ name: dn, is_return: 0, return_against: null }],
  invoices: [
    { name: inv, is_return: 0, return_against: null, grand_total: 20 },
  ],
  goods_lines: [
    {
      parent: inv,
      item_code: sku,
      qty: 1,
      amount: 20,
      delivery_note: dn,
      dn_detail: "LINE-1",
    },
  ],
  service_lines: [],
});
function original(event) {
  const payload = event.payload;
  return {
    invoice: inv,
    delivery_note: dn,
    reference: inv,
    currency: "EUR",
    gross_minor: 2000,
    itemsCents: 2000,
    shippingCents: 0,
    totalCents: 2000,
    ...(payload.deliveryCharge?.shippingBasis && {
      shippingBasis: payload.deliveryCharge.shippingBasis,
    }),
    testIssuer: payload.invoiceSource,
    testIssuedAt: utc,
  };
}
async function trial(t, wrap = (x) => x) {
  const lab = setupLab({
    mode: "synthetic-memory-only",
    version: "borvat.catalog.v1",
    products: [{ id: "pot", category: "Tuin", title: "Test pot", media: [] }],
    skus: [
      {
        id: sku,
        productId: "pot",
        packQuantity: 1,
        variant: "M",
        references: [],
      },
    ],
    stores: [{ id: seller, companyId: company, name: "A" }],
    offers: [
      {
        id: "fixture",
        storeId: seller,
        skuId: sku,
        priceCents: 2000,
        countries: ["NL", "BE"],
        state: "published",
        availabilityExample: 2,
      },
    ],
  });
  t.after(lab.close);
  const { store: s, provider } = lab;
  let clock = utc - 1000;
  s.now = () => clock;
  const stats = { issues: 0, reads: 0 };
  const source = s.receivers[company],
    submitted = records();
  let saved;
  const receiver = {
    ...source,
    async execute(e) {
      if (e.operation === "invoice") {
        stats.issues++;
        saved = evidence(e, original(e));
        return structuredClone(saved);
      }
      const result = await source.execute(e);
      if (e.operation === "reserve") result.native.sales_order = so;
      if (e.operation === "ship")
        Object.assign(result.native, { delivery_note: dn, reference: dn });
      return result;
    },
    async lookup(e) {
      if (e.operation === "invoice" && saved)
        return { kind: "found", evidence: structuredClone(saved) };
      return source.lookup(e);
    },
    async inspect(name) {
      stats.reads++;
      assert.equal(name, so);
      return structuredClone(submitted);
    },
  };
  s.receivers = wrap({ [company]: receiver, "TEST-B": { ...receiver } });
  const book = (s.testInvoicing = installInvoiceRoutes(s));
  const login = (id) => s.createSession(id).token;
  const token = login(seller),
    buyer = s.createSession().token;
  book.configure(token, {
    seller,
    route: "delegated",
    version: 0,
    acknowledged: true,
  });
  const rate = { sellerId: seller, country: "NL", profileId: "included" };
  reviewRate(s, token, { ...rate, action: "propose", version: 0 });
  reviewRate(s, login("admin"), { ...rate, action: "approve", version: 1 });
  const quote = await s.quote(buyer, {
    country: "NL",
    lines: [{ offerId: "fixture", quantity: 1 }],
  });
  const { id } = s.place(buyer, {
    quoteId: quote.id,
    checkout,
    idempotencyKey: "native-issue",
  });
  await s.reserveOrder(buyer, id);
  await testCapture(s, login("admin"), id, provider);
  const act = (op = "invoice") =>
    s.executePortion(token, id, seller, op, {}, op);
  for (const op of ["pick", "pack", "ship"]) await act(op);
  const part = () => s.order(token, id).portions[0];
  return {
    s,
    book,
    act,
    id,
    stats,
    part,
    submitted,
    token,
    advance: () => {
      clock = utc + 100;
    },
  };
}

test("a submitted ERP document keeps its original number and UTC issue time across replay", async (t) => {
  const { s, act, book, stats, part, advance, token } = await trial(
    t,
    nativeTestDocuments,
  );
  const result = await act();
  assert.equal(result.command.state, "completed");
  assert.equal(part().references.invoice.reference, inv);
  assert.equal(part().references.invoice.testIssuedAt, utc);
  assert.equal(book.list(token).usage.state, "review");
  advance();
  assert.equal(book.list(token).usage.state, "ready");
  assert.deepEqual(
    book
      .list(token)
      .usage.weeks.filter((w) => w.quantity)
      .map((w) => w.quantity),
    [1],
  );
  s.testInvoicing = installInvoiceRoutes(s);
  assert.equal((await act()).command.dispatches, 1);
  assert.deepEqual(stats, { issues: 1, reads: 1 });
});

test("an ordinary lab receiver cannot choose a native issuer by returning a document number", async (t) => {
  const { act, part, stats } = await trial(t);
  await assert.rejects(act(), /INVOICE_ROUTE_REQUIRED/);
  assert.equal(part().state, "shipped");
  assert.deepEqual(stats, { issues: 1, reads: 0 });
});
test("a missing independent read is recoverable by lookup without another issue", async (t) => {
  const { s, act, book, stats, part, advance, submitted, token } = await trial(
    t,
    nativeTestDocuments,
  );
  submitted.company = "TEST-B";
  assert.equal((await act()).command.state, "unknown");
  assert.equal(part().state, "shipped");
  assert.equal(book.list(token).usage.state, "review");
  submitted.company = company;
  submitted.invoices[0].grand_total = 22;
  assert.equal((await act()).command.state, "unknown");
  submitted.invoices[0].grand_total = 20;
  const done = await act();
  assert.equal(done.command.state, "completed");
  assert.equal(done.command.dispatches, 1);
  assert.deepEqual(stats, { issues: 1, reads: 3 });
  advance();
  assert.equal(book.list(token).usage.state, "ready");
  s.db
    .prepare(
      "update channel_commands set result=json_set(result,'$.submitted.at',1) where operation='invoice'",
    )
    .run();
  assert.equal(book.list(token).usage.state, "review");
  await assert.rejects(act("receipt"), /INVOICE_ROUTE_REQUIRED/);
  assert.equal(
    s.db
      .prepare(
        "select count(*) n from channel_commands where operation='receipt'",
      )
      .get().n,
    0,
  );
});
function pair(credit = false, second = false) {
  const company_id = second ? "TEST-B" : company;
  const sellerId = second ? "merchant-b" : seller;
  const orderId = "BVT-TEST-1eef0fff-10a9-4ce2-913a-a0dcceedc000";
  const invoiceSource = {
    company: company_id,
    seller: sellerId,
    order: orderId,
    route: second ? "seller" : "delegated",
    version: second ? 0 : 1,
  };
  const payload = {
    sellerId,
    orderId,
    invoiceSource,
    lines: [
      {
        skuId: sku,
        sellerId,
        company: company_id,
        unitPriceCents: 2000,
        packQuantity: 1,
        quantity: 1,
      },
    ],
    references: {
      reserve: { sales_order: so },
      ship: { delivery_note: dn, reference: dn },
    },
  };
  const operation = credit ? "credit" : "invoice";
  const command_id = hash(
    canonical([
      company_id,
      "borvat-test",
      operation,
      [orderId, sellerId, operation].join(":"),
    ]),
  );
  const e = {
    mode: "test",
    source: "borvat-test",
    operation,
    company_id,
    command_id,
    payload,
  };
  let doc = original(e);
  const books = { ...records(), company: company_id };
  if (credit) {
    const returned = "DN-889",
      note = "SINV-1000";
    payload.references.invoice = doc;
    payload.references.return = {
      lineId: sku,
      quantity: 1,
      delivery_note: dn,
      return_note: returned,
      reference: returned,
      disposition: "quarantine",
    };
    doc = {
      invoice: inv,
      invoiceReference: inv,
      reference: note,
      credit_note: note,
      return_note: returned,
      returnReference: returned,
      currency: "EUR",
      gross_minor: 2000,
      itemsCents: 2000,
      shippingCents: 0,
      totalCents: 2000,
      testIssuer: invoiceSource,
      lineId: sku,
      quantity: 1,
      rule: CREDIT_RULE,
    };
    books.invoices.push({
      name: note,
      is_return: 1,
      return_against: inv,
      grand_total: -20,
    });
    books.deliveries.push({ name: returned, is_return: 1, return_against: dn });
    books.goods_lines.push({
      parent: note,
      item_code: sku,
      qty: -1,
      amount: -20,
      delivery_note: returned,
      dn_detail: "LINE-2",
    });
  }
  const reply = () => evidence(e, doc);
  const receiver = {
    mode: "test",
    durableIdempotency: true,
    shippingContract: "single-seller-test-v1",
    creditContract: CREDIT_RULE,
    execute: async () => reply(),
    lookup: async () => ({ kind: "found", evidence: reply() }),
    inspect: async () => books,
  };
  const raw = { "TEST-A": { ...receiver }, "TEST-B": { ...receiver } };
  const bound = nativeTestDocuments(raw);
  return { e, doc, books, raw, bound, receiver: bound[company_id] };
}
test("a submitted seller original and a delegated credit preserve their exact issuer and reference on lookup", async () => {
  for (const [credit, second] of [
    [false, true],
    [true, false],
  ]) {
    const { e, doc, receiver, bound, raw } = pair(credit, second);
    const result = (await receiver.lookup(e)).evidence;
    const proof = (map, value = result) =>
      nativeDocumentProof(map, e.operation, e.command_id, e.payload, value);
    assert.deepEqual(result.references, [doc.reference]);
    assert.deepEqual(result.native, doc);
    assert.equal(proof(bound).reference, doc.reference);
    assert.equal(proof(raw), null);
    const changed = structuredClone(result);
    changed.native.reference = "SINV-other";
    assert.throws(() => proof(bound, changed), /INVOICE_ROUTE_REQUIRED/);
    const invalid = structuredClone(result);
    invalid.submitted.digest = "changed";
    assert.throws(() => proof(bound, invalid), /INVOICE_ROUTE_REQUIRED/);
  }
});
test("sales order, shipment, line, totals, clock and document are checked before accepting an acknowledgement", async () => {
  for (const alter of [
    (p) => (p.books.company = "TEST-B"),
    (p) => (p.books.sales_order = "other"),
    (p) => p.books.invoices.push({ ...p.books.invoices[0] }),
    (p) => (p.books.invoices[0].grand_total = 19),
    (p) => (p.books.deliveries[0].is_return = 1),
    (p) => (p.books.goods_lines[0].qty = 2),
    (p) => (p.books.goods_lines[0].item_code = "TEST-C2"),
    (p) => (p.books.goods_lines[0].delivery_note = "unrelated"),
    (p) => (p.books.goods_lines[0].dn_detail = ""),
    (p) => (p.books.goods_lines[0].amount = 19),
    (p) => p.books.service_lines.push({ amount: 2 }),
    (p) => (p.doc.invoice = "unrelated"),
    (p) => (p.doc.delivery_note = "other"),
    (p) => (p.doc.gross_minor = 1999),
    (p) => (p.doc.currency = "USD"),
    (p) => (p.doc.testIssuedAt = Date.now() + 60000),
    (p) => (p.doc.unexpected = "unrelated"),
    (p) => (p.e.command_id = "changed"),
    (p) => (p.e.payload.invoiceSource.route = "seller"),
    (p) => (p.e.payload.lines[0].quantity = 2),
    (p) => (p.e.payload.deliveryCharge = { shippingCents: 200 }),
  ]) {
    const test = pair();
    alter(test);
    await assert.rejects(
      test.receiver.execute(test.e),
      /INVOICE_ROUTE_REQUIRED/,
      alter.toString(),
    );
    await assert.rejects(
      test.receiver.lookup(test.e),
      /INVOICE_ROUTE_REQUIRED/,
      alter.toString(),
    );
  }
});
test("credits require the submitted original and a matching physical return", async () => {
  for (const alter of [
    (p) => (p.books.invoices[1].return_against = "other"),
    (p) => (p.books.deliveries[1].return_against = "other"),
    (p) => (p.books.invoices[1].grand_total = 20),
    (p) => (p.books.goods_lines[1].qty = 1),
    (p) => (p.books.goods_lines[1].delivery_note = dn),
    (p) => (p.doc.invoiceReference = "unrelated"),
    (p) => (p.doc.credit_note = inv),
    (p) => (p.doc.returnReference = "other"),
    (p) => (p.e.payload.references.return.disposition = "released"),
    (p) => (p.e.payload.returnRound = 2),
    (p) => (p.e.payload.references.invoice.reference = "other"),
  ]) {
    const test = pair(true);
    alter(test);
    await assert.rejects(
      test.receiver.execute(test.e),
      /INVOICE_ROUTE_REQUIRED/,
      alter.toString(),
    );
  }
});
test("disposable bindings alone can opt into this single-parcel contract", () => {
  const { raw } = pair();
  assert.throws(
    () => nativeTestDocuments({ "TEST-A": raw[company] }),
    /INVOICE_ROUTE_REQUIRED/,
  );
  for (const changed of [
    { mode: "live" },
    { inspect: null },
    { durableIdempotency: false },
    { shippingContract: undefined },
    { creditContract: null },
  ]) {
    assert.throws(
      () =>
        nativeTestDocuments({
          ...raw,
          [company]: { ...raw[company], ...changed },
        }),
      /INVOICE_ROUTE_REQUIRED/,
    );
  }
});
