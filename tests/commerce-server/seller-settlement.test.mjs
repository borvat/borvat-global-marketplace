import test from "node:test";
import assert from "node:assert/strict";
import { start } from "./_lab-support.mjs";
import { checkout } from "./_payments-support.mjs";
import { sellerOverview } from "../../packages/commerce-server/seller-settlement.mjs";
import { simulateParcel } from "../../packages/commerce-server/test-shipments.mjs";
import {
  testCapture,
  refundCredit,
} from "../../packages/commerce-server/refunds.mjs";
import { withdraw } from "../../packages/commerce-server/withdrawal.mjs";

async function sample(t, quantity = 1) {
  const f = start(t, 1001, 8);
  const { s, a, b, admin, buyer, provider } = f;
  let clock = Date.parse("2026-11-25T10:00:00Z");
  s.now = () => clock;
  const set = (stamp) => {
    clock = Date.parse(stamp);
  };
  const sellerId = "seller-a",
    offerId = "a2";
  const quote = await s.quote(buyer, {
    country: "NL",
    shippingMethod: "standaard",
    lines: [{ offerId, quantity }],
  });
  const { id } = s.place(buyer, {
    checkout,
    quoteId: quote.id,
    idempotencyKey: "test-order-a",
  });
  await s.reserveOrder(buyer, id);
  await testCapture(s, admin, id, provider);
  const send = (op, payload = {}, round = 1) =>
    s.executePortion(a, id, sellerId, op, payload, op, round);
  const register = (units = 1, round = 1) =>
    s.requestReturn(buyer, id, offerId, units, round);
  const ship = async (payload = {}) => {
    for (const op of ["pick", "pack", "ship"]) await send(op, payload);
  };
  const book = async () => {
    await send("invoice");
    await send("receipt");
  };
  const view = (token = a, options) => sellerOverview(s, token, options);
  const read = (...args) => view(...args).summary;
  const move = (
    i = 0,
    stages = ["collected", "transit", "out", "delivered"],
  ) => {
    const p = s.order(admin, id).portions[0];
    const parcel = p.shipments?.[i] ?? p.shipment;
    for (const [j, stage] of stages.entries())
      simulateParcel(s, admin, id, {
        sellerId,
        parcel: parcel.id,
        stage,
        version: parcel.version + j,
      });
  };
  const finish = async (round = 1) => {
    s.seeReturn(a, id, sellerId, round);
    await send("return", { lineId: "pot-pack", quantity: 1 }, round);
    await send("credit", {}, round);
    await refundCredit(s, admin, id, { sellerId, round }, provider);
    await send("refund", {}, round);
  };
  return {
    s,
    a,
    b,
    admin,
    buyer,
    provider,
    id,
    sellerId,
    offerId,
    read,
    view,
    set,
    send,
    ship,
    book,
    register,
    finish,
    move,
  };
}

