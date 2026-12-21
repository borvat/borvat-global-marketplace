import assert from "node:assert/strict";
import test from "node:test";
import { register, assemble, path } from "./_statement-pages-support.mjs";
import { sample } from "./_settlement-support.mjs";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import { installReturnScans } from "../../packages/commerce-server/test-return-scans.mjs";
import { withdraw } from "../../packages/commerce-server/withdrawal.mjs";
import { updateCase } from "../../packages/commerce-server/support.mjs";

async function order(t) {
  const f = await sample(t);
  await f.ship();
  await f.book();
  f.set("2026-12-06T22:59Z");
  f.move();
  return f;
}
const open = { action: "open" };
const seal = (revision) => ({ action: "finish", revision });
const expectStatus = async (promise, status) =>
  assert.equal((await promise).status, status);

test("Compact statements require the local signed-in seller workspace on every read, and cannot be selected by buyer or operator", async (t) => {
  const f = await order(t);
  f.register();
  const { ok, call, bind } = await register(f);
  const { data, revision } = await assemble(ok);
  assert.deepEqual(data, f.view());
  assert.doesNotMatch(
    JSON.stringify(data),
    /buyer|checkout|@|contact|password|token|actor|skuId|quantity|firstName|shipmentLabel|company-b/i,
  );
  await expectStatus(call(open, { headers: {} }), 409);
  await expectStatus(call(open, { token: f.b }), 409);
  for (const actor of [f.admin, f.buyer])
    await expectStatus(
      call(open, { token: actor, headers: await bind(actor) }),
      403,
    );
  await expectStatus(call(open, { route: path + "?seller=b" }), 422);
  await expectStatus(call(open, { method: "GET" }), 405);
  await expectStatus(call(open, { override: { payments: null } }), 404);
  await expectStatus(call(open, { override: { testMerchants: null } }), 404);
  await expectStatus(
    call(open, {
      base: "https://desk.invalid",
      override: { origin: "https://desk.invalid" },
    }),
    404,
  );
  const second = await bind(f.b);
  await expectStatus(
    call(seal(revision), { token: f.b, headers: second }),
    409,
  );
  const { data: other } = await assemble((input) =>
    ok(input, { token: f.b, headers: second }),
  );
  assert.deepEqual(other, f.view(f.b));
  f.s.approve(f.admin, f.sellerId, "suspended");
  await expectStatus(call(seal(revision)), 403);
  await expectStatus(call(open), 403);
});

test("The seller cannot supply a balance, revision offset outside the view, date, alternative shop, or a filter hiding another return", async (t) => {
  const f = await order(t);
  const { call, ok } = await register(f);
  const { revision } = await assemble(ok);
  const page = { action: "page", revision, offset: 100 };
  for (const body of [
    {},
    { action: "current" },
    { action: "open", asOf: f.s.now() },
    { action: "open", seller: f.sellerId },
    { action: "open", query: "" },
    { ...open, revision: "" },
    { ...seal(revision), gross: 0 },
    seal(""),
    page,
    { ...page, offset: -1 },
    { ...page, offset: 0 },
    { ...page, offset: 99 },
    { ...page, offset: 100.1 },
    { ...page, offset: Number.MAX_SAFE_INTEGER + 1 },
    { ...page, offset: "100" },
    { ...page, offset: 100, filter: [] },
  ])
    await expectStatus(call(body), 422);
  await expectStatus(call(seal("0".repeat(64))), 409);
});

test("A hold that expires mid-read prevents a stale finish. A midnight boundary and actual possession remain independent clocks", async (t) => {
  const f = await order(t);
  f.set("2026-12-07T10:00:00.123Z");
  f.register();
  const { ok, call } = await register(f);
  const prior = await assemble(ok);
  assert.equal(prior.data.summary.deliveries[0].due, "2026-12-16");
  f.set("2026-12-07T22:59:59.999Z");
  const current = await ok({ ...open, revision: prior.revision });
  assert.equal(current.body.action, "current");
  assert.equal(current.body.asOf, f.s.now());
  assert.ok(current.bytes < 400);
  f.set("2026-12-07T23:00:00Z");
  await expectStatus(call(seal(prior.revision)), 409);
  f.set("2026-12-27T10:00:00.122Z");
  const before = await assemble(ok);
  assert.equal(before.data.summary.heldCents, 501);
  f.set("2026-12-27T10:00:00.123Z");
  await expectStatus(call(seal(before.revision)), 409);
  const after = await assemble(ok);
  assert.equal(after.data.summary.expiredCents, 501);
  assert.equal(after.data.summary.heldCents, 0);
  assert.deepEqual(after.data, f.view());
});

