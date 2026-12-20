import assert from "node:assert/strict";
import test from "node:test";
import { createHmac, randomBytes } from "node:crypto";
import { backup } from "node:sqlite";
import { dirname, join } from "node:path";
import { sample } from "./_settlement-support.mjs";
import { testReturnCarrier } from "../../packages/commerce-server/test-return-carrier.mjs";
import { installReturnScans } from "../../packages/commerce-server/test-return-scans.mjs";
import { testCarrier } from "../../packages/commerce-server/test-carrier.mjs";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import { sellerOverview } from "../../packages/commerce-server/seller-settlement.mjs";
import { withdraw } from "../../packages/commerce-server/withdrawal.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";

const origin = "http://127.0.0.1:4175";
const scope = "test-return-carrier-v1";
const path = "/api/commerce/test-return-carrier";
const unique = () => randomBytes(16).toString("hex");
const proof = (ticket, occurredAt) => ({
  event: unique(),
  ticket,
  kind: "handIn",
  occurredAt,
});

async function ready(
  t,
  { step = "delivered", quantity = 1, units = 1, notice = true } = {},
) {
  const f = await sample(t, quantity);
  const { s, sellerId, id, admin } = f;
  s.testReturnScans = installReturnScans(s);
  await f.ship();
  await f.book();
  f.set("2026-12-01T10:00:00Z");
  f.move(0, ["collected", "transit", "out", step].filter(Boolean));
  if (notice) f.register(units);
  const keys = ["a", "b"].map((x) => ({
    seller: "seller-" + x,
    company: "test-" + x,
    keyId: unique().slice(0, 16),
    key: randomBytes(32),
  }));
  const service = testReturnCarrier(s, keys);
  const profile = {
    store: s,
    origin,
    testMerchants: {
      scope: "test-merchant-desk-v1",
      returnCarrier: service.port,
      carrier: testCarrier(s, keys),
    },
    payments: { provider: f.provider, enableTestCapture: true },
  };
  const enroll = (round = 1, token = admin, extra = {}) =>
    service.enroll(token, id, { sellerId, round, ...extra });
  const manual = (round = 1) =>
    s.testReturnScans.scan(admin, id, { sellerId, round });
  const sign = (
    message,
    { owner = keys[0], at = s.now(), context = scope } = {},
  ) => {
    const bytes = Buffer.isBuffer(message)
      ? message
      : Buffer.from(JSON.stringify(message));
    const signature = createHmac("sha256", owner.key)
      .update([context, owner.keyId, at, ""].join("\n"))
      .update(bytes)
      .digest("hex");
    return [bytes, ["v1", owner.keyId, at, signature].join(".")];
  };
  const receive = (message, port = service.port) =>
    port.receive(...sign(message));
  const post = async (
    message,
    {
      base = origin,
      route = path,
      method = "POST",
      headers = {},
      options = {},
      ...auth
    } = {},
  ) => {
    const [body, signature] = sign(message, auth);
    const request = new Request(base + route, {
      method,
      ...(method !== "GET" && { body }),
      headers: {
        "content-type": "application/json",
        "x-borvat-test-signature": signature,
        ...headers,
      },
    });
    const response = await createCommerceHandler({ ...profile, ...options })(
      request,
    );
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.has("set-cookie"), false);
    return { status: response.status, data: await response.json() };
  };
  const row = (token = f.buyer) =>
    s.order(token, id).portions[0].testReturnScan;
  const reopen = async (copy = false) => {
    const file = s.db.prepare("PRAGMA database_list").get().file;
    const path = copy ? join(dirname(file), "return-proofs.db") : file;
    if (copy) await backup(s.db, path);
    const reader = new CommerceStore({
      path,
      receivers: s.receivers,
      now: s.now,
      checkoutPolicy: s.checkoutPolicy,
      testFees: s.testFees,
      testMailbox: s.testMailbox,
    });
    t.after(() => reader.close());
    return reader;
  };
  return {
    ...f,
    keys,
    service,
    enroll,
    post,
    sign,
    receive,
    row,
    reopen,
    manual,
  };
}

