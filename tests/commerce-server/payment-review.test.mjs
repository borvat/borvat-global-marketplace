import { test } from "node:test";
import assert from "node:assert/strict";
import { paymentHarness } from "./_payments-support.mjs";

const send = (h, event) => {
  const { rawBody, headers } = h.provider.signedWebhook(event);
  return h.store.applyProviderWebhook(h.provider, rawBody, headers);
};
const admin = (h) => h.store.admin(h.admin);
const review = (h, eventId, action, cookie = h.admin) =>
  h.handler(
    h.request("/api/commerce/admin/payment-review", {
      cookie,
      body: { eventId, action },
    }),
  );

test("changed amount on a previously applied or exceptional event is one reviewable conflict", async (t) => {
  const h = paymentHarness(t);
  const o = await h.pendingOrder();
  const a = h.event(o, "succeeded", { eventId: "A" });
  assert.equal(send(h, a).outcome, "applied");
  assert.equal(send(h, a).outcome, "duplicate");
  for (let i = 0; i < 2; i++)
    assert.throws(
      () => send(h, { ...a, amountCents: o.total - 1 }),
      /IDEMPOTENCY_CONFLICT/,
    );
  assert.equal(h.store.order(h.guest, o.id).payment.status, "succeeded");
  const b = h.event(o, "succeeded", { eventId: "B", amountCents: o.total + 1 });
  assert.deepEqual(send(h, b), {
    outcome: "exception",
    kind: "PAYMENT_AMOUNT_MISMATCH",
  });
  assert.equal(send(h, b).outcome, "duplicate");
  assert.throws(
    () => send(h, { ...b, amountCents: o.total }),
    /IDEMPOTENCY_CONFLICT/,
  );
  const issues = admin(h).paymentExceptions;
  assert.equal(
    issues.filter((x) => x.kind === "IDEMPOTENCY_CONFLICT").length,
    2,
  );
  assert.equal(issues.length, 3);
  assert.equal(
    h.count(
      "SELECT count(*) FROM payment_events WHERE order_id=? AND status='succeeded'",
      o.id,
    ),
    1,
  );
  assert.equal(
    admin(h).audit.filter((a) => a.action === "payment-exception").length,
    3,
  );
});

test("reconciliation measures from the actual payment and holds a pending reservation until a provider result", async (t) => {
  const h = paymentHarness(t);
  const o = await h.reservedOrder();
  h.tick(14 * 60 * 1000);
  const start = await h.store.startPayment(h.guest, o.id, h.provider);
  h.tick(3 * 60 * 1000);
  assert.equal(
    (await h.store.reconcilePayments(h.admin, h.provider)).checked,
    0,
  );
  assert.equal((await h.store.expireUnpaid(h.admin)).results.length, 0);
  assert.throws(
    () =>
      h.store.simulatePayment(h.admin, o.id, {
        eventId: "should-not-mix",
        reference: "FAKE",
        status: "succeeded",
      }),
    /PAYMENT_RECONCILIATION_REQUIRED/,
  );
  h.tick(12 * 60 * 1000);
  h.provider.settle(start.payment.reference, "succeeded");
  assert.equal(
    (await h.store.reconcilePayments(h.admin, h.provider)).checked,
    1,
  );
  assert.equal(h.store.order(h.guest, o.id).payment.status, "succeeded");
});

test("late result after an unstarted hold expired cannot create a paid order", async (t) => {
  const h = paymentHarness(t);
  const o = await h.reservedOrder();
  h.tick(15 * 60 * 1000);
  await assert.rejects(
    h.store.startPayment(h.guest, o.id, h.provider),
    /RESERVATION_EXPIRED/,
  );
  assert.throws(
    () =>
      h.store.simulatePayment(h.admin, o.id, {
        eventId: "late-test",
        reference: "FAKE",
        status: "succeeded",
      }),
    /RESERVATION_EXPIRED/,
  );
  assert.deepEqual(
    send(
      h,
      h.event(
        { id: o.id, total: o.totalCents, reference: "sim_late" },
        "succeeded",
      ),
    ),
    { outcome: "exception", kind: "RESERVATION_EXPIRED" },
  );
  assert.equal(h.store.order(h.guest, o.id).payment.status, "not_started");
  assert.equal((await h.store.expireUnpaid(h.admin)).results.length, 1);
});

test("a provider intent returning during cancellation keeps its reference in the review queue", async (t) => {
  const h = paymentHarness(t);
  const o = await h.reservedOrder();
  const create = h.provider.createIntent.bind(h.provider);
  h.provider.createIntent = async (payload) => {
    const result = await create(payload);
    await h.store.cancelUnpaid(h.guest, o.id);
    return result;
  };
  await assert.rejects(
    h.store.startPayment(h.guest, o.id, h.provider),
    /ORDER_CANCELLATION_PENDING/,
  );
  assert.equal(h.store.order(h.guest, o.id).payment.status, "not_started");
  assert.ok(
    h.store.order(h.guest, o.id).portions.every((p) => p.state === "cancelled"),
  );
  const issue = admin(h).paymentExceptions[0];
  assert.equal(issue.kind, "ORDER_CANCELLATION_PENDING");
  assert.match(issue.reference, /^sim_/);
  assert.equal(issue.amount, o.totalCents);
});

