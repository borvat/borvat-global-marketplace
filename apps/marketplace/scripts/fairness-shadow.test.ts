import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  advanceDeclineCounter,
  attributeDelay,
  decideBattery,
  FAIRNESS_EFFECTS,
  rankShadowOffers,
  type ShadowOffer,
} from "../src/lib/fairness/shadow.ts";
import {
  InMemoryShadowDecisionStore,
  runShadowCycle,
} from "../src/lib/fairness/shadow-persistence.ts";
import { JsonlShadowDecisionStore } from "./fairness-shadow-file-store.ts";

const base: ShadowOffer = {
  offerId: "offer-a",
  ownerAccountId: "borvat-owner-account",
  sellerId: "seller-a",
  published: true,
  availableQuantity: 7,
  deliveredPriceCents: 2495,
  provenDeliveryDays: 2,
  sellerReturnRate: 0.02,
  deliveredOrders: 120,
  sampledStoreRating: 4.6,
  sampledRatingCount: 24,
  vipSubscription: "standard",
};

test("owner identity swap between identical offers changes nothing", () => {
  const borvat = { ...base, offerId: "offer-1", ownerAccountId: "borvat-owner-account" };
  const trader = { ...base, offerId: "offer-2", ownerAccountId: "trader-owner-account" };
  const before = rankShadowOffers([borvat, trader], "nl-2026-W51");
  const swapped = rankShadowOffers(
    [
      { ...borvat, ownerAccountId: "trader-owner-account" },
      { ...trader, ownerAccountId: "borvat-owner-account" },
    ],
    "nl-2026-W51",
  );
  assert.deepEqual(swapped.rankedOfferIds, before.rankedOfferIds);
  assert.deepEqual(
    swapped.scores.map((s) => [s.offerId, s.total, s.components, s.rotationKey]),
    before.scores.map((s) => [s.offerId, s.total, s.components, s.rotationKey]),
  );
  assert.ok(before.scores.every((s) => s.tieGroup !== null));
});

test("eligibility before ranking: unpublished and out-of-stock never enter", () => {
  const audit = rankShadowOffers(
    [
      base,
      { ...base, offerId: "draft", published: false, deliveredPriceCents: 100 },
      { ...base, offerId: "empty", availableQuantity: 0, deliveredPriceCents: 100 },
    ],
    "seed",
  );
  assert.deepEqual(audit.rankedOfferIds, ["offer-a"]);
  assert.equal(audit.scores.find((s) => s.offerId === "draft")?.eligible, false);
  assert.equal(audit.scores.find((s) => s.offerId === "empty")?.eligible, false);
});

test("VIP and sponsored carry no buy-box weight; unproven is not zero", () => {
  const plain = rankShadowOffers([base], "seed").scores[0];
  const vip = rankShadowOffers([{ ...base, vipSubscription: "vip_plus", sponsored: true }], "seed")
    .scores[0];
  assert.equal(vip.total, plain.total);

  const small = rankShadowOffers(
    [{ ...base, sampledStoreRating: 5, sampledRatingCount: 3, deliveredOrders: 30 }],
    "seed",
  ).scores[0];
  assert.ok(small.unproven.includes("storeRating"));
  assert.equal(small.components.storeRating, null);
});

test("unknown shipping never beats documented shipping on identical offers", () => {
  const unknown = { ...base, offerId: "unknown-shipping", provenDeliveryDays: null };
  for (const days of [1, 2, 7, 14]) {
    const documented = { ...base, offerId: "documented-shipping", provenDeliveryDays: days };
    const audit = rankShadowOffers([unknown, documented], "seed");
    const unknownScore = audit.scores.find((s) => s.offerId === "unknown-shipping");
    const documentedScore = audit.scores.find((s) => s.offerId === "documented-shipping");
    assert.ok(unknownScore && documentedScore);
    // «غير مثبت» stays unproven in the audit, capped only for ranking.
    assert.equal(unknownScore.components.provenShipping, null);
    assert.ok(unknownScore.unproven.includes("provenShipping"));
    assert.ok(unknownScore.comparisonCaps.provenShipping !== undefined);
    assert.ok(unknownScore.total <= documentedScore.total);
    assert.equal(audit.rankedOfferIds[0], "documented-shipping");
  }
  // With no documented competitor, unknown shipping is simply excluded.
  const alone = rankShadowOffers([unknown], "seed").scores[0];
  assert.deepEqual(alone.comparisonCaps, {});
  assert.ok(alone.unproven.includes("provenShipping"));
});

test("audit records rule version, decisive inputs, and zero effects", () => {
  const audit = rankShadowOffers([base], "seed");
  assert.equal(audit.country, "NL");
  assert.equal(audit.mode, "shadow_monitoring");
  assert.ok(audit.ruleVersion.length > 0);
  assert.equal(audit.decisiveInputs[0].deliveredPriceCents, 2495);
  assert.deepEqual(audit.effects, {
    changesVisibility: false,
    appliesPenalty: false,
    closesStore: false,
    freezesFunds: false,
  });
});