test("Only a separate operator can bind one opaque ticket to this shop, sold pack, notice and round. A manual observation is an alternative, never a second hand-in", async (t) => {
  const f = await ready(t, { notice: false });
  const { s, sellerId, id, enroll, manual, service, row } = f;
  assert.equal(service.port.scope, scope);
  assert.deepEqual(Object.keys(service.port).sort(), ["receive", "scope"]);
  assert.throws(() => enroll(), /RETURN_ROUND_CHANGED/);
  f.register();
  for (const role of [f.a, f.b, f.buyer])
    assert.throws(() => enroll(1, role), /FORBIDDEN/);
  assert.throws(() => enroll(2), /RETURN_ROUND_CHANGED/);
  assert.throws(() => enroll(1, f.admin, { units: 2 }), /INVALID_RETURN_SCAN/);
  assert.throws(
    () => enroll(1, f.admin, { sellerId: "seller-b" }),
    /NOT_FOUND/,
  );
  s.db.prepare("UPDATE users SET seller=? WHERE id='admin'").run(sellerId);
  assert.throws(() => enroll(), /INDEPENDENT_REVIEW_REQUIRED/);
  s.db.exec("UPDATE users SET seller=NULL WHERE id='admin'");
  const ticket = enroll();
  assert.match(ticket, /^[0-9a-f]{32}$/);
  assert.equal(enroll(), ticket);
  assert.deepEqual(row(), { round: 1, at: null, blocked: "carrier" });
  assert.throws(() => manual(), /RETURN_CARRIER_ASSIGNED/);
  assert.equal(f.read().claims[0].status, "open");
  for (const body of [
    s.order(f.a, id),
    s.order(f.admin, id),
    s.order(f.buyer, id),
    f.read(),
  ]) {
    assert.ok(!JSON.stringify(body).includes(ticket));
  }
  const stored = s.db
    .prepare("SELECT * FROM test_return_bindings WHERE ticket=?")
    .get(ticket);
  assert.deepEqual(
    [
      stored.order_id,
      stored.seller,
      stored.company,
      stored.sku,
      stored.pack,
      stored.units,
      stored.round,
      stored.offer,
    ],
    [id, sellerId, "test-a", "pot-pack", 2, 1, 1, "a2"],
  );
  const manualFixture = await ready(t);
  manualFixture.manual();
  assert.throws(() => manualFixture.enroll(), /RETURN_ALREADY_OBSERVED/);
});

test("The transport is confined to the explicit local desk, signed for the return protocol and approved company. The browser cannot post an observation", async (t) => {
  const f = await ready(t);
  const { enroll, post, s, keys } = f;
  const msg = proof(enroll(), s.now());
  for (const [options, status] of [
    [{ options: { testMerchants: null } }, 404],
    [{ options: { testMerchants: { scope: "test-merchant-desk-v1" } } }, 404],
    [{ options: { payments: null } }, 404],
    [
      {
        base: "https://shop.invalid",
        options: { origin: "https://shop.invalid" },
      },
      404,
    ],
    [{ base: "http://localhost:4175" }, 404],
    [{ method: "GET" }, 405],
    [{ route: path + "?x=1" }, 403],
    [{ headers: { cookie: "local=1" } }, 403],
    [{ headers: { origin } }, 403],
    [{ headers: { "sec-fetch-site": "same-origin" } }, 403],
    [{ headers: { "content-encoding": "identity" } }, 403],
    [{ headers: { "content-type": "text/plain" } }, 403],
    [{ headers: { "x-borvat-test-signature": "invalid" } }, 401],
    [{ at: s.now() - 300001 }, 401],
    [{ at: s.now() + 300001 }, 401],
    [{ context: "test-carrier-v1" }, 401],
    [{ route: "/api/commerce/test-carrier" }, 401],
    [{ owner: keys[1] }, 404],
  ]) {
    const response = await post(msg, options);
    assert.equal(response.status, status);
    assert.ok(!JSON.stringify(response).includes(msg.ticket));
  }
  assert.equal((await post(proof(unique(), s.now()))).status, 404);
  for (const input of [
    { ...msg, kind: "home" },
    { ...msg, seller: "seller-a" },
    { ...msg, quantity: 1 },
    { ...msg, occurredAt: s.now() + 1 },
    { ...msg, occurredAt: String(s.now()) },
    { ...msg, ticket: f.id },
    { ...msg, event: "1" },
    null,
    Buffer.from(" " + JSON.stringify(msg)),
    Buffer.from('{"event":"test",' + JSON.stringify(msg).slice(1)),
  ])
    assert.equal((await post(input)).status, 422);
  assert.equal((await post(Buffer.alloc(513))).status, 413);
  assert.equal(f.row().at, null);
  assert.equal(f.read().heldCents, 501);
  s.approve(f.admin, f.sellerId, "suspended");
  assert.equal((await post(msg)).status, 404);
  s.approve(f.admin, f.sellerId, "approved");
  assert.deepEqual(await post(msg), {
    status: 200,
    data: { state: "transit", replay: false },
  });
  assert.deepEqual(await post(msg), {
    status: 200,
    data: { state: "transit", replay: true },
  });
});

