import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backup } from "node:sqlite";
import { sample } from "./_settlement-support.mjs";
import { sellerOverview } from "../../packages/commerce-server/seller-settlement.mjs";
import { testCarrier } from "../../packages/commerce-server/test-carrier.mjs";
import {
  captureNotice,
  withdraw,
} from "../../packages/commerce-server/withdrawal.mjs";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
import {
  reviewQueue,
  writeReview,
} from "../../packages/commerce-server/product-reviews.mjs";

const origin = "http://127.0.0.1:4175";
const sunday = Date.parse("2026-12-06T22:59:59.999Z");
const monday = sunday + 1;
const ready = sunday - 900000;
const courier = (name) => ({
  seller: "seller-" + name,
  company: "test-" + name,
  keyId: randomBytes(8).toString("hex"),
  key: randomBytes(32),
});

async function setup(t, split = false) {
  const f = await sample(t, split ? 3 : 1);
  const { s, buyer, id, provider } = f;
  if (split) for (const parcel of [1, 2]) await f.ship({ parcel, parcels: 2 });
  else await f.ship();
  await f.book();
  f.set("2026-12-06T21:59Z");
  const order = () => s.order(buyer, id);
  const parcel = (i = 0) =>
    order().portions[0].shipments?.[i] ?? order().portions[0].shipment;
  for (const i of split ? [0, 1] : [0])
    f.move(i, ["collected", "transit", "out"]);
  f.set("2026-12-07T06:00Z");
  const keys = [courier("a"), courier("b")];
  const api = testCarrier(s, keys);
  const options = {
    store: s,
    origin,
    testMerchants: { scope: "test-merchant-desk-v1", carrier: api },
    payments: { provider, enableTestCapture: true },
  };
  const handle = createCommerceHandler(options);
  const message = (kind, occurredAt, i = 0, corrects) => ({
    event: randomBytes(16).toString("hex"),
    parcel: parcel(i).id,
    kind,
    occurredAt,
    ...(corrects && { corrects }),
  });
  const sign = (message, key = keys[0], at = s.now()) => {
    const raw = Buffer.isBuffer(message)
      ? message
      : Buffer.from(JSON.stringify(message));
    const hash = createHmac("sha256", key.key)
      .update(["test-carrier-v1", key.keyId, at, ""].join("\n"))
      .update(raw)
      .digest("hex");
    return { raw, signature: ["v1", key.keyId, at, hash].join(".") };
  };
  const submit = (msg, port = api) => {
    const { raw, signature } = sign(msg);
    return port.receive(raw, signature);
  };
  const post = async (
    { raw, signature },
    {
      headers = {},
      base = origin,
      handler = handle,
      path = "/api/commerce/test-carrier",
    } = {},
  ) => {
    const result = await handler(
      new Request(base + path, {
        method: "POST",
        body: raw,
        headers: {
          "content-type": "application/json",
          "x-borvat-test-signature": signature,
          ...headers,
        },
      }),
    );
    assert.equal(result.headers.get("cache-control"), "no-store");
    return { status: result.status, data: await result.json() };
  };
  const restart = () => {
    const second = new CommerceStore({
      path: s.db.prepare("PRAGMA database_list").get().file,
      receivers: s.receivers,
      checkoutPolicy: s.checkoutPolicy,
      testMailbox: s.testMailbox,
      testFees: s.testFees,
      now: s.now,
    });
    t.after(() => second.close());
    return testCarrier(second, keys);
  };
  return {
    ...f,
    order,
    parcel,
    keys,
    options,
    api,
    submit,
    sign,
    post,
    message,
    restart,
  };
}

