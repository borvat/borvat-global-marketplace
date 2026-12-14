import test from "node:test";
import assert from "node:assert/strict";
import { dirname } from "node:path";
import { start } from "./_lab-support.mjs";
import { checkout } from "./_payments-support.mjs";
import {
  testCapture,
  refundCredit,
  fullyRefunded,
} from "../../packages/commerce-server/refunds.mjs";
import { sellerReport } from "../../packages/commerce-server/seller-report.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import { simulatedBank } from "../../scripts/commerce-integration/lab/bank.mjs";

const sellerId = "seller-a",
  origin = "http://127.0.0.1:4122";
async function fixture(
  t,
  {
    pack = 1001,
    quantity = 2,
    single = true,
    shippingMethod = "standaard",
  } = {},
) {
  const x = start(t, pack),
    { s, buyer, a, admin, provider } = x;
  const quote = await s.quote(buyer, {
    country: "NL",
    shippingMethod,
    lines: [
      ...(single ? [{ offerId: "a1", quantity: 1 }] : []),
      { offerId: "a2", quantity },
    ],
  });
  const { id } = s.place(buyer, {
    quoteId: quote.id,
    checkout,
    idempotencyKey: "return-rounds",
  });
  await s.reserveOrder(buyer, id);
  await testCapture(s, admin, id, provider);
  const readOrder = (user = buyer) => s.order(user, id);
  const part = (user) => readOrder(user).portions[0];
  const notify = (offer = "a2", units = 1, round = 1) =>
    s.requestReturn(buyer, id, offer, units, round);
  const see = (round) => s.seeReturn(a, id, sellerId, round);
  const act = (action, round = 1, payload = {}) =>
    s.executePortion(a, id, sellerId, action, payload, action, round);
  const take = (round = 1, lineId = "pot-pack", quantity = 1) =>
    act("return", round, { lineId, quantity });
  const refund = (round = 1) =>
    refundCredit(s, admin, id, { sellerId, round }, provider);
  const statement = () => part(a).illustration;
  const report = () => {
    const date = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Europe/Amsterdam",
    }).format(new Date(readOrder().createdAt));
    return sellerReport(
      s,
      a,
      origin + "/api/commerce/seller-report?from=" + date + "&through=" + date,
    );
  };
  const post = async (user, action, body) => {
    const handler = createCommerceHandler({
      store: s,
      origin,
      payments: { provider, enableTestCapture: true },
    });
    return handler(
      new Request(origin + "/api/commerce/orders/" + id + "/" + action, {
        method: "POST",
        headers: {
          origin,
          "content-type": "application/json",
          cookie: "borvat-test=" + user,
        },
        body: JSON.stringify(body),
      }),
    );
  };
  for (const action of ["pick", "pack", "ship", "invoice", "receipt"])
    await act(action);
  const close = async (round = 1) => {
    const { offerId, units } = part().returnNotice;
    await take(round, offerId === "a2" ? "pot-pack" : "pot-single", units);
    await act("credit", round);
    await refund(round);
    await act("refund", round);
  };
  return {
    ...x,
    id,
    part,
    readOrder,
    notify,
    see,
    act,
    take,
    refund,
    statement,
    report,
    close,
    post,
  };
}