test("Timely physical hand-in and delayed report are distinct. Restore and a second process recover the exact event, with no stock, refund or duplicated audit", async (t) => {
  const f = await ready(t);
  const { s, sellerId, service, receive, row, id, admin } = f;
  const prior = await s.receivers["test-a"].availability();
  const ticket = f.enroll();
  const msg = proof(ticket, s.now());
  const peer = await f.reopen();
  f.set("2026-12-02T03:02:01.345Z");
  const reportedAt = s.now();
  assert.deepEqual(receive(msg), { state: "transit", replay: false });
  assert.deepEqual(row(), {
    round: 1,
    at: msg.occurredAt,
    reportedAt,
    source: "carrier",
  });
  assert.deepEqual(row(f.a), row(f.admin));
  assert.deepEqual(row(f.admin), row(f.buyer));
  assert.deepEqual(f.manual(), row());
  assert.equal(f.enroll(), ticket);
  f.set("2026-12-22T11:00Z");
  const held = f.read();
  assert.equal(held.claims[0].status, "transit");
  assert.equal(held.heldCents, 501);
  assert.equal(held.creditedCents, 0);
  assert.equal(held.upcomingCents, 895);
  assert.equal(f.read(f.b).heldCents, 0);
  assert.deepEqual(await s.receivers["test-a"].availability(), prior);
  for (const reader of [peer, await f.reopen(true)]) {
    assert.deepEqual(sellerOverview(reader, f.a).summary, held);
    assert.equal(reader.testReturnScans, undefined);
    reader.testReturnScans = installReturnScans(reader);
    const retry = testReturnCarrier(reader, f.keys);
    assert.equal(retry.enroll(admin, id, { sellerId, round: 1 }), ticket);
    assert.deepEqual(receive(msg, retry.port), {
      state: "transit",
      replay: true,
    });
    const logged = reader.db
      .prepare(
        "SELECT * FROM audit WHERE action='test-return-carrier-observed'",
      )
      .all();
    assert.equal(logged.length, 1);
    assert.ok(!JSON.stringify(logged).includes(ticket));
    assert.ok(!JSON.stringify(logged).includes(msg.event));
    assert.deepEqual(sellerOverview(reader, f.a).summary, held);
  }
  assert.throws(
    () => receive({ ...msg, occurredAt: msg.occurredAt + 1 }),
    /CARRIER_EVENT_CONFLICT/,
  );
  assert.throws(
    () => receive({ ...msg, event: unique() }),
    /CARRIER_EVENT_CONFLICT/,
  );
  assert.deepEqual(f.read(), held);
  assert.ok(!JSON.stringify(service.port).includes(ticket));
  await f.finish();
  assert.equal(f.read().creditedCents, 501);
  assert.equal(f.read().heldCents, 0);
  assert.deepEqual(receive(msg), { state: "transit", replay: true });
  f.register(1, 2);
  assert.equal(row().at, null);
  const history = () => s.order(f.a, id).portions[0].priorHandIns;
  assert.deepEqual(history(), [
    { round: 1, at: msg.occurredAt, reportedAt, source: "carrier" },
  ]);
  assert.deepEqual(history(), s.order(f.buyer, id).portions[0].priorHandIns);
  assert.ok(!JSON.stringify(history()).includes(ticket));
  const next = f.enroll(2);
  assert.notEqual(next, ticket);
  assert.deepEqual(receive(msg), { state: "transit", replay: true });
  assert.throws(
    () => receive({ ...msg, ticket: next, occurredAt: s.now() }),
    /CARRIER_EVENT_CONFLICT/,
  );
  assert.equal(row().at, null);
  assert.equal(f.read().claims[0].status, "open");
  assert.deepEqual(receive(proof(next, s.now())), {
    state: "transit",
    replay: false,
  });
  assert.equal(f.read().heldCents, 995);
  assert.equal(f.read().creditedCents, 501);
});