test("Carrier binds canonical bytes and shop to a fresh signature. No browser, secure or ordinary test route", async (t) => {
  const { s, keys, options, message, sign, post, read, admin } = await setup(t);
  const home = message("home", sunday),
    sealed = sign(home);
  const count = () =>
    s.db.prepare("SELECT count(*) n FROM test_carrier_scans").get().n;
  for (const [body, expected, extra] of [
    [{ ...sealed, signature: "" }, 401],
    [
      {
        ...sealed,
        raw: Buffer.from(JSON.stringify({ ...home, occurredAt: monday })),
      },
      401,
    ],
    [sign(home, keys[0], s.now() - 300001), 401],
    [sign(home, keys[0], s.now() + 300001), 401],
    [sign(home, keys[1]), 404],
    [sign({ ...home, occurredAt: s.now() + 1 }), 422],
    [sign({ ...home, amountCents: 10 }), 422],
    [sign({ ...home, customer: "private" }), 422],
    [sign({ ...home, occurredAt: ready - 86400000 }), 409],
    [sign({ ...home, kind: "collected" }), 422],
    [
      sign(
        Buffer.from('{"kind":"collection",' + sealed.raw.toString().slice(1)),
      ),
      422,
    ],
    [sign(Buffer.from([0xff, 0x0a])), 422],
    [sign(Buffer.alloc(513)), 413],
    [sealed, 403, { headers: { origin } }],
    [sealed, 403, { headers: { cookie: "borvat-test=" + admin } }],
    [sealed, 403, { headers: { "sec-fetch-site": "same-origin" } }],
    [sealed, 403, { path: "/api/commerce/test-carrier?shop=a" }],
    [
      sealed,
      404,
      { handler: createCommerceHandler({ ...options, testMerchants: null }) },
    ],
    [
      sealed,
      404,
      { handler: createCommerceHandler({ ...options, payments: null }) },
    ],
    [
      sealed,
      404,
      {
        base: "https://shop.invalid",
        handler: createCommerceHandler({
          ...options,
          origin: "https://shop.invalid",
        }),
      },
    ],
  ]) {
    const res = await post(body, extra);
    assert.equal(res.status, expected, JSON.stringify(res));
    assert.deepEqual(Object.keys(res.data), ["error"]);
  }
  assert.equal(count(), 0);
  assert.throws(
    () => testCarrier(s, [keys[0], { ...keys[1], key: keys[0].key }]),
    /INVALID_TEST_BINDING/,
  );
  assert.throws(
    () => testCarrier(s, [{ ...keys[0], company: "test-b" }]),
    /INVALID_TEST_BINDING/,
  );
  assert.equal(read().awaiting, 1);
  const replies = await Promise.all(
    Array.from({ length: 6 }, () => post(sealed)),
  );
  assert.equal(
    replies.filter((r) => r.status === 200 && r.data.replay === false).length,
    1,
  );
  assert.equal(replies.filter((r) => r.data.replay === true).length, 5);
  assert.equal(count(), 1);
  assert.equal(read().deliveries[0].due, "2026-12-16");
  assert.doesNotMatch(
    JSON.stringify(s.db.prepare("SELECT * FROM audit").all()),
    new RegExp(
      sealed.signature.split(".").pop() + "|" + keys[0].key.toString("hex"),
    ),
  );
});

test("Collection reported first waits across restart. One delayed pickup safely applies both in physical order", async (t) => {
  const f = await setup(t);
  const { api, submit, message, parcel, read, order, move, set, s } = f;
  const collection = message("collection", sunday),
    report = s.now();
  assert.deepEqual(submit(collection), { state: "waiting", replay: false });
  assert.equal(read().awaitingCents, 1396);
  assert.equal(read().deliveries[0].awaitingEvidence, true);
  assert.deepEqual(order().feedback.eligible, []);
  assert.throws(() => move(0, ["delivered"]), /INVALID_PARCEL/);
  assert.throws(
    () => submit(message("ready", monday)),
    /CARRIER_SEQUENCE_CONFLICT/,
  );
  assert.throws(
    () => submit(message("home", sunday)),
    /CARRIER_SEQUENCE_CONFLICT/,
  );
  assert.equal(parcel().stage, "out");
  set("2026-12-14T11:00Z");
  assert.deepEqual(submit(collection, f.restart()), {
    state: "waiting",
    replay: true,
  });
  assert.deepEqual(submit(message("ready", ready)), {
    state: "applied",
    replay: false,
  });
  assert.deepEqual(
    parcel()
      .events.slice(-2)
      .map((p) => [p.stage, Date.parse(p.at), Date.parse(p.reportedAt)]),
    [
      ["pickup", ready, s.now()],
      ["delivered", sunday, report],
    ],
  );
  const projected = read();
  assert.equal(projected.upcomingCents, 1396);
  assert.equal(projected.deliveries[0].due, "2026-12-16");
  assert.equal(projected.deliveries[0].method, "collection");
  assert.deepEqual(order().feedback.eligible, [f.offerId]);
  assert.equal(
    order().feedback.arrivals[f.offerId].deliveredAt,
    new Date(sunday).toISOString(),
  );
  assert.deepEqual(submit(collection, f.restart()), {
    state: "applied",
    replay: true,
  });
  assert.throws(
    () => submit({ ...collection, occurredAt: monday }),
    /CARRIER_EVENT_CONFLICT/,
  );
  assert.throws(
    () => submit(message("home", monday)),
    /CARRIER_SEQUENCE_CONFLICT/,
  );
  assert.equal(
    s.db
      .prepare(
        "SELECT COUNT(*) n FROM audit WHERE action='test-carrier-conflict'",
      )
      .get().n,
    1,
  );
  assert.equal(parcel().version, 6);
  assert.deepEqual(read(), projected);
  assert.deepEqual(api.pending(f.admin).items, []);
});

