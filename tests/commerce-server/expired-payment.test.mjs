import test from "node:test";
import assert from "node:assert/strict";
import { dirname } from "node:path";
import { ORIGIN } from "./_payments-support.mjs";
import { testSalesCatalog } from "./_sales-catalog.mjs";
import { setupLab } from "../../scripts/commerce-integration/lab/setup.mjs";
import { seedExpired } from "../../scripts/commerce-integration/lab/expired.mjs";
import { simulatedBank } from "../../scripts/commerce-integration/lab/bank.mjs";
import { labReservation } from "../../scripts/commerce-integration/lab/lab-sale.mjs";
import { testCapture } from "../../packages/commerce-server/refunds.mjs";
import { reviewPayment } from "../../packages/commerce-server/payment-review.mjs";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import {
  closeExpiredIntent,
  lateCases,
  settleExpired,
} from "../../packages/commerce-server/expired-payment.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
const request = ({ eventId, revision }) => ({ eventId, revision });
function shop(t) {
  const catalog = testSalesCatalog();
  catalog.products.push({
    id: "prd_004",
    title: "Test",
    category: "Tuin",
    media: [],
  });
  catalog.skus.push({
    id: "sku-prd_004",
    productId: "prd_004",
    variant: "One unit",
    packQuantity: 1,
    references: [],
  });
  catalog.offers.push({
    id: "demo-offer-4",
    storeId: "demo-b",
    skuId: "sku-prd_004",
    priceCents: 8900,
    availabilityExample: 2,
    state: "published",
    countries: ["NL", "BE"],
  });
  const lab = setupLab(catalog);
  t.after(lab.close);
  const { store: s, provider } = lab;
  const login = (id) => s.createSession(id).token;
  const admin = login("admin"),
    other = login("appeals"),
    seller = login("demo-b"),
    buyer = login();
  const available = async () =>
    (await s.receivers["company-demo-b"].availability())["sku-prd_004"];
  return { lab, s, provider, admin, other, seller, buyer, available };
}
async function fixture(t) {
  const f = shop(t);
  const { lab, s, admin, other, provider } = f;
  const saved = await seedExpired(lab);
  const { eventId, id } = saved;
  const issue = (user = admin) =>
    lateCases(s, user, s.admin(user).paymentExceptions).find(
      (e) => e.eventId === eventId,
    );
  const assign = (action, actor = admin) =>
    reviewPayment(s, actor, { eventId, action }, provider);
  const ready = async () => {
    await assign("claim");
    await assign("escalate");
    return request(issue(other));
  };
  const approve = (input, actor = other) =>
    settleExpired(s, actor, provider, input);
  const pending = () => s.order(admin, id);
  const charged = () => provider.fetchStatus(pending().payment.reference);
  const commands = () =>
    s.db
      .prepare(
        "SELECT * FROM channel_commands WHERE operation='expired-payment-refund'",
      )
      .all();
  return {
    ...saved,
    ...f,
    issue,
    assign,
    ready,
    approve,
    pending,
    charged,
    commands,
  };
}
test("an expired Dutch reservation and a later Belgian sale of both units are never reopened by the late charge or its test refund", async (t) => {
  const {
    s,
    id,
    replacement,
    admin,
    other,
    available,
    pending,
    commands,
    charged,
    issue,
    ready,
    approve,
  } = await fixture(t);
  assert.equal(await available(), 0);
  const first = pending(),
    sold = s.order(admin, replacement);
  assert.equal(first.portions[0].state, "cancelled");
  assert.equal(first.payment.status, "cancelled");
  assert.equal(first.payment.expiredCharge.state, "review");
  assert.equal(first.payment.expiredCharge.amountCents, 8900);
  assert.equal(sold.totalCents, 17800);
  assert.equal(sold.country, "BE");
  assert.equal(sold.payment.status, "succeeded");
  assert.equal(sold.portions[0].illustration.state, "matched");
  assert.equal((await charged()).status, "succeeded");
  assert.equal(issue().step, "investigate");
  const body = await ready();
  assert.equal(issue(other).canConfirm, true);
  assert.equal(issue(admin).canConfirm, false);
  assert.ok(issue().releasedAt <= issue().observedAt);
  assert.equal((await approve(body)).step, "confirmed");
  assert.equal((await approve(body)).step, "confirmed");
  assert.equal((await charged()).status, "refunded");
  assert.equal(commands().length, 1);
  assert.equal(commands()[0].dispatches, 1);
  // The seller report correctly leaves review after resolution. Its
  // classification is the only permitted change in the order portion.
  assert.equal(first.portions[0].illustration.state, "review");
  assert.deepEqual(
    pending().portions,
    first.portions.map((p) => ({
      ...p,
      illustration: { ...p.illustration, state: "cancelled" },
    })),
  );
  assert.equal(pending().payment.status, "cancelled");
  assert.deepEqual(pending().payment.expiredCharge, {
    state: "confirmed",
    amountCents: 8900,
  });
  assert.equal(pending().id, id);
  assert.equal(s.admin(admin).openExceptionCount, 0);
  assert.deepEqual(s.order(admin, replacement), sold);
  assert.equal(await available(), 0);
});

