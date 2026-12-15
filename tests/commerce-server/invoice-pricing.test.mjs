import test from "node:test";
import assert from "node:assert/strict";
import {
  previewInvoiceTiers,
  invoiceScale,
} from "../../packages/markets/invoice-tiers.mjs";
import { invoiceWeeks } from "../../packages/markets/invoice-usage.mjs";

test("Every additional original keeps earlier invoices at their own price", () => {
  for (const [n, cents] of [
    [0, 0],
    [1, 0],
    [9, 0],
    [10, 0],
    [11, 7],
    [20, 70],
    [25, 105],
    [26, 110],
    [120, 580],
    [124, 600],
    [125, 605],
    [126, 609],
    [249, 1101],
    [250, 1105],
    [251, 1108],
    [999, 3352],
    [1000, 3355],
    [1001, 3357],
    [2000, 5355],
  ])
    assert.equal(previewInvoiceTiers(n).feeCents, cents);
  const rate = (n) =>
    n <= 10 ? 0 : n <= 25 ? 7 : n <= 125 ? 5 : n <= 250 ? 4 : n <= 1000 ? 3 : 2;
  let previous = 0;
  for (let n = 0; n <= 4000; n++) {
    const current = previewInvoiceTiers(n);
    assert.equal(current.quantity, n);
    assert.equal(current.nextCents, rate(n + 1));
    assert.equal(current.feeCents - previous, rate(n));
    assert.equal(
      current.rows.reduce((s, x) => s + x.count, 0),
      n,
    );
    assert.equal(
      current.rows.reduce((s, x) => s + x.count * x.rateCents, 0),
      current.feeCents,
    );
    assert.equal(
      current.rows.reduce((s, x) => s + x.amountCents, 0),
      current.feeCents,
    );
    previous = current.feeCents;
  }
  assert.deepEqual(
    previewInvoiceTiers(120).rows.map((x) => x.count),
    [10, 15, 95, 0, 0, 0],
  );
  assert.throws(() => {
    invoiceScale[2].rateCents = 1;
  });
  assert.throws(() => invoiceScale.pop());
  for (const n of [
    "11",
    -1,
    0.5,
    NaN,
    null,
    undefined,
    Number.MAX_SAFE_INTEGER,
    Infinity,
  ])
    assert.throws(() => previewInvoiceTiers(n));
});
const sunday = Date.parse("2026-12-06T22:59:59Z");
const base = { company: "A", seller: "A1", asOf: sunday + 1000 };
const original = (id, change = {}) => ({
  id,
  order: "order-" + id,
  issuedAt: sunday,
  ...change,
});
test("Use the Amsterdam issue week. Eleven before midnight and one after yield seven cents, including on a replay", () => {
  const items = Array.from({ length: 11 }, (_, i) => original("invoice-" + i));
  const weeks = invoiceWeeks({
    ...base,
    issued: [
      ...items,
      items[0],
      original("other", { issuedAt: sunday + 1000 }),
    ],
  });
  assert.equal(weeks.state, "ready");
  assert.equal(weeks.scope, "invoice-fee-preview-v1");
  assert.deepEqual(
    weeks.weeks.map((x) => [x.from, x.through, x.quantity, x.feeCents]),
    [
      ["2026-12-07", "2026-12-13", 1, 0],
      ["2026-11-30", "2026-12-06", 11, 7],
    ],
  );
  const summer = Date.parse("2026-07-12T21:59:59Z");
  const rows = invoiceWeeks({
    ...base,
    asOf: summer + 1000,
    issued: [
      original("1", { issuedAt: summer }),
      original("2", { issuedAt: summer + 1000 }),
    ],
  });
  assert.deepEqual(
    rows.weeks.map((x) => x.from),
    ["2026-07-13", "2026-07-06"],
  );
  assert.equal(JSON.stringify(weeks).includes("invoice-0"), false);
  assert.equal(JSON.stringify(weeks).includes("order-"), false);
});
test("A missing or inconsistent issue time, conflicting reference or duplicate assignment must put the illustration on hold", () => {
  const item = original("doc");
  for (const bad of [
    { ...item, id: "" },
    { ...item, order: "" },
    { ...item, issuedAt: null },
    { ...item, issuedAt: sunday + 1001 },
    { ...item, issuedAt: 1.2 },
    { ...item, order: "different" },
    { ...item, issuedAt: sunday - 1 },
    { ...item, id: "different" },
  ])
    assert.deepEqual(invoiceWeeks({ ...base, issued: [item, bad] }), {
      scope: "invoice-fee-preview-v1",
      state: "review",
    });
  const noSales = invoiceWeeks({ ...base, issued: [] });
  assert.equal(noSales.weeks.length, 1);
  assert.equal(noSales.weeks[0].quantity, 0);
  assert.equal(noSales.weeks[0].feeCents, 0);
});
