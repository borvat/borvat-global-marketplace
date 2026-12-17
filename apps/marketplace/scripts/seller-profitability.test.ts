import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  canSellerProvideEntry,
  canSellerViewProfitability,
  summarizeProfitability,
  type ProfitabilityEntryType,
  type ProfitabilityLedgerEntry,
  type VatTreatment,
} from "../src/lib/profitability/domain";

let seq = 0;
function entry(
  entryType: ProfitabilityEntryType,
  amountCents: number,
  overrides: Partial<ProfitabilityLedgerEntry> = {},
): ProfitabilityLedgerEntry {
  seq += 1;
  return {
    id: `entry-${seq}`,
    sellerId: "seller-a",
    commerceSellerId: "commerce-a",
    productId: "product-1",
    offerId: "offer-1",
    reelId: "reel-1",
    orderId: "order-1",
    entryType,
    amountCents,
    currency: "EUR",
    vatTreatment: "included_in_revenue" as VatTreatment,
    confirmedZero: amountCents === 0,
    source: "server-ledger",
    externalRef: `ref-${seq}`,
    occurredAt: "2026-12-10T12:00:00Z",
    ...overrides,
  };
}

function completeLedger(): ProfitabilityLedgerEntry[] {
  return [
    entry("revenue", 12100),
    entry("vat", 2100),
    entry("cogs", 4000),
    entry("commission", 1000),
    entry("shipping", 500),
    entry("returns_refunds", 0),
    entry("ad_spend", 300),
  ];
}

test("complete ledger yields net profit and margin on net-of-VAT revenue", () => {
  const [summary] = summarizeProfitability(completeLedger());
  assert.equal(summary.complete, true);
  assert.equal(summary.netProfitCents, 12100 - 2100 - 4000 - 1000 - 500 - 0 - 300);
  assert.equal(summary.marginRatio, 4200 / 10000);
  assert.deepEqual(summary.missingCategories, []);
});

test("missing COGS is غير مثبت, never zero, and blocks net profit", () => {
  const ledger = completeLedger().filter((e) => e.entryType !== "cogs");
  const [summary] = summarizeProfitability(ledger);
  assert.equal(summary.complete, false);
  assert.equal(summary.costsCents.cogs, null);
  assert.equal(summary.netProfitCents, null);
  assert.equal(summary.marginRatio, null);
  assert.ok(summary.missingCategories.includes("cogs"));
  // Known subtotal exists for display but is not presented as net profit.
  assert.equal(summary.knownSubtotalCents, 12100 - 2100 - 1000 - 500 - 300);
});

test("explicit confirmed zero counts as proven zero", () => {
  const [summary] = summarizeProfitability(completeLedger());
  assert.equal(summary.costsCents.returns_refunds, 0);
  assert.equal(summary.complete, true);
  assert.throws(
    () => summarizeProfitability([entry("cogs", 100, { confirmedZero: true })]),
    /confirmed_zero/,
  );
});

test("VAT treatment is explicit: excluded revenue requires zero VAT entry", () => {
  const ledger = completeLedger().map((e) => ({
    ...e,
    vatTreatment: "excluded_from_revenue" as VatTreatment,
    amountCents: e.entryType === "revenue" ? 10000 : e.entryType === "vat" ? 0 : e.amountCents,
    confirmedZero: e.entryType === "vat" ? true : e.confirmedZero,
  }));
  const [summary] = summarizeProfitability(ledger);
  assert.equal(summary.complete, true);
  assert.equal(summary.netProfitCents, 4200);
  assert.equal(summary.marginRatio, 4200 / 10000);

  const unknown = completeLedger().map((e) => ({
    ...e,
    vatTreatment: "unknown" as VatTreatment,
  }));
  const [unknownSummary] = summarizeProfitability(unknown);
  assert.equal(unknownSummary.complete, false);
  assert.equal(unknownSummary.netProfitCents, null);
});

