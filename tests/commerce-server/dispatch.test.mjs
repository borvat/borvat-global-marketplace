import test from "node:test";
import assert from "node:assert/strict";
import {
  writeReview,
  decideReview,
  publishedReviews,
} from "../../packages/commerce-server/product-reviews.mjs";
import { start } from "./_lab-support.mjs";
import { checkout, ORIGIN } from "./_payments-support.mjs";
import {
  testCapture,
  refundCredit,
} from "../../packages/commerce-server/refunds.mjs";
import { simulateParcel } from "../../packages/commerce-server/test-shipments.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import { recallProduct } from "../../packages/commerce-server/product-safety.mjs";
import {
  commandReview,
  checkCommand,
} from "../../packages/commerce-server/command-review.mjs";
import { orderWindow } from "../../packages/commerce-server/order-feed.mjs";
import {
  bundleLimit,
  distribution,
} from "../../packages/commerce-server/dispatch.mjs";
const sellerId = "seller-a";
async function sample(t, quantities = [0, 3], paid = true, mix = false) {
  const lab = start(t, 1095, 10);
  const { s, buyer, admin, a, b, provider } = lab;
  if (mix) s.checkoutPolicy = "combined";
  const lines = quantities.flatMap((quantity, i) =>
    quantity ? [{ offerId: "a" + (i + 1), quantity }] : [],
  );
  if (mix) lines.push({ offerId: "b1", quantity: 2 });
  const quote = await s.quote(buyer, {
    country: "NL",
    shippingMethod: "express",
    lines,
  });
  const { id } = s.place(buyer, {
    checkout,
    quoteId: quote.id,
    idempotencyKey: "laboratory-order",
  });
  await s.reserveOrder(buyer, id);
  const pay = () => testCapture(s, admin, id, provider);
  if (paid) await pay();
  const order = (token = buyer) => s.order(token, id);
  const part = (token) =>
    order(token).portions.find((x) => x.sellerId === sellerId);
  const act = (action, payload = {}, token = a, key = action, round = 1) =>
    s.executePortion(token, id, sellerId, action, payload, key, round);
  const step = (action, parcel, parcels = 2) =>
    act(action, { parcels, parcel });
  const send = async (parcel, parcels = 2) => {
    for (const op of ["pick", "pack", "ship"]) {
      const receipt = await step(op, parcel, parcels);
      assert.equal(receipt.command.state, "completed");
    }
  };
  const move = (i, stage, version, token = admin) =>
    simulateParcel(s, token, id, {
      sellerId,
      parcel: part().shipments[i - 1].id,
      stage,
      version,
    });
  const port = (token, action, payload, origin = ORIGIN) => {
    const handler = createCommerceHandler({ store: s, origin });
    return handler(
      new Request(origin + "/api/commerce/orders/" + id + "/action", {
        method: "POST",
        headers: {
          origin,
          "content-type": "application/json",
          cookie: (origin !== ORIGIN ? "__Host-" : "") + "borvat-test=" + token,
        },
        body: JSON.stringify({ action, payload, sellerId }),
      }),
    );
  };
  const attention = (token) =>
    orderWindow(s, token, { queue: "delivery" }).orderPage.total;
  return {
    ...lab,
    id,
    order,
    part,
    pay,
    act,
    step,
    send,
    move,
    port,
    attention,
    receiver: s.receivers["test-a"],
  };
}
test("all eligible 1…10 pack ratios conserve each SKU, distribute whole bundles and cap the number of parcels", () => {
  for (let x = 1; x <= 10; x++)
    for (let y = 1; y <= 10; y++) {
      const lines = [
        { skuId: "x", quantity: x, packQuantity: 3 },
        { skuId: "y", quantity: y, packQuantity: 2 },
      ];
      const max = Math.max(
        ...Array.from({ length: 10 }, (_, n) => n + 1).filter(
          (n) => x % n === 0 && y % n === 0,
        ),
      );
      assert.equal(bundleLimit(lines), max);
      for (let n = 2; n <= max; n++) {
        const plan = Array.from({ length: n }, (_, i) =>
          distribution(lines, n, i + 1),
        );
        assert.equal(
          plan.reduce((a, b) => a + b.bundles, 0),
          max,
        );
        assert.ok(
          plan.every(
            (part, i) =>
              part.packs.every(Number.isSafeInteger) &&
              part.packs.every((k) => k >= 1) &&
              part.packs[0] * y === part.packs[1] * x &&
              (!i || plan[i - 1].bundles >= part.bundles),
          ),
        );
        for (const [i, q] of [x, y].entries())
          assert.equal(
            plan.reduce((a, b) => a + b.packs[i], 0),
            q,
          );
      }
      assert.throws(() => distribution(lines, max + 1, 1), /INVALID_DISPATCH/);
      assert.equal(bundleLimit([lines[0], lines[0]]), 0);
    }
});
test("only an eligible, approved and paid order can begin a partial pick on a supporting local receiver", async (t) => {
  const { s, a, b, buyer, admin, id, act, part, pay, step, port, receiver } =
    await sample(t, [0, 3], false);
  assert.equal(part(a).parcelLimit, undefined);
  await assert.rejects(step("pick", 1), /PAYMENT_NOT_CONFIRMED/);
  await pay();
  assert.equal(part().parcelLimit, undefined);
  assert.equal(part(a).parcelLimit, 3);
  assert.equal(part().parcelPlans, undefined);
  assert.deepEqual(part(admin).parcelPlans, {
    2: [[2], [1]],
    3: [[1], [1], [1]],
  });
  const valid = { parcel: 1, parcels: 2 };
  for (const payload of [
    { parcel: 1 },
    { parcels: 2 },
    { ...valid, parcel: 0 },
    { ...valid, parcels: 2.5 },
    { ...valid, parcels: "2" },
    { ...valid, parcels: 4 },
    { ...valid, quantity: 2 },
    { ...valid, batch: {} },
    { ...valid, packs: [0] },
    { ...valid, parcel: 3 },
  ])
    await assert.rejects(act("pick", payload), /INVALID_DISPATCH/);
  for (const op of ["reserve", "invoice", "credit", "return"])
    await assert.rejects(step(op, 1), /INVALID_DISPATCH/);
  await assert.rejects(act("pick", { batch: valid }), /INVALID_ACTION_PAYLOAD/);
  await assert.rejects(act("pick", valid, a, "custom"), /INVALID_DISPATCH/);
  await assert.rejects(
    act("pick", valid, a, "pick", 2),
    /RETURN_ROUND_CHANGED/,
  );
  await assert.rejects(step("pick", 2), /DISPATCH_CHANGED/);
  await assert.rejects(step("pack", 1), /DISPATCH_CHANGED/);
  await assert.rejects(step("ship", 1), /DISPATCH_CHANGED/);
  assert.equal(
    (await port(a, "pick", valid, "https://example.invalid")).status,
    404,
  );
  assert.equal((await port(buyer, "pick", valid)).status, 403);
  assert.equal((await port(b, "pick", valid)).status, 404);
  const contract = receiver.dispatchContract;
  receiver.dispatchContract = undefined;
  await assert.rejects(step("pick", 1), /INVALID_DISPATCH/);
  receiver.dispatchContract = contract;
  s.approve(admin, sellerId, "suspended");
  await assert.rejects(act("pick", valid, admin), /SELLER_SUSPENDED/);
  s.approve(admin, sellerId, "approved");
  assert.equal(
    s.db
      .prepare(
        "SELECT count(*) AS n FROM channel_commands WHERE operation='pick'",
      )
      .get().n,
    0,
  );
  assert.equal((await port(a, "pick", valid)).status, 200);
  assert.equal(part().state, "picked");
  assert.equal(part().dispatch.step, "pack");
  await assert.rejects(act("pack"), /DISPATCH_CHANGED/);
  await assert.rejects(step("pack", 1, 3), /DISPATCH_CHANGED/);
  recallProduct(s, admin, { productId: "pot", reason: "safety" });
  await assert.rejects(step("pack", 1), /PRODUCT_RECALLED/);
  assert.equal(part().state, "picked");
});
test("one reservation, two uneven parcels, one invoice, one delivery charge and a physical refund spanning the parcels", async (t) => {
  const {
    s,
    admin,
    a,
    buyer,
    provider,
    order,
    part,
    read,
    id,
    send,
    move,
    step,
    act,
  } = await sample(t);
  const initial = order(),
    stock = await read();
  assert.equal(stock["pot-pack"], 14);
  assert.ok(initial.shippingCents > 0);
  await send(1);
  const first = part();
  assert.equal(first.state, "partially_shipped");
  assert.equal(first.references.ship, undefined);
  assert.equal(first.shipment, undefined);
  assert.equal(first.shipments.length, 1);
  assert.deepEqual(first.parcelPlans, { 2: [[2], [1]] });
  assert.equal(first.parcelDocuments, undefined);
  assert.deepEqual(part(a).parcelDocuments, [
    Object.fromEntries(
      Object.entries(first.references.dispatch.batches[0]).map(([k, v]) => [
        k,
        v.reference,
      ]),
    ),
  ]);
  assert.equal(first.shipments[0].units, 4);
  assert.deepEqual(first.shipments[0].packs, [2]);
  assert.deepEqual(first.dispatch, {
    parcels: 2,
    parcel: 2,
    step: "pick",
    shipped: 1,
  });
  assert.deepEqual(order().feedback.eligible, []);
  assert.equal(first.canRequestReturn, true);
  for (const op of ["invoice", "receipt", "credit"])
    await assert.rejects(act(op), /INVALID_TRANSITION/);
  await assert.rejects(
    act("return", { lineId: "pot-pack", quantity: 1 }),
    /INVALID_TRANSITION/,
  );
  await step("pick", 2);
  await step("pack", 2);
  await step("ship", 1);
  await step("pick", 1);
  assert.equal(part().state, "packed");
  assert.equal(part().shipments.length, 1);
  assert.equal(part().dispatch.step, "ship");
  await step("ship", 2);
  await send(1);
  await send(2);
  const final = part();
  assert.equal(final.state, "shipped");
  assert.equal(final.dispatch.step, null);
  assert.equal(final.dispatch.shipped, 2);
  assert.deepEqual(
    final.shipments.map((x) => x.units),
    [4, 2],
  );
  assert.equal(new Set(final.shipments.map((x) => x.id)).size, 2);
  assert.deepEqual(
    final.references.ship.deliveries,
    final.references.dispatch.batches.map((x) => x.ship.reference),
  );
  assert.deepEqual(order().feedback.eligible, []);
  for (const [i, stage] of route.entries()) move(1, stage, i + 1);
  assert.deepEqual(order().feedback.eligible, ["a2"]);
  for (const op of ["invoice", "invoice", "receipt", "receipt"]) await act(op);
  assert.equal(part().references.invoice.shippingCents, initial.shippingCents);
  assert.equal(part().references.invoice.totalCents, initial.totalCents);
  assert.deepEqual(await read(), stock);
  s.requestReturn(buyer, id, "a2", 5);
  await act("return", { lineId: "pot-pack", quantity: 5 });
  await act("credit");
  await refundCredit(s, admin, id, { sellerId }, provider);
  await act("refund");
  assert.equal(part().state, "refund_recorded");
  assert.deepEqual(
    part().settledReturns.map((x) => x.units),
    [5],
  );
  assert.equal(part().references.credit.shippingCents, 0);
  assert.deepEqual(part().remaining, [{ offerId: "a2", units: 1 }]);
  assert.deepEqual(await read(), stock);
  assert.deepEqual(
    part(admin).shipments.map((x) => x.next),
    [[], []],
  );
  await act("inspect", { disposition: "released" });
  assert.equal((await read())["pot-pack"], 19);
  s.requestReturn(buyer, id, "a2", 1, 2);
  assert.deepEqual(part().references.dispatch, final.references.dispatch);
  const audit = s.db
    .prepare(
      "SELECT action,count(*) AS n FROM audit WHERE resource=? AND action IN ('pick','pack','ship','invoice','receipt') GROUP BY action",
    )
    .all(id);
  assert.deepEqual(Object.fromEntries(audit.map((x) => [x.action, x.n])), {
    pick: 2,
    pack: 2,
    ship: 2,
    invoice: 1,
    receipt: 1,
  });
});

