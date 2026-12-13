import { test } from "node:test";
import assert from "node:assert/strict";
import { start } from "./_lab-support.mjs";
import { checkout, ORIGIN } from "./_payments-support.mjs";
import { simulateParcel } from "../../packages/commerce-server/test-shipments.mjs";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";

test("two parcels can be delayed, redelivered and delivered independently, keeping their own unit count and status on restart", async (t) => {
  const { s, buyer, admin, a, b, read } = start(t);
  s.checkoutPolicy = "combined";
  const cart = {
    lines: [
      { offerId: "a1", quantity: 1 },
      { offerId: "b2", quantity: 1 },
    ],
  };
  const q = await s.quote(buyer, cart),
    order = s.place(buyer, {
      checkout,
      idempotencyKey: "parcel-test",
      quoteId: q.id,
    });
  const id = order.id;
  await s.reserveOrder(buyer, id);
  s.simulatePayment(admin, id, {
    eventId: "paid-test",
    status: "succeeded",
    reference: "PARCEL-TEST",
  });
  const part = (sellerId) =>
    s.order(buyer, id).portions.find((p) => p.sellerId === sellerId);
  for (const [seller, who] of [
    ["seller-a", a],
    ["seller-b", b],
  ]) {
    assert.equal(part(seller).shipment, undefined);
    for (const action of ["pick", "pack", "ship", "ship"])
      await s.executePortion(who, id, seller, action);
    const parcel = part(seller).shipment;
    assert.equal(parcel.events.length, 1);
    assert.deepEqual(parcel.next, []);
    assert.equal(parcel.stage, "announced");
    assert.equal(parcel.units, who === a ? 1 : 2);
    assert.match(parcel.id, /^TEST-[A-F0-9]{14}$/);
  }
  const pa = part("seller-a").shipment.id,
    pb = part("seller-b").shipment.id;
  assert.notEqual(pa, pb);
  assert.equal(s.order(a, id).portions.length, 1);
  assert.ok(!JSON.stringify(s.order(a, id)).includes(pb));
  const move = (
    sellerId,
    stage,
    version,
    parcel = part(sellerId).shipment.id,
  ) => simulateParcel(s, admin, id, { sellerId, stage, version, parcel });
  assert.throws(() => move("seller-a", "collected", 1, pb), /NOT_FOUND/);
  assert.throws(() => move("seller-a", "delivered", 1), /INVALID_PARCEL/);
  move("seller-a", "delay", 1);
  move("seller-a", "delay", 1);
  assert.throws(() => move("seller-a", "collected", 1), /STALE_PARCEL/);
  assert.equal(part("seller-a").shipment.version, 2);
  assert.equal(part("seller-b").shipment.version, 1);
  const stock = await read("b");
  for (const [i, stage] of [
    "collected",
    "transit",
    "out",
    "attempted",
    "redelivery",
    "delivered",
  ].entries())
    move("seller-b", stage, i + 1);
  assert.equal(part("seller-b").shipment.version, 7);
  assert.deepEqual(await read("b"), stock);
  assert.equal(s.order(buyer, id).totalCents, 8985);
  assert.equal(part("seller-b").state, "shipped");
  const second = new CommerceStore({
    path: s.db.prepare("PRAGMA database_list").get().file,
    receivers: s.receivers,
  });
  try {
    assert.equal(second.order(a, id).portions[0].shipment.stage, "delay");
    assert.equal(second.order(b, id).portions[0].shipment.stage, "delivered");
  } finally {
    second.close();
  }
  for (const [i, stage] of ["resumed", "out", "delivered"].entries())
    move("seller-a", stage, i + 2);
  assert.equal(part("seller-a").shipment.stage, "delivered");
  assert.throws(() => move("seller-a", "out", 5), /INVALID_PARCEL/);
});
test("only lab administrators can record a synthetic parcel event. No status can rewrite a physical return or receipt", async (t) => {
  const { s, buyer, admin, a, ship } = start(t);
  const id = await ship(),
    old = s.order(admin, id).portions[0].shipment;
  const post = async (token, extra = {}, origin = ORIGIN) => {
    const call = createCommerceHandler({ store: s, origin });
    const body = {
      stage: "collected",
      version: old.version,
      parcel: old.id,
      sellerId: "seller-a",
      ...extra,
    };
    return (
      await call(
        new Request(origin + "/api/commerce/orders/" + id + "/test-shipment", {
          method: "POST",
          body: JSON.stringify(body),
          headers: {
            cookie: "borvat-test=" + token,
            origin,
            "content-type": "application/json",
          },
        }),
      )
    ).status;
  };
  assert.equal(await post(a), 403);
  assert.equal(await post(buyer), 403);
  assert.equal(await post(admin, {}, "https://shop.invalid"), 404);
  assert.equal(await post(admin, { units: 4 }), 400);
  assert.equal(await post(admin, { recorded_at: 0 }), 400);
  assert.equal(await post(admin), 200);
  assert.equal(await post(admin), 200);
  for (const action of ["invoice", "receipt"])
    await s.executePortion(a, id, "seller-a", action);
  await s.executePortion(a, id, "seller-a", "return", {
    lineId: "pot-single",
    quantity: 1,
  });
  assert.equal(await post(admin, { version: 2, stage: "transit" }), 409);
  const fresh = s.order(admin, id);
  assert.equal(fresh.portions[0].state, "returned");
  assert.equal(fresh.portions[0].shipment.events.length, 2);
  assert.equal(fresh.payment.status, "succeeded");
});