test("four rounds spanning SKUs preserve earlier documents and reverse standard delivery exactly once", async (t) => {
  const h = await fixture(t),
    {
      s,
      id,
      part,
      readOrder,
      notify,
      see,
      act,
      take,
      refund,
      report,
      statement,
    } = h;
  assert.equal(readOrder().totalCents, 5492);
  const events = [
    ["a2", 1, 501, 0],
    ["a1", 1, 2995, 0],
    ["a2", 2, 1001, 0],
    ["a2", 1, 500, 495],
  ];
  const prior = [];
  for (const [
    idx,
    [offer, units, itemsCents, shippingCents],
  ] of events.entries()) {
    const round = idx + 1;
    assert.ok(part().canRequestReturn);
    assert.equal(part().nextReturnRound ?? 1, round);
    notify(offer, units, round);
    see(round);
    assert.equal(part().returnNotice.units, units);
    assert.equal(part().returnNotice.offerId, offer);
    assert.ok(part().returnNotice.seenAt);
    assert.equal(part().canRequestReturn, undefined);
    assert.equal(statement().state, "return");
    assert.equal(report().totals.invoiceCents, 0);
    assert.equal(report().counts.pending, 1);
    assert.deepEqual(part().priorReturns ?? [], prior);
    await take(round, offer === "a2" ? "pot-pack" : "pot-single", units);
    assert.equal(statement().state, "credit");
    await act("credit", round);
    const { credit } = part().references;
    assert.equal(credit.itemsCents, itemsCents);
    assert.equal(credit.shippingCents, shippingCents);
    assert.equal(credit.totalCents, itemsCents + shippingCents);
    assert.equal(
      credit.previousCreditReference,
      prior.at(-1)?.credit.reference,
    );
    assert.equal(part().canInspectEarlier, undefined);
    assert.equal(!!part(h.a).canInspectEarlier, round > 1);
    assert.equal(part().sequentialReturns, true);
    assert.equal(part().settledReturns.length, idx);
    assert.equal(statement().state, "provider");
    assert.equal(fullyRefunded(s.db, id), false);
    await refund(round);
    assert.equal(statement().state, "refund");
    assert.deepEqual(
      part().settledReturns,
      events.slice(0, round).map(([item, n, value, shipping], i) => ({
        round: i + 1,
        skuId: item === "a1" ? "pot-single" : "pot-pack",
        units: n,
        source: "simulator",
        itemsCents: value,
        shippingCents: shipping,
        amountCents: value + shipping,
      })),
    );
    assert.equal(fullyRefunded(s.db, id), round === 4);
    assert.equal(
      readOrder().payment.status,
      round === 4 ? "refunded" : "succeeded",
    );
    await act("refund", round);
    const refs = part().references;
    prior.push({
      return: refs.return,
      credit,
      providerRefund: refs.providerRefund,
      refund: refs.refund,
      notice: part().returnNotice,
    });
    assert.equal(statement().state, "matched");
    assert.equal(
      statement().creditCents,
      prior.reduce((sum, e) => sum + e.credit.totalCents, 0),
    );
    assert.equal(report().counts.matched, 1);
    assert.equal(report().totals.residualCents, statement().residualCents);
    assert.deepEqual(part().shipment.next, []);
  }
  assert.equal(statement().reversedFeeCents, 500);
  assert.equal(statement().creditShippingCents, 495);
  assert.equal(statement().creditReferences.length, 4);
  assert.equal(report().totals.residualCents, 0);
  assert.equal(part().canRequestReturn, undefined);
  assert.equal(new Set(prior.map((x) => x.providerRefund.reference)).size, 4);
  assert.throws(() => notify("a2", 1, 5), /RETURN_ROUND_CHANGED/);
  assert.equal((await h.read())["pot-pack"], 0);
  assert.equal((await h.read())["pot-single"], 1);
  assert.equal(
    (await h.provider.fetchStatus(readOrder().payment.reference)).status,
    "refunded",
  );
});

test("a later release always acts on its own quarantined units and never rewrites another refund", async (t) => {
  const h = await fixture(t);
  const { act, notify, part, read, close } = h;
  notify();
  await close();
  const receipt = part().references.refund.reference;
  notify("a1", 1, 2);
  await close(2);
  assert.equal((await read())["pot-pack"], 0);
  await act("inspect", 1, { disposition: "released" });
  assert.equal((await read())["pot-pack"], 1);
  assert.equal(part().priorReturns[0].inspect.disposition, "released");
  assert.equal(part().priorReturns[0].refund.reference, receipt);
  assert.equal(part().inspection, undefined);
  assert.equal(part(h.a).inspection, "quarantine");
  await act("inspect", 1, { disposition: "released" });
  assert.equal((await read())["pot-pack"], 1);
  await assert.rejects(
    act("inspect", 1, { disposition: "held" }),
    /IDEMPOTENCY_CONFLICT/,
  );
  notify("a2", 3, 3);
  await act("inspect", 2, { disposition: "held" });
  assert.equal(part().state, "return_requested");
  assert.equal(part().priorReturns[1].inspect.disposition, "held");
  assert.equal((await read())["pot-single"], 1);
  await close(3);
  await act("inspect", 3, { disposition: "released" });
  assert.equal((await read())["pot-pack"], 4);
  assert.equal((await read())["pot-single"], 1);
  assert.equal(part().state, "refund_recorded");
  assert.equal(h.statement().residualCents, 0);
});