test("grouping by product, reel and period; seller isolation guards", () => {
  const ledger = [
    ...completeLedger(),
    entry("revenue", 5000, { reelId: "reel-2", occurredAt: "2026-11-02T12:00:00Z" }),
  ];
  const byProduct = summarizeProfitability(ledger, "product");
  assert.equal(byProduct.length, 2); // two periods
  const byReel = summarizeProfitability(ledger, "reel");
  assert.equal(byReel.length, 2);
  assert.ok(byReel.some((s) => s.reelId === "reel-2" && !s.complete));

  assert.equal(canSellerViewProfitability("seller-a", { sellerId: "seller-a" }), true);
  assert.equal(canSellerViewProfitability("seller-b", { sellerId: "seller-a" }), false);
  assert.equal(
    canSellerProvideEntry("seller-a", { sellerId: "seller-a", entryType: "cogs" }),
    true,
  );
  assert.equal(
    canSellerProvideEntry("seller-a", { sellerId: "seller-a", entryType: "revenue" }),
    false,
  );
});

test("migration is server-owned, seller-isolated and not applied", () => {
  const migration = readFileSync(
    new URL(
      "../supabase/migrations/20261217140000_borvat_seller_profitability.sql",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(migration, /NOT applied by this PR/);
  assert.match(migration, /seller_id = auth\.uid\(\)/);
  assert.match(migration, /revoke insert, update, delete on public\.seller_profitability_ledger/);
  assert.match(migration, /v_type <> 'cogs'/);
  assert.match(migration, /profitability_reel_not_owned/);
  assert.match(migration, /vat_treatment/);
  assert.match(migration, /confirmed_zero/);
  assert.match(migration, /currency ~ '\^\[A-Z\]\[A-Z\]\[A-Z\]\$'/);
  assert.doesNotMatch(migration, /\[A-Z\]\{3\}/);
});

test("corrective migration creates missing settings and repairs currency check idempotently", () => {
  const corrective = readFileSync(
    new URL(
      "../supabase/migrations/20261217160000_fix_seller_profitability_settings_currency.sql",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(
    corrective,
    /create table if not exists public\.seller_profitability_settings/,
  );
  assert.match(corrective, /seller_id = auth\.uid\(\)/);
  assert.match(
    corrective,
    /revoke insert, update, delete on public\.seller_profitability_settings/,
  );
  assert.match(
    corrective,
    /to_regclass\('public\.seller_profitability_ledger'\) is null/,
  );
  assert.match(
    corrective,
    /add constraint seller_profitability_ledger_currency_check/,
  );
  assert.doesNotMatch(corrective, /\[A-Z\]\{3\}/);
  assert.doesNotMatch(corrective, /drop table|delete from|truncate/i);
});

test("costs must match every order: 1 of 10 shipping entries stays غير مثبت", () => {
  const ledger: ProfitabilityLedgerEntry[] = [];
  for (let i = 1; i <= 10; i += 1) {
    ledger.push(entry("revenue", 12100, { orderId: `order-${i}` }));
  }
  // Every category exists once, matched only to order-1.
  ledger.push(
    entry("vat", 2100),
    entry("cogs", 4000),
    entry("commission", 1000),
    entry("shipping", 500),
    entry("returns_refunds", 0),
    entry("ad_spend", 300),
  );
  const [summary] = summarizeProfitability(ledger);
  assert.equal(summary.orderCount, 10);
  assert.equal(summary.fullyMatchedOrderCount, 1);
  assert.equal(summary.unmatchedOrderIds.shipping.length, 9);
  assert.equal(summary.costsCents.shipping, null);
  assert.equal(summary.complete, false);
  assert.equal(summary.netProfitCents, null);
  assert.equal(summary.marginRatio, null);
  assert.ok(summary.missingCategories.includes("shipping"));

  // Matching every category to every order completes the same group.
  const full: ProfitabilityLedgerEntry[] = [];
  for (let i = 1; i <= 10; i += 1) {
    const orderId = `order-${i}`;
    full.push(
      entry("revenue", 12100, { orderId }),
      entry("vat", 2100, { orderId }),
      entry("cogs", 4000, { orderId }),
      entry("commission", 1000, { orderId }),
      entry("shipping", 500, { orderId }),
      entry("returns_refunds", 0, { orderId }),
      entry("ad_spend", 300, { orderId }),
    );
  }
  const [complete] = summarizeProfitability(full);
  assert.equal(complete.fullyMatchedOrderCount, 10);
  assert.equal(complete.complete, true);
  assert.equal(complete.netProfitCents, 42000);
});
