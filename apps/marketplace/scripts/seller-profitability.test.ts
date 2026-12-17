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
});