test("an unresolved charge, changed review, or same-person approval cannot send a refund", async (t) => {
  const {
    admin,
    seller,
    buyer,
    assign,
    issue,
    approve,
    commands,
    s,
    other,
    provider,
  } = await fixture(t);
  const before = request(issue());
  await assert.rejects(approve(before), /PAYMENT_REVIEW_UNRESOLVED/);
  await assign("claim");
  await assert.rejects(approve(request(issue())), /PAYMENT_REVIEW_UNRESOLVED/);
  await assign("escalate");
  const body = request(issue());
  await assert.rejects(approve(body, admin), /INDEPENDENT_REVIEW_REQUIRED/);
  await assert.rejects(approve(before), /EXPIRED_PAYMENT_CHANGED/);
  for (const token of [buyer, seller])
    await assert.rejects(approve(body, token), /FORBIDDEN/);
  await assert.rejects(
    approve({ ...body, amountCents: 100 }),
    /INVALID_ACTION_PAYLOAD/,
  );
  await assert.rejects(approve({ ...body, eventId: "other" }), /NOT_FOUND/);
  await assert.rejects(assign("verify"), /PAYMENT_REVIEW_UNRESOLVED/);
  assert.equal(commands().length, 0);
  const send = async (token, mode, input = body) => {
    const secure = mode === "https",
      origin = secure ? "https://example.test" : ORIGIN;
    const h = createCommerceHandler({
      origin,
      store: s,
      payments: { provider, enableTestCapture: mode !== "disabled" },
      testOverdue: mode !== "standard",
    });
    return h(
      new Request(origin + "/api/commerce/admin/expired-refund", {
        method: "POST",
        headers: {
          origin,
          "content-type": "application/json",
          cookie: (secure ? "__Host-" : "") + "borvat-test=" + token,
        },
        body: JSON.stringify(input),
      }),
    );
  };
  for (const flag of ["https", "disabled", "standard"])
    assert.equal((await send(other, flag)).status, 404);
  assert.equal((await send(seller, "on")).status, 403);
  assert.equal(
    (await send(other, "on", { ...body, provider: "manual" })).status,
    422,
  );
  assert.equal(commands().length, 0);
  assert.equal((await send(other, "on")).status, 200);
  assert.equal(commands().length, 1);
});