test("Refresh notices in the same process, on another database connection and just before a credit. Ignore changes in unrelated shops", async (t) => {
  const f = await order(t);
  const { s, sellerId, id, admin } = f;
  s.testReturnScans = installReturnScans(s);
  const { ok, call } = await register(f);
  const { revision } = await assemble(ok);
  s.db.prepare("UPDATE sellers SET name='Other' WHERE id=?").run("seller-b");
  assert.equal((await ok({ ...open, revision })).body.action, "current");
  f.register();
  await expectStatus(call(seal(revision)), 409);
  const { revision: after } = await assemble(ok);
  assert.notEqual(after, revision);
  const other = new CommerceStore({
    path: s.db.prepare("PRAGMA database_list").get().file,
    receivers: s.receivers,
    checkoutPolicy: s.checkoutPolicy,
    now: s.now,
    testFees: s.testFees,
    testMailbox: s.testMailbox,
  });
  t.after(() => other.close());
  other.testReturnScans = installReturnScans(other);
  other.testReturnScans.scan(admin, id, { sellerId, round: 1 });
  await expectStatus(call(seal(after)), 409);
  assert.equal((await assemble(ok)).data.summary.claims[0].status, "transit");
  const { revision: received } = await assemble(ok);
  await f.finish();
  await expectStatus(call(seal(received)), 409);
  const complete = await assemble(ok);
  assert.equal(complete.data.summary.creditedCents, 501);
  assert.equal(complete.data.summary.heldCents, 0);
  assert.deepEqual(complete.data, f.view());
});

test("An isolated support decision expires by the second and cannot be extended by a cached statement", async (t) => {
  const f = await order(t);
  f.register();
  f.set("2026-12-27T09:00:00Z");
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
  send(f.admin, 2, "decline");
  const event = f.s.db
    .prepare(
      "SELECT due_at FROM support_events WHERE order_id=? AND state='decided'",
    )
    .get(f.id);
  const at = Date.parse(event.due_at);
  assert.ok(Number.isSafeInteger(at));
  f.set(new Date(at - 1).toISOString());
  const { ok, call } = await register(f);
  const active = await assemble(ok);
  assert.equal(active.data.summary.claims[0].status, "dispute");
  assert.doesNotMatch(JSON.stringify(active), /Controleer/);
  f.set(new Date(at).toISOString());
  await expectStatus(call(seal(active.revision)), 409);
  const closed = await assemble(ok);
  assert.equal(closed.data.summary.heldCents, 0);
  assert.equal(closed.data.summary.expiredCents, 501);
});

test("A change of the earliest unit clock cannot be hidden behind a later parcel notice", async (t) => {
  const f = await order(t);
  f.set("2026-12-07T10:00Z");
  withdraw(f.s, f.buyer, f.id, {
    sellerId: f.sellerId,
    revision: 0,
    items: [{ offerId: f.offerId, units: 1 }],
    language: "nl",
  });
  f.set("2026-12-10T10:00Z");
  f.register(2);
  const { ok, call } = await register(f);
  f.set("2026-12-27T09:59:59.999Z");
  const before = await assemble(ok);
  assert.equal(before.data.summary.heldCents, 1496);
  f.set("2026-12-27T10:00Z");
  await expectStatus(call(seal(before.revision)), 409);
  const after = await assemble(ok);
  assert.equal(after.data.summary.heldCents, 995);
  assert.equal(after.data.summary.expiredCents, 501);
  assert.deepEqual(after.data, f.view());
});

test("An unapproved shop, failed reconciliation or truncated history cannot return a cached amount", async (t) => {
  const f = await order(t);
  const { ok, call } = await register(f);
  const before = await assemble(ok);
  f.s.db
    .prepare("UPDATE portions SET company='unknown' WHERE order_id=?")
    .run(f.id);
  await expectStatus(call(seal(before.revision)), 409);
  await expectStatus(call(open), 409);
  f.s.db
    .prepare("UPDATE portions SET company='test-a' WHERE order_id=?")
    .run(f.id);
  assert.deepEqual((await assemble(ok)).data, f.view());
  f.s.logout(f.a);
  await expectStatus(call(seal(before.revision)), 409);
});
