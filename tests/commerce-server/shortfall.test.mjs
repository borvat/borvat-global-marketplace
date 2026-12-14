import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { testSalesCatalog } from "./_sales-catalog.mjs";
import { setupLab } from "../../scripts/commerce-integration/lab/setup.mjs";
import { simulatedBank } from "../../scripts/commerce-integration/lab/bank.mjs";
import {
  shortfallReview,
  seedShortfall,
} from "../../scripts/commerce-integration/lab/shortfall.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
import { refundCredit } from "../../packages/commerce-server/refunds.mjs";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import { ORIGIN } from "./_payments-support.mjs";

const instruction = ({ stage, revision }) => ({ step: stage, revision });
async function fixture(t) {
  const lab = setupLab(testSalesCatalog(), { shortfallCheck: true });
  t.after(lab.close);
  const s = lab.store,
    review = await seedShortfall(lab);
  const who = (id) => s.createSession(id).token;
  const admin = who("admin"),
    other = who("appeals"),
    a = who("demo-a"),
    b = who("demo-b"),
    guest = who();
  const observe = (actor = admin) => review.read(actor);
  const step = (actor = admin, source = observe(actor)) =>
    review.apply(actor, instruction(source));
  const { orderId, seller } = observe(),
    { primary, other: control, key } = lab.balances.snapshot();
  const retry = () =>
    refundCredit(s, other, orderId, { sellerId: seller }, lab.provider);
  const prepare = () => {
    step();
    step();
    step(other);
  };
  const journal = () => s.journal.row(key);
  const order = () => s.order(admin, orderId);
  const record = () =>
    s.executePortion(a, orderId, seller, "refund", {}, "refund", 1);
  return {
    lab,
    s,
    orderId,
    seller,
    review,
    admin,
    other,
    a,
    b,
    guest,
    observe,
    step,
    order,
    prepare,
    retry,
    record,
    journal,
    primary,
    control,
    key,
  };
}
test("a captured order with insufficient remaining balance creates a held case, no success and no debit to the other seller", async (t) => {
  const { observe, lab, key, journal, order, control, primary } =
    await fixture(t);
  const v = observe();
  assert.equal(v.stage, "extract");
  assert.equal(v.deficitCents, 6000);
  assert.equal(v.amountCents, 6995);
  assert.equal(v.balanceCents, 995);
  assert.equal(v.otherBalanceCents, 8985);
  assert.equal(v.applied, false);
  assert.equal(v.refundedCents, 0);
  assert.equal(v.booked, false);
  assert.deepEqual(
    v.timeline.map((x) => [x.kind, x.amountCents]),
    [
      ["payout", -6000],
      ["hold", 0],
    ],
  );
  assert.equal(await lab.provider.fetchRefund(key), null);
  assert.equal(lab.provider.isRefundOnHold(key), true);
  assert.equal(journal().state, "unknown");
  assert.equal(journal().dispatches, 1);
  assert.equal(order().portions[0].illustration.state, "provider");
  assert.equal(
    (await lab.provider.fetchStatus(primary.row.charge)).status,
    "succeeded",
  );
  assert.equal(
    (await lab.provider.fetchStatus(control.row.charge)).status,
    "succeeded",
  );
});

