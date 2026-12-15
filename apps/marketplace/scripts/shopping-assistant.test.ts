import assert from "node:assert/strict";
import test from "node:test";
import { createCommercialDemoAdapter, type DemoOffer } from "../src/lib/commercial/demo-adapter";
import { relatedReason, listProducts } from "../src/lib/commercial/product-listing";
import { pairedItems, pairEstimate, exactProductPath } from "../src/lib/commercial/shopping-pairs";
import { buyerLocation } from "../src/lib/commercial/buyer-discovery";
import { listReview } from "../src/lib/commercial/list-pricing";
import { listItem } from "../src/lib/commercial/shopping-lists";
import { memoryTestStorage } from "../src/lib/commercial/test-storage";
import { shoppingCopy } from "../src/lib/commercial/shopping-copy";
import { COUNTRIES, LANGUAGES } from "../../../packages/markets/index.mjs";

function data() {
  const shop = createCommercialDemoAdapter();
  shop.restore(memoryTestStorage());
  return shop.getSnapshot();
}

test("The pair total agrees with a separate two-item list for each product, selected offer, shop policy, destination and display language", () => {
  const snapshot = data();
  let count = 0;
  for (const checkoutPolicy of ["combined", "separate"] as const) {
    for (const country of COUNTRIES) {
      for (const language of LANGUAGES) {
        const rows = listProducts(snapshot, {
          category: "Alles",
          query: "",
          sort: "title",
          country,
          language,
        });
        for (const row of rows) {
          for (const first of row.offers) {
            const pairs = pairedItems(rows, row, first, country, checkoutPolicy);
            assert.ok(pairs.length <= 8);
            for (const item of pairs) {
              const next = item.offer;
              assert.ok(item.product.id !== row.product.id);
              assert.ok(next.availabilityExample > 0 && first.availabilityExample > 0);
              assert.equal(item.pair.reason, relatedReason(row.product, item.product));
              assert.equal(shoppingCopy[item.pair.reason].length, 4);
              const result = listReview({ ...snapshot, checkoutPolicy }, country, [
                listItem(first, 1),
                listItem(next, 1),
              ]);
              assert.ok(result?.standalone);
              assert.equal(item.pair.totalCents, result.standalone.total);
              assert.equal(item.pair.shippingCents, result.standalone.shipping);
              assert.equal(item.pair.orders, result.standalone.agreements.length);
              const link = buyerLocation(exactProductPath(next, country, language));
              assert.equal(link.offerId, next.id);
              assert.equal(link.productId, item.product.id);
              assert.equal(link.skuId, next.skuId);
              assert.equal(link.language, language);
              assert.equal(link.country, country);
              assert.ok(link.withDelivery);
              count++;
            }
          }
        }
      }
    }
  }
  assert.ok(count > 1200);
  assert.deepEqual(snapshot.cart, []);
});

test("The chosen shop stays fixed and the second offer may only change seller for an identical pack when the combined total improves", () => {
  const snap = data();
  const rows = listProducts(snap, { category: "Alles", query: "", sort: "price", country: "NL" });
  const product = rows.find((row) => row.product.id === "prd_026")!;
  const first = { ...product.offer, sellerId: "demo-a", priceCents: 3600 };
  const next = rows.find((row) => row.product.id === "prd_025")!;
  const cheap = { ...next.offer, id: "cheapest", sellerId: "demo-b", priceCents: 1750 };
  const together = { ...cheap, id: "same", sellerId: "demo-a", priceCents: 1800 };
  const otherPack = {
    ...together,
    id: "unrelated",
    packQuantity: 2,
    skuId: "different",
    priceCents: 500,
  };
  const selected = { ...product, offers: [first] };
  const options = [cheap, together, otherPack];
  const offers = () =>
    pairedItems(
      [selected, { ...next, offer: cheap, offers: options }],
      selected,
      first,
      "NL",
      "separate",
    );
  assert.equal(offers()[0].offer.id, together.id);
  assert.equal(offers()[0].pair.totalCents, 5400);
  assert.equal(offers()[0].pair.shippingCents, 0);
  together.availabilityExample = 0;
  assert.equal(offers()[0].offer.id, "cheapest");
  assert.equal(offers()[0].pair.totalCents, 6340);
  assert.equal(offers()[0].pair.orders, 2);
  assert.equal(pairEstimate(first, { ...cheap, countries: ["DE"] }, "NL", "separate"), null);
  assert.equal(pairEstimate(first, { ...cheap, state: "draft" }, "NL", "separate"), null);
  assert.equal(pairEstimate(first, { ...first, id: "copy" }, "NL", "combined"), null);
  const regional: DemoOffer = { ...first, rates: { NL: { id: "regional", revision: 2 } } };
  assert.equal(pairEstimate(regional, cheap, "NL", "combined"), null);
  assert.equal(
    pairEstimate(regional, { ...together, availabilityExample: 1 }, "NL", "separate"),
    null,
  );
  const priced = pairEstimate(regional, cheap, "NL", "separate")!;
  assert.equal(priced.shippingCents, 645 + 495);
  assert.equal(priced.totalCents, 3600 + 1750 + 645 + 495);
  assert.deepEqual(pairedItems(rows, selected, { ...first }, "NL", "separate"), []);
});