test("gold is earned, VIP is tools only, BORVAT does not start gold", () => {
  const weak = decideBattery({
    deliveredOrders: 5,
    onTimeRate: null,
    cancellationRate: null,
    sellerReturnRate: null,
    respondsWithinBusinessDay: null,
    documentsCurrent: true,
    trustBadgeActive: false,
    vipSubscription: "vip_plus",
  });
  assert.equal(weak.level, "new");
  assert.equal(weak.bars, 1);
  assert.equal(weak.goldStar, false);

  const gold = decideBattery({
    deliveredOrders: 500,
    onTimeRate: 0.98,
    cancellationRate: 0.01,
    sellerReturnRate: 0.02,
    respondsWithinBusinessDay: true,
    documentsCurrent: true,
    trustBadgeActive: true,
    vipSubscription: "standard",
  });
  assert.equal(gold.level, "gold");
  assert.equal(gold.goldStar, true);
});

test("battery bars and decline counter are separate; grace breaks sequence", () => {
  // New seller, one bar, one decline week: counter 1, no closure candidate.
  assert.equal(advanceDeclineCounter(0, "decline").counter, 1);
  assert.equal(advanceDeclineCounter(0, "decline").closureReviewCandidate, false);
  // decline, decline, grace, decline = 1, not 3.
  let counter = 0;
  for (const week of ["decline", "decline", "documented_grace", "decline"] as const) {
    counter = advanceDeclineCounter(counter, week).counter;
  }
  assert.equal(counter, 1);
  // No orders / small sample neither advance nor reset.
  assert.equal(advanceDeclineCounter(2, "no_orders").counter, 2);
  assert.equal(advanceDeclineCounter(2, "small_sample").counter, 2);
  // Five consecutive declines only flag human/legal review in shadow mode.
  let state = advanceDeclineCounter(0, "decline");
  for (let i = 0; i < 4; i += 1) state = advanceDeclineCounter(state.counter, "decline");
  assert.equal(state.counter, 5);
  assert.equal(state.closureReviewCandidate, true);
  assert.deepEqual(state.effects, FAIRNESS_EFFECTS);
});

test("delay responsibility is attributed before any deduction", () => {
  assert.equal(
    attributeDelay({
      sellerHandedOverOnTime: false,
      carrierDelayed: true,
      warehouseDelayed: false,
    }),
    "seller",
  );
  assert.equal(
    attributeDelay({ sellerHandedOverOnTime: true, carrierDelayed: true, warehouseDelayed: false }),
    "carrier",
  );
  assert.equal(
    attributeDelay({ sellerHandedOverOnTime: true, carrierDelayed: false, warehouseDelayed: true }),
    "borvat_warehouse",
  );
  assert.equal(
    attributeDelay({ sellerHandedOverOnTime: null, carrierDelayed: null, warehouseDelayed: null }),
    "unproven",
  );
});

test("one isolated shadow cycle persists its decision idempotently", async () => {
  const store = new InMemoryShadowDecisionStore();
  const input = {
    cycleId: "nl-shadow-fake-cycle-test",
    recordedAt: "2026-12-18T00:00:00.000Z",
    rotationSeed: "nl-2026-W51",
    offers: [
      base,
      { ...base, offerId: "unknown", ownerAccountId: "other", provenDeliveryDays: null },
    ],
  };
  const first = await runShadowCycle(store, input);
  const second = await runShadowCycle(store, input);
  assert.equal(first.inserted, true);
  assert.equal(second.inserted, false);
  assert.equal(second.decisionId, first.decisionId);
  assert.deepEqual(first.effects, FAIRNESS_EFFECTS);

  const records = await store.list();
  assert.equal(records.length, 1);
  assert.equal(records[0].cycleId, input.cycleId);
  assert.equal(records[0].country, "NL");
  assert.equal(records[0].mode, "shadow_monitoring");
  assert.deepEqual(records[0].audit.rankedOfferIds, first.rankedOfferIds);
  assert.equal(records[0].audit.decisiveInputs.length, 2);
});

test("JSONL store appends once and reads the persisted decision back", async () => {
  const dir = await mkdtemp(join(tmpdir(), "fairness-shadow-"));
  try {
    const path = join(dir, "decisions.jsonl");
    const store = new JsonlShadowDecisionStore(path);
    const input = {
      cycleId: "nl-shadow-fake-cycle-file",
      recordedAt: "2026-12-18T00:00:00.000Z",
      rotationSeed: "seed",
      offers: [base],
    };
    const first = await runShadowCycle(store, input);
    const second = await runShadowCycle(new JsonlShadowDecisionStore(path), input);
    assert.equal(first.inserted, true);
    assert.equal(second.inserted, false);

    const lines = (await readFile(path, "utf8")).trim().split("\n");
    assert.equal(lines.length, 1);
    const persisted = JSON.parse(lines[0]);
    assert.equal(persisted.decisionId, first.decisionId);
    assert.deepEqual(persisted.effects, FAIRNESS_EFFECTS);
    assert.equal(persisted.audit.scores[0].ownerAccountId, base.ownerAccountId);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