test("the last cent and an independent review are both required. Repeated looks never consume the remaining dispatches", async (t) => {
  const {
    observe,
    lab,
    step,
    admin,
    other,
    journal,
    order,
    record,
    retry,
    key,
  } = await fixture(t);
  const initial = observe();
  const partial = step();
  assert.equal(partial.balanceCents, 6994);
  assert.equal(partial.deficitCents, 1);
  assert.equal(partial.stage, "supplement");
  assert.throws(() => step(admin, initial), /TEST_BALANCE_CHANGED/);
  assert.equal(observe(other).canApply, false);
  assert.throws(() => step(other), /TEST_OBSERVER_REQUIRED/);
  for (let i = 0; i < 6; i++)
    await assert.rejects(retry(), /REFUND_CHECK_REQUIRED/);
  assert.equal(journal().dispatches, 1);
  await assert.rejects(record());
  const topped = step();
  assert.equal(topped.balanceCents, 6995);
  assert.equal(topped.deficitCents, 0);
  assert.equal(topped.stage, "review");
  assert.equal(topped.canApply, false);
  assert.equal(topped.applied, false);
  assert.equal(observe(other).canApply, true);
  assert.throws(() => step(admin), /INDEPENDENT_REVIEW_REQUIRED/);
  await assert.rejects(retry(), /REFUND_CHECK_REQUIRED/);
  assert.equal(await lab.provider.fetchRefund(key), null);
  assert.equal(journal().dispatches, 1);
  const ready = step(other);
  assert.equal(ready.stage, "retry");
  assert.equal(ready.applied, false);
  assert.equal(await lab.provider.fetchRefund(key), null);
  assert.equal(lab.provider.isRefundOnHold(key), false);
  const result = await retry();
  assert.equal(result.payment.status, "refunded");
  assert.equal(journal().dispatches, 2);
  assert.equal(observe().stage, "accounting");
  assert.equal(observe().refundedCents, 6995);
  assert.equal(observe().applied, true);
  assert.equal(observe().booked, false);
  assert.equal(observe().balanceCents, 0);
  assert.equal(observe().deficitCents, 0);
  assert.equal(order().portions[0].illustration.state, "refund");
  await record();
  const final = observe();
  assert.equal(final.stage, "complete");
  assert.equal(final.booked, true);
  assert.equal(final.otherBalanceCents, 8985);
  assert.deepEqual(
    final.timeline.map((x) => x.amountCents),
    [-6000, 0, 5999, 1, 0, -6995],
  );
  assert.equal(order().portions[0].illustration.state, "matched");
  assert.equal(order().portions[0].illustration.creditCents, 6995);
  assert.equal(order().portions[0].settledReturns.length, 1);
  assert.equal(order().portions[0].settledReturns[0].amountCents, 6995);
});
test("the observer cannot declare a deposit, debit a different sale, change the refund or publish a test statement outside the exercise", async (t) => {
  const {
    lab,
    admin,
    other,
    guest,
    a,
    b,
    s,
    review,
    observe,
    orderId,
    control,
    primary,
    key,
  } = await fixture(t);
  const v = observe(),
    fields = instruction(v);
  const request = async (
    token,
    body = null,
    { secure = false, enable = true, evidence = review } = {},
  ) => {
    const origin = secure ? "https://example.test" : ORIGIN;
    const h = createCommerceHandler({
      store: s,
      origin,
      payments: { provider: lab.provider, enableTestCapture: enable },
      testShortfall: evidence,
    });
    return h(
      new Request(origin + "/api/commerce/admin/test-balance", {
        method: body ? "POST" : "GET",
        headers: {
          origin,
          cookie: (secure ? "__Host-" : "") + "borvat-test=" + token,
          "content-type": "application/json",
        },
        ...(body && { body: JSON.stringify(body) }),
      }),
    );
  };
  for (const actor of [guest, a, b]) {
    assert.equal((await request(actor)).status, 403);
    assert.equal((await request(actor, fields)).status, 403);
  }
  for (const options of [
    { secure: true },
    { enable: false },
    { evidence: null },
  ])
    assert.equal((await request(admin, null, options)).status, 404);
  const report = await (await request(admin)).json();
  assert.deepEqual(report, v);
  for (const item of [
    "@",
    "checkout",
    "address",
    "example.test",
    key,
    control.row.order_id,
    control.row.charge,
    primary.row.charge,
  ])
    assert.equal(JSON.stringify(report).includes(item), false);
  for (const extra of [
    { seller: "demo-b" },
    { amountCents: 6000 },
    { orderId },
    { step: "approve" },
  ]) {
    assert.equal((await request(admin, { ...fields, ...extra })).status, 422);
  }
  const input = {
    orderId: control.row.order_id,
    reference: control.row.charge,
    currency: "EUR",
    amountCents: 6995,
    idempotencyKey: key,
  };
  await assert.rejects(lab.provider.refund(input), /TEST_BALANCE_UNAVAILABLE/);
  await assert.rejects(
    lab.provider.refund({
      ...input,
      orderId,
      reference: primary.row.charge,
      amountCents: 6994,
    }),
    /TEST_BALANCE_UNAVAILABLE/,
  );
  const held = await lab.provider.refund({
    ...input,
    orderId,
    reference: primary.row.charge,
  });
  assert.deepEqual(held, { status: "held" });
  assert.deepEqual(observe(), v);
  assert.equal((await request(admin, fields)).status, 200);
  assert.equal((await request(other, fields)).status, 409);
  assert.equal((await request(other, instruction(observe()))).status, 403);
});
test("a missing provider reply is resolved on a reopened shop and provider without a second debit", async (t) => {
  const {
    lab,
    prepare,
    retry,
    s,
    orderId,
    seller,
    admin,
    observe,
    record,
    key,
    control,
  } = await fixture(t);
  prepare();
  const original = lab.provider.refund.bind(lab.provider);
  let dispatch = 0;
  lab.provider.refund = async (request) => {
    dispatch++;
    await original(request);
    throw Error("dropped confirmation");
  };
  await assert.rejects(retry(), /REFUND_CHECK_REQUIRED/);
  const v = observe();
  assert.equal(v.stage, "lookup");
  assert.equal(v.refundedCents, 6995);
  assert.equal(v.balanceCents, 0);
  assert.equal(v.applied, false);
  assert.equal(v.booked, false);
  const path = s.db.prepare("PRAGMA database_list").get().file;
  assert.throws(() => simulatedBank(dirname(path)), /Reopen this exercise/);
  const fresh = new CommerceStore({
    path,
    receivers: s.receivers,
    checkoutPolicy: "separate",
  });
  const bank = simulatedBank(dirname(path), { shortfallClock: Date.now });
  try {
    const review = shortfallReview({ store: fresh, balances: bank.balances });
    assert.deepEqual(review.read(admin), v);
    bank.provider.refund = async () => {
      dispatch++;
      throw Error("must read");
    };
    await refundCredit(
      fresh,
      admin,
      orderId,
      { sellerId: seller },
      bank.provider,
      key,
    );
    assert.equal(review.read(admin).stage, "accounting");
    await record();
    assert.equal(review.read(admin).stage, "complete");
    assert.equal(dispatch, 1);
    assert.deepEqual(bank.balances.snapshot().other, control);
    assert.equal(bank.balances.snapshot().primary.debits.length, 1);
  } finally {
    bank.close();
    fresh.close();
  }
});

