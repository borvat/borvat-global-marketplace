import { test } from "node:test";
import assert from "node:assert/strict";
import { paymentHarness, checkout, cart } from "./_payments-support.mjs";
import {
  shippingCents,
  SHIPPING_POLICY,
} from "../../packages/markets/delivery.mjs";

test("the separate checkout policy rejects mixed offers before a stock read and lets each store quote independently", async (t) => {
  const h = paymentHarness(t, { checkoutPolicy: "separate" });
  const reads = t.mock.method(h.store.receivers["TEST-A"], "availability");
  const r = await h.handler(
    h.request("/api/commerce/quote", {
      body: { ...cart, checkoutPolicy: "combined" },
      cookie: h.guest,
    }),
  );
  assert.equal(r.status, 422);
  assert.equal((await r.json()).error, "SEPARATE_CHECKOUT_REQUIRED");
  assert.equal(reads.mock.callCount(), 0);
  assert.equal(h.count("SELECT count(*) FROM quotes"), 0);
  for (const line of cart.lines) {
    const quote = await h.store.quote(h.guest, {
      lines: [line],
      shippingCents: 0,
    });
    assert.equal(quote.checkoutPolicy, "separate");
    assert.equal(quote.shippingPolicy, SHIPPING_POLICY);
    assert.equal(quote.shippingCents, 495);
    assert.equal(quote.totalCents, 4495);
  }
});

test("a policy change invalidates prior unspent quotes and preserves the earlier receipt", async (t) => {
  const h = paymentHarness(t);
  const saved = await h.reservedOrder();
  const old = await h.store.quote(h.guest, cart);
  h.store.checkoutPolicy = "separate";
  assert.throws(
    () =>
      h.store.place(h.guest, {
        quoteId: old.id,
        checkout,
        idempotencyKey: "old-policy",
      }),
    /QUOTE_CHANGED/,
  );
  assert.equal(h.store.order(h.guest, saved.id).checkoutPolicy, "combined");
  assert.equal(h.store.order(h.guest, saved.id).shippingCents, 0);
  assert.equal(h.store.list(h.guest).length, 1);
});

test("one tariff table covers express, standard, exact free threshold and all four destinations", async (t) => {
  assert.equal(shippingCents("standaard", 4999), 495);
  assert.equal(shippingCents("standaard", 5000), 0);
  assert.equal(shippingCents("express", 5000), 795);
  assert.throws(() => shippingCents("express", -1), /INVALID_TEST_TARIFF/);
  const h = paymentHarness(t);
  for (const country of ["NL", "DE", "FR", "BE"]) {
    const q = await h.store.quote(h.guest, {
      ...cart,
      country,
      shippingMethod: "express",
    });
    assert.equal(q.shippingCents, 795);
    assert.equal(q.country, country);
  }
});
