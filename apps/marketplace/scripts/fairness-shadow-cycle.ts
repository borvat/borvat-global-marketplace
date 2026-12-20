/**
 * One isolated NL fairness shadow cycle with fake data only.
 *
 * Usage: node scripts/fairness-shadow-cycle.ts <jsonl-output-path>
 *
 * Calculates and persists one audit record. It does not touch catalog,
 * search, buy-box visibility, penalties, closure, or funds.
 */
import { runShadowCycle } from "../src/lib/fairness/shadow-persistence.ts";
import type { ShadowOffer } from "../src/lib/fairness/shadow.ts";
import { JsonlShadowDecisionStore } from "./fairness-shadow-file-store.ts";

const outputPath = process.argv[2];
if (!outputPath) {
  console.error("usage: node scripts/fairness-shadow-cycle.ts <jsonl-output-path>");
  process.exit(2);
}

const fakeOffers: ShadowOffer[] = [
  {
    offerId: "fake-offer-documented",
    ownerAccountId: "fake-owner-a",
    sellerId: "fake-seller-a",
    published: true,
    availableQuantity: 7,
    deliveredPriceCents: 2495,
    provenDeliveryDays: 2,
    sellerReturnRate: 0.02,
    deliveredOrders: 120,
    sampledStoreRating: 4.6,
    sampledRatingCount: 24,
    vipSubscription: "standard",
  },
  {
    offerId: "fake-offer-unknown-shipping",
    ownerAccountId: "fake-owner-b",
    sellerId: "fake-seller-b",
    published: true,
    availableQuantity: 7,
    deliveredPriceCents: 2495,
    provenDeliveryDays: null,
    sellerReturnRate: 0.02,
    deliveredOrders: 120,
    sampledStoreRating: 4.6,
    sampledRatingCount: 24,
    vipSubscription: "vip_plus",
    sponsored: true,
  },
  {
    offerId: "fake-offer-unpublished",
    ownerAccountId: "fake-owner-c",
    sellerId: "fake-seller-c",
    published: false,
    availableQuantity: 7,
    deliveredPriceCents: 100,
    provenDeliveryDays: 1,
    sellerReturnRate: 0,
    deliveredOrders: 120,
    sampledStoreRating: 5,
    sampledRatingCount: 24,
    vipSubscription: "standard",
  },
];

const store = new JsonlShadowDecisionStore(outputPath);
const result = await runShadowCycle(store, {
  cycleId: "nl-shadow-fake-cycle-2026-12-18-01",
  recordedAt: "2026-12-18T00:00:00.000Z",
  rotationSeed: "nl-2026-W51",
  offers: fakeOffers,
});
const records = await store.list();
console.log(
  JSON.stringify(
    {
      ...result,
      persistedRecords: records.length,
      persistedDecisionIds: records.map((record) => record.decisionId),
      fakeDataOnly: true,
    },
    null,
    2,
  ),
);