test("a signed late charge with another open mismatch, or no durable confirmation of release, cannot be repaid by this route", async (t) => {
  const { s, id, issue, commands, ready, approve, provider, pending } =
    await fixture(t);
  const body = await ready();
  const notification = provider.signedWebhook({
    orderId: id,
    reference: pending().payment.reference,
    eventId: "second-conflicting-amount",
    currency: "EUR",
    amountCents: 8901,
    status: "succeeded",
  });
  s.applyProviderWebhook(provider, notification.rawBody, notification.headers);
  assert.equal(issue().step, "blocked");
  await assert.rejects(approve(body), /EXPIRED_PAYMENT_CHANGED/);
  await assert.rejects(approve(request(issue())), /PAYMENT_REVIEW_UNRESOLVED/);
  assert.equal(commands().length, 0);
  const second = await fixture(t);
  await second.ready();
  second.s.db
    .prepare(
      "DELETE FROM audit WHERE resource=? AND action='native-reservation-released'",
    )
    .run(second.id);
  assert.equal(second.issue().step, "blocked");
  await assert.rejects(
    second.approve(request(second.issue())),
    /PAYMENT_REVIEW_UNRESOLVED/,
  );
  assert.equal(second.commands().length, 0);
});

test("a dropped acknowledgement and shop restart recover the same simulated provider debit", async (t) => {
  const {
    s,
    other,
    provider,
    issue,
    approve,
    pending,
    ready,
    commands,
    available,
    charged,
  } = await fixture(t);
  const body = await ready();
  const send = provider.refund.bind(provider);
  let sent = 0;
  provider.refund = async (input) => {
    sent++;
    await send(input);
    throw Error("response lost");
  };
  await assert.rejects(approve(body), /PAYMENT_REVIEW_UNRESOLVED/);
  assert.equal((await charged()).status, "refunded");
  assert.equal(issue().step, "retry");
  assert.equal(pending().payment.expiredCharge.state, "review");
  const next = request(issue(other));
  assert.notEqual(next.revision, body.revision);
  await assert.rejects(approve(body), /EXPIRED_PAYMENT_CHANGED/);
  const path = s.db.prepare("PRAGMA database_list").get().file;
  const second = new CommerceStore({
    path,
    receivers: s.receivers,
    checkoutPolicy: "separate",
  });
  const bank = simulatedBank(dirname(path));
  try {
    bank.provider.refund = async () => {
      sent++;
      throw Error("refund repeated");
    };
    assert.equal(
      (await settleExpired(second, other, bank.provider, next)).step,
      "confirmed",
    );
    assert.equal(sent, 1);
    assert.equal(commands()[0].dispatches, 1);
    assert.equal(pending().payment.expiredCharge.state, "confirmed");
    assert.equal(await available(), 0);
  } finally {
    bank.close();
    second.close();
  }
});
test("only the matching current provider receipt and fully refunded intent can resolve the discrepancy", async (t) => {
  const { provider, ready, approve, issue, commands, pending, other } =
    await fixture(t);
  const original = provider.fetchRefund.bind(provider);
  const body = await ready();
  let reads = 0;
  provider.fetchRefund = async (key) => {
    const evidence = await original(key);
    reads++;
    return reads === 3 ? { ...evidence, amountCents: 8899 } : evidence;
  };
  await assert.rejects(approve(body), /PAYMENT_REVIEW_UNRESOLVED/);
  assert.equal(commands()[0].state, "completed");
  assert.equal(pending().payment.expiredCharge.state, "review");
  provider.fetchRefund = original;
  const status = provider.fetchStatus.bind(provider);
  provider.fetchStatus = async (ref) => ({
    ...(await status(ref)),
    status: "succeeded",
  });
  const current = request(issue(other));
  await assert.rejects(approve(current), /PAYMENT_REVIEW_UNRESOLVED/);
  assert.equal(issue().step, "retry");
  provider.fetchStatus = status;
  assert.equal((await approve(current)).step, "confirmed");
  assert.equal(commands()[0].dispatches, 1);
});
test("repeat compensation clicks create at most one refund and one applied recovery event", async (t) => {
  const { ready, approve, commands, s, id, issue } = await fixture(t);
  const body = await ready();
  const replies = await Promise.allSettled(
    Array.from({ length: 20 }, () => approve(body)),
  );
  assert.ok(replies.some((x) => x.status === "fulfilled"));
  for (const x of replies) {
    if (x.status === "fulfilled") assert.equal(x.value.step, "confirmed");
    else
      assert.match(
        x.reason.message,
        /EXPIRED_PAYMENT_CHANGED|PAYMENT_REVIEW_UNRESOLVED/,
      );
  }
  assert.equal(issue().step, "confirmed");
  assert.equal(commands().length, 1);
  assert.equal(commands()[0].dispatches, 1);
  assert.equal(
    s.db
      .prepare(
        "SELECT COUNT(*) n FROM audit WHERE resource=? AND action='expired-payment-refund'",
      )
      .get(id).n,
    1,
  );
});

