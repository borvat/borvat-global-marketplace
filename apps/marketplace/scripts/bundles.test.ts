import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  packBundleSaving,
  tierPricing,
  type BundleResolution,
  type PublicQuantityTier,
} from "../src/lib/bundles/domain";
import {
  cartLines,
  matchesQuote,
  priceAgreement,
  sellerGroups,
} from "../src/lib/commercial/basket";
import { createCommercialDemoAdapter } from "../src/lib/commercial/demo-adapter";
import { memoryTestStorage } from "../src/lib/commercial/test-storage";

const tier = (over: Partial<PublicQuantityTier> = {}): PublicQuantityTier => ({
  commerceSellerId: "demo-a",
  productId: "prd_001",
  offerId: "demo-offer-1",
  skuId: "sku-prd_001",
  packQuantity: 1,
  baseUnitPriceCents: 3000,
  minQuantity: 2,
  tierUnitPriceCents: 2700,
  availableQuantity: 10,
  isLowStock: false,
  ...over,
});
const loaded = (tiers: PublicQuantityTier[]): BundleResolution => ({
  status: "loaded",
  requestedOfferIds: ["demo-offer-1"],
  tiers,
});
const price = (quantity: number, resolution: BundleResolution, sellerId = "demo-a") =>
  tierPricing({
    offerId: "demo-offer-1",
    sellerId,
    baseUnitPriceCents: 3000,
    quantity,
    availableQuantity: 10,
    resolution,
  });

test("quantity tier applies only when reached, saving is plain arithmetic", () => {
  assert.equal(price(1, loaded([tier()])).unitPriceCents, 3000);
  assert.equal(price(1, loaded([tier()])).nextTier?.addQuantity, 1);
  const applied = price(3, loaded([tier()]));
  assert.equal(applied.unitPriceCents, 2700);
  assert.equal(applied.tierMinQuantity, 2);
  assert.equal(applied.savingCents, 900);
});

test("no fake discounts: foreign seller, above-base, stale base, unloaded resolution", () => {
  assert.equal(price(3, loaded([tier()]), "demo-b").savingCents, 0);
  assert.equal(price(3, loaded([tier({ commerceSellerId: "demo-b" })])).savingCents, 0);
  assert.equal(price(3, loaded([tier({ tierUnitPriceCents: 3100 })])).savingCents, 0);
  assert.equal(price(3, loaded([tier({ baseUnitPriceCents: 2900 })])).savingCents, 0);
  for (const status of ["loading", "unavailable"] as const) {
    assert.equal(
      price(3, { status, requestedOfferIds: ["demo-offer-1"], tiers: [tier()] }).savingCents,
      0,
    );
  }
  assert.equal(
    price(3, { status: "loaded", requestedOfferIds: ["other"], tiers: [tier()] }).savingCents,
    0,
  );
});

test("non-monotonic tiers are dropped, next tier respects stock", () => {
  const tiers = [
    tier({ minQuantity: 2, tierUnitPriceCents: 2500 }),
    tier({ minQuantity: 4, tierUnitPriceCents: 2800 }),
  ];
  assert.equal(price(4, loaded(tiers)).unitPriceCents, 2500);
  const scarce = tierPricing({
    offerId: "demo-offer-1",
    sellerId: "demo-a",
    baseUnitPriceCents: 3000,
    quantity: 1,
    availableQuantity: 1,
    resolution: loaded([tier()]),
  });
  assert.equal(scarce.nextTier, null);
});

test("pack bundle saving only versus same-seller equivalent singles", () => {
  const pack = {
    id: "pack",
    productId: "p",
    sellerId: "demo-a",
    skuId: "pack",
    packQuantity: 2,
    priceCents: 5500,
    availabilityExample: 3,
    state: "published" as const,
  };
  const single = {
    ...pack,
    id: "single",
    skuId: "s",
    packQuantity: 1,
    priceCents: 3000,
    availabilityExample: 5,
  };
  assert.deepEqual(packBundleSaving({ pack, singles: [single] }), {
    equivalentSinglesCents: 6000,
    savingCents: 500,
  });
  assert.equal(
    packBundleSaving({ pack: { ...pack, priceCents: 6000 }, singles: [single] })?.savingCents,
    0,
  );
  assert.equal(packBundleSaving({ pack, singles: [{ ...single, sellerId: "demo-b" }] }), null);
  assert.equal(packBundleSaving({ pack, singles: [{ ...single, availabilityExample: 1 }] }), null);
});

test("cart totals use tier price and shipping once per seller group", () => {
  const shop = createCommercialDemoAdapter();
  shop.restore(memoryTestStorage());
  const snapshot = shop.getSnapshot();
  const offer = snapshot.offers.find((o) => o.id === "demo-offer-6-medium")!;
  const cart = [{ offerId: offer.id, quantity: 2 }];
  const resolution: BundleResolution = {
    status: "loaded",
    requestedOfferIds: [offer.id],
    tiers: [
      tier({
        commerceSellerId: offer.sellerId,
        productId: offer.productId,
        offerId: offer.id,
        skuId: offer.skuId,
        baseUnitPriceCents: offer.priceCents,
        tierUnitPriceCents: 2500,
        availableQuantity: offer.availabilityExample,
      }),
    ],
  };
  const lines = cartLines({ ...snapshot, cart }, "NL", null, resolution);
  assert.equal(lines[0].unitPriceCents, 2500);
  assert.equal(lines[0].lineTotal, 5000);
  const groups = sellerGroups(lines, "NL");
  assert.equal(groups.length, 1);
  assert.equal(groups[0].totals.subtotalCents, 5000);
  assert.equal(groups[0].totals.shippingCents, 0); // unified group reaches free threshold

  const agreement = priceAgreement(lines, "standaard", "NL");
  assert.equal(agreement.bundleSavingCents, (offer.priceCents - 2500) * 2);
  assert.equal(agreement.lines[0].tierMinQuantity, 2);
  const quote = {
    ...agreement,
    id: "quote-test",
    expiresAt: Date.now() + 60_000,
    currency: "EUR",
    tax: "synthetic-native-zero-v1",
  };
  assert.equal(matchesQuote(quote, agreement), true);
  // A server quote that ignores the tier fails closed.
  assert.equal(matchesQuote({ ...quote, bundleSavingCents: 0 }, agreement), false);
  assert.equal(
    matchesQuote(
      { ...quote, lines: quote.lines.map(({ tierMinQuantity: _t, ...line }) => line) },
      agreement,
    ),
    false,
  );
});

test("migration binds tiers to seller snapshot and quotes per seller group", () => {
  const sql = readFileSync(
    new URL(
      "../supabase/migrations/20261217210000_borvat_bundle_quantity_offers.sql",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(sql, /foreign key \(seller_id, offer_id\)/);
  assert.match(sql, /bundle_tier_price_above_base/);
  assert.match(sql, /bundle_tier_not_monotonic/);
  assert.match(sql, /offer_quantity_tiers_public/);
  assert.match(sql, /security_barrier = true/);
  assert.match(sql, /quote_bundle_cart/);
  assert.match(sql, /bundle_quote_order_server_only/);
  assert.match(sql, /group by line ->> 'commerce_seller_id'/);
  assert.doesNotMatch(sql, /grant (insert|update|delete).*offer_quantity_tiers to authenticated/);
});
