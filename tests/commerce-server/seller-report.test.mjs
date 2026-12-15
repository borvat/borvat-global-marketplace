import test from "node:test";
import assert from "node:assert/strict";
import { start } from "./_lab-support.mjs";
import { checkout, ORIGIN } from "./_payments-support.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
import {
  sellerReport,
  salesPeriod,
} from "../../packages/commerce-server/seller-report.mjs";
import {
  testCapture,
  refundCredit,
} from "../../packages/commerce-server/refunds.mjs";

const days = "from=2020-03-01&through=2020-03-31";
const at = (time) => Date.parse("2020-03-" + time + "Z");
function lab(t) {
  const ctx = start(t, 5991);
  const { s, a } = ctx;
  const handler = createCommerceHandler({ store: s, origin: ORIGIN });
  let clock = at("29T10:00:00");
  s.now = () => clock;
  const url = (filter) => ORIGIN + "/api/commerce/seller-report?" + filter;
  return {
    ...ctx,
    set: (ms) => (clock = ms),
    report: (token = a, filter = days) => sellerReport(s, token, url(filter)),
    read: (token = a, filter = days) =>
      handler(
        new Request(url(filter), {
          headers: { origin: ORIGIN, cookie: "borvat-test=" + token },
        }),
      ),
  };
}

test("civil date limits use both actual clock boundaries, including spring and autumn transitions", () => {
  for (const [date, expected] of [
    ["2026-03-29", 23],
    ["2026-10-25", 25],
    ["2024-02-29", 24],
  ]) {
    const { start, end } = salesPeriod(date, date);
    assert.equal((end - start) / 3600000, expected);
  }
  assert.deepEqual(salesPeriod("2020-03-01", "2020-03-31"), {
    start: Date.parse("2020-02-29T23:00:00.000Z"),
    end: at("31T22:00:00"),
  });
  for (const dates of [
    ["2026-02-29", "2026-03-03"],
    ["2026-10-10", "2026-10-09"],
    ["2026-11-01", "2026-12-02"],
    [undefined, "2026-03-12"],
    ["2026-01-00", "2026-01-01"],
  ]) {
    assert.throws(() => salesPeriod(...dates), /INVALID_SALES_PERIOD/);
  }
});

test("serve one shop at a time and reject ambiguous date, destination and merchant filters", async (t) => {
  const { buyer, a, b, admin, place, read, report } = lab(t);
  const { id } = await place("a1", "only-a");
  assert.equal((await read(buyer)).status, 403);
  assert.equal((await read(a, days + "&seller=seller-b")).status, 403);
  assert.equal((await read(admin)).status, 403);
  assert.equal((await read(admin, days + "&seller=absent")).status, 403);
  for (const filter of [
    "",
    "from=2020-03-01",
    days + "&country=CA",
    days + "&country=NL&country=DE",
    days + "&seller=seller-a&seller=seller-a",
    days + "&extra=1",
  ]) {
    assert.equal((await read(a, filter)).status, 422);
  }
  const response = await read(a);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const result = await response.json();
  assert.equal(result.simulation, true);
  assert.equal(result.rows.length, 1);
  assert.deepEqual(result.rows[0], {
    order: id,
    date: "2020-03-29",
    country: "NL",
    state: "invoice",
  });
  assert.equal(result.counts.pending, 1);
  assert.equal(result.totals.invoiceCents, 0);
  assert.equal(
    report(admin, days + "&seller=seller-a").revision,
    result.revision,
  );
  assert.equal(report(a, days + "&country=DE").rows.length, 0);
  assert.deepEqual(report(b).rows, []);
  assert.doesNotMatch(
    JSON.stringify(result),
    /email|phone|firstName|invoiceReference|external_key|user:|guest:|@|\.test"|pot-single|test-a|seller-b/,
  );
});

