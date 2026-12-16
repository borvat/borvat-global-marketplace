import test from "node:test";
import assert from "node:assert/strict";
import { accounts } from "../../apps/marketplace/scripts/identity-lab/accounts.mjs";
import { buyerOrderLinkLab } from "../../scripts/commerce-integration/lab/buyer-order-link.mjs";
import { paymentHarness } from "./_payments-support.mjs";

test("the verified buyer can see just the explicitly linked synthetic order after signing back in", async (t) => {
  const { store, guest, admin, provider, reservedOrder } = paymentHarness(t);
  const book = accounts();
  const ctx = { country: "NL", language: "nl", destination: "/discover" };
  const alice = book.original(book.guest(ctx), "mail");
  const bob = book.original(book.guest(ctx), "google");
  const anon = book.guest(ctx);
  const order = await reservedOrder("fixture-buyer-link-one");
  const unlinked = await reservedOrder("fixture-buyer-link-two");
  const bridge = buyerOrderLinkLab(store, book);
  const owner = () => store.db.prepare("SELECT owner FROM orders WHERE id=?").get(order.id).owner;
  const priorOwner = owner();

  assert.equal(bridge.read(alice, order.id), null);
  assert.equal(bridge.link({ account: anon, guest, orderId: order.id }), false);
  assert.equal(bridge.link({ account: alice, guest: admin, orderId: order.id }), false);
  assert.equal(bridge.link({ account: bob, guest: store.createSession().token, orderId: order.id }), false);
  assert.equal(bridge.link({ account: alice, guest, orderId: order.id }), true);
  assert.equal(bridge.link({ account: alice, guest, orderId: order.id }), true);
  assert.equal(bridge.link({ account: bob, guest, orderId: order.id }), false);
  assert.equal(bridge.read(bob, order.id), null);
  assert.equal(bridge.read(alice, unlinked.id), null);
  assert.deepEqual(bridge.read(alice, order.id), {
    id: order.id, paymentStatus: "not_started", simulation: true,
  });
  const signedOut = book.signOut(alice);
  assert.equal(bridge.read(alice, order.id), null);
  const returned = book.original(signedOut, "mail");
  assert.equal(bridge.read(returned, order.id)?.id, order.id);
  await store.startPayment(guest, order.id, provider);
  assert.equal(bridge.read(returned, order.id)?.paymentStatus, "pending");
  assert.equal(owner(), priorOwner);
  assert.equal(store.order(guest, order.id).id, order.id);
});
