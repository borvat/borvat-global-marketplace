import assert from "node:assert/strict";
import { test } from "node:test";
import { paymentHarness, checkout, cart } from "./_payments-support.mjs";
import {
  acknowledgeRecall,
  buyerRecallSummary,
  recallProduct,
} from "../../packages/commerce-server/product-safety.mjs";
import { orderWindow } from "../../packages/commerce-server/order-feed.mjs";
import { demoProduct } from "../../packages/markets/demo-product.mjs";

const empty = { unread: 0, nextOrderId: null, products: [] };
const productId = "prd_001",
  second = "prd_025";
const recall = { productId, reason: "manufacturer" };
const feed = async (h, cookie = h.guest) =>
  h.handler(
    h.request("/api/commerce/buyer-recalls", { cookie, method: "GET" }),
  );

test("unread counts cover older orders outside the requested page without counting cancelled portions or both sellers twice", async (t) => {
  const h = paymentHarness(t);
  const { store: s, guest } = h;
  const first = await h.reservedOrder();
  assert.deepEqual(await (await feed(h)).json(), empty);
  const others = [];
  for (let i = 0; i < 11; i++) {
    h.tick(1000);
    others.push(await h.reservedOrder());
  }
  await s.cancelUnpaid(guest, others[0].id);
  const current = orderWindow(s, guest, { page: 1 });
  assert.equal(current.orders.length, 10);
  assert.equal(
    current.orders.some((o) => o.id === first.id),
    false,
  );
  recallProduct(s, h.admin, recall);
  const result = await feed(h);
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("cache-control"), "no-store");
  const expected = { unread: 11, nextOrderId: first.id, products: [productId] };
  assert.deepEqual(await result.json(), expected);
  assert.deepEqual(await (await feed(h)).json(), expected);
  assert.deepEqual(
    await (await feed(h, s.createSession().token)).json(),
    empty,
  );
  assert.equal((await feed(h, h.seller)).status, 403);
  assert.equal((await feed(h, h.admin)).status, 403);
  for (let i = 0; i < 2; i++) acknowledgeRecall(s, guest, first.id, productId);
  assert.deepEqual(buyerRecallSummary(s, guest), {
    unread: 10,
    nextOrderId: others[1].id,
    products: [productId],
  });
  for (const o of others.slice(1).reverse())
    acknowledgeRecall(s, guest, o.id, productId);
  assert.deepEqual(buyerRecallSummary(s, guest), {
    ...empty,
    products: [productId],
  });
  assert.equal(s.admin(h.admin).products[0].seen, 11);
  assert.equal(s.order(guest, others[0].id).productNotices.length, 0);
});
test("distinct warnings on one purchase remain independently readable and unrelated purchases are unchanged", async (t) => {
  const item = (product, id, sku) => ({
    id,
    product,
    sku,
    seller: "seller-a",
    price: 2000,
    pack: 1,
    info: { title: "Example " + product, variant: "Test" },
  });
  const h = paymentHarness(t, {
    products: [
      demoProduct(productId),
      demoProduct(second),
      demoProduct("prd_002"),
    ],
    offers: [
      item(productId, "one", "TEST-C1"),
      item(second, "two", "TEST-C2"),
      item("prd_002", "other", "TEST-C3"),
    ],
  });
  const { store: s, guest } = h;
  // The base receiver exposes only C1. Publish stock for the two extra
  // synthetic SKUs in this test alone.
  s.receivers["TEST-A"].availability = async () => ({
    "TEST-C1": 100,
    "TEST-C2": 100,
    "TEST-C3": 100,
  });
  const buy = async (key, ids) => {
    const q = await s.quote(guest, {
      ...cart,
      lines: ids.map((offerId) => ({ offerId, quantity: 1 })),
    });
    const order = s.place(guest, {
      quoteId: q.id,
      checkout,
      idempotencyKey: key,
    });
    await s.reserveOrder(guest, order.id);
    return order.id;
  };
  const unaffected = await buy("unchanged", ["other"]);
  const order = await buy("two-products", ["one", "two"]);
  recallProduct(s, h.admin, { ...recall, productId: second });
  h.tick(1000);
  recallProduct(s, h.admin, recall);
  const blocked = [productId, second];
  assert.deepEqual(buyerRecallSummary(s, guest), {
    unread: 2,
    nextOrderId: order,
    products: blocked,
  });
  acknowledgeRecall(s, guest, order, second);
  assert.deepEqual(buyerRecallSummary(s, guest), {
    unread: 1,
    nextOrderId: order,
    products: blocked,
  });
  acknowledgeRecall(s, guest, order, productId);
  assert.deepEqual(buyerRecallSummary(s, guest), {
    ...empty,
    products: blocked,
  });
  assert.equal(s.order(guest, unaffected).productNotices.length, 0);
  assert.deepEqual(
    s.catalog().map((o) => o.id),
    ["other"],
  );
});
