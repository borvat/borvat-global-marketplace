import assert from "node:assert/strict";
import test from "node:test";
import {
  decideTrustBadge,
  TRUST_CRITERIA,
  isBadgeDisplayable,
  scopedBadge,
} from "../src/lib/trust/domain";
import { approvedOfferFromTrustedRecord } from "../src/lib/reels/vip";
import { assertOfferSellable, assertVipGenerationAllowed } from "../src/lib/reels/domain";
import { reelPromotionDecision } from "../src/lib/inventory/domain";
const now = new Date("2026-12-20T13:00:00Z");
const before = "2026-12-19T13:00:00+01:00",
  after = "2026-12-21T11:00:00.123456+01:00";
const badTimes = [
  "garbage",
  "",
  "2027-02-29T00:00:00Z",
  "2027-01-03",
  "2027-01-02T03:04:05",
  "2027-01-02T05:33:48+27:30",
];
const badge = {
  sellerId: "seller",
  commerceSellerId: "shop",
  active: true,
  criteria: [...TRUST_CRITERIA],
  expiresAt: after,
};
const approval = {
  seller_id: "seller",
  commerce_seller_id: "shop",
  product_id: "product",
  offer_id: "offer",
  sku_id: "sku",
  variant_name: "Blue",
  pack_quantity: 3,
  title: "Beker",
  description: null,
  image_url: null,
  price_cents: 1295,
  stock_quantity: 3,
  offer_state: "published" as const,
  highlights: [],
  approved_claims: [],
  pre_purchase_answer: null,
  approved_at: before,
  approved_until: after,
};
test("badge display requires a valid expiry, issuer scope and exactly five independently named criteria", () => {
  assert.ok(isBadgeDisplayable(badge, now));
  assert.ok(scopedBadge(badge, { sellerId: "seller", commerceSellerId: "shop" }, now));
  assert.ok(!scopedBadge(badge, {}, now));
  assert.ok(!scopedBadge(badge, { sellerId: "seller", commerceSellerId: "other" }, now));
  assert.ok(!scopedBadge(badge, { sellerId: "other", commerceSellerId: "shop" }, now));
  for (const expiresAt of badTimes) assert.ok(!isBadgeDisplayable({ ...badge, expiresAt }, now));
  assert.ok(!isBadgeDisplayable(badge, new Date(NaN)));
  assert.ok(!isBadgeDisplayable({ ...badge, active: "false" as never }, now));
  assert.ok(!isBadgeDisplayable({ ...badge, sellerId: " " }, now));
  assert.ok(!isBadgeDisplayable({ ...badge, criteria: [...badge.criteria, "identity"] }, now));
  assert.ok(!isBadgeDisplayable({ ...badge, criteria: badge.criteria.join(",") as never }, now));
});
test("future, incomplete or malformed verifications cannot earn trust", () => {
  const valid = TRUST_CRITERIA.map((criterion) => ({
    criterion,
    status: "verified" as const,
    verifiedBy: "staff",
    verifiedAt: before,
    expiresAt: after,
    evidenceRef: "doc",
    revokedAt: null,
  }));
  assert.ok(decideTrustBadge(valid, now).active);
  for (const change of [
    { verifiedAt: after },
    { verifiedAt: "bad" },
    { evidenceRef: " " },
    { verifiedBy: " " },
    { revokedAt: "" },
  ]) {
    assert.ok(!decideTrustBadge([{ ...valid[0], ...change }, ...valid.slice(1)], now).active);
  }
});
test("a signed-in seller still needs current, typed approval facts", () => {
  assert.equal(approvedOfferFromTrustedRecord(approval, "seller", now).packQuantity, 3);
  for (const data of [
    { approved_at: after },
    { approved_at: "no" },
    { price_cents: "1295" },
    { pack_quantity: 0 },
    { stock_quantity: NaN },
    { sku_id: " " },
    { approved_claims: "claim" },
    { approved_until: now.toISOString() },
    ...badTimes.map((approved_until) => ({ approved_until })),
  ]) {
    assert.throws(() =>
      approvedOfferFromTrustedRecord({ ...approval, ...data } as never, "seller", now),
    );
  }
  assert.throws(() => approvedOfferFromTrustedRecord(approval, "seller", new Date(NaN)));
});
test("stock and allowance must be finite whole units and seller, variant and pack cannot change", () => {
  const source = approvedOfferFromTrustedRecord(approval, "seller", now);
  const reel = {
    sellerId: "seller",
    commerceSellerId: "shop",
    offerId: "offer",
    productId: "product",
    skuId: "sku",
    variantName: "Blue",
    packQuantity: 3,
    priceCentsSnapshot: 1295,
  };
  assert.equal(assertOfferSellable(reel, source).offerId, "offer");
  for (const data of [
    { sellerId: "other" },
    { commerceSellerId: "other" },
    { variantName: "Yellow" },
    { packQuantity: 2 },
    { stock: NaN },
    { stock: 0.5 },
  ]) {
    assert.throws(() => assertOfferSellable(reel, { ...source, ...data }));
  }
  for (const v of [0.5, -1, NaN]) {
    assert.throws(() => assertOfferSellable(reel, source, v));
    assert.throws(() =>
      assertVipGenerationAllowed({
        tier: "vip",
        sellerId: "seller",
        active: true,
        generationsUsedThisMonth: v,
        monthlyGenerationLimit: 6,
      }),
    );
    assert.ok(
      !reelPromotionDecision({
        snapshot: {
          ...reel,
          availableQuantity: v,
          priceCents: 1295,
          offerState: "published",
          isLowStock: false,
        },
        reelPriceCentsSnapshot: 1295,
      }).promoting,
    );
  }
});
