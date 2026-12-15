import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname } from "node:path";
import { checkout, ORIGIN } from "./_payments-support.mjs";
import { start } from "./_lab-support.mjs";
import { simulatedBank } from "../../scripts/commerce-integration/lab/bank.mjs";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
import {
  refundCredit,
  testCapture,
} from "../../packages/commerce-server/refunds.mjs";

async function orderFixture(
  t,
  { items = ["a1"], method = "standaard", packPrice = 5990 } = {},
) {
  const x = start(t, packPrice),
    { s, admin, buyer, provider } = x;
  if (items.length > 1) s.checkoutPolicy = "combined";
  const q = await s.quote(buyer, {
    country: "NL",
    shippingMethod: method,
    lines: items.map((offerId) => ({ offerId, quantity: 1 })),
  });
  const { id } = s.place(buyer, {
    checkout,
    quoteId: q.id,
    idempotencyKey: "refund-order",
  });
  await s.reserveOrder(buyer, id);
  const post = async (token, action, body, enabled = true) => {
    const handler = createCommerceHandler({
      store: s,
      origin: ORIGIN,
      payments: { provider, enableTestCapture: enabled },
    });
    return handler(
      new Request(ORIGIN + "/api/commerce/orders/" + id + "/" + action, {
        method: "POST",
        headers: {
          origin: ORIGIN,
          "content-type": "application/json",
          cookie: "borvat-test=" + token,
        },
        body: JSON.stringify(body),
      }),
    );
  };
  const capture = (token = admin, enabled = true) =>
    post(token, "payment-simulator", { status: "succeeded" }, enabled);
  assert.equal((await capture(admin, false)).status, 409);
  assert.equal((await capture(buyer)).status, 403);
  const paid = await capture();
  assert.equal(paid.status, 200);
  assert.equal((await paid.json()).payment.status, "succeeded");
  const second = await testCapture(s, admin, id, provider);
  assert.equal(second.payment.mode, "provider:simulated");
  const part = (seller = "a") =>
    s.order(buyer, id).portions.find((p) => p.sellerId === "seller-" + seller);
  const act = (action, seller = "a", payload) =>
    s.executePortion(x[seller], id, "seller-" + seller, action, payload);
  const receive = async (seller = "a", quantity = 1) => {
    for (const action of ["pick", "pack", "ship", "invoice", "receipt"])
      await act(action, seller);
    const line = second.lines.find((l) => l.sellerId === "seller-" + seller);
    s.requestReturn(buyer, id, line.offerId, quantity);
    await act("return", seller, { lineId: line.skuId, quantity });
    await act("credit", seller);
  };
  const refund = (seller = "a", actor = admin) =>
    refundCredit(s, actor, id, { sellerId: "seller-" + seller }, provider);
  return {
    ...x,
    id,
    part,
    receive,
    act,
    refund,
    post,
    reference: second.payment.reference,
  };
}
test("a confirmed provider refund is distinct from a credit and a later accounting reference. The whole order includes standard shipping", async (t) => {
  const {
    post,
    id,
    part,
    s,
    admin,
    buyer,
    a,
    receive,
    act,
    refund,
    provider,
    reference,
  } = await orderFixture(t);
  await assert.rejects(refund(), /CREDIT_NOT_CONFIRMED/);
  await receive();
  const amount = part().refund;
  assert.deepEqual(amount, {
    state: "ready",
    itemsCents: 2995,
    shippingCents: 495,
    amountCents: 3490,
  });
  await assert.rejects(act("refund"), /REFUND_CHECK_REQUIRED/);
  assert.equal((await provider.fetchStatus(reference)).status, "succeeded");
  const op = (actor, input = { sellerId: "seller-a" }, enabled = true) =>
    post(actor, "refund-credit", input, enabled);
  assert.equal((await op(admin, undefined, false)).status, 503);
  assert.equal((await op(a)).status, 403);
  assert.equal((await op(buyer)).status, 403);
  assert.equal(
    (await op(admin, { sellerId: "seller-a", amountCents: 2000 })).status,
    400,
  );
  const result = await op(admin);
  assert.equal(result.status, 200);
  assert.equal((await result.json()).payment.status, "refunded");
  assert.equal(part().state, "credited");
  assert.equal(part().refund.state, "confirmed");
  assert.equal((await provider.fetchStatus(reference)).status, "refunded");
  await act("refund");
  assert.equal(part().state, "refund_recorded");
  assert.equal(s.order(buyer, id).totalCents, 3490);
  assert.equal((await refund()).payment.status, "refunded");
  assert.equal(
    s.db
      .prepare("SELECT count(*) n FROM audit WHERE action='provider-refund'")
      .get().n,
    1,
  );
});
test("returning one unit of an odd-cent pack cannot mark the entire payment as refunded", async (t) => {
  const { part, receive, refund, provider, reference, id, s } =
    await orderFixture(t, { items: ["a2"], packPrice: 5991 });
  await receive("a", 1);
  assert.deepEqual(part().refund, {
    state: "ready",
    amountCents: 2996,
    itemsCents: 2996,
    shippingCents: 0,
  });
  const order = await refund();
  assert.equal(order.payment.status, "succeeded");
  assert.equal(part().refund.state, "confirmed");
  assert.equal((await provider.fetchStatus(reference)).status, "succeeded");
  const late = {
    eventId: "full-return",
    status: "refund_pending",
    orderId: id,
    amountCents: 5991,
    reference,
    currency: "EUR",
  };
  assert.equal(
    s.ingestProviderEvent(late, provider.name).kind,
    "CREDIT_NOT_CONFIRMED",
  );
  await assert.rejects(
    provider.refund({
      orderId: id,
      reference,
      amountCents: 2996,
      currency: "EUR",
      idempotencyKey: "extra",
    }),
    /REFUND_NOT_ALLOWED/,
  );
});
test("standard delivery is refunded on a complete return and the optional express upgrade is left separate", async (t) => {
  const { receive, refund, part } = await orderFixture(t, {
    method: "express",
  });
  await receive();
  const order = await refund();
  assert.equal(order.totalCents, 3790);
  assert.equal(order.payment.status, "succeeded");
  assert.equal(part().refund.amountCents, 3490);
  assert.equal(part().refund.shippingCents, 495);
});
test("two sellers have independent credit references. Only the exact sum can close the full payment", async (t) => {
  const { id, s, a, receive, act, refund, part } = await orderFixture(t, {
    items: ["a1", "b1"],
  });
  await receive();
  await receive("b");
  assert.equal((await refund()).payment.status, "succeeded");
  await act("refund");
  assert.equal(part("b").refund.state, "ready");
  assert.equal(s.order(a, id).portions.length, 1);
  assert.equal((await refund("b")).payment.status, "refunded");
  assert.notEqual(
    part("a").references.providerRefund.reference,
    part("b").references.providerRefund.reference,
  );
});
test("a lost response after a provider refund is recovered from separate reopened stores without redispatch", async (t) => {
  const { id, s, admin, buyer, provider, receive, refund, part } =
    await orderFixture(t);
  await receive();
  const original = provider.refund.bind(provider);
  let dispatches = 0;
  provider.refund = async (input) => {
    dispatches++;
    await original(input);
    throw Error("local reply lost");
  };
  await assert.rejects(refund(), /REFUND_CHECK_REQUIRED/);
  assert.equal(part().refund.state, "checking");
  const path = s.db.prepare("PRAGMA database_list").get().file;
  const bank = simulatedBank(dirname(path));
  const recovered = new CommerceStore({
    path,
    receivers: s.receivers,
    checkoutPolicy: "separate",
  });
  bank.provider.refund = async () => {
    dispatches++;
    throw Error("unexpected second request");
  };
  try {
    const again = () =>
      refundCredit(
        recovered,
        admin,
        id,
        { sellerId: "seller-a" },
        bank.provider,
      );
    assert.equal((await again()).payment.status, "refunded");
    assert.equal((await again()).portions[0].refund.state, "confirmed");
    assert.equal(recovered.order(buyer, id).totalCents, 3490);
    assert.equal(dispatches, 1);
    assert.equal(
      s.db
        .prepare(
          "SELECT dispatches FROM channel_commands WHERE operation='provider-refund'",
        )
        .get().dispatches,
      1,
    );
  } finally {
    recovered.close();
    bank.close();
  }
});
test("a wrong refund receipt or outage keeps the order pending review, without booking a refund", async (t) => {
  const { receive, refund, provider, part, act } = await orderFixture(t);
  await receive();
  provider.setOutage(true);
  await assert.rejects(refund(), /REFUND_CHECK_REQUIRED/);
  provider.setOutage(false);
  const fetch = provider.fetchRefund.bind(provider);
  provider.fetchRefund = async (key) => {
    const real = await fetch(key);
    return real ? { ...real, amountCents: 1 } : null;
  };
  await assert.rejects(refund(), /REFUND_CHECK_REQUIRED/);
  await assert.rejects(refund(), /REFUND_CHECK_REQUIRED/);
  await assert.rejects(act("refund"), /REFUND_CHECK_REQUIRED/);
  assert.equal(part().refund.state, "checking");
  provider.fetchRefund = fetch;
  assert.equal((await refund()).payment.status, "refunded");
});
test("the return receipt and exact invoice amounts are required to accept the credit", async (t) => {
  const { s, receive, refund, part } = await orderFixture(t);
  const receiver = s.receivers["test-a"],
    forward = receiver.execute;
  receiver.execute = async (input) => {
    const result = await forward(input);
    if (input.operation === "credit") result.native.totalCents -= 1;
    return result;
  };
  await assert.rejects(receive(), /CREDIT_NOT_CONFIRMED/);
  assert.equal(part().state, "returned");
  await assert.rejects(refund(), /CREDIT_NOT_CONFIRMED/);
});
