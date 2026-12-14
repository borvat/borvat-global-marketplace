import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname } from "node:path";
import { setupLab } from "../../scripts/commerce-integration/lab/setup.mjs";
import { simulatedBank } from "../../scripts/commerce-integration/lab/bank.mjs";
import { day } from "../../scripts/commerce-integration/lab/day-seed.mjs";
import {
  dayReview,
  prepareDay,
} from "../../scripts/commerce-integration/lab/day-review.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
import { salesPeriod } from "../../packages/commerce-server/seller-report.mjs";
import { reconcileDay } from "../../packages/commerce-server/reconciliation.mjs";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import { ORIGIN } from "./_payments-support.mjs";

// The fixture comes from four independent catalogue values rather than
// the statement preparation code. No storefront build or app dependency.
function mini() {
  const offers = [
    ["15", "demo-a", 6995, "prd_015"],
    ["6-medium", "demo-b", 2995, "prd_006"],
    ["21", "demo-a", 2295, "prd_021"],
    ["24", "demo-b", 2495, "prd_024"],
  ];
  return {
    version: "borvat.catalog.v1",
    mode: "synthetic-memory-only",
    products: offers.map(([, , , id]) => ({
      id,
      title: "Demo " + id,
      category: "Tuin",
      media: [],
    })),
    skus: offers.map(([id, , , productId]) => ({
      id: "sku-" + id,
      productId,
      variant: "Test",
      packQuantity: 1,
      references: [],
    })),
    stores: ["demo-a", "demo-b"].map((id) => ({
      id,
      companyId: "company-" + id,
      name: "Winkel " + id,
    })),
    offers: offers.map(([id, storeId, priceCents]) => ({
      id: "demo-offer-" + id,
      storeId,
      skuId: "sku-" + id,
      priceCents,
      availabilityExample: 10,
      state: "published",
      countries: ["NL", "BE", "FR", "DE"],
    })),
  };
}
const params = ({ revision, stage, reason }) => ({
  revision,
  step: stage,
  reason,
});
async function fixture(t) {
  const lab = setupLab(mini(), { dayCheck: true });
  t.after(lab.close);
  const s = lab.store,
    review = await prepareDay(lab);
  const token = (id) => s.createSession(id).token;
  const admin = token("admin"),
    other = token("appeals"),
    seller = token("demo-a"),
    buyer = token();
  const next = (who, from) => review.apply(who, params(from));
  const view = (who = admin) => review.read(who);
  const request = async (
    who,
    body,
    secure = false,
    exercise = review,
    mode = true,
  ) => {
    const origin = secure ? "https://example.test" : ORIGIN;
    const handler = createCommerceHandler({
      store: s,
      origin,
      payments: { provider: lab.provider, enableTestCapture: mode },
      testDay: exercise,
    });
    const headers = {
      origin,
      cookie: (secure ? "__Host-" : "") + "borvat-test=" + who,
      "content-type": "application/json",
    };
    const response = await handler(
      new Request(origin + "/api/commerce/admin/day-check", {
        method: body ? "POST" : "GET",
        headers,
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
    );
    return { status: response.status, data: await response.json() };
  };
  return { lab, s, admin, other, seller, buyer, review, next, view, request };
}
test("two offsetting one-cent errors hold a 25-hour day even when all three net transfer amounts agree", async (t) => {
  const { view, lab } = await fixture(t);
  const v = view(),
    r = v.report;
  assert.equal(v.stage, "provider");
  assert.equal(r.hours, 25);
  assert.equal(r.lines.length, 6);
  assert.deepEqual(r.shop, {
    captured: 18765,
    refunded: 5785,
    fees: 100,
    net: 12880,
  });
  assert.deepEqual(r.shop, r.provider);
  assert.equal(r.mismatches, 2);
  assert.equal(r.providerDifference, 0);
  assert.equal(r.transferDifference, 0);
  assert.equal(r.providerMatched, false);
  assert.deepEqual(
    r.lines
      .filter((x) => x.issue)
      .map((x) => x.difference)
      .sort(),
    [-1, 1],
  );
  assert.equal(r.bankDifference, -2);
  assert.equal(r.matched, false);
  assert.equal(r.documents.held, 0);
  assert.equal(r.documents.grossFee, 1779);
  assert.equal(r.documents.reversed, 530);
  assert.equal(r.documents.netFee, 1249);
  assert.equal(r.documents.remaining, 11731);
  assert.deepEqual(
    r.documents.orders.map((x) => x.country),
    ["NL", "BE", "DE", "FR"],
  );
  assert.deepEqual(
    r.documents.orders.map((x) => x.credit),
    [0, 2995, 2790, 0],
  );
  const observed = lab.statement(salesPeriod(day, day));
  assert.deepEqual(
    observed.map((x) => x.amountCents),
    [6995, 5990, 2995, 2790, 2790, 2990],
  );
  assert.deepEqual(
    v.proposal.differences.map((x) => x.corrected).sort(),
    [5990, 6995],
  );
  assert.doesNotMatch(
    JSON.stringify(v),
    /@|email|phone|name|address|street|postalCode|actor|sim_|rf_|command|password/i,
  );
  assert.equal(v.payable, false);
});
test("only revised provider evidence, then an independent bank record, then the second reviewer can complete. No sale or bank record changes", async (t) => {
  const { s, lab, view, admin, other, review, next } = await fixture(t);
  const count = (sql) => s.db.prepare(sql).get().n;
  const postings = () => lab.statement(salesPeriod(day, day));
  const before = postings(),
    commands = count("SELECT count(*) AS n FROM channel_commands");
  const first = view();
  assert.throws(
    () =>
      review.apply(admin, {
        ...params(first),
        step: "close",
        reason: "second-review",
      }),
    /DAY_CHANGED/,
  );
  assert.throws(
    () => review.apply(admin, { ...params(first), amount: 12880 }),
    /INVALID_DAY_REVIEW/,
  );
  assert.throws(
    () => review.apply(admin, { ...params(first), reason: "manual" }),
    /INVALID_DAY_REVIEW/,
  );
  const bank = next(admin, first);
  assert.equal(bank.stage, "bank");
  assert.equal(bank.report.providerMatched, true);
  assert.equal(bank.report.matched, false);
  assert.equal(bank.report.received, 12878);
  assert.equal(bank.proposal.receipt.amountCents, 2);
  assert.equal(bank.history.length, 1);
  assert.deepEqual(next(admin, first), bank);
  assert.throws(() => next(other, first), /DAY_CHANGED/);
  assert.throws(() => next(other, bank), /INDEPENDENT_REVIEW_REQUIRED/);
  const ready = next(admin, bank);
  assert.equal(ready.allowed, false);
  assert.equal(ready.stage, "close");
  assert.equal(ready.report.matched, true);
  assert.equal(ready.report.received, 12880);
  assert.throws(() => next(admin, ready), /INDEPENDENT_REVIEW_REQUIRED/);
  assert.equal(view(other).allowed, true);
  const done = next(other, ready);
  assert.deepEqual(next(other, ready), done);
  assert.equal(done.stage, "complete");
  assert.equal(done.payable, false);
  assert.deepEqual(
    done.history.map((x) => x.independent),
    [false, false, true],
  );
  assert.deepEqual(done.opening, first.opening);
  assert.equal(
    new Set([first, bank, ready, done].map((x) => x.revision)).size,
    4,
  );
  assert.deepEqual(
    done.history.map((x) => x.signature),
    [bank, ready, done].map((x) => x.revision),
  );
  assert.deepEqual(before, postings());
  assert.equal(commands, count("SELECT count(*) AS n FROM channel_commands"));
  assert.equal(3, count("SELECT count(*) AS n FROM day_decisions"));
  assert.equal(
    3,
    count("SELECT count(*) AS n FROM audit WHERE action LIKE 'test-day-%'"),
  );
  for (const table of ["day_sources", "day_decisions"]) {
    assert.throws(() => s.db.exec("DELETE FROM " + table), /append-only/);
    assert.throws(
      () => s.db.exec("UPDATE " + table + " SET day=day"),
      /append-only/,
    );
  }
});
test("reopening both databases retains the accepted correction and the outstanding bank difference", async (t) => {
  const { s, view, admin, next } = await fixture(t);
  const v = next(admin, view());
  const path = s.db.prepare("PRAGMA database_list").get().file;
  const store = new CommerceStore({ path, receivers: s.receivers });
  const provider = simulatedBank(dirname(path), { statementClock: Date.now });
  try {
    const opened = dayReview({ store, statement: provider.statement });
    assert.deepEqual(opened.read(admin), v);
    assert.equal(opened.apply(admin, params(v)).stage, "close");
    assert.throws(
      () =>
        next(admin, {
          ...v,
          step: "provider",
          stage: "provider",
          reason: "revised-extract",
        }),
      /DAY_CHANGED/,
    );
    assert.equal(view().history.length, 2);
  } finally {
    provider.close();
    store.close();
  }
});
test("the exercise is local and restricted to the configured admin path. An old tab cannot approve a later step", async (t) => {
  const { buyer, seller, admin, other, request, view } = await fixture(t);
  for (const user of [buyer, seller]) {
    assert.equal((await request(user)).status, 403);
    assert.equal((await request(user, params(view()))).status, 403);
  }
  for (const args of [[true], [false, null], [false, undefined, false]]) {
    assert.equal((await request(admin, null, ...args)).status, 404);
    assert.equal((await request(admin, params(view()), ...args)).status, 404);
  }
  const open = await request(admin);
  assert.equal(open.status, 200);
  const body = params(open.data);
  const race = await Promise.all([request(admin, body), request(other, body)]);
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
  assert.equal(view().history.length, 1);
  assert.equal(
    (await request(admin, { ...body, step: "adjust", reason: "cash" })).status,
    422,
  );
  assert.equal(
    (await request(admin, { ...body, actor: "appeals" })).status,
    422,
  );
});
test("a revised source or an unresolved receipt blocks approval. Later evidence cannot rewrite the sealed comparison", async (t) => {
  const { s, lab, admin, other, review, view, next } = await fixture(t);
  const bank = next(admin, view()),
    read = lab.statement;
  const different = (period) =>
    read(period).map((x, i) => (i === 0 ? { ...x, feeCents: 26 } : x));
  lab.statement = different;
  const gap = view();
  assert.equal(gap.stage, "changed");
  assert.equal(gap.report.matched, false);
  assert.equal(gap.report.providerDifference, -1);
  assert.equal(gap.report.lines.find((x) => x.issue).issue, "fee");
  assert.equal(gap.allowed, false);
  assert.throws(() => next(admin, bank), /DAY_CHANGED/);
  lab.statement = read;
  const close = next(admin, bank);
  const complete = next(other, close);
  s.db
    .prepare(
      "INSERT INTO payment_exceptions(event_id,order_id,kind,at) VALUES (?,?,?,?)",
    )
    .run(
      "new-observation",
      complete.report.lines[0].orderId,
      "late-source-review",
      salesPeriod(day, day).end - 1,
    );
  const later = view();
  assert.equal(later.stage, "changed");
  assert.equal(later.report.documents.unresolved, 1);
  assert.equal(later.report.documents.held, 1);
  assert.equal(later.allowed, false);
  assert.deepEqual(later.previous, complete.report);
  assert.deepEqual(later.history, complete.history);
  assert.throws(() => review.apply(other, params(close)), /DAY_CHANGED/);
});
test("a missing receipt in the accounting journal cannot be cleared by a matching provider and bank total", async (t) => {
  const { s, view, admin, next } = await fixture(t);
  const close = next(admin, next(admin, view()));
  assert.equal(close.stage, "close");
  s.db.exec(
    "UPDATE channel_commands SET result=json_set(result,'$.receipt.reference','unrelated') WHERE operation='provider-refund'",
  );
  const gap = view();
  assert.equal(gap.stage, "changed");
  assert.equal(gap.report.providerMatched, true);
  assert.equal(gap.report.bankMatched, true);
  assert.equal(gap.report.documents.held, 2);
  assert.equal(gap.allowed, false);
});
test("failure after local confirmation leaves no partial review. Previous snapshots survive a later attempt", async (t) => {
  const { s, admin, view, next } = await fixture(t);
  const first = view();
  const original = s.audit;
  s.audit = () => {
    throw Error("audit unavailable");
  };
  assert.throws(() => next(admin, first), /audit unavailable/);
  s.audit = original;
  assert.deepEqual(view(), first);
  assert.equal(next(admin, first).stage, "bank");
});
function trial(local = day) {
  const orderId = "BVT-TEST-12345678-abcd-abcd-abcd-123456789abc",
    payment = "sim_" + "1".repeat(32);
  const span = salesPeriod(local, local);
  const sale = {
    kind: "capture",
    orderId,
    payment,
    reference: payment,
    at: span.start,
    currency: "EUR",
    amountCents: 500,
    feeCents: 25,
  };
  const credit = {
    ...sale,
    reference: "rf_" + "a".repeat(32),
    kind: "refund",
    at: span.end - 1,
    feeCents: 0,
    amountCents: 100,
  };
  const transfer = {
    day: local,
    batch: "LAB-DAY",
    currency: "EUR",
    amountCents: 375,
  };
  const bank = [{ ...transfer, id: "LAB-RECEIPT" }];
  const shop = [sale, credit];
  const provider = { movements: [{ ...sale }, { ...credit }], transfer };
  const run = () => reconcileDay(local, shop, provider, bank);
  return { run, provider, bank, span, shop };
}
test("one local day is half open across both clock changes, including the exact beginning and final millisecond", () => {
  for (const [date, hours] of [
    [day, 25],
    ["2026-03-29", 23],
    ["2026-12-14", 24],
  ]) {
    const { run, provider, span } = trial(date);
    const v = run();
    assert.equal(v.hours, hours);
    assert.equal(v.matched, true);
    provider.movements[1].at = span.end;
    assert.throws(run, /INVALID_TEST_STATEMENT/);
    provider.movements[1].at = span.start - 1;
    assert.throws(run, /INVALID_TEST_STATEMENT/);
  }
});
test("wrong order, missing or unexpected receipt, incorrect PSP fee and remittance drift remain distinct", () => {
  const { provider, run } = trial();
  const update = { ...provider.movements[0] };
  provider.movements[0].orderId =
    "BVT-TEST-12345678-ffff-ffff-ffff-123456789abc";
  assert.equal(run().lines.find((x) => x.issue).issue, "identity");
  assert.equal(run().matched, false);
  provider.movements[0] = update;
  const lost = provider.movements.pop();
  assert.equal(run().lines.find((x) => x.issue).issue, "missing-provider");
  provider.movements.push({ ...lost, reference: "rf_" + "2".repeat(32) });
  assert.deepEqual(
    run()
      .lines.filter((x) => x.issue)
      .map((x) => x.issue)
      .sort(),
    ["missing-provider", "missing-shop"],
  );
  assert.equal(run().providerDifference, 0);
  provider.movements[1] = lost;
  provider.movements[0].feeCents++;
  provider.movements[0].amountCents++;
  assert.equal(run().providerDifference, 0);
  assert.equal(run().matched, false);
  provider.movements[0].amountCents--;
  assert.equal(run().lines.find((x) => x.issue).issue, "fee");
  provider.movements[0].feeCents--;
  provider.transfer.amountCents--;
  assert.equal(run().transferDifference, -1);
  assert.equal(run().bankDifference, 1);
  assert.equal(run().mismatches, 0);
  assert.equal(run().matched, false);
});
test("reject duplicate references and bank lines, mixed currency, unsafe cents and unrelated bank batches", () => {
  for (const mutate of [
    (p) => p.movements.push(p.movements[0]),
    (p) => (p.movements[0].currency = "USD"),
    (p) => (p.movements[1].feeCents = -1),
    (p) => (p.movements[1].amountCents = 0.1),
    (p) => (p.movements[0].amountCents = Number.MAX_SAFE_INTEGER + 1),
    (p) => (p.movements[1].reference = p.movements[0].payment),
    (p) => (p.movements[0].orderId = "client input"),
    (p) => (p.transfer.day = "2026-10-26"),
    (p, b) => b.push(b[0]),
    (p, b) => (b[0].batch = "LAB-OTHER"),
    (p, b) => (b[0].currency = "USD"),
    (p, b) => (b[0].amountCents = -50),
    (p, b) =>
      b.push({ ...b[0], id: "LAB-HUGE", amountCents: Number.MAX_SAFE_INTEGER }),
  ]) {
    const { provider, bank, run } = trial();
    mutate(provider, bank);
    assert.throws(run, /INVALID_TEST_STATEMENT/);
  }
  const { bank, run } = trial();
  bank.length = 0;
  assert.equal(run().bankMatched, false);
  assert.equal(run().matched, false);
});