async function overdue(t) {
  const f = shop(t),
    { s, admin, buyer, provider } = f;
  const now = s.now;
  const { id } = await labReservation(s, buyer, {
    country: "NL",
    offerId: "demo-offer-4",
    quantity: 1,
    total: 8900,
    key: "test-pending-intent",
  });
  const started = await s.startPayment(buyer, id, provider);
  const reference = started.payment.reference;
  const advance = () => {
    s.now = () => now() + 16 * 60000;
  };
  const close = () => closeExpiredIntent(s, admin, id, provider);
  const capture = () => testCapture(s, admin, id, provider);
  return {
    ...f,
    advance,
    id,
    reference,
    close,
    capture,
    state: () => s.order(buyer, id),
  };
}
// Stop the first local caller at its independent status read after the test
// provider's decision, then let the competing operation reach that same intent.
function barrier(provider) {
  const seen = Promise.withResolvers(),
    resume = Promise.withResolvers();
  const fetch = provider.fetchStatus.bind(provider);
  provider.fetchStatus = async (reference) => {
    const result = await fetch(reference);
    seen.resolve(result.status);
    await resume.promise;
    return result;
  };
  return { seen: seen.promise, release: resume.resolve };
}
test("pending intent cannot release early. When capture wins a concurrent expiry, its hold is preserved", async (t) => {
  const { available, advance, close, capture, state, provider, s, id, admin } =
    await overdue(t);
  await assert.rejects(close(), /PAYMENT_REVIEW_UNRESOLVED/);
  advance();
  const race = barrier(provider);
  const captured = capture();
  assert.equal(await race.seen, "succeeded");
  try {
    await assert.rejects(close(), /PAYMENT_REVIEW_UNRESOLVED/);
    assert.equal(state().payment.status, "pending");
    assert.equal(await available(), 1);
  } finally {
    race.release();
  }
  assert.equal((await captured).payment.status, "succeeded");
  assert.equal(state().portions[0].state, "reserved");
  assert.equal(state().cancellationRequested, false);
  await assert.rejects(
    s.cancelUnpaid(admin, id),
    /PAYMENT_RECONCILIATION_REQUIRED/,
  );
  assert.equal(s.admin(admin).openExceptionCount, 0);
});
test("when the provider cancellation wins, a concurrent capture is denied and one hold is released after confirmation", async (t) => {
  const { available, advance, close, capture, state, s, provider, reference } =
    await overdue(t);
  advance();
  const race = barrier(provider);
  const closing = close();
  assert.equal(await race.seen, "cancelled");
  try {
    await assert.rejects(capture(), /PAYMENT_RECONCILIATION_REQUIRED/);
    assert.equal(state().payment.status, "pending");
    assert.equal(await available(), 1);
  } finally {
    race.release();
  }
  assert.equal((await closing).payment.status, "cancelled");
  assert.equal((await close()).portions[0].state, "cancelled");
  assert.equal(state().payment.expiredCharge, undefined);
  assert.equal((await provider.fetchStatus(reference)).status, "cancelled");
  assert.equal(await available(), 2);
  assert.equal(
    s.db
      .prepare(
        "SELECT COUNT(*) n FROM audit WHERE action='native-reservation-released'",
      )
      .get().n,
    1,
  );
});
test("provider outage or a mismatched confirmation cannot authorize release, even after the expiry time", async (t) => {
  const { available, advance, close, state, provider } = await overdue(t);
  advance();
  provider.setOutage(true);
  await assert.rejects(close(), /PAYMENT_PROVIDER_UNAVAILABLE/);
  provider.setOutage(false);
  const get = provider.fetchStatus.bind(provider);
  provider.fetchStatus = async (ref) => ({
    ...(await get(ref)),
    amountCents: 8901,
  });
  await assert.rejects(close(), /PAYMENT_REVIEW_UNRESOLVED/);
  assert.equal(state().payment.status, "pending");
  assert.equal(await available(), 1);
  provider.fetchStatus = get;
  await close();
  assert.equal(await available(), 2);
});