test("Ready alone earns nothing. A separate parcel can earn on Sunday. Application rolls back atomically", async (t) => {
  const { message, submit, read, order, parcel, s, set } = await setup(t, true);
  submit(message("ready", ready, 0));
  assert.equal(
    read().deliveries.find((p) => p.parcel === parcel(0).id).method,
    "ready",
  );
  assert.equal(read().weeks.length, 0);
  assert.deepEqual(order().feedback.eligible, []);
  const home = message("home", sunday, 1);
  s.db.exec(
    "CREATE TEMP TRIGGER fail_scan BEFORE INSERT ON test_carrier_applied BEGIN SELECT RAISE(ABORT,'STOP'); END",
  );
  assert.throws(() => submit(home), /STOP/);
  assert.equal(parcel(1).stage, "out");
  assert.equal(
    s.db.prepare("SELECT count(*) n FROM test_carrier_scans").get().n,
    1,
  );
  s.db.exec("DROP TRIGGER fail_scan");
  assert.equal(submit(home).replay, false);
  assert.equal(read().awaiting, 1);
  assert.equal(read().weeks[0].grossCents, 1001);
  assert.throws(
    () => submit(message("home", sunday, 0)),
    /CARRIER_SEQUENCE_CONFLICT/,
  );
  submit(message("collection", monday, 0));
  set("2026-12-14T11:00Z");
  assert.deepEqual(
    read().weeks.map((w) => [w.due, w.grossCents, w.feeCents]),
    [
      ["2026-12-16", 1001, 100],
      ["2026-12-23", 2497, 200],
    ],
  );
  assert.equal(read().upcomingCents, 901);
  assert.equal(read().laterCents, 2297);
});