test("a later return reopens a calculation in the original order period until simulated refund and book entry both agree", async (t) => {
  const { s, place, a, buyer, admin, provider, report, set } = lab(t);
  const { id } = await place("a1", "sale-return");
  await testCapture(s, admin, id, provider);
  const step = (action, data) =>
    s.executePortion(a, id, "seller-a", action, data);
  for (const action of ["pick", "pack", "ship", "invoice"]) await step(action);
  assert.equal(report().rows[0].state, "receipt");
  await step("receipt");
  const sale = report();
  assert.equal(sale.counts.matched, 1);
  assert.equal(sale.totals.invoiceCents, 3490);
  assert.equal(sale.totals.shippingCents, 495);
  assert.equal(sale.totals.grossFeeCents, 300);
  assert.equal(sale.totals.residualCents, 3190);
  set(Date.parse("2020-04-02T10:00Z"));
  assert.equal(report().revision, sale.revision);
  assert.notEqual(report().asOf, sale.asOf);
  assert.equal(report(a, "from=2020-04-01&through=2020-04-30").rows.length, 0);
  const check = (state) => {
    const out = report();
    assert.equal(out.rows[0].state, state);
    assert.equal(out.counts.pending, 1);
    assert.equal(out.totals.invoiceCents, 0);
    assert.equal(out.totals.residualCents, 0);
    assert.notEqual(out.revision, sale.revision);
  };
  s.requestReturn(buyer, id, "a1", 1);
  check("return");
  await step("return", { lineId: "pot-single", quantity: 1 });
  check("credit");
  await step("credit");
  check("provider");
  await refundCredit(s, admin, id, { sellerId: "seller-a" }, provider);
  check("refund");
  await step("refund");
  const returned = report();
  assert.equal(returned.counts.matched, 1);
  assert.equal(returned.totals.invoiceCents, 3490);
  assert.equal(returned.totals.creditCents, 3490);
  assert.equal(returned.totals.creditShippingCents, 495);
  assert.equal(returned.totals.reversedFeeCents, 300);
  assert.equal(returned.totals.netFeeCents, 0);
  assert.equal(returned.totals.residualCents, 0);
  assert.notEqual(returned.revision, sale.revision);
});

test("mixed sales allocate merchandise to the right shop, an inconsistent receipt blocks only that shop's calculation", async (t) => {
  const { s, a, b, buyer, admin, provider, report } = lab(t);
  s.checkoutPolicy = "combined";
  const q = await s.quote(buyer, {
    country: "NL",
    lines: ["a2", "b1"].map((offerId) => ({ offerId, quantity: 1 })),
  });
  const { id } = s.place(buyer, {
    quoteId: q.id,
    checkout,
    idempotencyKey: "report-split",
  });
  await s.reserveOrder(buyer, id);
  await testCapture(s, admin, id, provider);
  for (const [token, seller] of [
    [a, "seller-a"],
    [b, "seller-b"],
  ])
    for (const action of ["pick", "pack", "ship", "invoice", "receipt"])
      await s.executePortion(token, id, seller, action);
  const one = report(),
    other = report(b);
  assert.equal(one.totals.itemsCents, 5991);
  assert.equal(other.totals.itemsCents, 2995);
  assert.equal(one.totals.grossFeeCents, 599);
  assert.equal(other.totals.grossFeeCents, 300);
  assert.equal(
    one.totals.invoiceCents + other.totals.invoiceCents,
    q.totalCents,
  );
  assert.doesNotMatch(
    JSON.stringify(one),
    /seller-b|test-b|credit_note|invoiceReference|payment|address|pot-single/,
  );
  s.db
    .prepare(
      "UPDATE portions SET refs=json_set(refs,'$.receipt.totalCents',3001) WHERE order_id=? AND seller='seller-a'",
    )
    .run(id);
  const hold = report();
  assert.equal(hold.counts.review, 1);
  assert.equal(hold.rows[0].state, "review");
  assert.equal(hold.totals.invoiceCents, 0);
  assert.equal(hold.rows[0].residualCents, undefined);
  assert.equal(report(b).revision, other.revision);
});

test("do not price old orders from current terms or report an unconfigured calculation as paid", async (t) => {
  const { s, place, report } = lab(t);
  const terms = s.testFees;
  s.testFees = null;
  await place("a1", "before-terms");
  s.testFees = terms;
  assert.equal(report().counts.unconfigured, 1);
  assert.equal(report().counts.matched, 0);
  assert.equal(report().rows[0].version, undefined);
});

