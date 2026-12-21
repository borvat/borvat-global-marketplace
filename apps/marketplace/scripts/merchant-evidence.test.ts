import assert from "node:assert/strict";
import test from "node:test";
import { scoreAdCandidate, type AdCandidate } from "../src/lib/ads/ranking";
import { estimateSourcingLot, formatEuroCents } from "../src/lib/sourcing/estimate";
import { vipUsage } from "../src/lib/vip/plans";

const dormant: AdCandidate = {
  campaignId: "01",
  offerId: "sku-one",
  offerState: "published",
  availableQuantity: 3,
  status: "approved_paused",
  dailyBudgetCents: 2,
  metrics: {
    source: "server_aggregate",
    reviewCount: 8,
    ratingAverage: 3.91,
    deliveredOrders: 101,
    returnedOrders: 4,
  },
};
test("rank preview rounds the complete score like the SQL expression, not each component twice", () => {
  const rank = scoreAdCandidate(dormant);
  assert.equal(rank.total, 73.04);
  assert.equal(rank.canServe, false);
});
test("fractional quantities, invalid identifiers or unconfirmed budgets cannot qualify", () => {
  for (const patch of [
    { availableQuantity: Infinity },
    { availableQuantity: 0.1 },
    { campaignId: "" },
    { offerId: " " },
    { dailyBudgetCents: -1 },
    { dailyBudgetCents: 50_001 },
    { dailyBudgetCents: 1.9 },
  ]) {
    const rank = scoreAdCandidate({ ...dormant, ...patch });
    assert.equal(rank.eligible, false);
    assert.equal(rank.canServe, false);
  }
  assert.equal(
    scoreAdCandidate({ ...dormant, metrics: { ...dormant.metrics, reviewCount: 1e19 } }).components
      .quality,
    0,
  );
});
const lot = {
  moq: 1,
  readyStockQuantity: 40,
  certificateStatus: "verified",
  unitPriceCents: 1200,
  freightCentsPerUnit: 100,
  dutyCentsPerUnit: 100,
  insuranceCentsPerUnit: 0,
  handlingCentsPerUnit: 0,
  warehousingCentsPerUnit: 0,
  platformFeeCentsPerUnit: 0,
  paymentFeeCentsPerUnit: 0,
  targetSalePriceCents: 1300,
};
test("negative results remain visible, unknown, fractional or unsafe costs cannot become a margin", () => {
  assert.equal(estimateSourcingLot(lot).profitCentsPerUnit, -100);
  assert.match(formatEuroCents(-100), /^-€1\.00$/);
  for (const n of [0.2, Infinity, -1, Number.MAX_SAFE_INTEGER]) {
    const result = estimateSourcingLot({ ...lot, handlingCentsPerUnit: n });
    assert.equal(result.proven, false);
    assert.equal(result.profitCentsPerUnit, null);
    assert.equal(result.marginPercent, null);
  }
  assert.equal(estimateSourcingLot({ ...lot, targetSalePriceCents: 0 }).marginPercent, null);
});
test("invalid minimums and contradictory certificate counts are never ready", () => {
  for (const delta of [
    { moq: 0 },
    { moq: 0.5 },
    { readyStockQuantity: 1.5 },
    { evidenceTotalCount: 2, evidenceVerifiedCount: 1 },
    { evidenceVerifiedCount: 1, evidenceTotalCount: 0 },
    { evidenceTotalCount: 0, evidenceVerifiedCount: 0 },
    { evidenceTotalCount: 1 },
  ]) {
    const result = estimateSourcingLot({ ...lot, ...delta });
    assert.equal(result.readyForSeller, false);
    assert.equal(result.canOrder, false);
  }
});
const period = {
  active: true,
  plan_code: "vip",
  tier: "vip",
  monthly_generation_limit: 30,
  generations_used_this_month: 6,
  current_period_start: "2026-12-01T10:00:00Z",
  current_period_end: "2027-01-01T10:00:00Z",
};
const instant = new Date("2026-12-15T10:00:00Z");
test("a missing, suspended, ambiguous, not started or expired VIP period has no usable allowance", () => {
  for (const delta of [
    { active: false },
    { plan_code: "other" },
    { tier: "standard" },
    { monthly_generation_limit: 90 },
    { generations_used_this_month: -1 },
    { generations_used_this_month: 0.8 },
    { current_period_end: null },
    { current_period_end: "nonsense" },
    { current_period_start: "2026-12-16T00:00:00Z" },
    { current_period_end: "2026-12-15T10:00:00Z" },
    { current_period_start: null },
  ]) {
    const usage = vipUsage({ ...period, ...delta }, instant);
    assert.equal(usage.active, false);
    assert.equal(usage.remaining, 0);
    assert.equal(usage.remainingBatches, 0);
  }
  assert.equal(vipUsage(period, instant).remainingBatches, 8);
  assert.equal(
    vipUsage({ ...period, plan_code: "vip_plus", monthly_generation_limit: 90 }, instant)
      .remainingBatches,
    28,
  );
});