function bankFile({ s }) {
  return join(
    dirname(s.db.prepare("PRAGMA database_list").get().file),
    "simulated-provider.sqlite",
  );
}
test("even many simultaneous retries of the original credit produce one debit, one receipt and one applied refund", async (t) => {
  const ctx = await fixture(t),
    { prepare, s, retry, journal, order, lab, key, record, control } = ctx;
  prepare();
  const results = await Promise.allSettled(Array.from({ length: 25 }, retry));
  assert.ok(results.some((x) => x.status === "fulfilled"));
  for (const x of results) {
    if (x.status === "rejected")
      assert.equal(x.reason.message, "REFUND_CHECK_REQUIRED");
    else assert.equal(x.value.payment.status, "refunded");
  }
  const reference = order().portions[0].references.providerRefund.reference;
  assert.equal(
    (await lab.provider.fetchRefund(key)).refundReference,
    reference,
  );
  assert.equal(journal().dispatches, 2);
  assert.equal(journal().state, "completed");
  assert.equal(lab.balances.snapshot().primary.debits.length, 1);
  assert.deepEqual(lab.balances.snapshot().other, control);
  assert.equal(
    s.db
      .prepare("SELECT COUNT(*) n FROM audit WHERE action='provider-refund'")
      .get().n,
    1,
  );
  await record();
  assert.equal(
    (await retry()).portions[0].references.providerRefund.reference,
    reference,
  );
});
test("a failed provider commit cannot debit, complete the intent or create a receipt", async (t) => {
  const ctx = await fixture(t),
    { prepare, observe, retry, journal, lab, key, primary } = ctx;
  prepare();
  const before = observe(),
    db = new DatabaseSync(bankFile(ctx));
  try {
    db.exec(
      "CREATE TRIGGER stop_test_receipt BEFORE INSERT ON simulation WHEN NEW.scope='refunds' BEGIN SELECT RAISE(ABORT,'test receipt store unavailable'); END;",
    );
    await assert.rejects(retry(), /REFUND_CHECK_REQUIRED/);
    assert.equal(await lab.provider.fetchRefund(key), null);
    assert.equal(
      (await lab.provider.fetchStatus(primary.row.charge)).status,
      "succeeded",
    );
    assert.equal(lab.balances.snapshot().primary.debits.length, 0);
    assert.deepEqual(observe(), before);
    assert.equal(journal().dispatches, 2);
    db.exec("DROP TRIGGER stop_test_receipt");
    await retry();
    assert.equal(observe().stage, "accounting");
    assert.equal(journal().dispatches, 3);
    assert.equal(lab.balances.snapshot().primary.debits.length, 1);
  } finally {
    db.close();
  }
});
test("ledger rows are immutable. A missing source receipt blocks approval without hiding other administration", async (t) => {
  const ctx = await fixture(t),
    { review, prepare, observe, retry, admin, guest, step } = ctx;
  prepare();
  await retry();
  const db = new DatabaseSync(bankFile(ctx));
  try {
    for (const [table, col] of [
      ["bank_lines", "ref"],
      ["bank_charges", "amount"],
    ]) {
      assert.throws(
        () => db.exec("DELETE FROM " + table),
        /immutable test statement/,
      );
      assert.throws(
        () => db.exec("UPDATE " + table + " SET " + col + "=" + col),
        /immutable test statement/,
      );
    }
    db.exec("DELETE FROM simulation WHERE scope='refunds'");
    assert.throws(() => observe(), /TEST_BALANCE_UNAVAILABLE/);
    assert.throws(() => step(), /TEST_BALANCE_UNAVAILABLE/);
    assert.throws(() => review.summary(guest), /FORBIDDEN/);
    assert.deepEqual(review.summary(admin), { stage: "unavailable" });
  } finally {
    db.close();
  }
});
test("provider outages and repeating a lookup before the independent observation never create an implicit payment", async (t) => {
  const { lab, observe, admin, s, orderId, seller, journal, key, retry, step } =
    await fixture(t);
  const lookup = () =>
    refundCredit(s, admin, orderId, { sellerId: seller }, lab.provider, key);
  for (let i = 0; i < 3; i++) {
    await assert.rejects(lookup(), /REFUND_CHECK_REQUIRED/);
    lab.provider.setOutage(true);
    await assert.rejects(retry(), /REFUND_CHECK_REQUIRED/);
    lab.provider.setOutage(false);
    assert.equal(journal().dispatches, 1);
    if (i < 2) step();
  }
  assert.equal(observe().stage, "review");
  assert.equal(observe().applied, false);
  assert.equal(await lab.provider.fetchRefund(key), null);
});
test("a held case remains observable after reopening, including exactly who must still supply the supplemental statement", async (t) => {
  const ctx = await fixture(t),
    { lab, s, admin, other, step, observe } = ctx;
  step();
  const opened = simulatedBank(dirname(bankFile(ctx)), {
    shortfallClock: Date.now,
  });
  try {
    const v = shortfallReview({ store: s, balances: opened.balances });
    assert.deepEqual(v.read(admin), observe());
    assert.equal(v.read(other).canApply, false);
    v.apply(admin, instruction(v.read(admin)));
    assert.equal(v.read(other).canApply, true);
    assert.equal(observe().canApply, false);
    v.apply(other, instruction(v.read(other)));
    assert.equal(observe().stage, "retry");
    assert.equal(lab.balances.snapshot().phase, 3);
  } finally {
    opened.close();
  }
});
