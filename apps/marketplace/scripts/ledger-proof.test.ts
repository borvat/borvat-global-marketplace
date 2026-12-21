import test from "node:test";
import assert from "node:assert/strict";
import {
  summarizeProfitability,
  type ProfitabilityLedgerEntry,
} from "../src/lib/profitability/domain";

const complete = (store = "A", order = "o1", currency = "EUR", offer = "small") =>
  Object.entries({
    revenue: 12100,
    cogs: 4000,
    shipping: 500,
    commission: 1000,
    returns_refunds: 0,
    ad_spend: 300,
    vat: 2100,
  }).map(
    ([type, amount]) =>
      ({
        id: JSON.stringify([store, order, currency, offer, type]),
        source: "verified-test",
        externalRef: JSON.stringify([store, order, currency, offer, type]),
        sellerId: "same-owner",
        commerceSellerId: store,
        productId: "same-product",
        offerId: offer,
        orderId: order,
        reelId: "same-reel",
        entryType: type,
        amountCents: amount,
        currency,
        vatTreatment: "included_in_revenue",
        confirmedZero: amount === 0,
        occurredAt: "2026-12-10T12:15:00Z",
      }) as ProfitabilityLedgerEntry,
  );
test("one operator with three stores, overlapping order references and different currencies cannot pool costs", () => {
  const ledger = [
    ...complete("A"),
    ...complete("B").filter((r) => r.entryType !== "cogs"),
    ...complete("C").filter((r) => r.entryType === "cogs"),
    ...complete("A", "o1", "GBP"),
  ];
  for (const by of ["product", "reel"] as const) {
    const summary = summarizeProfitability(ledger, by);
    assert.equal(summary.length, 4);
    assert.deepEqual(summary, summarizeProfitability([...ledger].reverse(), by));
    assert.deepEqual(
      summary
        .filter((s) => s.complete)
        .map((s) => [s.commerceSellerId, s.currency, s.netProfitCents])
        .sort(),
      [
        ["A", "EUR", 4200],
        ["A", "GBP", 4200],
      ],
    );
    assert.ok(summary.find((s) => s.commerceSellerId === "B")?.missingCategories.includes("cogs"));
    assert.equal(summary.find((s) => s.commerceSellerId === "C")?.netProfitCents, null);
  }
});
test("a missing cost for one pack in the same order cannot be covered by another pack", () => {
  const rows = [
    ...complete(),
    ...complete("A", "o1", "EUR", "large").filter((r) => r.entryType !== "shipping"),
  ];
  const [s] = summarizeProfitability(rows);
  assert.equal(s.orderCount, 1);
  assert.equal(s.fullyMatchedOrderCount, 0);
  assert.equal(s.netProfitCents, null);
  assert.deepEqual(s.unmatchedOrderIds.shipping, ["o1"]);
  assert.equal(s.costsCents.shipping, null);
  const [full] = summarizeProfitability([...complete(), ...complete("A", "o1", "EUR", "large")]);
  assert.equal(full.fullyMatchedOrderCount, 1);
  assert.equal(full.netProfitCents, 8400);
});
test("unassigned charges, unknown VAT evidence and unconfirmed zero never produce a complete margin", () => {
  for (const bad of [
    { entryType: "returns_refunds", confirmedZero: false },
    { entryType: "ad_spend", vatTreatment: "unknown" },
    { entryType: "vat", amountCents: 12500 },
    { entryType: "vat", vatTreatment: "excluded_from_revenue" },
  ]) {
    const summary = summarizeProfitability(
      complete().map((x) => (x.entryType === bad.entryType ? ({ ...x, ...bad } as typeof x) : x)),
    )[0];
    assert.equal(summary.complete, false, JSON.stringify(bad));
    assert.equal(summary.netProfitCents, null);
    assert.equal(summary.marginRatio, null);
  }
  const [orphan] = summarizeProfitability([
    ...complete(),
    ...complete("A", "previous").filter((r) => r.entryType === "shipping"),
  ]);
  assert.equal(orphan.netProfitCents, null);
  assert.equal(orphan.unassignedCount, 1);
});
test("stable UTC ledger periods, independent of browser timezone and offset in the record", () => {
  const [summary] = summarizeProfitability(
    complete().map((row) => ({ ...row, occurredAt: "2027-01-01T00:15:00+01:00" })),
  );
  assert.equal(summary.period, "2026-12");
  assert.throws(() =>
    summarizeProfitability(
      complete().map((row) => ({ ...row, occurredAt: "2026-02-31T12:00:00Z" })),
    ),
  );
});
test("typed facts, duplicate postings and overflow fail closed before financial arithmetic", () => {
  const rows = complete();
  for (const bad of [
    { sellerId: "" },
    { commerceSellerId: null },
    { source: " " },
    { externalRef: "" },
    { currency: "eUr" },
    { entryType: "oops" },
    { amountCents: "12" },
    { id: " " },
    { confirmedZero: "false" },
    { vatTreatment: "n/a" },
    { offerId: " " },
    { reelId: 1 },
  ]) {
    assert.throws(
      () => summarizeProfitability([{ ...rows[0], ...bad } as ProfitabilityLedgerEntry]),
      JSON.stringify(bad),
    );
  }
  assert.throws(() => summarizeProfitability([...rows, rows[0]]));
  assert.throws(() => summarizeProfitability([...rows, { ...rows[0], id: "copy" }]));
  assert.throws(() =>
    summarizeProfitability([
      ...rows,
      ...complete("A", "o2").map((r) => ({
        ...r,
        amountCents: r.entryType === "revenue" ? Number.MAX_SAFE_INTEGER : r.amountCents,
      })),
    ]),
  );
});
test("labels containing separators never collide and no-reel is distinct from an absent reel", () => {
  const rows = [
    ...complete("A").map((r) => ({ ...r, productId: "kit|blue", reelId: "blue" })),
    ...complete("A", "o2").map((r) => ({ ...r, productId: "kit", reelId: "blue|blue" })),
  ];
  assert.equal(summarizeProfitability(rows, "reel").length, 2);
  const empty = [
    ...complete().map((r) => ({ ...r, reelId: null })),
    ...complete("A", "o2").map((r) => ({ ...r, reelId: "no-reel" })),
  ];
  assert.equal(summarizeProfitability(empty, "reel").length, 2);
});

test("the margin denominator is explicit and withheld where the VAT record is missing", () => {
  const [v] = summarizeProfitability(complete());
  assert.equal(v.netRevenueCents, 10000);
  assert.equal(v.marginRatio, v.netProfitCents! / v.netRevenueCents!);
  const [noTax] = summarizeProfitability(complete().filter((r) => r.entryType !== "vat"));
  assert.equal(noTax.netRevenueCents, null);
  for (const vatTreatment of ["excluded_from_revenue", "reverse_charge", "exempt"] as const) {
    const [p] = summarizeProfitability(
      complete().map((r) =>
        r.entryType === "vat"
          ? { ...r, amountCents: 0, confirmedZero: true, vatTreatment }
          : { ...r, vatTreatment },
      ),
    );
    assert.equal(p.netRevenueCents, 12100);
  }
});
