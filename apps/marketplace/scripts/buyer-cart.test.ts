import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  nextQuantity,
  cartView,
  cartAction,
  productSearch,
  linkedOffer,
} from "../src/lib/catalog/buyer-cart";
const product = {
  id: "p",
  price_cents: 1395,
  seller_id: "s",
  stock: 4,
  is_active: true,
  is_draft: false,
};
const base = { id: "line", quantity: 2, products: product };
const reel = {
  offerId: "o",
  id: "r",
  productId: "p",
  sellerId: "s",
  priceCentsSnapshot: 1395,
  packQuantity: 3,
  variantName: "Blue",
};
test("cart additions recheck seller, total quantity, active status, exact price, and current stock", () => {
  assert.equal(nextQuantity(product, product, 2, 2), 4);
  for (const changed of [
    { stock: 3 },
    { seller_id: "s2" },
    { id: "other" },
    { price_cents: 1396 },
    { is_active: false },
    { is_draft: true },
    { price_cents: "1395" },
  ]) {
    assert.throws(() => nextQuantity(product, { ...product, ...changed } as typeof product, 2, 2));
  }
  for (const v of [0, -5, 1.2, Infinity, NaN])
    assert.throws(() => nextQuantity(product, product, 0, v));
  assert.throws(() => nextQuantity(product, null, 1, 1));
});
test("unavailable rows still allow removal and never enter an unqualified total", () => {
  assert.deepEqual(cartView([base]), { subtotal: 2790, count: 2, unavailable: 0 });
  for (const products of [
    null,
    { ...product, is_draft: true },
    { ...product, stock: 1 },
    { ...product, price_cents: NaN },
  ]) {
    assert.deepEqual(cartView([base, { ...base, id: "line2", products }]), {
      subtotal: 2790,
      count: 4,
      unavailable: 1,
    });
  }
  assert.throws(() => cartView([{ ...base, quantity: 0.5 }]));
  assert.throws(() =>
    cartView([{ ...base, products: { ...product, price_cents: Number.MAX_SAFE_INTEGER } }]),
  );
  assert.equal(cartAction({ ...base, products: null }, 0), "remove");
  assert.equal(cartAction({ ...base, products: { ...product, stock: 1 } }, 1), "reduce");
  assert.throws(() => cartAction({ ...base, products: { ...product, stock: 1 } }, 3));
  assert.throws(() => cartAction({ ...base, products: null }, 1));
});
test("linked video details require the exact owner and cited product at the shown price", () => {
  for (const bad of [
    { blocked: true },
    { blocked: false, offer: "o" },
    { ...productSearch({ reel: "r" }), country: "FR", lang: "fr" },
    { offer: null },
    { offer: ["o", "q"] },
    { offer: "" },
    { reel: "r" },
    { offer: "o", reel: 7 },
    { offer: "o", reel: "" },
  ])
    assert.equal(productSearch(bad).blocked, true);
  assert.deepEqual(productSearch({ lang: "nl" }), {});
  const q = productSearch({ offer: "o", reel: "r" });
  assert.equal(linkedOffer(q, product, [reel]), reel);
  for (const diff of [
    { sellerId: "other" },
    { productId: "other" },
    { priceCentsSnapshot: 1495 },
    { id: "wrong" },
    { offerId: "other" },
    { packQuantity: 0 },
  ]) {
    assert.equal(linkedOffer(q, product, [{ ...reel, ...diff }]), null);
  }
  assert.equal(linkedOffer(q, product, []), null);
  assert.equal(linkedOffer(q, product, [reel, reel]), null);
});
test("legacy cart and header carry no unproven shipping quote or unscoped buyer list", () => {
  const read = (name: string) => readFileSync(new URL("../src/" + name, import.meta.url), "utf8");
  const cart = read("routes/cart.tsx"),
    header = read("components/site-header.tsx");
  assert.doesNotMatch(
    cart,
    /Gratis verzending|total >= 2000|\b495\b|onClick=[\s\S]*navigate\(\{ to: "\/checkout"/,
  );
  assert.doesNotMatch(cart, /getSession\(/);
  assert.ok(header.includes("useVerifiedBuyer"));
  assert.ok(cart.includes("useVerifiedBuyer"));
  assert.equal(
    read("routes/_authenticated/checkout.tsx").includes("const CHECKOUT_ENABLED = false"),
    true,
  );
});