test("more than one hundred rows, exact civil boundaries, stable order and no silent cap", async (t) => {
  const { s, set, buyer, report } = lab(t);
  const { start: first, end } = salesPeriod("2020-03-01", "2020-03-31");
  const orders = [];
  for (const [i, ms] of [
    first - 1,
    first,
    ...Array(102).fill(end - 1),
    end,
  ].entries()) {
    set(ms);
    const q = await s.quote(buyer, {
      country: "NL",
      lines: [{ offerId: "a1", quantity: 1 }],
    });
    orders.push(
      s.place(buyer, {
        quoteId: q.id,
        checkout,
        idempotencyKey: "historic" + i,
      }).id,
    );
  }
  const out = report();
  assert.equal(out.rows.length, 103);
  assert.equal(out.rows.at(-1).order, orders[1]);
  assert.equal(out.rows.at(-1).date, "2020-03-01");
  assert.equal(out.rows[0].date, "2020-03-31");
  assert.deepEqual(
    out.rows.slice(0, -1).map((r) => r.order),
    orders.slice(2, -1).sort().reverse(),
  );
  assert.equal(report().revision, out.revision);
  // Generate extra synthetic rows in this private, disposable fixture only.
  s.db.exec(`CREATE TEMP TABLE extra(i INTEGER);
 WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<5001)
 INSERT INTO extra SELECT i FROM n;
 INSERT INTO quotes SELECT 'extra-'||i,'fixture','{}',0 FROM extra;
 INSERT INTO orders SELECT printf('BVT-TEST-00000000-0000-0000-0000-%012d',i),'fixture','external-'||i,'hash','extra-'||i,
 '{"country":"BE","lines":[{"sellerId":"seller-a","company":"test-a"}]}',${first + 1} FROM extra;
 INSERT INTO portions SELECT printf('BVT-TEST-00000000-0000-0000-0000-%012d',i),'seller-a','test-a','cancelled','{}' FROM extra;`);
  assert.throws(() => report(), /NARROW_SALES_PERIOD/);
  assert.equal(report(undefined, days + "&country=NL").revision.length, 64);
  assert.equal(report(undefined, days + "&country=NL").rows.length, 103);
});

test("an open payment discrepancy withholds a previously matched sale from both operator views", async (t) => {
  const { s, a, admin, buyer, place, provider, report } = lab(t);
  const { id } = await place("a1", "report-review");
  await testCapture(s, admin, id, provider);
  for (const action of ["pick", "pack", "ship", "invoice", "receipt"])
    await s.executePortion(a, id, "seller-a", action);
  const previous = report();
  assert.equal(previous.counts.matched, 1);
  // Inject a disagreement in the disposable payment fixture. No status, invoice,
  // refund, or provider result is rewritten by the reporting operation.
  s.db
    .prepare(
      "INSERT INTO payment_exceptions(event_id,order_id,kind,at) VALUES ('only-on-fixture',?,'AMOUNT',?)",
    )
    .run(id, s.now());
  assert.equal(report().counts.review, 1);
  assert.equal(report().totals.invoiceCents, 0);
  assert.equal(s.order(a, id).portions[0].illustration.state, "review");
  assert.equal(s.order(admin, id).portions[0].illustration.state, "review");
  assert.equal(s.order(buyer, id).portions[0].illustration, undefined);
  assert.doesNotMatch(JSON.stringify(report()), /only-on-fixture|AMOUNT/);
  assert.equal(s.order(a, id).payment.status, "succeeded");
  assert.notEqual(report().revision, previous.revision);
});
test("a rejected reservation is excluded as cancelled, not an invoice in progress", async (t) => {
  const { s, place, report } = lab(t);
  const { id } = await place("a1", "report-rejected");
  s.db
    .prepare(
      "UPDATE portions SET state='reservation_rejected' WHERE order_id=?",
    )
    .run(id);
  const out = report();
  assert.equal(out.counts.cancelled, 1);
  assert.equal(out.counts.pending, 0);
  assert.equal(out.totals.invoiceCents, 0);
});
