import test from "node:test";
import assert from "node:assert/strict";
import { sample } from "./_settlement-support.mjs";
import { start } from "./_lab-support.mjs";
import { checkout } from "./_payments-support.mjs";
import { sellerOverview, settlementOrder } from "../../packages/commerce-server/seller-settlement.mjs";
import {
  simulateParcel,
  simulateLateHandover,
} from "../../packages/commerce-server/test-shipments.mjs";
import { refundCredit, testCapture } from "../../packages/commerce-server/refunds.mjs";
import { withdraw } from "../../packages/commerce-server/withdrawal.mjs";
import {
  writeReview,
  reviewQueue,
} from "../../packages/commerce-server/product-reviews.mjs";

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
test("Sunday handover reported on Monday remains in Sunday's payout week. A retry or conflicting time must not move it", async (t) => {
  const f = await sample(t);
  await f.ship();
  await f.book();
  f.set("2026-12-06T14:00Z");
  f.move(0, ["collected", "transit", "out", "pickup"]);
  f.set("2026-12-07T06:00Z");
  const part = f.s.order(f.admin, f.id).portions[0];
  const event = {
    sellerId: f.sellerId,
    parcel: part.shipment.id,
    version: part.shipment.version,
    stage: "delivered",
  };
  const handover = Date.parse("2026-12-06T22:59:59.999Z");
  const observe = (ms, token = f.admin) =>
    simulateLateHandover(f.s, token, f.id, event, ms);
  assert.throws(() => observe(handover, f.a), /FORBIDDEN/);
  assert.throws(
    () => observe(Date.parse("2026-12-06T13:59Z")),
    /INVALID_PARCEL/,
  );
  assert.throws(() => observe(f.s.now() + 1), /INVALID_PARCEL/);
  assert.throws(
    () => simulateParcel(f.s, f.admin, f.id, { ...event, handedAt: handover }),
    /INVALID_PARCEL/,
  );
  assert.equal(f.read().accruedCents, 0);
  observe(handover);
  const statement = f.read();
  const [delivery] = statement.deliveries;
  assert.equal(delivery.receivedAt, handover);
  assert.equal(delivery.reportedAt, f.s.now());
  assert.equal(delivery.due, "2026-12-16");
  assert.equal(statement.weeks[0].through, "2026-12-06");
  const log = f.s.order(f.buyer, f.id).portions[0].shipment.events.at(-1);
  assert.equal(log.at, new Date(handover).toISOString());
  assert.equal(log.reportedAt, new Date(f.s.now()).toISOString());
  const proof = f.s.order(f.buyer, f.id).feedback.arrivals[f.offerId];
  assert.equal(proof.deliveredAt, log.at);
  const review = writeReview(f.s, f.buyer, f.id, {
    received: true,
    stars: 4,
    language: "nl",
    comment: "Goed verpakt en zondag opgehaald bij het afhaalpunt.",
    offerId: f.offerId,
  });
  assert.deepEqual(review.arrival, proof);
  assert.deepEqual(reviewQueue(f.s.db, 1).items[0].arrival, proof);
  observe(handover);
  assert.throws(() => observe(handover + 1), /STALE_PARCEL/);
  assert.deepEqual(f.read(), statement);
  f.set("2026-12-16T05:30Z");
  assert.equal(f.read().upcomingCents, 1396);
  f.s.db
    .prepare("UPDATE test_late_handovers SET handed_at=?")
    .run(handover + 86400000);
  assert.throws(() => f.read(), /DISPATCH_EVIDENCE_INVALID/);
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
  assert.deepEqual(
    f.view().tasks.map((t) => t.kind),
    ["dispatch"],
  );
  f.register(2);
  assert.deepEqual(
    f
      .view()
      .tasks.map((t) => t.kind)
      .sort(),
    ["check", "return"],
  );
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

import { installReturnScans } from "../../packages/commerce-server/test-return-scans.mjs";
import { updateCase } from "../../packages/commerce-server/support.mjs";
test("Overlapping withdrawal and parcel claims keep day zero for the original units. The later extra unit gets its own clock", async (t) => {
  const f = await sample(t);
  await f.ship();
  await f.book();
  f.move();
  f.set("2026-12-01T10:00Z");
  withdraw(f.s, f.buyer, f.id, {
    sellerId: f.sellerId,
    revision: 0,
    items: [{ offerId: f.offerId, units: 1 }],
    language: "nl",
  });
  assert.equal(f.read().heldCents, 501);
  f.set("2026-12-06T10:00Z");
  f.register(2);
  assert.equal(f.read().heldCents, 1496);
  assert.deepEqual(
    f.read().claims.map((c) => [c.openedAt, c.amountCents]),
    [
      [Date.parse("2026-12-06T10:00Z"), 995],
      [Date.parse("2026-12-01T10:00Z"), 501],
    ],
  );
  f.set("2026-12-21T10:00Z");
  assert.equal(f.read().heldCents, 995);
  assert.equal(f.read().expiredCents, 501);
  f.set("2026-12-26T10:00Z");
  assert.equal(f.read().heldCents, 0);
  assert.equal(f.read().upcomingCents, 1396);
});
test("A hand-in observation is scoped to the current parcel round. Replays preserve its time, and it protects held funds past day 20 without crediting or moving stock", async (t) => {
  const f = await sample(t);
  const scans = installReturnScans(f.s);
  f.s.testReturnScans = scans;
  await f.ship();
  await f.book();
  f.move();
  f.register();
  const issue = (token = f.admin, round = 1, extra = {}) =>
    scans.scan(token, f.id, { sellerId: f.sellerId, round, ...extra });
  assert.throws(() => issue(f.buyer), /FORBIDDEN/);
  assert.throws(() => issue(f.a), /FORBIDDEN/);
  assert.throws(() => issue(f.admin, 2), /RETURN_ROUND_CHANGED/);
  assert.throws(
    () => issue(f.admin, 1, { at: f.s.now() }),
    /INVALID_RETURN_SCAN/,
  );
  const initial = await f.s.receivers["test-a"].availability();
  const when = issue();
  assert.deepEqual(f.s.order(f.buyer, f.id).portions[0].testReturnScan, when);
  f.set("2026-12-20T11:00Z");
  assert.deepEqual(issue(), when);
  assert.equal(f.read().claims[0].status, "transit");
  assert.equal(f.read().heldCents, 501);
  assert.equal(f.read().creditedCents, 0);
  assert.deepEqual(await f.s.receivers["test-a"].availability(), initial);
  await f.finish();
  f.register(1, 2);
  assert.throws(() => issue(), /RETURN_ROUND_CHANGED/);
  assert.equal(f.read().claims[0].status, "open");
  assert.equal(f.read().heldCents, 995);
  f.set("2027-01-10T11:00Z");
  assert.equal(f.read().heldCents, 0);
  assert.equal(f.read().creditedCents, 501);
});
test("Escalation protects only the disputed ticket. Unrelated delivery earnings remain available while the decision is pending", async (t) => {
  const f = await sample(t);
  await f.ship();
  await f.book();
  f.move();
  f.register();
  const send = (token, version, action) =>
    updateCase(f.s, token, f.id, {
      offerId: f.offerId,
      topic: "refund",
      action,
      version,
      language: "nl",
      message: "Controleer de gemelde teruggave.",
    });
  send(f.buyer, 0, "open");
  send(f.buyer, 1, "escalate");
  assert.deepEqual(f.s.order(f.a, f.id).cases, []);
  assert.ok(
    !JSON.stringify(f.read()).includes("Controleer de gemelde teruggave."),
  );
  f.set("2026-12-22T11:00Z");
  assert.equal(f.read().claims[0].status, "dispute");
  assert.equal(f.read().heldCents, 501);
  assert.equal(f.read().upcomingCents, 895);
  send(f.admin, 2, "decline");
  assert.equal(f.read().heldCents, 501);
  f.set("2027-01-05T11:00Z");
  assert.equal(f.read().heldCents, 0);
});
import { merchantReview } from "../../packages/commerce-server/seller-settlement.mjs";
test("Admin rehearsal summarises shops without combining their money. An unavailable statement stays unavailable and other shops remain readable", async (t) => {
  const f = await sample(t);
  await f.ship();
  await f.book();
  f.move();
  f.register();
  assert.throws(() => merchantReview(f.s, f.a), /FORBIDDEN/);
  assert.throws(() => merchantReview(f.s, f.buyer), /FORBIDDEN/);
  const read = () => merchantReview(f.s, f.admin);
  const r = read();
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[0].statement.heldCents, 501);
  assert.equal(r.rows[1].statement.heldCents, 0);
  assert.doesNotMatch(
    JSON.stringify(r),
    /address|firstName|bank|email|@|street|testDocuments|quantity/i,
  );
  f.s.db
    .prepare("UPDATE portions SET company='bad' WHERE order_id=?")
    .run(f.id);
  const broken = read();
  assert.equal(broken.rows[0].statement, null);
  assert.equal(broken.rows[1].statement.upcomingCents, 0);
});

async function joinedOrder(t) {
  const { s, a, b, buyer, admin, provider } = start(t, 2001, 8);
  s.checkoutPolicy = "combined";
  let now = Date.parse("2026-12-01T11:00:00Z");
  s.now = () => now;
  const quote = await s.quote(buyer, {
    country: "NL",
    lines: [
      { offerId: "a2", quantity: 2 },
      { offerId: "b2", quantity: 1 },
    ],
  });
  assert.equal(quote.shippingCents, 0);
  const { id } = s.place(buyer, {
    checkout,
    quoteId: quote.id,
    idempotencyKey: "joined-weekly-portion-acceptance",
  });
  await s.reserveOrder(buyer, id);
  await testCapture(s, admin, id, provider);
  for (const [owner, seller] of [
    [a, "seller-a"],
    [b, "seller-b"],
  ])
    for (const operation of ["pick", "pack", "ship", "invoice", "receipt"])
      await s.executePortion(owner, id, seller, operation, {}, operation);
  for (const [seller, date] of [
    ["seller-a", "2026-12-06T17:00:00Z"],
    ["seller-b", "2026-12-07T09:00:00Z"],
  ]) {
    now = Date.parse(date);
    const parcel = s
      .order(admin, id)
      .portions.find((p) => p.sellerId === seller).shipment;
    for (const [index, stage] of [
      "collected",
      "transit",
      "out",
      "delivered",
    ].entries())
      simulateParcel(s, admin, id, {
        sellerId: seller,
        parcel: parcel.id,
        version: parcel.version + index,
        stage,
      });
  }
  return {
    s,
    a,
    b,
    buyer,
    admin,
    id,
    now,
    set: (ms) => {
      now = ms;
    },
  };
}
test("a joined zero-freight checkout assigns each seller its own week and gross", async (t) => {
  const { s, a, b, buyer, id, now } = await joinedOrder(t);
  const first = sellerOverview(s, a).summary;
  const second = sellerOverview(s, b).summary;
  assert.deepEqual(
    first.weeks.map((w) => [w.due, w.grossCents]),
    [["2026-12-16", 4002]],
  );
  assert.deepEqual(
    second.weeks.map((w) => [w.due, w.grossCents]),
    [["2026-12-23", 2001]],
  );
  assert.equal(first.deliveries.length, 1);
  assert.equal(second.deliveries.length, 1);
  const frozen = JSON.parse(
    s.db.prepare("SELECT body FROM orders WHERE id=?").get(id).body,
  );
  assert.throws(
    () =>
      settlementOrder(
        s.order(a, id),
        { ...frozen, shippingCents: 495 },
        { seller: "seller-a", company: "test-a" },
        new Map(),
        now,
      ),
    /SETTLEMENT_REVIEW_REQUIRED/,
  );
  s.requestReturn(buyer, id, "a2", 1);
  const onHold = sellerOverview(s, a).summary;
  assert.ok(onHold.heldCents > 0);
  assert.deepEqual(sellerOverview(s, b).summary, second);
});

test("the operator can reconcile both independently delivered portions of one checkout without total or contact fields", async (t) => {
  const { s, a, b, buyer, admin, id, set } = await joinedOrder(t);
  set(Date.parse("2026-12-15T11:00Z"));
  const check = () => {
    const adminReport = merchantReview(s, admin);
    assert.doesNotMatch(
      JSON.stringify(adminReport),
      /email|phone|firstName|checkout|address|@|payment_entry|totalCents|orderOwner/i,
    );
    assert.equal(adminReport.rows.length, 2);
    for (const [key, owner] of [
      ["seller-a", a],
      ["seller-b", b],
    ]) {
      const row = adminReport.rows.find((r) => r.seller === key);
      const summary = sellerOverview(s, owner).summary;
      assert.ok(row.statement, "unavailable " + key);
      for (const k of [
        "next",
        "upcomingCents",
        "heldCents",
        "awaitingCents",
        "shortfallCents",
        "pending",
      ])
        assert.equal(row.statement[k], summary[k], key + " " + k);
    }
    return adminReport.rows.map((row) => row.statement);
  };
  const rows = check();
  assert.deepEqual(
    rows.map((row) => row.upcomingCents),
    [3602, 0],
  );
  s.requestReturn(buyer, id, "a2", 1);
  const [first, second] = check();
  assert.equal(first.heldCents, 1001);
  assert.equal(first.upcomingCents, 2601);
  assert.equal(first.claims.length, 1);
  assert.deepEqual(second, rows[1]);
  assert.throws(() => merchantReview(s, buyer), /FORBIDDEN/);
  assert.throws(() => merchantReview(s, a), /FORBIDDEN/);
});
test("round one at shop A and round one at shop B never accept the same hand-in proof", async (t) => {
  const { s, a, b, buyer, admin, id, set, now } = await joinedOrder(t);
  s.requestReturn(buyer, id, "a2", 1);
  s.requestReturn(buyer, id, "b2", 1);
  const first = sellerOverview(s, a).summary.claims[0],
    second = sellerOverview(s, b).summary.claims[0];
  set(now + 21 * 86400000);
  const proof = { proofs: new Map([[first.id, "transit"]]) };
  assert.equal(sellerOverview(s, a, proof).summary.heldCents, 1001);
  assert.equal(sellerOverview(s, b, proof).summary.heldCents, 0);
  assert.notEqual(first.id, second.id);
  assert.doesNotMatch(first.id, /seller-b|test-b/);
  const other = { proofs: new Map([[second.id, "review"]]) };
  assert.equal(sellerOverview(s, a, other).summary.blocked, false);
  assert.equal(sellerOverview(s, b, other).summary.blocked, true);
  assert.deepEqual(
    merchantReview(s, admin, proof).rows.map((r) => r.statement.heldCents),
    [1001, 0],
  );
});

test("a malformed seller B parcel in a combined order cannot invalidate shop A's operator row", async (t) => {
  const { s, a, b, buyer, admin, id } = await joinedOrder(t);
  const before = merchantReview(s, admin).rows;
  assert.ok(before.every((row) => row.statement));
  const aOnly = s.reviewPortion(admin, id, "seller-a");
  assert.equal(aOnly.portions.length, 1);
  assert.ok(aOnly.lines.every((row) => row.sellerId === "seller-a"));
  assert.ok(!Object.hasOwn(aOnly, "checkout"));
  for (const actor of [a, b, buyer])
    assert.throws(() => s.reviewPortion(actor, id, "seller-b"), /FORBIDDEN/);
  assert.throws(() => s.reviewPortion(admin, id, "seller-c"), /NOT_FOUND/);
  s.db
    .prepare(
      "UPDATE portions SET refs='not-json' WHERE order_id=? AND seller=?",
    )
    .run(id, "seller-b");
  const after = merchantReview(s, admin).rows;
  assert.deepEqual(after[0], before[0]);
  assert.equal(after[1].statement, null);
  assert.ok(sellerOverview(s, a).summary);
});

test("an older ambiguous handover or override for a shared order blocks comparison instead of assigning it to either shop", async (t) => {
  const { s, a, b, buyer, admin, id } = await joinedOrder(t);
  s.requestReturn(buyer, id, "a2", 1);
  s.requestReturn(buyer, id, "b2", 1);
  for (const proof of ["review", "transit"]) {
    const options = { proofs: new Map([[id + "-R1", proof]]) };
    for (const user of [a, b])
      assert.throws(
        () => sellerOverview(s, user, options),
        /SETTLEMENT_REVIEW_REQUIRED/,
      );
    assert.deepEqual(
      merchantReview(s, admin, options).rows.map((r) => r.statement),
      [null, null],
    );
  }
  assert.ok(merchantReview(s, admin).rows.every((row) => row.statement));
});