test("An event cannot precede the notice, binding or actual collection. Unused tickets do not prolong the hold", async (t) => {
  const f = await ready(t, { step: "pickup" });
  const { s, enroll, receive } = f;
  const opened = s.now();
  f.set("2026-12-01T10:01Z");
  const ticket = enroll();
  const msg = proof(ticket, s.now());
  assert.throws(
    () => receive({ ...msg, occurredAt: opened }),
    /CARRIER_SEQUENCE_CONFLICT/,
  );
  assert.throws(() => receive(msg), /RETURN_POSSESSION_REQUIRED/);
  f.set("2026-12-01T10:02Z");
  f.move(0, ["delivered"]);
  assert.throws(() => receive(msg), /RETURN_POSSESSION_REQUIRED/);
  f.set("2026-12-21T10:00Z");
  assert.equal(f.read().heldCents, 0);
  assert.equal(f.read().expiredCents, 501);
  assert.equal(f.read().upcomingCents, 1396);
  assert.equal(f.row().at, null);
});

test("An observation first reported after the original hold deadline is visible for reconciliation. The earlier week stays fixed and the refund can replace the reserve just once", async (t) => {
  const f = await ready(t);
  const { s, receive } = f;
  const ticket = f.enroll();
  const msg = proof(ticket, s.now());
  const original = f.read();
  f.set("2026-12-21T10:00Z");
  assert.equal(f.read().expiredCents, 501);
  assert.deepEqual(receive(msg), { state: "review", replay: false });
  assert.deepEqual(receive(msg), { state: "review", replay: true });
  assert.equal(f.row().review, true);
  const late = f.read();
  assert.equal(late.claims[0].status, "review");
  assert.equal(late.upcomingCents, null);
  assert.equal(late.creditedCents, 0);
  assert.equal(late.deliveries[0].due, original.deliveries[0].due);
  assert.ok(f.view().tasks.some((task) => task.kind === "check"));
  await f.finish();
  const resolved = f.read();
  assert.equal(resolved.heldCents, 0);
  assert.equal(resolved.creditedCents, 501);
  assert.equal(resolved.claims[0].status, "credited");
  assert.equal(resolved.upcomingCents, 945);
  assert.deepEqual(receive(msg), { state: "review", replay: true });
  assert.deepEqual(f.read(), resolved);
});

test("Keep the earliest clock for overlapping withdrawals. A hand-in reported one millisecond before it protects both units", async (t) => {
  const f = await ready(t, { notice: false });
  withdraw(f.s, f.buyer, f.id, {
    sellerId: f.sellerId,
    revision: 0,
    items: [{ offerId: f.offerId, units: 1 }],
    language: "nl",
  });
  f.set("2026-12-03T10:00Z");
  f.register(2);
  const ticket = f.enroll();
  f.set("2026-12-21T09:59:59.999Z");
  f.receive(proof(ticket, f.s.now()));
  f.set("2026-12-24T11:00Z");
  assert.deepEqual(
    f.read().claims.map((c) => [c.status, c.amountCents]),
    [
      ["transit", 995],
      ["transit", 501],
    ],
  );
  assert.equal(f.read().heldCents, 1496);
});

test("Conflicting notice, changed company or an already closed round cannot take a new proof", async (t) => {
  const f = await ready(t);
  const { s, receive } = f;
  const ticket = f.enroll();
  const msg = proof(ticket, s.now());
  s.db.exec("UPDATE return_notices SET units=2");
  assert.throws(() => receive(msg), /RETURN_ROUND_CHANGED/);
  assert.throws(() => f.read(), /RETURN_ROUND_CHANGED/);
  s.db.exec("UPDATE return_notices SET units=1");
  s.db.exec("UPDATE sellers SET company='another' WHERE id='seller-a'");
  assert.throws(() => receive(msg), /NOT_FOUND/);
  s.db.exec("UPDATE sellers SET company='test-a' WHERE id='seller-a'");
  await f.finish();
  assert.throws(() => receive(msg), /RETURN_ROUND_CHANGED/);
  f.register(1, 2);
  assert.throws(() => receive(msg), /RETURN_ROUND_CHANGED/);
  assert.equal(f.read().heldCents, 995);
  assert.equal(f.read().creditedCents, 501);
});

