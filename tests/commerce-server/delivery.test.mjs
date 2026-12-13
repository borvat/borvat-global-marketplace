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

test("a second shop's delayed stock reply cannot freeze the old price from the first shop", async (t) => {
  const h = paymentHarness(t),
    store = h.store,
    id = cart.lines[0].offerId;
  const second = store.receivers["TEST-B"],
    read = second.availability;
  second.availability = async () => {
    second.availability = read;
    const draft = store.setPrice(
      h.seller,
      id,
      2075,
      store.operatorOffers(h.seller)[0].version,
    );
    const submission = store.submitOffer(h.seller, id, draft.version);
    store.reviewOffer(h.admin, id, submission.version, "publish");
    return read();
  };
  await assert.rejects(store.quote(h.guest, cart), /QUOTE_CHANGED/);
  assert.equal(h.count("SELECT count(*) FROM quotes"), 0);
  assert.equal((await store.quote(h.guest, cart)).totalCents, 8150);
  assert.equal(h.count("SELECT count(*) FROM orders"), 0);
});
test("a store suspension, change of checkout policy or ended session during stock reads prevent stale quotes", async (t) => {
  const h = paymentHarness(t),
    store = h.store;
  const second = store.receivers["TEST-B"],
    read = second.availability;
  for (const [effect, expected] of [
    [
      () => store.approve(h.admin, "seller-a", "suspended"),
      /OFFER_UNAVAILABLE/,
    ],
    [() => (store.checkoutPolicy = "separate"), /QUOTE_CHANGED/],
    [
      () => store.logout(h.guest),
      /AUTH_REQUIRED/,
    ],
  ]) {
    store.checkoutPolicy = "combined";
    store.approve(h.admin, "seller-a", "approved");
    second.availability = async () => {
      effect();
      return read();
    };
    await assert.rejects(store.quote(h.guest, cart), expected);
    assert.equal(h.count("SELECT count(*) FROM quotes"), 0);
  }
});
test("a receiver that no longer supports the quoted SKU blocks a new order and leaves an earlier accepted receipt replayable", async (t) => {
  const h = paymentHarness(t),
    store = h.store;
  const first = await store.quote(h.guest, cart),
    second = await store.quote(h.guest, cart);
  const old = { quoteId: first.id, checkout, idempotencyKey: "old-receipt" };
  const placed = store.place(h.guest, old);
  store.receivers["TEST-A"].supportsOffer = () => false;
  assert.throws(
    () =>
      store.place(h.guest, {
        quoteId: second.id,
        checkout,
        idempotencyKey: "new-order",
      }),
    /OFFER_BINDING_REQUIRED/,
  );
  assert.equal(store.place(h.guest, old).id, placed.id);
  assert.equal(h.count("SELECT count(*) FROM orders"), 1);
});
