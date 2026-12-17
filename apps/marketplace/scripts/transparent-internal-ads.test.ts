import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  AD_LAUNCH_ENABLED,
  AD_RANKING_WEIGHTS,
  rankAdCandidates,
  scoreAdCandidate,
  type AdCandidate,
} from "../src/lib/ads/ranking";

const migration = readFileSync(
  new URL(
    "../supabase/migrations/20261217230000_borvat_transparent_internal_ads.sql",
    import.meta.url,
  ),
  "utf8",
);
const route = readFileSync(
  new URL("../src/routes/_authenticated/seller.advertising.tsx", import.meta.url),
  "utf8",
);

const base: AdCandidate = {
  campaignId: "a",
  offerId: "offer-a",
  status: "approved_paused",
  offerState: "published",
  availableQuantity: 5,
  dailyBudgetCents: 1000,
  metrics: {
    ratingAverage: 4.8,
    reviewCount: 50,
    deliveredOrders: 500,
    returnedOrders: 10,
    source: "server_aggregate",
  },
};

test("weights are transparent and budget is capped at 10 of 100", () => {
  assert.deepEqual(AD_RANKING_WEIGHTS, { quality: 40, sales: 25, returns: 25, budget: 10 });
  const rich = scoreAdCandidate({ ...base, dailyBudgetCents: 10_000_000 });
  assert.ok(rich.components.budget <= 10);
  assert.equal(rich.sponsored, true);
  assert.match(rich.label, /Sponsored/);
});

test("proven quality/sales/low returns beat a larger budget alone", () => {
  const ranked = rankAdCandidates([
    {
      ...base,
      campaignId: "rich-poor",
      dailyBudgetCents: 50_000,
      metrics: {
        ratingAverage: 2,
        reviewCount: 50,
        deliveredOrders: 500,
        returnedOrders: 250,
        source: "server_aggregate",
      },
    },
    { ...base, campaignId: "proven", dailyBudgetCents: 500 },
  ]);
  assert.equal(ranked[0].campaignId, "proven");
});

test("unproven or seller-claimed metrics score zero for those factors", () => {
  const score = scoreAdCandidate({
    ...base,
    metrics: {
      ratingAverage: 5,
      reviewCount: 2,
      deliveredOrders: 9,
      returnedOrders: 0,
      source: "seller_claim",
    },
  });
  assert.deepEqual(score.unproven, ["quality", "sales", "returns"]);
  assert.equal(score.components.quality, 0);
  assert.equal(score.components.sales, 0);
  assert.equal(score.components.returns, 0);
});

test("unpublished, out-of-stock or unapproved campaigns are ineligible and never serve", () => {
  for (const patch of [
    { offerState: "draft" },
    { availableQuantity: 0 },
    { status: "draft" as const },
  ]) {
    const score = scoreAdCandidate({ ...base, ...patch });
    assert.equal(score.eligible, false);
    assert.equal(score.canServe, false);
  }
  assert.equal(AD_LAUNCH_ENABLED, false);
  assert.equal(scoreAdCandidate(base).canServe, false);
});

test("migration has no active/spend path and enforces seller isolation", () => {
  assert.ok(!migration.includes("'active'"));
  assert.ok(migration.includes("approved_paused"));
  assert.ok(migration.includes("seller_id = auth.uid()"));
  assert.ok(migration.includes("ad_metrics_server_only"));
  assert.ok(migration.includes("ad_ranking_server_only"));
  assert.ok(migration.includes("can_serve=false") || migration.includes("false\n  from"));
  for (const forbidden of ["stripe", "checkout", "charge", "spent_cents"]) {
    assert.ok(!migration.toLowerCase().includes(forbidden), forbidden);
  }
});

test("seller page is own-data, labelled and launch-disabled with no demo spend", () => {
  assert.ok(route.includes('.eq("seller_id", auth.user.id)'));
  assert.ok(route.includes("SponsoredLabel"));
  assert.ok(route.includes("غير مثبت"));
  assert.ok(route.includes("disabled"));
  for (const forbidden of ["demoAdCampaigns", "stripe", "checkout", "spent"]) {
    assert.ok(!route.toLowerCase().includes(forbidden.toLowerCase()), forbidden);
  }
});