test("Only an independent operator may resolve the exact signed proposal. Approved dates propagate to saved reviews", async (t) => {
  const f = await setup(t);
  const {
    s,
    submit,
    message,
    sign,
    post,
    read,
    order,
    parcel,
    a,
    b,
    buyer,
    admin,
    api,
    view,
  } = f;
  const home = message("home", sunday);
  submit(home);
  const original = writeReview(s, buyer, f.id, {
    received: true,
    stars: 4,
    language: "nl",
    comment: "Stevig verpakt en snel thuis bezorgd.",
    offerId: f.offerId,
  });
  assert.equal(original.arrival.deliveredAt, new Date(sunday).toISOString());
  f.set("2026-12-14T11:00Z");
  const effective = read(),
    other = read(b);
  assert.throws(
    () => submit(message("correction", s.now() - 1, 0, home.event)),
    /CARRIER_SEQUENCE_CONFLICT/,
  );
  assert.throws(
    () =>
      submit(message("correction", monday, 0, randomBytes(16).toString("hex"))),
    /CARRIER_SEQUENCE_CONFLICT/,
  );
  const change = message("correction", monday, 0, home.event);
  assert.deepEqual(submit(change), { state: "review", replay: false });
  assert.deepEqual(submit(change), { state: "review", replay: true });
  assert.throws(
    () => submit(message("correction", monday + 1000, 0, home.event)),
    /CARRIER_SEQUENCE_CONFLICT/,
  );
  assert.deepEqual(read(b), other);
  assert.equal(read().blocked, true);
  assert.equal(read().upcomingCents, null);
  assert.equal(read().laterCents, null);
  assert.deepEqual(read().weeks, effective.weeks);
  assert.equal(read().deliveries[0].receiptReview, true);
  assert.ok(view().tasks.some((r) => r.kind === "check" && r.order === f.id));
  assert.equal(parcel().receiptReview, true);
  const {
    items: [review],
    more,
  } = api.pending(admin);
  assert.equal(more, false);
  assert.equal(review.previousDue, "2026-12-16");
  assert.equal(review.proposedDue, "2026-12-23");
  assert.equal(review.parcel, home.parcel);
  const decision = { verdict: "approve", scan: review.scan };
  const resolve = (token, body = decision, from = origin) =>
    post(sign(body), {
      path: "/api/commerce/admin/test-receipt-review",
      headers: { cookie: "borvat-test=" + token, origin: from },
    });
  for (const token of [a, b, buyer]) {
    assert.throws(() => api.pending(token), /FORBIDDEN/);
    assert.equal((await resolve(token)).status, 403);
  }
  assert.equal(
    (await resolve(admin, decision, "https://other.invalid")).status,
    403,
  );
  assert.equal(
    (await resolve(admin, { ...decision, occurredAt: s.now() })).status,
    422,
  );
  assert.equal((await resolve(admin, { ...decision, scan: 9999 })).status, 404);
  assert.deepEqual(await resolve(admin), {
    status: 200,
    data: { verdict: "approve", replay: false },
  });
  assert.equal((await resolve(admin)).data.replay, true);
  assert.equal(
    (await resolve(admin, { ...decision, verdict: "keep" })).status,
    409,
  );
  assert.equal(submit(change, f.restart()).state, "approve");
  assert.equal(read().blocked, false);
  assert.equal(read().upcomingCents, 0);
  assert.equal(read().laterCents, 1396);
  assert.equal(read().deliveries[0].correctedFrom, sunday);
  assert.equal(read().deliveries[0].receivedAt, monday);
  assert.equal(parcel().version, 5);
  assert.equal(
    parcel().events.at(-1).correctedFrom,
    new Date(sunday).toISOString(),
  );
  const arrival = order().feedback.submitted[0].arrival;
  assert.equal(arrival.deliveredAt, new Date(monday).toISOString());
  assert.deepEqual(reviewQueue(s.db, 1).items[0].arrival, arrival);
  assert.equal(
    s.db
      .prepare("SELECT occurred FROM test_carrier_scans WHERE event=?")
      .get(home.event).occurred,
    sunday,
  );
  assert.equal(
    s.db
      .prepare(
        "SELECT count(*) n FROM audit WHERE action='test-carrier-decision'",
      )
      .get().n,
    1,
  );
  assert.throws(
    () => submit(message("correction", monday + 1, 0, home.event)),
    /CARRIER_SEQUENCE_CONFLICT/,
  );
  const later = message("correction", monday + 1, 0, change.event);
  submit(later);
  api.decide(admin, {
    scan: api.pending(admin).items[0].scan,
    verdict: "keep",
  });
  assert.equal(read().deliveries[0].receivedAt, monday);
  assert.deepEqual(api.pending(admin).items, []);
  assert.doesNotMatch(
    JSON.stringify([view(), order(), api]),
    new RegExp(home.event + "|" + change.event + "|" + f.keys[0].keyId),
  );
});

test("A pending correction freezes only the affected shop. Preserve the prior transfer and never double-book a late credit", async (t) => {
  const f = await setup(t);
  const { message, submit, api, admin, order, read, register, set, finish } = f;
  const home = message("home", sunday);
  submit(home);
  set("2026-12-18T11:00Z");
  const transfers = [
    {
      reference: "prior",
      seller: f.sellerId,
      company: "test-a",
      currency: "EUR",
      amountCents: 1396,
      at: Date.parse("2026-12-16T11:00Z"),
    },
  ];
  const balance = () => read(f.a, { transfers });
  assert.equal(balance().upcomingCents, 0);
  register();
  assert.equal(balance().shortfallCents, 501);
  const change = message("correction", monday, 0, home.event);
  submit(change);
  assert.deepEqual(order().feedback.eligible, []);
  set("2027-01-07T11:00Z");
  assert.equal(balance().claims[0].status, "review");
  assert.equal(balance().heldCents, 501);
  assert.equal(balance().paidCents, 1396);
  assert.equal(read(f.b, { transfers }).blocked, false);
  await finish();
  assert.equal(balance().heldCents, 0);
  assert.equal(balance().creditedCents, 501);
  assert.equal(balance().upcomingCents, null);
  api.decide(admin, {
    scan: api.pending(admin).items[0].scan,
    verdict: "approve",
  });
  assert.equal(balance().creditedCents, 501);
  assert.equal(balance().paidCents, 1396);
  assert.equal(balance().shortfallCents, 451);
  assert.equal(balance().upcomingCents, 0);
});

test("A new delivery correction cannot reinstate a ticket released before that proposal", async (t) => {
  const f = await setup(t);
  const { message, submit, read, register, set } = f;
  const home = message("home", sunday);
  submit(home);
  register();
  set("2026-12-27T06:00Z");
  assert.equal(read().expiredCents, 501);
  set("2026-12-28T11:00Z");
  submit(message("correction", monday, 0, home.event));
  assert.equal(read().upcomingCents, null);
  assert.equal(read().heldCents, 0);
  assert.equal(read().expiredCents, 501);
});