test("the ordered audit must prove the exact release came before the same payment notice even at identical clock times", async (t) => {
  const { s, id, ready, approve, issue, commands, other } = await fixture(t);
  const before = await ready();
  const when = issue().observedAt;
  // A coarse clock alone cannot disqualify correctly ordered evidence.
  s.db
    .prepare(
      "UPDATE audit SET at=? WHERE resource=? AND action='native-reservation-released'",
    )
    .run(when, id);
  assert.equal(issue(other).canConfirm, true);
  await assert.rejects(approve(before), /EXPIRED_PAYMENT_CHANGED/);
  const current = request(issue(other));
  s.db
    .prepare(
      "UPDATE audit SET seq=(SELECT MAX(seq) + 1 FROM audit) WHERE resource=? AND action='native-reservation-released'",
    )
    .run(id);
  assert.equal(issue(other).step, "blocked");
  await assert.rejects(approve(current), /EXPIRED_PAYMENT_CHANGED/);
  await assert.rejects(
    approve(request(issue(other))),
    /PAYMENT_REVIEW_UNRESOLVED/,
  );
  assert.equal(commands().length, 0);
  const next = await fixture(t);
  await next.ready();
  next.s.db
    .prepare(
      "DELETE FROM audit WHERE resource=? AND action='payment-exception'",
    )
    .run(next.id);
  assert.equal(next.issue().step, "blocked");
  assert.equal(next.commands().length, 0);
});

test("a new success event for an already repaid charge remains visible but cannot initiate a second payment", async (t) => {
  const {
    s,
    provider,
    id,
    ready,
    approve,
    pending,
    other,
    commands,
    available,
  } = await fixture(t);
  const body = await ready();
  assert.equal((await approve(body)).step, "confirmed");
  const eventId = "test-another-charge-notice";
  const notification = provider.signedWebhook({
    orderId: id,
    reference: pending().payment.reference,
    eventId,
    currency: "EUR",
    amountCents: 8900,
    status: "succeeded",
  });
  assert.equal(
    s.applyProviderWebhook(provider, notification.rawBody, notification.headers)
      .outcome,
    "exception",
  );
  const all = lateCases(s, other, s.admin(other).paymentExceptions);
  const next = all.find((x) => x.eventId === eventId);
  assert.equal(next.step, "blocked");
  await assert.rejects(approve(request(next)), /PAYMENT_REVIEW_UNRESOLVED/);
  assert.equal(s.admin(other).openExceptionCount, 1);
  assert.equal(pending().payment.expiredCharge.state, "review");
  assert.equal(commands().length, 1);
  assert.equal(commands()[0].dispatches, 1);
  assert.equal(await available(), 0);
});

test("an outage during the final refund read keeps the first receipt and resolves through a later lookup", async (t) => {
  const { provider, ready, approve, issue, other, pending, commands } =
    await fixture(t);
  const body = await ready();
  const original = provider.fetchRefund.bind(provider);
  let count = 0;
  provider.fetchRefund = async (key) => {
    if (++count === 3) provider.setOutage(true);
    return original(key);
  };
  await assert.rejects(approve(body), /PAYMENT_PROVIDER_UNAVAILABLE/);
  assert.equal(pending().payment.expiredCharge.state, "review");
  assert.equal(issue(other).step, "retry");
  provider.setOutage(false);
  assert.equal((await approve(request(issue(other)))).step, "confirmed");
  assert.equal(commands().length, 1);
  assert.equal(commands()[0].dispatches, 1);
});
