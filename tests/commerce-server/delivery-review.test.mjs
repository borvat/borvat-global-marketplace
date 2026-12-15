import { test } from "node:test";
import assert from "node:assert/strict";
import { checkout, ORIGIN } from "./_payments-support.mjs";
import { start } from "./_lab-support.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
import {
  operatorRates,
  reviewRate,
} from "../../packages/commerce-server/delivery-review.mjs";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import {
  refundCredit,
  testCapture,
} from "../../packages/commerce-server/refunds.mjs";
import {
  deliveryBreakdown,
  matchesInvoiceBasis,
} from "../../packages/markets/test-credit.mjs";
import { validWindow } from "../../packages/markets/delivery-calendar.mjs";

const cart = { lines: [{ offerId: "a1", quantity: 1 }] };
const request = (
  profileId,
  version = 0,
  country = "NL",
  sellerId = "seller-a",
) => ({ sellerId, country, version, action: "propose", profileId });
const review = (x, action = "approve") => ({
  ...x,
  version: x.version + 1,
  action,
});
function approve(h, ...args) {
  const input = request(...args);
  reviewRate(h.s, h.a, input);
  return reviewRate(h.s, h.admin, review(input));
}
function client(s) {
  const handle = createCommerceHandler({ store: s, origin: ORIGIN });
  return (token, body, route = "delivery-rates") =>
    handle(
      new Request(ORIGIN + "/api/commerce/" + route, {
        method: body ? "POST" : "GET",
        headers: {
          origin: ORIGIN,
          "content-type": "application/json",
          cookie: "borvat-test=" + token,
        },
        ...(body && { body: JSON.stringify(body) }),
      }),
    );
}
test("rates require independent review, store and destination ownership and the exact submitted revision", async (t) => {
  const h = start(t);
  const { s, a, b, buyer, admin } = h,
    get = client(s);
  const buyerCatalog = async () =>
    (await (await get(buyer, undefined, "catalog?view=grouped")).json())
      .deliveryRates;
  assert.equal((await get(buyer)).status, 403);
  assert.equal((await get(buyer, request("light"))).status, 403);
  assert.equal((await get(b, request("light"))).status, 403);
  assert.equal((await get(admin, request("light"))).status, 403);
  assert.equal((await get(a, request("light", 0, "GB"))).status, 400);
  assert.equal(
    (await get(a, { ...request("light"), priceCents: 0 })).status,
    422,
  );
  assert.equal((await get(a, request("light"))).status, 200);
  assert.equal((await get(a, request("large"))).status, 409);
  assert.equal((await get(a, review(request("light")))).status, 403);
  assert.equal((await get(admin, review(request("large")))).status, 422);
  assert.deepEqual(await buyerCatalog(), []);
  const myRows = await (await get(b)).json();
  assert.equal(myRows.length, 4);
  assert.ok(
    myRows.every((row) => row.sellerId === "seller-b" && row.version === 0),
  );
  const waiting = await (await get(admin)).json();
  assert.equal(waiting.length, 8);
  assert.deepEqual(
    waiting.filter((x) => x.mayReview).map((x) => x.pending),
    ["light"],
  );
  assert.equal((await get(admin, review(request("light")))).status, 200);
  assert.equal((await get(admin, review(request("light")))).status, 409);
  const first = [
    { sellerId: "seller-a", country: "NL", rate: { id: "light", revision: 2 } },
  ];
  assert.deepEqual(await buyerCatalog(), first);
  assert.equal((await get(a, request("large", 2))).status, 200);
  assert.deepEqual(await buyerCatalog(), first);
  assert.equal(
    (await get(admin, review(request("large", 2), "decline"))).status,
    200,
  );
  assert.deepEqual(await buyerCatalog(), first);
  assert.equal((await get(a, request("base", 4))).status, 200);
  assert.equal(
    (await get(a, review(request("base", 4), "withdraw"))).status,
    200,
  );
  assert.equal((await get(admin, review(request("base", 4)))).status, 409);
  assert.deepEqual(await buyerCatalog(), first);
  const another = new CommerceStore({
    path: s.db.prepare("PRAGMA database_list").get().file,
    receivers: s.receivers,
    checkoutPolicy: "separate",
  });
  try {
    assert.deepEqual(operatorRates(another, a), operatorRates(s, a));
    assert.equal((await another.quote(buyer, cart)).shippingCents, 295);
    approve({ ...h, s: another }, "regional", 6);
    assert.equal((await s.quote(buyer, cart)).shippingCents, 645);
    assert.equal(
      (await s.quote(buyer, { ...cart, country: "BE" })).shippingCents,
      495,
    );
    assert.equal(
      (await s.quote(buyer, { lines: [{ offerId: "b1", quantity: 1 }] }))
        .shippingCents,
      495,
    );
  } finally {
    another.close();
  }
  s.approve(admin, "seller-a", "suspended");
  assert.equal((await get(a, request("large", 8))).status, 403);
  assert.deepEqual(await buyerCatalog(), []);
});
test("stale live terms fail before an order is written, including same-price changes and an update during WMS lookup", async (t) => {
  const h = start(t),
    { s, buyer, a, admin } = h;
  const expensive = { lines: [{ offerId: "a2", quantity: 1 }] };
  const place = (quote) =>
    s.place(buyer, { checkout, idempotencyKey: "stale", quoteId: quote.id });
  const initial = await s.quote(buyer, expensive);
  assert.equal(initial.shippingCents, 0);
  assert.ok(validWindow(initial.deliveryWindow, "NL", "standaard"));
  approve(h, "light");
  assert.throws(() => place(initial), /QUOTE_CHANGED/);
  const second = await s.quote(buyer, expensive);
  assert.equal(second.shippingCents, 0);
  assert.deepEqual(second.deliveryRate, { id: "light", revision: 2 });
  const current = request("included", 2);
  reviewRate(s, a, current);
  const receiver = s.receivers["test-a"];
  const original = receiver.availability;
  receiver.availability = async () => {
    reviewRate(s, admin, review(current));
    return original();
  };
  await assert.rejects(s.quote(buyer, expensive), /QUOTE_CHANGED/);
  receiver.availability = original;
  assert.throws(() => place(second), /QUOTE_CHANGED/);
  assert.equal(s.db.prepare("SELECT COUNT(*) AS n FROM orders").get().n, 0);
  const approved = await s.quote(buyer, {
    ...cart,
    shippingCents: 999,
    deliveryRate: { id: "large", revision: 1 },
    deliveryWindow: {},
  });
  assert.equal(approved.shippingCents, 0);
  assert.equal(approved.deliveryRate.id, "included");
  assert.ok(
    validWindow(
      approved.deliveryWindow,
      "NL",
      "standaard",
      approved.deliveryRate,
    ),
  );
  assert.deepEqual(place(approved).deliveryWindow, approved.deliveryWindow);
});
test("bulky orders remove express and any missing receiver contract prevents a silent fallback", async (t) => {
  const h = start(t),
    { s, buyer } = h;
  approve(h, "large");
  const stock = t.mock.method(s.receivers["test-a"], "availability");
  await assert.rejects(
    s.quote(buyer, { ...cart, shippingMethod: "express" }),
    /DELIVERY_METHOD_UNAVAILABLE/,
  );
  assert.equal(stock.mock.callCount(), 0);
  assert.equal((await s.quote(buyer, cart)).shippingCents, 1295);
  s.checkoutPolicy = "combined";
  await assert.rejects(s.quote(buyer, cart), /SEPARATE_CHECKOUT_REQUIRED/);
  s.checkoutPolicy = "separate";
  delete s.receivers["test-a"].rateContract;
  await assert.rejects(s.quote(buyer, cart), /DELIVERY_REVIEW_UNAVAILABLE/);
  assert.throws(() => approve(h, "light", 2), /DELIVERY_REVIEW_UNAVAILABLE/);
});
for (const [profile, method, shipping, refundable] of [
  ["light", "express", 695, 295],
  ["regional", "standaard", 645, 645],
  ["included", "express", 495, 0],
  ["included", "standaard", 0, 0],
  ["large", "standaard", 1295, 1295],
]) {
  test(
    "posting preserves original " +
      profile +
      " " +
      method +
      " terms across rate replacement, credit and test refund",
    async (t) => {
      const h = start(t),
        { s, buyer, admin, a, provider } = h;
      approve(h, profile);
      const quote = await s.quote(buyer, {
        ...cart,
        shippingMethod: method,
        country: "NL",
      });
      const placed = s.place(buyer, {
        checkout,
        idempotencyKey: "order",
        quoteId: quote.id,
      });
      const id = placed.id;
      assert.equal(placed.shippingCents, shipping);
      approve(h, "base", 2);
      assert.equal((await s.quote(buyer, cart)).shippingCents, 495);
      assert.deepEqual(s.order(buyer, id).deliveryRate, {
        id: profile,
        revision: 2,
      });
      await s.reserveOrder(buyer, id);
      await testCapture(s, admin, id, provider);
      const act = (action, payload) =>
        s.executePortion(a, id, "seller-a", action, payload);
      const part = () => s.order(a, id).portions[0];
      for (const action of ["pick", "pack", "ship", "invoice", "receipt"])
        await act(action);
      const invoice = part().references.invoice;
      assert.equal(invoice.totalCents, 2995 + shipping);
      assert.equal(invoice.shippingCents, shipping);
      assert.ok(matchesInvoiceBasis(placed, invoice));
      assert.equal(
        matchesInvoiceBasis(
          { ...placed, deliveryRate: { id: profile, revision: 8 } },
          invoice,
        ),
        false,
      );
      assert.deepEqual(deliveryBreakdown(2995, invoice), {
        basic: refundable,
        upgrade: shipping - refundable,
      });
      assert.equal(
        deliveryBreakdown(2995, {
          ...invoice,
          shippingCents: 495,
          totalCents: 3490,
          shippingBasis: {
            rate: { id: "large", revision: 4 },
            method: "express",
          },
        }),
        null,
      );
      s.requestReturn(buyer, id, "a1", 1);
      await act("return", { lineId: "pot-single", quantity: 1 });
      await act("credit");
      assert.equal(part().references.credit.totalCents, 2995 + refundable);
      assert.equal(part().references.credit.shippingCents, refundable);
      await refundCredit(s, admin, id, { sellerId: "seller-a" }, provider);
      await act("refund");
      assert.equal(part().references.refund.totalCents, 2995 + refundable);
      assert.equal(part().illustration.shippingCents, shipping);
      assert.equal(part().illustration.creditShippingCents, refundable);
    },
  );
}
