import assert from "node:assert/strict";
import test from "node:test";
import {
  invoiceWeeks,
  reviewInvoiceWeeks,
  invoicePreviewCsv,
} from "../../packages/markets/invoice-usage.mjs";

const sunday = Date.parse("2026-12-06T22:59:59Z");
const monday = sunday + 1000;
const sample = (quantity) => {
  const issued = Array.from({ length: quantity }, (_, i) => ({
    id: "TEST-ACCOUNTING-INV-" + String(i).padStart(5, "0"),
    order: "sensitive-order-" + i,
    issuedAt: sunday,
  }));
  issued.push({
    id: "TEST-SECOND",
    order: "sensitive-order-next",
    issuedAt: monday,
  });
  const usage = invoiceWeeks({
    company: "Acme",
    seller: "seller",
    asOf: monday,
    issued,
  });
  const orders = issued
    .map((x) => ({
      route: "delegated",
      order: x.order,
      issuedAt: x.issuedAt,
      created: sunday - 86400000,
      invoice: { id: x.id, totalCents: 1900001 },
      credits: [{ id: "sensitive-credit", totalCents: 110879 }],
      email: "private@example.invalid",
    }))
    .reverse();
  orders.push({ route: "seller", order: "self", invoice: { id: "OTHER-ERP" } });
  orders.push({ route: "delegated", order: "not-yet-issued" });
  return { usage, orders };
};
test("Each invoice can be reconciled in issue order, then by reference, with a separate Monday allowance", () => {
  const { usage, orders } = sample(1001);
  const unchanged = structuredClone(orders);
  const [week, prior] = reviewInvoiceWeeks(usage, orders);
  assert.deepEqual(orders, unchanged);
  assert.equal(week.quantity, 1);
  assert.deepEqual(week.originals, [
    {
      id: "TEST-SECOND",
      order: "sensitive-order-next",
      position: 1,
      rateCents: 0,
    },
  ]);
  assert.equal(prior.originals.length, 1001);
  for (const [position, rate] of [
    [1, 0],
    [10, 0],
    [11, 7],
    [25, 7],
    [26, 5],
    [125, 5],
    [126, 4],
    [250, 4],
    [251, 3],
    [1000, 3],
    [1001, 2],
  ]) {
    assert.deepEqual(prior.originals[position - 1], {
      id: "TEST-ACCOUNTING-INV-" + String(position - 1).padStart(5, "0"),
      order: "sensitive-order-" + (position - 1),
      position,
      rateCents: rate,
    });
  }
  assert.equal(
    prior.originals.reduce((sum, row) => sum + row.rateCents, 0),
    3357,
  );
  assert.deepEqual(reviewInvoiceWeeks(usage, orders.reverse()), [week, prior]);
  orders.find((x) => x.order === "sensitive-order-1000").issuedAt--;
  assert.equal(
    reviewInvoiceWeeks(usage, orders)[1].originals[0].order,
    "sensitive-order-1000",
  );
});
test("A week's CSV is explicit about simulation. It omits buyer, order, credit and value fields and cannot open a spreadsheet expression", () => {
  const { usage, orders } = sample(26);
  const week = reviewInvoiceWeeks(usage, orders)[1];
  const csv = invoicePreviewCsv(week);
  assert.doesNotMatch(
    csv,
    /sensitive|OTHER|SECOND|1900001|110879|email|address|@|order/iu,
  );
  assert.equal(csv, invoicePreviewCsv(week));
  const rows = csv.trim().split("\r\n");
  assert.equal(rows.length, 27);
  assert.equal(
    rows.shift(),
    "simulation,week_from,week_through,position,invoice_reference,preview_cents,currency",
  );
  assert.equal(
    rows[25],
    "BORVAT_TEST,2026-11-30,2026-12-06,26,TEST-ACCOUNTING-INV-00025,5,EUR",
  );
  assert.equal(
    rows.reduce((sum, r) => sum + Number(r.split(",")[5]), 0),
    110,
  );
  for (const id of [
    "+2",
    "=NOW()",
    "-run",
    "@link",
    "  =1",
    "\r\n=1",
    "I\nvalue",
    "INV,1",
    "INV;1",
    'INV"1',
    "A\t=2",
    "mail@example.invalid",
    "012345678901234567890",
  ]) {
    const bad = structuredClone(week);
    bad.originals[0].id = id;
    assert.equal(invoicePreviewCsv(bad), null, id);
  }
  for (const change of [
    { from: "=1" },
    { through: "=3" },
    { quantity: 25 },
    { feeCents: 109 },
    { originals: [] },
  ]) {
    assert.equal(invoicePreviewCsv({ ...week, ...change }), null);
  }
  const conflict = structuredClone(week);
  conflict.originals[0].id = conflict.originals.at(-1).id;
  assert.equal(invoicePreviewCsv(conflict), null);
});
test("A blocked week or corrupt register cannot show a partial estimate or attribute a row to the wrong invoice", () => {
  for (const change of [
    (r) => (r.usage.state = "review"),
    (r) => (r.usage.scope = "other"),
    (r) => (r.usage.weeks = []),
    (r) => r.usage.weeks[1].feeCents++,
    (r) => r.usage.weeks.reverse(),
    (r) => (r.usage.weeks[0].through = "2027-01-03"),
    (r) => (r.orders[1].issuedAt = undefined),
    (r) => (r.orders[1].issuedAt = monday),
    (r) => (r.orders[1].issuedAt = sunday - 86400001),
    (r) => (r.orders[1].route = "seller"),
    (r) => (r.orders[1].invoice = undefined),
    (r) => (r.orders[1].invoice.id = r.orders[2].invoice.id),
    (r) => (r.orders[1].order = r.orders[2].order),
    (r) => r.orders.pop() && r.orders.shift(),
    (r) => (r.orders.at(-1).issuedAt = monday),
  ]) {
    const r = sample(15);
    change(r);
    assert.equal(
      reviewInvoiceWeeks(r.usage, r.orders),
      null,
      change.toString(),
    );
  }
});