test("Accounting receipt, shipping, failed delivery and ETA are not the customer receiving the item", async (t) => {
  const f = await sample(t);
  assert.equal(f.read().awaiting, 1);
  assert.equal(f.view().tasks[0].kind, "dispatch");
  await f.ship();
  await f.book();
  f.set("2026-12-06T15:15Z");
  f.move(0, ["collected", "transit", "out", "attempted"]);
  assert.equal(f.view().tasks[0].kind, "delay");
  assert.equal(f.read().weeks.length, 0);
  assert.equal(f.read().awaitingCents, 1396);
  f.set("2026-12-06T23:01Z");
  f.move(0, ["redelivery", "delivered"]);
  assert.equal(f.read().deliveries[0].due, "2026-12-23");
  assert.equal(f.read().awaiting, 0);
  assert.equal(f.read().laterCents, 1396);
  f.set("2026-12-21T11:00Z");
  assert.equal(f.read().upcomingCents, 1396);
  assert.equal(f.read(f.b).deliveries.length, 0);
  assert.throws(() => f.read(f.buyer), /FORBIDDEN/);
  assert.throws(() => f.read(f.admin), /FORBIDDEN/);
  assert.doesNotMatch(
    JSON.stringify(f.view()),
    /email|postalCode|phone|firstName|checkout|address|@|payment_entry/i,
  );
});
test("Sunday arrival at a pickup point earns nothing. Collection by the customer on Monday determines the payout week", async (t) => {
  const f = await sample(t);
  await f.ship();
  await f.book();
  f.set("2026-12-06T22:40Z");
  f.move(0, ["collected", "transit", "out", "pickup"]);
  const waiting = f.read();
  assert.equal(waiting.deliveries[0].receivedAt, null);
  assert.equal(waiting.deliveries[0].due, null);
  assert.equal(waiting.accruedCents, 0);
  assert.equal(waiting.awaitingCents, 1396);
  assert.deepEqual(f.s.order(f.buyer, f.id).feedback?.eligible ?? [], []);
  f.set("2026-12-06T23:01Z");
  f.move(0, ["delivered"]);
  const result = f.read();
  assert.equal(
    result.deliveries[0].receivedAt,
    Date.parse("2026-12-06T23:01Z"),
  );
  assert.equal(result.weeks[0].from, "2026-12-07");
  assert.equal(result.weeks[0].due, "2026-12-23");
  assert.equal(result.laterCents, 1396);
  assert.equal(result.awaiting, 0);
});
test("Out-of-order split arrivals use two delivery weeks. Charge only once, delivery included on the final arrival", async (t) => {
  const f = await sample(t, 3);
  await f.ship({ parcel: 1, parcels: 2 });
  assert.equal(f.read().awaiting, 2);
  await f.ship({ parcel: 2, parcels: 2 });
  await f.book();
  f.set("2026-12-06T22:59Z");
  f.move(1);
  const first = f.read();
  assert.equal(first.awaiting, 1);
  assert.equal(first.grossCents, 1001);
  assert.equal(first.feeCents, 100);
  f.set("2026-12-06T23:00Z");
  f.move(0);
  f.set("2026-12-14T11:00Z");
  const complete = f.read();
  assert.deepEqual(
    complete.weeks.map((w) => [w.due, w.grossCents, w.feeCents]),
    [
      ["2026-12-16", 1001, 100],
      ["2026-12-23", 2497, 200],
    ],
  );
  assert.equal(complete.upcomingCents, 901);
  assert.equal(complete.laterCents, 2297);
});
test("A return is held even before receipt, deduplicated against a withdrawal and protected by a real arrival", async (t) => {
  const f = await sample(t);
  await f.ship();
  await f.book();
  f.move();
  f.set("2026-12-01T10:00Z");
  f.register();
  f.register();
  withdraw(f.s, f.buyer, f.id, {
    sellerId: f.sellerId,
    revision: 0,
    items: [{ offerId: f.offerId, units: 1 }],
    language: "nl",
  });
  assert.equal(f.read().heldCents, 501);
  assert.equal(f.read().claims.length, 1);
  f.s.seeReturn(f.a, f.id, f.sellerId);
  assert.equal(f.read().heldCents, 501);
  f.set("2026-12-21T09:59:59Z");
  assert.equal(f.read().heldCents, 501);
  f.set("2026-12-21T10:00Z");
  assert.equal(f.read().heldCents, 0);
  const proof = new Map([[f.read().claims[0].id, "transit"]]);
  assert.equal(f.read(f.a, { proofs: proof }).heldCents, 501);
  await f.send("return", { lineId: "pot-pack", quantity: 1 });
  assert.equal(f.read().heldCents, 501);
  await f.send("credit");
  assert.equal(f.read().heldCents, 501);
  await refundCredit(f.s, f.admin, f.id, { sellerId: f.sellerId }, f.provider);
  assert.equal(f.read().heldCents, 501);
  await f.send("refund");
  assert.equal(f.read().heldCents, 0);
  assert.equal(f.read().creditedCents, 501);
  assert.equal(f.read().restoredCents, 50);
  assert.equal(f.read().upcomingCents, 945);
});
test("Successive partial returns consume the exact pack cents and basic delivery once", async (t) => {
  const f = await sample(t);
  await f.ship();
  await f.book();
  f.move();
  f.register();
  await f.finish();
  f.register(1, 2);
  assert.equal(f.read().heldCents, 995);
  assert.equal(f.read().creditedCents, 501);
  await f.finish(2);
  assert.equal(f.read().heldCents, 0);
  assert.equal(f.read().creditedCents, 1496);
  assert.equal(f.read().restoredCents, 100);
  assert.equal(f.read().upcomingCents, 0);
  assert.deepEqual(
    f.read().claims.map((c) => c.status),
    ["credited", "credited"],
  );
});
test("Immediate hold for a notice before shipment. An unreadable prior transfer or uncertain order cannot become payout evidence", async (t) => {
  const f = await sample(t);
  f.register(2);
  assert.equal(f.read().heldCents, 1496);
  assert.equal(f.read().upcomingCents, 0);
  assert.equal(f.read().awaiting, 1);
  assert.throws(
    () =>
      f.read(f.a, {
        transfers: [
          {
            seller: f.sellerId,
            company: "bad",
            at: f.s.now(),
            currency: "EUR",
            reference: "x",
            amountCents: 10,
          },
        ],
      }),
    /SETTLEMENT_REVIEW_REQUIRED/,
  );
  f.s.db
    .prepare("UPDATE portions SET company='invalid' WHERE order_id=?")
    .run(f.id);
  assert.throws(() => f.read(), /SETTLEMENT_REVIEW_REQUIRED/);
});

test("A fully refunded parcel never collected by the customer cannot consume a second order's earnings", async (t) => {
  const f = await sample(t);
  await f.ship();
  await f.book();
  f.move(0, ["collected", "transit", "out", "pickup"]);
  f.register(2);
  assert.equal(f.read().heldCents, 1496);
  f.s.seeReturn(f.a, f.id, f.sellerId);
  await f.send("return", { lineId: "pot-pack", quantity: 2 });
  await f.send("credit");
  await refundCredit(
    f.s,
    f.admin,
    f.id,
    { sellerId: f.sellerId, round: 1 },
    f.provider,
  );
  await f.send("refund");
  const result = f.read();
  assert.equal(result.claims[0].status, "unreceivedRefund");
  assert.equal(result.upcomingCents, 0);
  assert.equal(result.heldCents, 0);
  assert.equal(result.shortfallCents, 0);
  assert.equal(result.awaiting, 0);
  assert.equal(result.weeks.length, 0);
});
test("A partial credit before delivery needs parcel attribution. Never guess a deduction", async (t) => {
  const f = await sample(t);
  await f.ship();
  await f.book();
  f.register();
  await f.finish();
  assert.equal(f.read().upcomingCents, null);
  assert.equal(f.read().claims[0].status, "unlinkedRefund");
  assert.equal(f.read().review, 1);
  assert.ok(f.view().tasks.some((t) => t.kind === "check"));
});