test("A signed proof and its audit are one transaction. Replays never edit or replace either return record", async (t) => {
  const f = await ready(t);
  const { s, receive } = f;
  const msg = proof(f.enroll(), s.now());
  s.db.exec(
    "CREATE TEMP TRIGGER fail_scan BEFORE INSERT ON audit WHEN NEW.action='test-return-carrier-observed' BEGIN SELECT RAISE(ABORT,'capture aborted'); END;",
  );
  assert.throws(() => receive(msg), /capture aborted/);
  assert.equal(f.row().at, null);
  s.db.exec("DROP TRIGGER temp.fail_scan");
  assert.deepEqual(receive(msg), { state: "transit", replay: false });
  for (const name of ["test_return_bindings", "test_return_carrier_events"]) {
    for (const sql of [
      `UPDATE ${name} SET ticket=ticket`,
      `DELETE FROM ${name}`,
      `INSERT OR REPLACE INTO ${name} SELECT * FROM ${name}`,
    ]) {
      assert.throws(() => s.db.exec(sql), /RETURN_SCAN_IMMUTABLE/);
    }
  }
  assert.equal(f.read().heldCents, 501);
  assert.equal(f.row().at, msg.occurredAt);
});

test("A proposed receipt correction pauses the forecast. Keeping the original reopens it, a conflicting approved time keeps the return under review", async (t) => {
  const f = await ready(t, { step: null });
  const { s, keys, admin, id } = f;
  const outbound = testCarrier(s, keys);
  const parcel = s.order(admin, id).portions[0].shipment.id;
  const home = { event: unique(), parcel, kind: "home", occurredAt: s.now() };
  const send = (message) =>
    outbound.receive(...f.sign(message, { context: outbound.scope }));
  send(home);
  f.set("2026-12-01T10:01Z");
  const msg = proof(f.enroll(), s.now());
  f.receive(msg);
  f.set("2026-12-02T10:00Z");
  for (const verdict of ["keep", "approve"]) {
    const correction = {
      event: unique(),
      parcel,
      kind: "correction",
      occurredAt: msg.occurredAt + 1,
      corrects: home.event,
    };
    assert.equal(send(correction).state, "review");
    assert.equal(f.read().upcomingCents, null);
    assert.equal(f.row().review, true);
    const { scan } = outbound.pending(admin).items[0];
    outbound.decide(admin, { scan, verdict });
    assert.equal(
      f.read().claims[0].status,
      verdict === "keep" ? "transit" : "review",
    );
    assert.equal(f.read().blocked, verdict === "approve");
    assert.equal(f.row().at, msg.occurredAt);
    assert.equal(f.read().heldCents, 501);
  }
  assert.equal(f.read(f.b).blocked, false);
});

test("The verifier takes an internal copy and cannot bind an unknown, invalid or differently scoped fixture", async (t) => {
  const f = await ready(t);
  const { s, keys } = f;
  const t1 = f.enroll();
  const msg = proof(t1, s.now());
  for (const key of [
    { ...keys[1], seller: "missing" },
    { ...keys[1], company: "test-a" },
    { ...keys[1], key: keys[0].key },
    { ...keys[1], keyId: keys[0].keyId },
    null,
  ])
    assert.throws(
      () => testReturnCarrier(s, [keys[0], key]),
      /INVALID_TEST_BINDING/,
    );
  const auth = f.sign(msg);
  keys[0].key.fill(0);
  keys[0].seller = "seller-b";
  assert.deepEqual(f.service.port.receive(...auth), {
    state: "transit",
    replay: false,
  });
  const reader = await f.reopen();
  assert.throws(() => testReturnCarrier(reader, keys), /TEST_SCOPE_REQUIRED/);
  s.testReturnScans = null;
  assert.throws(() => f.service.port.receive(...auth), /TEST_SCOPE_REQUIRED/);
  assert.equal(f.read().heldCents, 501);
});