test("two SKUs keep the same ratio in each parcel and only the affected seller sees an exception after a different parcel is delivered", async (t) => {
  const {
    s,
    admin,
    buyer,
    a,
    b,
    id,
    order,
    part,
    read,
    move,
    send,
    attention,
  } = await sample(t, [2, 4], true, true);
  const stock = await read();
  for (const op of ["pick", "pack", "ship"])
    await s.executePortion(b, id, "seller-b", op);
  await send(1);
  assert.equal(part().shipments[0].units, 5);
  assert.deepEqual([...part().shipments[0].packs].sort(), [1, 2]);
  assert.throws(() => move(1, "delay", 1, a), /FORBIDDEN/);
  assert.equal(attention(buyer), 0);
  move(1, "delay", 1);
  await send(2);
  assert.equal(part().shipments.length, 2);
  assert.equal(order(b).portions.length, 1);
  assert.ok(!JSON.stringify(order(b)).includes(part().shipments[0].id));
  assert.equal(attention(b), 0);
  for (const user of [admin, buyer, a]) assert.equal(attention(user), 1);
  move(2, "collected", 1);
  move(2, "transit", 2);
  move(2, "out", 3);
  move(2, "attempted", 4);
  move(1, "delay", 1);
  assert.throws(() => move(1, "collected", 1), /STALE_PARCEL/);
  assert.throws(() => move(2, "delivered", 5), /INVALID_PARCEL/);
  const second = new CommerceStore({
    path: s.db.prepare("PRAGMA database_list").get().file,
    receivers: s.receivers,
  });
  try {
    const view = second.order(a, id).portions[0].shipments;
    assert.deepEqual(
      view.map((x) => [x.parcel, x.version, x.stage, x.units]),
      [
        [1, 2, "delay", 5],
        [2, 5, "attempted", 5],
      ],
    );
  } finally {
    second.close();
  }
  move(2, "redelivery", 5);
  move(2, "delivered", 6);
  assert.equal(attention(a), 1);
  assert.deepEqual(
    part().shipments.map((x) => x.stage),
    ["delay", "delivered"],
  );
  move(1, "resumed", 2);
  assert.equal(attention(a), 0);
  move(1, "out", 3);
  move(1, "delivered", 4);
  assert.deepEqual(
    part().shipments.map((x) => [x.version, x.events.length, x.stage, x.units]),
    [
      [5, 5, "delivered", 5],
      [7, 7, "delivered", 5],
    ],
  );
  assert.deepEqual(await read(), stock);
  const count = s.db
    .prepare(
      "SELECT count(*) AS n FROM parcel_events WHERE order_id=? AND seller=?",
    )
    .get(id, sellerId).n;
  assert.equal(count, 12);
  s.db
    .prepare("UPDATE parcel_events SET units=4 WHERE order_id=? AND seller=?")
    .run(id, sellerId);
  assert.throws(() => order(), /DISPATCH_EVIDENCE_INVALID/);
});
test("first pick and final shipment missing responses recover by receiver lookup only, even after a restart", async (t) => {
  const { s, part, act, admin, a, buyer, provider, step, receiver, id } =
    await sample(t);
  const execute = receiver.execute;
  let sent = 0;
  const lose = async (op, number) => {
    receiver.execute = async (e) => {
      const out = await execute(e);
      sent++;
      assert.equal(out.status, "completed");
      throw Error("lost reply");
    };
    const status = await step(op, number);
    assert.equal(status.command.state, "unknown");
    receiver.execute = execute;
    const pending = commandReview(s, admin, 1, provider);
    assert.equal(pending.total, 1);
    const entry = pending.entries[0];
    assert.equal(entry.parcel, number);
    assert.equal(entry.parcels, 2);
    assert.equal(entry.canCheck, true);
    return { id: entry.id, revision: entry.revision };
  };
  const recover = async (ticket) => {
    const db = new CommerceStore({
      path: s.db.prepare("PRAGMA database_list").get().file,
      receivers: s.receivers,
    });
    receiver.execute = async () => {
      sent++;
      throw Error("No resend");
    };
    try {
      const outcome = await checkCommand(db, admin, ticket, provider);
      assert.equal(outcome.outcome, "applied");
      assert.equal(commandReview(db, admin, 1, provider).total, 0);
      await assert.rejects(
        checkCommand(db, admin, ticket, provider),
        /COMMAND_REVIEW_CHANGED/,
      );
    } finally {
      db.close();
      receiver.execute = execute;
    }
  };
  const first = await lose("pick", 1);
  assert.equal(part().state, "reserved");
  assert.equal(part(buyer).dispatch, undefined);
  assert.deepEqual(part(a).dispatch, {
    parcels: 2,
    step: "pick",
    parcel: 1,
    shipped: 0,
  });
  await assert.rejects(act("pick"), /IDEMPOTENCY_CONFLICT/);
  await assert.rejects(step("pick", 1, 3), /IDEMPOTENCY_CONFLICT/);
  await recover(first);
  for (const op of ["pack", "ship"]) await step(op, 1);
  for (const op of ["pick", "pack"]) await step(op, 2);
  const last = await lose("ship", 2);
  assert.equal(part().shipments.length, 1);
  await assert.rejects(act("invoice"), /INVALID_TRANSITION/);
  await recover(last);
  assert.equal(part().shipments.length, 2);
  assert.equal(sent, 2);
  assert.equal(
    s.db
      .prepare(
        "SELECT sum(dispatches) AS n FROM channel_commands WHERE operation IN ('pick','pack','ship')",
      )
      .get().n,
    6,
  );
  assert.equal(
    s.db
      .prepare(
        "SELECT count(*) AS n FROM audit WHERE resource=? AND action='ship'",
      )
      .get(id).n,
    2,
  );
});
test("concurrent choices cannot dispatch single and split commands for the same reservation", async (t) => {
  for (const splitFirst of [true, false]) {
    const { s, act, step, receiver, part } = await sample(t);
    const enter = Promise.withResolvers(),
      release = Promise.withResolvers(),
      send = receiver.execute;
    let sends = 0;
    receiver.execute = async (e) => {
      sends++;
      enter.resolve();
      await release.promise;
      return send(e);
    };
    const one = () => act("pick"),
      many = () => step("pick", 1);
    const pending = (splitFirst ? many : one)();
    await enter.promise;
    try {
      await assert.rejects((splitFirst ? one : many)(), /IDEMPOTENCY_CONFLICT/);
      await assert.rejects(step("pick", 1, 3), /IDEMPOTENCY_CONFLICT/);
      assert.equal(
        (await (splitFirst ? many : one)()).command.state,
        "dispatching",
      );
    } finally {
      release.resolve();
    }
    await pending;
    assert.equal(part().state, "picked");
    assert.equal(!!part().dispatch, splitFirst);
    assert.equal(sends, 1);
    assert.equal(
      s.db
        .prepare(
          "SELECT count(*) AS n FROM channel_commands WHERE operation='pick'",
        )
        .get().n,
      1,
    );
  }
});
test("orders cannot advance from malformed, duplicate or incorrectly bound document evidence", async (t) => {
  for (const change of ["quantity", "duplicate", "wrong-reference", "step"]) {
    const { part, receiver, step } = await sample(t);
    await step("pick", 1);
    const send = receiver.execute;
    receiver.execute = async (e) => {
      const result = await send(e);
      if (change === "quantity") result.native.batch.packs[0]++;
      if (change === "duplicate")
        result.references[0] = result.native.reference =
          part().references.dispatch.batches[0].pick.reference;
      if (change === "wrong-reference") result.native.reference = "not-listed";
      if (change === "step") result.native.step = "pick";
      return result;
    };
    await assert.rejects(step("pack", 1), /DISPATCH_EVIDENCE_INVALID/);
    assert.equal(part().state, "picked");
    assert.equal(part().shipments.length, 0);
  }
});
test("the independent stock simulator rejects a changed batch allocation, previous step or incomplete invoice proof", async (t) => {
  for (const target of ["pick", "pack", "invoice"]) {
    const { part, act, receiver, step, send, read } = await sample(t);
    const stock = await read();
    if (target === "pack") await step("pick", 1);
    if (target === "invoice") {
      await send(1);
      await send(2);
    }
    const execute = receiver.execute;
    receiver.execute = async (input) => {
      const e = structuredClone(input);
      if (target === "pick") e.payload.batch.packs = [1];
      if (target === "pack")
        e.payload.references.dispatch.batches[0].pick.reference = "wrong";
      if (target === "invoice") e.payload.references.ship.deliveries.pop();
      return execute(e);
    };
    const result = await (target === "invoice" ? act(target) : step(target, 1));
    assert.equal(result.command.state, "rejected");
    assert.equal(
      part().state,
      { pick: "reserved", pack: "picked", invoice: "shipped" }[target],
    );
    assert.deepEqual(await read(), stock);
  }
});
test("the maximum ten parcel plan terminates with one posting and no extra stock use", async (t) => {
  const { part, act, send, read } = await sample(t, [10, 10]);
  const before = await read();
  for (let i = 1; i <= 10; i++) await send(i, 10);
  assert.equal(part().shipments.length, 10);
  assert.deepEqual(
    part().shipments.map((x) => x.units),
    Array(10).fill(3),
  );
  assert.equal(part().references.ship.deliveries.length, 10);
  await act("invoice");
  await act("receipt");
  assert.equal(part().state, "receipted");
  assert.deepEqual(await read(), before);
});
const rating = (offerId = "a2") => ({
  offerId,
  received: true,
  stars: 4,
  comment: "Het formaat past goed op de vensterbank.",
  language: "nl",
});
const route = ["collected", "transit", "out", "delivered"];
test("a tracked line requires a delivered parcel and a separate buyer declaration, including between split picks", async (t) => {
  const { s, id, a, order, part, send, step, move, admin, buyer, b } =
    await sample(t, [2, 4], true, true);
  for (const op of ["pick", "pack", "ship"])
    await s.executePortion(b, id, "seller-b", op);
  await send(1);
  for (const stage of [
    "collected",
    "transit",
    "out",
    "attempted",
    "redelivery",
    "delivered",
  ]) {
    assert.deepEqual(order().feedback.eligible, []);
    assert.throws(
      () =>
        writeReview(s, buyer, id, {
          ...rating(),
          arrival: { parcel: 1, parcels: 2 },
        }),
      /FEEDBACK_NOT_AVAILABLE/,
    );
    move(1, stage, part().shipments[0].version);
  }
  assert.equal(part().state, "partially_shipped");
  const scan = {
    parcel: 1,
    parcels: 2,
    deliveredAt: part().shipments[0].events.at(-1).at,
  };
  assert.deepEqual(order().feedback.eligible.sort(), ["a1", "a2"]);
  assert.deepEqual(order().feedback.arrivals, { a1: scan, a2: scan });
  assert.throws(
    () => writeReview(s, buyer, id, rating("b1")),
    /FEEDBACK_NOT_AVAILABLE/,
  );
  assert.throws(
    () => writeReview(s, buyer, id, { ...rating(), received: false }),
    /INVALID_FEEDBACK/,
  );
  for (const who of [a, b, admin])
    assert.throws(() => writeReview(s, who, id, rating()), /FORBIDDEN/);
  await step("pick", 2);
  const posted = writeReview(s, buyer, id, {
    ...rating(),
    arrival: { parcel: 2, parcels: 2 },
  });
  assert.deepEqual(posted.arrival, scan);
  assert.equal(posted.status, "pending");
  await step("pack", 2);
  assert.deepEqual(order().feedback.eligible, ["a1"]);
  await step("ship", 2);
  assert.deepEqual(writeReview(s, buyer, id, rating()), posted);
  assert.throws(
    () => writeReview(s, buyer, id, { ...rating(), stars: 3 }),
    /FEEDBACK_ALREADY_SUBMITTED/,
  );
  assert.equal(
    s.db.prepare("SELECT count(*) AS n FROM review_arrivals").get().n,
    1,
  );
  const approval = () =>
    decideReview(s, admin, {
      id: posted.id,
      status: "pending",
      decision: "publish",
    });
  const second = new CommerceStore({
    path: s.db.prepare("PRAGMA database_list").get().file,
    receivers: s.receivers,
  });
  try {
    assert.deepEqual(second.order(buyer, id).feedback.submitted, [posted]);
    assert.deepEqual(second.admin(admin).moderation.items[0].arrival, scan);
  } finally {
    second.close();
  }
  approval();
  const pub = publishedReviews(s.db, s.catalog()).pot;
  assert.equal(pub.count, 1);
  assert.deepEqual(Object.keys(pub.latest[0]).sort(), [
    "comment",
    "language",
    "stars",
    "submittedAt",
  ]);
  assert.ok(!JSON.stringify(order(b)).includes(posted.comment));
  decideReview(s, admin, {
    id: posted.id,
    status: "published",
    decision: "private",
  });
  assert.deepEqual(publishedReviews(s.db, s.catalog()), {});
  const saved = order().feedback.submitted[0];
  assert.equal(saved.reason, "private");
  assert.equal(saved.comment, posted.comment);
  assert.deepEqual(saved.arrival, scan);
  assert.equal(order(a).feedback, undefined);
  assert.deepEqual(s.db.prepare("PRAGMA foreign_key_check").all(), []);
});
test("the receipt stays bound to parcel two when the first is delivered later, even if the clock is identical", async (t) => {
  const { s, id, send, move, order, part, buyer } = await sample(t, [2, 4]);
  await send(1);
  await send(2);
  let now = Date.now() + 60_000;
  s.now = () => now;
  for (const n of [2, 1]) {
    for (const [i, stage] of route.entries()) move(n, stage, i + 1);
    assert.equal(order().feedback.arrivals.a1.parcel, 2);
    const line = writeReview(s, buyer, id, rating(n === 2 ? "a2" : "a1"));
    assert.deepEqual(line.arrival, {
      parcel: 2,
      parcels: 2,
      deliveredAt: new Date(now).toISOString(),
    });
  }
  const rows = s.db.prepare("SELECT parcel,version FROM review_arrivals").all();
  assert.equal(rows.length, 2);
  for (const r of rows) {
    assert.equal(r.parcel, part().shipments[1].id);
    assert.equal(r.version, 6);
  }
  assert.deepEqual(order().feedback.eligible, []);
});
test("a single parcel cannot be reviewed when tracking disappears or a different shipment is substituted", async (t) => {
  const { s, buyer, admin, ship } = start(t);
  const id = await ship();
  const order = () => s.order(buyer, id);
  const parcel = order().portions[0].shipment.id;
  const receiver = s.receivers["test-a"];
  const retained = receiver.shipmentContract;
  delete receiver.shipmentContract;
  assert.deepEqual(order().feedback.eligible, []);
  receiver.shipmentContract = retained;
  s.db
    .prepare(
      "UPDATE parcel_events SET parcel='TEST-different' WHERE order_id=?",
    )
    .run(id);
  assert.throws(order, /DISPATCH_EVIDENCE_INVALID/);
  s.db
    .prepare("UPDATE parcel_events SET parcel=? WHERE order_id=?")
    .run(parcel, id);
  for (const [i, stage] of route.entries())
    simulateParcel(s, admin, id, { parcel, sellerId, stage, version: i + 1 });
  const posted = writeReview(s, buyer, id, rating("a1"));
  assert.equal(posted.arrival.parcel, 1);
  assert.equal(posted.arrival.parcels, 1);
  assert.throws(
    () =>
      s.db.prepare("DELETE FROM parcel_events WHERE stage='delivered'").run(),
    /FOREIGN KEY/,
  );
  assert.equal(
    order().feedback.submitted[0].arrival.deliveredAt,
    posted.arrival.deliveredAt,
  );
});