test("cumulative fees round once for equal return prices and express delivery remains separate", async (t) => {
  const h = await fixture(t, {
    single: false,
    pack: 5990,
    quantity: 1,
    shippingMethod: "express",
  });
  h.notify();
  await h.close();
  assert.equal(h.statement().reversedFeeCents, 300);
  h.notify("a2", 1, 2);
  await h.close(2);
  assert.equal(h.statement().reversedFeeCents, 599);
  assert.equal(h.statement().creditCents, 5990);
  assert.equal(h.statement().creditShippingCents, 0);
  assert.equal(h.statement().residualCents, 795);
  assert.equal(h.part().canRequestReturn, undefined);
  assert.equal(h.readOrder().payment.status, "succeeded");
  assert.equal(fullyRefunded(h.s.db, h.id), false);
});

test("external actions always name the exact active return and retries cannot advance the next one", async (t) => {
  const h = await fixture(t);
  const {
    a,
    b,
    buyer,
    admin,
    post,
    notify,
    close,
    part,
    act,
    take,
    refund,
    see,
  } = h;
  notify();
  await close();
  const original = part();
  for (const round of [3, 0, -1, "2", 2.5, null]) {
    const r = await post(buyer, "return-notice", {
      offerId: "a2",
      units: 2,
      round,
    });
    assert.equal(r.status, 409);
  }
  assert.throws(() => notify("a2", 4, 2), /INVALID_RETURN_QUANTITY/);
  assert.deepEqual(part(), original);
  assert.equal(
    (await post(buyer, "return-notice", { offerId: "a2", units: 3, round: 2 }))
      .status,
    200,
  );
  assert.equal(
    (await post(buyer, "return-notice", { offerId: "a2", units: 3, round: 2 }))
      .status,
    200,
  );
  assert.equal(
    (await post(buyer, "return-notice", { offerId: "a1", units: 1, round: 2 }))
      .status,
    409,
  );
  assert.equal(
    (await post(b, "return-seen", { sellerId, round: 2 })).status,
    403,
  );
  assert.equal((await post(a, "return-seen", { sellerId })).status, 409);
  assert.equal(
    (await post(a, "return-seen", { sellerId, round: 2 })).status,
    200,
  );
  assert.throws(() => see(1), /RETURN_ROUND_CHANGED/);
  await assert.rejects(take(1), /RETURN_ROUND_CHANGED/);
  await assert.rejects(take(2, "pot-pack", 4), /INVALID_RETURN_QUANTITY/);
  await assert.rejects(take(2, "pot-single", 1), /RETURN_NOTICE_MISMATCH/);
  await assert.rejects(act("credit", 1), /RETURN_ROUND_CHANGED/);
  await assert.rejects(refund(1), /RETURN_ROUND_CHANGED/);
  assert.equal(
    (
      await post(admin, "action", {
        sellerId,
        action: "return",
        round: 2,
        key: "other",
        payload: { lineId: "pot-pack", quantity: 3 },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await post(a, "action", {
        sellerId,
        action: "return",
        round: 2,
        payload: { lineId: "pot-pack", quantity: 3 },
      })
    ).status,
    200,
  );
  assert.equal(
    (await post(a, "action", { sellerId, action: "credit", round: 2 })).status,
    200,
  );
  assert.equal((await post(admin, "refund-credit", { sellerId })).status, 409);
  assert.equal(
    (await post(a, "refund-credit", { sellerId, round: 2 })).status,
    403,
  );
  assert.equal(
    (await post(admin, "refund-credit", { sellerId, round: 2 })).status,
    200,
  );
  assert.equal(
    (await post(a, "action", { sellerId, action: "refund", round: 2 })).status,
    200,
  );
  assert.deepEqual(part().remaining, [{ offerId: "a1", units: 1 }]);
  assert.deepEqual(notify().portions[0], part());
  assert.throws(() => notify("a2", 2, 1), /RETURN_NOTICE_CONFLICT/);
  assert.equal(
    (await post(b, "action", { sellerId, action: "refund", round: 2 })).status,
    404,
  );
  const latest = part();
  await refund(2);
  await act("refund", 2);
  assert.deepEqual(part(), latest);
});

test("lose the second provider acknowledgment and reopen the same order, bank and command journal without redispatch", async (t) => {
  const h = await fixture(t, { single: false, pack: 5991, quantity: 1 });
  const {
    s,
    provider,
    notify,
    close,
    part,
    act,
    take,
    refund,
    admin,
    id,
    buyer,
  } = h;
  notify();
  await close();
  assert.equal(part().refund.amountCents, 2996);
  notify("a2", 1, 2);
  await take(2);
  await act("credit", 2);
  assert.equal(part().refund.amountCents, 2995);
  const send = provider.refund.bind(provider);
  let dispatched = 0;
  provider.refund = async (input) => {
    dispatched++;
    await send(input);
    throw Error("reply lost");
  };
  await assert.rejects(refund(2), /REFUND_CHECK_REQUIRED/);
  assert.equal(part().refund.state, "checking");
  assert.equal(part().canRequestReturn, undefined);
  const path = s.db.prepare("PRAGMA database_list").get().file;
  const bank = simulatedBank(dirname(path));
  const next = new CommerceStore({
    path,
    receivers: s.receivers,
    checkoutPolicy: "separate",
  });
  t.after(() => {
    next.close();
    bank.close();
  });
  bank.provider.refund = async () => {
    dispatched++;
    throw Error("unexpected second request");
  };
  const recover = () =>
    refundCredit(next, admin, id, { sellerId, round: 2 }, bank.provider);
  const confirmed = await recover();
  assert.equal(confirmed.payment.status, "refunded");
  assert.equal(confirmed.portions[0].refund.state, "confirmed");
  assert.equal(
    confirmed.portions[0].priorReturns[0].providerRefund.totalCents,
    2996,
  );
  await recover();
  await next.executePortion(h.a, id, sellerId, "refund", {}, "refund", 2);
  assert.equal(next.order(buyer, id).portions[0].state, "refund_recorded");
  assert.equal(dispatched, 1);
  const journal = s.db
    .prepare(
      "SELECT dispatches FROM channel_commands WHERE operation='provider-refund'",
    )
    .all();
  assert.deepEqual(
    journal.map((x) => x.dispatches),
    [1, 1],
  );
});

test("a previous inspection can finish after the next notice without taking its place", async (t) => {
  const h = await fixture(t);
  const { s, notify, part, act, close, read } = h;
  notify();
  await close();
  const receiver = s.receivers["test-a"],
    original = receiver.execute;
  let resume, started;
  const block = new Promise((resolve) => (resume = resolve));
  const dispatched = new Promise((resolve) => (started = resolve));
  receiver.execute = async (input) => {
    const effect = await original(input);
    if (input.operation === "inspect") {
      started();
      await block;
    }
    return effect;
  };
  const inFlight = act("inspect", 1, { disposition: "released" });
  await dispatched;
  try {
    notify("a1", 1, 2);
    await close(2);
  } finally {
    resume();
  }
  await inFlight;
  assert.equal(part(h.a).inspection, "quarantine");
  assert.equal(part().priorReturns[0].inspect.disposition, "released");
  assert.equal(part().references.return.lineId, "pot-single");
  assert.equal(part().state, "refund_recorded");
  assert.equal((await read())["pot-pack"], 1);
  assert.equal((await read())["pot-single"], 1);
});

test("a changed previous bank receipt quarantines the entire calculation before any later money movement", async (t) => {
  const h = await fixture(t),
    { s, id, notify, close, act, take, part, refund, provider } = h;
  notify();
  await close();
  notify("a2", 1, 2);
  await take(2);
  await act("credit", 2);
  let issued = 0;
  provider.refund = async () => {
    issued++;
    throw Error("unverified credit");
  };
  const row = s.db
    .prepare("SELECT refs FROM portions WHERE order_id=?")
    .get(id);
  const refs = JSON.parse(row.refs);
  refs.priorReturns[0].providerRefund.totalCents++;
  s.db
    .prepare("UPDATE portions SET refs=? WHERE order_id=?")
    .run(JSON.stringify(refs), id);
  assert.equal(part().returnReview, true);
  assert.equal(part().settledReturns, undefined);
  assert.equal(part(h.a).illustration.state, "review");
  assert.equal(h.report().counts.review, 1);
  await assert.rejects(refund(2), /CREDIT_NOT_CONFIRMED/);
  assert.equal(issued, 0);
  assert.equal(fullyRefunded(s.db, id), false);
});

test("an unnegotiated adapter cannot accept another cycle and an unbound second request changes no state", async (t) => {
  const h = await fixture(t);
  h.notify();
  await h.close();
  const first = h.part();
  assert.equal(first.nextReturnRound, 2);
  const receiver = h.s.receivers["test-a"];
  delete receiver.returnSeries;
  assert.equal(h.part().canRequestReturn, undefined);
  assert.throws(() => h.notify("a2", 1, 2), /RETURN_ROUND_CHANGED/);
  await assert.rejects(h.take(2), /RETURN_ROUND_CHANGED/);
  assert.deepEqual(h.part().references, first.references);
});