test("review requires a named operator and fresh matching evidence. It never writes a payment", async (t) => {
  const h = paymentHarness(t);
  const o = await h.pendingOrder();
  send(h, h.event(o, "succeeded"));
  h.provider.settle(o.reference, "failed");
  const original = h.store.order(h.guest, o.id);
  for (let i = 0; i < 2; i++) {
    const audit = await h.store.reconcilePayments(h.admin, h.provider);
    assert.deepEqual(audit.mismatches, [
      { orderId: o.id, kind: "PAID_LOCALLY_NOT_AT_PROVIDER" },
    ]);
  }
  const queue = admin(h),
    event = queue.paymentExceptions[0].event_id;
  assert.equal(queue.openExceptionCount, 1);
  for (const token of [h.seller, h.guest])
    assert.equal((await review(h, event, "claim", token)).status, 403);
  assert.equal((await review(h, event, "verify")).status, 409);
  assert.equal(
    (await (await review(h, event, "claim")).json()).review_state,
    "reviewing",
  );
  assert.equal((await review(h, event, "claim")).status, 200);
  assert.equal(
    (await (await review(h, event, "escalate")).json()).review_state,
    "escalated",
  );
  assert.equal((await review(h, event, "verify")).status, 409);
  h.provider.setOutage(true);
  assert.equal((await review(h, event, "verify")).status, 503);
  assert.equal(admin(h).openExceptionCount, 1);
  h.provider.setOutage(false);
  h.provider.settle(o.reference, "succeeded");
  const result = await (await review(h, event, "verify")).json();
  assert.equal(result.review_state, "verified");
  assert.equal(admin(h).openExceptionCount, 0);
  assert.deepEqual(h.store.order(h.guest, o.id), original);
  assert.equal((await review(h, event, "verify")).status, 200);
  const receipts = admin(h).audit.filter((a) =>
    a.action.startsWith("payment-review-"),
  );
  assert.equal(receipts.length, 3);
  assert.ok(receipts.every((r) => r.actor === "admin"));
  assert.equal(
    receipts.find((r) => r.action === "payment-review-verify").change.amount,
    o.total,
  );
  h.provider.settle(o.reference, "failed");
  await h.store.reconcilePayments(h.admin, h.provider);
  assert.equal(admin(h).openExceptionCount, 1);
  assert.notEqual(admin(h).paymentExceptions[0].event_id, event);
});

test("amount differences stay open even after an unrelated matching lookup. A paid order stays paid", async (t) => {
  const h = paymentHarness(t);
  const o = await h.pendingOrder();
  h.provider.settle(o.reference, "succeeded");
  const fetchStatus = h.provider.fetchStatus.bind(h.provider);
  h.provider.fetchStatus = async (ref) => ({
    ...(await fetchStatus(ref)),
    amountCents: o.total - 1,
  });
  const mismatch = await h.store.reconcilePayments(h.admin, h.provider, {
    olderThanMs: 0,
  });
  assert.deepEqual(mismatch.mismatches, [
    { orderId: o.id, kind: "PAYMENT_AMOUNT_MISMATCH" },
  ]);
  assert.equal(h.store.order(h.guest, o.id).payment.status, "pending");
  h.provider.fetchStatus = fetchStatus;
  await h.store.reconcilePayments(h.admin, h.provider, { olderThanMs: 0 });
  const event = admin(h).paymentExceptions[0].event_id;
  assert.equal((await review(h, event, "claim")).status, 200);
  assert.equal((await review(h, event, "verify")).status, 409);
  assert.equal(admin(h).openExceptionCount, 1);
  h.provider.fetchStatus = async (ref) => ({
    ...(await fetchStatus(ref)),
    reference: "other",
  });
  const mismatch2 = await h.store.reconcilePayments(h.admin, h.provider);
  assert.equal(mismatch2.mismatches[0].kind, "REFERENCE");
  assert.equal(admin(h).openExceptionCount, 2);
  assert.equal(h.store.order(h.guest, o.id).payment.status, "succeeded");
});

test("operator queue pages cover the overflow and no arbitrary status can close an unknown payment", async (t) => {
  const h = paymentHarness(t);
  for (let i = 0; i < 101; i++) {
    const event = h.event(
      { id: "unmapped-" + i, reference: "sim_" + i, total: 1000 },
      "succeeded",
    );
    h.store.ingestProviderEvent(event, h.provider.name);
  }
  const get = async (page) =>
    h.handler(
      h.request("/api/commerce/admin?reviewPage=" + page, {
        method: "GET",
        cookie: h.admin,
      }),
    );
  const first = await (await get(1)).json(),
    second = await (await get(2)).json();
  assert.equal(first.reviewPages, 2);
  assert.equal(first.openExceptionCount, 101);
  assert.equal(first.paymentExceptions.length, 100);
  assert.equal(second.paymentExceptions.length, 1);
  assert.equal(
    new Set(
      [...first.paymentExceptions, ...second.paymentExceptions].map(
        (item) => item.event_id,
      ),
    ).size,
    101,
  );
  const event = second.paymentExceptions[0].event_id;
  assert.equal((await review(h, event, "claim")).status, 200);
  assert.equal((await review(h, event, "verify")).status, 409);
  assert.equal((await review(h, event, "resolve")).status, 400);
  assert.equal((await get(-1)).status, 400);
  assert.equal(admin(h).openExceptionCount, 101);
});

test("a repeated provider status does not duplicate a prior exception or report it applied", async (t) => {
  const h = paymentHarness(t);
  const o = await h.pendingOrder();
  h.provider.settle(o.reference, "refunded");
  for (let i = 0; i < 2; i++) {
    const report = await h.store.reconcilePayments(h.admin, h.provider, {
      olderThanMs: 0,
    });
    assert.deepEqual(report.applied, []);
    assert.deepEqual(report.exceptions, [
      { orderId: o.id, kind: "INVALID_PAYMENT_TRANSITION" },
    ]);
  }
  assert.equal(admin(h).openExceptionCount, 1);
  assert.equal(h.store.order(h.guest, o.id).payment.status, "pending");
});