test("Suspension takes a dated correction out of the actionable queue without erasing it", async (t) => {
  const { s, sellerId, api, admin, message, submit, read } = await setup(t);
  const initial = message("home", sunday);
  submit(initial);
  const proposal = message("correction", monday, 0, initial.event);
  submit(proposal);
  const queue = api.pending(admin);
  const decision = { scan: queue.items[0].scan, verdict: "keep" };
  s.approve(admin, sellerId, "suspended");
  assert.deepEqual(api.pending(admin), { items: [], more: false });
  assert.throws(() => api.decide(admin, decision), /NOT_FOUND/);
  assert.throws(() => submit(proposal), /NOT_FOUND/);
  s.approve(admin, sellerId, "approved");
  assert.deepEqual(api.pending(admin), queue);
  assert.equal(read().blocked, true);
  api.decide(admin, decision);
  assert.equal(read().blocked, false);
  assert.equal(read().deliveries[0].due, "2026-12-16");
});

test("Successive approved changes refer to the current proof and never create a second earning", async (t) => {
  const { s, api, admin, message, submit, read, restart, parcel, set } =
    await setup(t);
  const initial = message("home", sunday);
  submit(initial);
  set("2026-12-14T11:00Z");
  const approve = (proposal, before) => {
    submit(proposal);
    const [item] = api.pending(admin).items;
    assert.equal(item.before, before);
    assert.equal(item.after, proposal.occurredAt);
    const decision = { scan: item.scan, verdict: "approve" };
    assert.equal(api.decide(admin, decision).replay, false);
    return decision;
  };
  const change = message("correction", monday, 0, initial.event);
  const first = approve(change, sunday);
  assert.equal(read().laterCents, 1396);
  assert.throws(
    () => submit(message("correction", sunday - 1, 0, initial.event)),
    /CARRIER_SEQUENCE_CONFLICT/,
  );
  const second = message("correction", sunday - 1, 0, change.event);
  approve(second, monday);
  const statement = read();
  assert.equal(statement.upcomingCents, 1396);
  assert.equal(statement.laterCents, 0);
  assert.equal(statement.deliveries.length, 1);
  assert.equal(statement.deliveries[0].receivedAt, sunday - 1);
  assert.equal(statement.deliveries[0].correctedFrom, sunday);
  assert.equal(parcel().version, 5);
  assert.equal(restart().decide(admin, first).replay, true);
  assert.deepEqual(submit(change), { state: "approve", replay: true });
  assert.deepEqual(read(), statement);
  assert.deepEqual(
    s.db
      .prepare("SELECT occurred FROM test_carrier_scans ORDER BY seq")
      .all()
      .map((row) => row.occurred),
    [sunday, monday, sunday - 1],
  );
});

test("Accidental direct edits and deletions cannot change applied scans or independent verdicts", async (t) => {
  const { s, api, admin, message, submit, read } = await setup(t);
  const initial = message("home", sunday);
  submit(initial);
  submit(message("correction", monday, 0, initial.event));
  api.decide(admin, {
    scan: api.pending(admin).items[0].scan,
    verdict: "approve",
  });
  const statement = read();
  for (const [table, field] of [
    ["scans", "occurred"],
    ["applied", "version"],
    ["decisions", "verdict"],
  ]) {
    assert.throws(
      () => s.db.exec(`UPDATE test_carrier_${table} SET ${field}=${field}`),
      /CARRIER_APPEND_ONLY/,
    );
    assert.throws(
      () => s.db.exec(`DELETE FROM test_carrier_${table}`),
      /CARRIER_APPEND_ONLY/,
    );
    assert.throws(
      () =>
        s.db.exec(
          `INSERT OR REPLACE INTO test_carrier_${table} SELECT * FROM test_carrier_${table}`,
        ),
      /CARRIER_APPEND_ONLY/,
    );
  }
  // With a fresh row id, the event and parcel uniqueness constraints can
  // still replace an existing observation.
  for (const [parcel, event] of [
    ["parcel", "'other'"],
    ["'other'", "event"],
  ]) {
    assert.throws(
      () =>
        s.db.exec(`INSERT OR REPLACE INTO test_carrier_scans
      (order_id,seller,company,parcel,event,kind,occurred,reported)
      SELECT order_id,seller,company,${parcel},${event},kind,occurred,reported
      FROM test_carrier_scans WHERE kind='home'`),
      /CARRIER_APPEND_ONLY/,
    );
  }
  assert.deepEqual(read(), statement);
});

