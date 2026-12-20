import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  decideBattery,
  rankShadowOffers,
  FAIRNESS_EFFECTS,
  BUY_BOX_WEIGHTS,
  type ShadowOffer,
} from "../src/lib/fairness/shadow.ts";
import {
  buildShadowDecisionRecord,
  runShadowCycle,
  InMemoryShadowDecisionStore,
} from "../src/lib/fairness/shadow-persistence.ts";
import { JsonlShadowDecisionStore } from "./fairness-shadow-file-store.ts";

const shop: ShadowOffer = {
  offerId: "offer-1",
  ownerAccountId: "owner-a",
  sellerId: "shop-a",
  published: true,
  availableQuantity: 10,
  deliveredPriceCents: 2000,
  provenDeliveryDays: 2,
  sellerReturnRate: 0.03,
  deliveredOrders: 75,
  sampledStoreRating: 4.7,
  sampledRatingCount: 34,
  vipSubscription: "standard",
};
const rival = { ...shop, offerId: "offer-2", sellerId: "shop-b", ownerAccountId: "owner-b" };
const input = {
  cycleId: "NL-2026-51",
  recordedAt: "2026-12-20T13:00:00.000Z",
  rotationSeed: "proposed-week-51",
  offers: [shop, rival],
};

test("a cycle is independent of page order and commercial privileges, including audit deduplication", async () => {
  const store = new InMemoryShadowDecisionStore();
  const first = await runShadowCycle(store, input);
  const retry = await runShadowCycle(store, {
    ...input,
    offers: [
      { ...rival, vipSubscription: "vip_plus", sponsored: true, ownerAccountId: "owner-a" },
      { ...shop, ownerAccountId: "owner-b" },
    ],
  });
  assert.deepEqual(retry.rankedOfferIds, first.rankedOfferIds);
  assert.equal(first.decisionId, retry.decisionId);
  assert.equal(retry.inserted, false);
  assert.equal((await store.list()).length, 1);
  assert.ok(Object.isFrozen(FAIRNESS_EFFECTS));
  assert.ok(Object.isFrozen(BUY_BOX_WEIGHTS));
});

test("inconsistent evidence cannot earn trust or enter a ranking", () => {
  assert.throws(() => rankShadowOffers([shop, shop], input.rotationSeed), /invalid_shadow/);
  for (const patch of [
    { deliveredPriceCents: Infinity },
    { provenDeliveryDays: NaN },
    { availableQuantity: 0.8 },
    { sellerReturnRate: -1 },
    { sampledStoreRating: 5.1 },
    { sampledRatingCount: -1 },
    { deliveredOrders: 3.4 },
    { published: "false" as never },
  ])
    assert.throws(
      () => rankShadowOffers([{ ...shop, ...patch }], input.rotationSeed),
      /invalid_shadow/,
    );
  assert.throws(
    () =>
      decideBattery({
        deliveredOrders: 100,
        onTimeRate: 1.9,
        cancellationRate: -1,
        sellerReturnRate: 0,
        respondsWithinBusinessDay: true,
        documentsCurrent: true,
        trustBadgeActive: true,
        vipSubscription: "vip_plus",
      }),
    /invalid_shadow/,
  );
  assert.throws(() => buildShadowDecisionRecord({ ...input, recordedAt: "yesterday" }));
});

test("concurrent writers through separate JSONL stores persist one complete record without dropping another decision", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "borvat-shadow-replay-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, "trial.jsonl");
  const stores = Array.from({ length: 12 }, () => new JsonlShadowDecisionStore(path));
  const results = await Promise.all(
    stores.map((store, index) =>
      runShadowCycle(store, { ...input, cycleId: "cycle-" + (index % 2) }),
    ),
  );
  assert.equal(results.filter((r) => r.inserted).length, 2);
  assert.equal((await stores[0].list()).length, 2);
  const raw = await readFile(path, "utf8");
  const record = JSON.parse(raw.split("\n")[0]);
  record.audit.scores[0].total = 999;
  await writeFile(path, JSON.stringify(record) + "\n");
  await assert.rejects(stores[0].list(), /invalid_shadow_record/);
  await assert.rejects(runShadowCycle(stores[0], input), /invalid_shadow_record/);
  assert.equal(await readFile(path, "utf8"), JSON.stringify(record) + "\n");
});

test("an in-memory caller cannot mutate the persisted decision through the returned handle", async () => {
  const store = new InMemoryShadowDecisionStore();
  const record = buildShadowDecisionRecord(input);
  const saved = await store.append(record);
  const retry = await store.append(saved.record);
  retry.record.audit.scores[0].total = -100;
  assert.ok((await store.list())[0].audit.scores[0].total >= 0);
});

test("rotation keeps a visible tie group and deterministic eligibility for a 4,000-offer synthetic comparison", () => {
  const many = Array.from({ length: 4000 }, (_, i) => ({ ...shop, offerId: "a" + i }));
  const before = rankShadowOffers(many, input.rotationSeed);
  const after = rankShadowOffers([...many].reverse(), input.rotationSeed);
  assert.equal(before.rankedOfferIds.length, 4000);
  assert.deepEqual(before.rankedOfferIds, after.rankedOfferIds);
  assert.ok(before.scores.every((s) => s.tieGroup !== null));
});
