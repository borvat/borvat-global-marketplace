import assert from "node:assert/strict";
import test from "node:test";
import { register, assemble } from "./_statement-pages-support.mjs";
import { sample } from "./_settlement-support.mjs";
import { updateCase } from "../../packages/commerce-server/support.mjs";
import { installReturnScans } from "../../packages/commerce-server/test-return-scans.mjs";
import { withdraw } from "../../packages/commerce-server/withdrawal.mjs";

async function pair(f, options) {
  const { ok, call } = await register(f, options);
  const compare = async () => {
    const control = f.view(f.a, options);
    const { data } = await assemble(ok);
    assert.deepEqual(data, control);
    return data;
  };
  return { compare, call };
}

test("A large statement needs no address, individual customer order views or support message text, including for a referred case", async (t) => {
  const f = await sample(t);
  await f.ship();
  await f.book();
  f.move();
  const { s, sellerId, id, offerId } = f;
  const { compare, call } = await pair(f);
  const send = (token, version, action, message) =>
    updateCase(s, token, id, {
      offerId,
      version,
      action,
      topic: "delivery",
      language: "nl",
      message,
    });
  send(f.buyer, 0, "open", "Mijn pakket is nog niet bezorgd.");
  assert.equal((await compare()).tasks.length, 0);
  send(f.admin, 1, "consult", "Wilt u de laatste bezorgscan controleren?");
  const expected = await compare();
  assert.equal(expected.tasks[0].kind, "reply");
  send(f.a, 2, "reply", "Ik controleer de levering bij onze vervoerder.");
  assert.equal((await compare()).tasks.length, 0);
  f.register();
  const control = f.view();
  const full = t.mock.method(s, "order");
  // Count queries, never parameters or row content. Only this disposable connection.
  const prepare = t.mock.method(s.db, "prepare");
  const { body } = await call({ action: "open" });
  assert.equal(body.action, "page");
  const digest = await call({ action: "finish", revision: body.revision });
  assert.equal(digest.body.header.summary.heldCents, control.summary.heldCents);
  assert.equal(digest.body.header.summary.seller, sellerId);
  assert.equal(full.mock.callCount(), 0);
  const queries = prepare.mock.calls.map((c) => c.arguments[0]);
  assert.ok(
    queries.every(
      (q) => !/\bmessage\b|SELECT \* FROM orders|SELECT (o\.)?body\b/i.test(q),
    ),
  );
  assert.doesNotMatch(
    JSON.stringify({ body, digest }),
    /bezorgd|vervoerder|bezo?rgscan|phone|@|buyer|checkout|street|address|postal/i,
  );
});

test("An out-of-order split, an old transfer, a withdrawal and partial rounds remain identical to the complete control at each step", async (t) => {
  const f = await sample(t, 3);
  const { s, a, sellerId, id, offerId, admin } = f;
  s.testReturnScans = installReturnScans(s);
  const transfers = [],
    proofs = new Map();
  const { compare } = await pair(f, { transfers, proofs });
  assert.equal((await compare()).tasks[0].kind, "dispatch");
  await f.ship({ parcel: 1, parcels: 2 });
  await compare();
  await f.ship({ parcel: 2, parcels: 2 });
  await compare();
  await f.book();
  await compare();
  f.set("2026-12-06T22:59Z");
  f.move(1);
  await compare();
  f.set("2026-12-06T23:00Z");
  f.move(0);
  await compare();
  f.set("2026-12-14T11:00Z");
  transfers.push({
    reference: "settled-old",
    seller: sellerId,
    company: "test-a",
    currency: "EUR",
    amountCents: 600,
    at: s.now(),
  });
  const previous = await compare();
  assert.equal(previous.summary.upcomingCents, 301);
  withdraw(s, f.buyer, id, {
    sellerId,
    revision: 0,
    items: [{ offerId, units: 1 }],
    language: "nl",
  });
  await compare();
  f.register();
  const hold = await compare();
  assert.equal(hold.summary.heldCents, 501);
  proofs.set(hold.summary.claims[0].id, "review");
  assert.equal((await compare()).summary.blocked, true);
  proofs.clear();
  s.testReturnScans.scan(admin, id, { sellerId, round: 1 });
  assert.equal((await compare()).summary.claims[0].status, "transit");
  await f.finish();
  assert.equal((await compare()).summary.creditedCents, 501);
  f.register(1, 2);
  await compare();
  await f.finish(2);
  assert.equal((await compare()).summary.creditedCents, 1001);
  assert.equal(s.order(a, id).portions[0].priorReturns.length, 1);
});

for (const table of ["order_lifecycle", "payments"]) {
  test(
    "A missing " +
      table +
      " row cannot make an order disappear from the statement",
    async (t) => {
      const f = await sample(t);
      const { compare, call } = await pair(f);
      await compare();
      f.s.db.prepare("DELETE FROM " + table + " WHERE order_id=?").run(f.id);
      assert.equal((await call({ action: "open" })).status, 409);
    },
  );
}
test("A missing or changed document source cannot be cached as reconciled", async (t) => {
  const f = await sample(t);
  await f.ship();
  await f.book();
  f.move();
  const { call, compare } = await pair(f);
  await compare();
  f.s.testInvoicing = {
    documents() {
      throw Error("unavailable binding");
    },
  };
  const result = await call({ action: "open" });
  assert.notEqual(result.status, 200);
  assert.doesNotMatch(
    JSON.stringify(result.body),
    /unavailable binding|heldCents|upcomingCents/,
  );
});

test("A re-opened statement without the invoice reader cannot bypass existing delegated assignments", async (t) => {
  const { registerFixture } = await import("./_invoice-pages-support.mjs");
  const f = await registerFixture(t, 3);
  const { s, a, ids } = f;
  const { call, ok } = await register(f);
  const { sellerOverview } =
    await import("../../packages/commerce-server/seller-settlement.mjs");
  const regular = sellerOverview(s, a);
  const { revision, data } = await assemble(ok);
  assert.deepEqual(data, regular);
  const saved = s.testInvoicing;
  s.testInvoicing = null;
  assert.throws(() => sellerOverview(s, a), /SETTLEMENT_REVIEW_REQUIRED/);
  assert.equal((await call({ action: "open", revision })).status, 409);
  s.testInvoicing = saved;
  assert.deepEqual((await assemble(ok)).data, regular);
  s.db
    .prepare("UPDATE test_invoice_bindings SET route='seller' WHERE order_id=?")
    .run(ids[2]);
  assert.equal((await call({ action: "open", revision })).status, 409);
});