test("Releasing the merchant hold never closes buyer notices while another parcel is still at the point", async (t) => {
  const {
    s,
    sellerId,
    buyer,
    id,
    offerId,
    set,
    message,
    submit,
    read,
    order,
    register,
    finish,
  } = await setup(t, true);
  submit(message("home", sunday, 0));
  submit(message("ready", monday, 1));
  const notice = (revision) =>
    withdraw(s, buyer, id, {
      sellerId,
      revision,
      items: [{ offerId, units: 1 }],
      language: "nl",
    });
  const first = notice(0);
  const proof = () => captureNotice(s, buyer, id, { id: first.id });
  const original = proof();
  assert.equal(read().heldCents, 501);
  assert.equal(read().awaiting, 1);
  set("2026-12-27T05:59:59.999Z");
  assert.equal(read().heldCents, 501);
  set("2026-12-27T06:00:00Z");
  assert.equal(read().heldCents, 0);
  assert.equal(read().expiredCents, 501);
  assert.deepEqual(proof(), original);
  assert.deepEqual(notice(0), first);
  assert.equal(order().portions[0].withdrawals.remaining[0].units, 5);
  set("2026-12-28T11:00Z");
  submit(message("collection", s.now(), 1));
  assert.deepEqual(
    read().weeks.map((w) => w.due),
    ["2026-12-16", "2027-01-13"],
  );
  const second = notice(1);
  assert.notEqual(first.id, second.id);
  assert.equal(read().heldCents, 500);
  assert.equal(read().expiredCents, 501);
  register();
  assert.equal(read().heldCents, 500);
  await finish();
  assert.equal(read().creditedCents, 501);
  assert.equal(read().heldCents, 500);
  assert.equal(read().expiredCents, 0);
  assert.deepEqual(proof(), original);
});

test("SQLite backup preserves pending evidence without exporting signing keys. Replaying a decision on an isolated copy yields the same statement", async (t) => {
  const { s, a, b, admin, submit, sign, message, api, read, set } =
    await setup(t);
  submit(message("ready", ready));
  const pickup = message("collection", sunday);
  submit(pickup);
  set("2026-12-14T11:00Z");
  const correction = message("correction", monday, 0, pickup.event);
  submit(correction);
  const original = read(),
    other = read(b);
  const decision = {
    verdict: "approve",
    scan: api.pending(admin).items[0].scan,
  };
  const directory = await mkdtemp(join(tmpdir(), "borvat-test-receipt-"));
  const file = join(directory, "restore.sqlite");
  let copy;
  try {
    await writeFile(join(directory, ".borvat-synthetic-only"), "", {
      flag: "wx",
      mode: 0o600,
    });
    await backup(s.db, file);
    api.decide(admin, decision);
    assert.equal(read().laterCents, 1396);
    copy = new CommerceStore({
      path: file,
      receivers: s.receivers,
      checkoutPolicy: s.checkoutPolicy,
      testMailbox: s.testMailbox,
      testFees: s.testFees,
      now: s.now,
    });
    assert.equal(
      copy.db.prepare("PRAGMA integrity_check").get().integrity_check,
      "ok",
    );
    assert.deepEqual(copy.db.prepare("PRAGMA foreign_key_check").all(), []);
    const key = courier("a");
    const restored = testCarrier(copy, [key]);
    assert.deepEqual(sellerOverview(copy, a).summary, original);
    assert.equal(restored.pending(admin).items[0].scan, decision.scan);
    assert.throws(
      () => submit(correction, restored),
      /INVALID_CARRIER_SIGNATURE/,
    );
    const fresh = sign(correction, key);
    assert.deepEqual(restored.receive(fresh.raw, fresh.signature), {
      state: "review",
      replay: true,
    });
    assert.equal(restored.decide(admin, decision).replay, false);
    assert.equal(restored.decide(admin, decision).replay, true);
    assert.deepEqual(sellerOverview(copy, a).summary, read());
    assert.deepEqual(sellerOverview(copy, b).summary, other);
    assert.equal(
      copy.db.prepare("SELECT count(*) n FROM test_carrier_decisions").get().n,
      1,
    );
  } finally {
    copy?.close();
    await rm(directory, { recursive: true, force: true });
  }
});
