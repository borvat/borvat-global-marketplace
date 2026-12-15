import { test } from "node:test";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { paymentHarness } from "./_payments-support.mjs";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
import { ORIGIN } from "./_payments-support.mjs";

const path = "/api/commerce/merchant-support";
const opening = (topic = "settlement") => ({
  action: "open",
  ref: randomUUID(),
  topic,
  version: 0,
  language: "fr",
  message: "Quand puis-je consulter le décompte de la boutique ?",
});
const reply = (thread, version = 1) => ({
  thread,
  version,
  action: "reply",
  message: "Ouvrez la rubrique Paiements pour consulter votre décompte.",
  language: "fr",
});
function fixture(t) {
  const h = paymentHarness(t),
    s = h.store;
  s.db.exec(
    "INSERT INTO users SELECT 'b','b@example.test',salt,password,role,'seller-b',1 FROM users WHERE id='a'",
  );
  s.db.exec(
    "INSERT INTO users SELECT 'dual','dual@example.test',salt,password,role,'seller-a',1 FROM users WHERE id='admin'",
  );
  s.db.exec(
    "INSERT INTO users SELECT 'second','second@example.test',salt,password,role,NULL,1 FROM users WHERE id='admin'",
  );
  const b = s.createSession("b").token;
  const dual = s.createSession("dual").token;
  const second = s.createSession("second").token;
  const rpc = async (cookie, body, expected = 200) => {
    const get = typeof body === "string";
    const request = h.request(path + (get ? body : ""), {
      cookie,
      method: get ? "GET" : "POST",
      body: get ? undefined : body,
    });
    const response = await h.handler(request);
    assert.equal(
      response.status,
      expected,
      JSON.stringify(await response.clone().json()).slice(0, 200),
    );
    assert.match(response.headers.get("cache-control"), /no-store/);
    return response.json();
  };
  return { ...h, b, dual, second, s, rpc };
}

test("A merchant can get private help before the first sale. Buyers, other sellers and conflicted operators cannot read, count or reply", async (t) => {
  const { guest, seller, admin, b, dual, second, s, rpc, count } = fixture(t);
  const msg = opening();
  await rpc(guest, msg, 403);
  await rpc(guest, "", 403);
  await rpc(null, "", 401);
  await rpc(admin, msg, 403);
  const created = await rpc(seller, msg);
  const { thread } = created,
    url = "?thread=" + thread;
  assert.match(thread, /^[a-f0-9]{64}$/);
  assert.equal(created.version, 1);
  assert.equal(created.topic, msg.topic);
  assert.equal(created.state, "waitingPlatform");
  assert.equal(created.shopName, "Test A");
  assert.deepEqual(created.events, [
    {
      action: "open",
      at: s.now(),
      role: "seller",
      message: msg.message,
      language: "fr",
    },
  ]);
  assert.deepEqual(await rpc(seller, msg), created);
  await rpc(
    seller,
    { ...msg, message: "Autre question de cette même boutique." },
    409,
  );
  for (const actor of [b, dual]) {
    assert.equal((await rpc(actor, "")).total, 0);
    assert.equal((await rpc(actor, "?summary=1")).pending, 0);
    await rpc(actor, url, 404);
    await rpc(actor, reply(thread), 404);
  }
  await rpc(guest, url, 403);
  assert.equal((await rpc(admin, "")).pending, 1);
  assert.equal((await rpc(seller, "")).pending, 0);
  assert.ok(!JSON.stringify(await rpc(admin, "")).includes(msg.message));
  assert.equal((await rpc(admin, url)).events[0].message, msg.message);
  await rpc(seller, reply(thread), 409);
  const response = await rpc(admin, reply(thread));
  assert.equal(response.state, "waitingSeller");
  assert.equal((await rpc(seller, "?summary=1")).pending, 1);
  assert.equal((await rpc(admin, "")).pending, 0);
  assert.deepEqual(await rpc(admin, reply(thread)), response);
  await rpc(second, reply(thread), 409);
  await rpc(
    admin,
    { ...reply(thread), message: "Une autre réponse à cette boutique." },
    409,
  );
  await rpc(admin, reply(thread, 2), 409);
  await rpc(admin, { thread, version: 2, action: "close" }, 403);
  const follow = await rpc(seller, {
    ...reply(thread, 2),
    message: "Où puis-je retrouver les périodes précédentes ?",
  });
  assert.equal(follow.state, "waitingPlatform");
  assert.equal((await rpc(admin, "")).pending, 1);
  const closed = await rpc(seller, { thread, version: 3, action: "close" });
  assert.deepEqual(
    await rpc(seller, { thread, version: 3, action: "close" }),
    closed,
  );
  assert.equal(closed.state, "closed");
  assert.equal(closed.events.length, 4);
  assert.equal(closed.events.at(-1).message, null);
  await rpc(admin, reply(thread, 4), 409);
  assert.equal((await rpc(admin, "")).pending, 0);
  const snapshot = JSON.stringify(await rpc(admin, url));
  assert.ok(!snapshot.includes("@"));
  assert.ok(!snapshot.includes("actor"));
  assert.ok(!snapshot.includes(msg.ref));
  assert.ok(!JSON.stringify(s.admin(admin).audit).includes(msg.message));
  assert.equal(count("SELECT count(*) FROM orders"), 0);
  assert.equal(count("SELECT count(*) FROM channel_commands"), 0);
  assert.equal(
    count("SELECT count(*) FROM audit WHERE action='merchant-support-event'"),
    4,
  );
  const restored = new CommerceStore({
    path: s.db.location(),
    receivers: s.receivers,
    now: s.now,
  });
  try {
    const http = createCommerceHandler({ store: restored, origin: ORIGIN });
    const fetched = await http(hRequest(seller, url));
    assert.equal(fetched.status, 200);
    assert.deepEqual(await fetched.json(), closed);
    assert.equal((await http(hRequest(b, url))).status, 404);
  } finally {
    restored.close();
  }
  function hRequest(cookie, url) {
    return new Request(ORIGIN + path + url, {
      headers: { cookie: "borvat-test=" + cookie },
    });
  }
});

test("The shop and audience come from the session. No buyer, order, credentials or outside contact fields can be added", async (t) => {
  const { guest, seller, admin, b, s, rpc, reservedOrder, count } = fixture(t);
  const order = await reservedOrder();
  const msg = opening("catalog");
  for (const body of [
    { role: "admin" },
    { seller: "seller-b" },
    { orderId: order.id },
    { to: "buyer" },
    { language: "zz" },
    { topic: "unknown" },
    { version: -1 },
    { ref: "guess" },
    { message: "a" },
    { message: "Bel me op ٠٦ ١٢ ٣٤ ٥٦ ٧٨" },
    { message: "Naam [at] mail [punt] test" },
    { message: "Naam＠mail.test" },
    { message: "https://example.test" },
  ]) {
    await rpc(seller, { ...msg, ...body }, 422);
  }
  for (const params of [
    "?seller=seller-a",
    "?page=-4",
    "?page=2&page=1",
    "?summary=1&page=2",
    "?thread=x",
    "?summary=0",
  ])
    await rpc(seller, params, 422);
  const a = await rpc(seller, msg);
  const other = await rpc(b, msg);
  assert.notEqual(a.thread, other.thread);
  assert.equal(other.shopName, "Test B");
  assert.equal((await rpc(admin, "")).total, 2);
  assert.equal((await rpc(seller, "")).total, 1);
  assert.equal((await rpc(b, "")).total, 1);
  for (const actor of [guest, seller, b, admin]) {
    assert.ok(!JSON.stringify(s.order(actor, order.id)).includes(msg.message));
    assert.deepEqual(s.order(actor, order.id).cases, []);
  }
  assert.equal(count("SELECT count(*) FROM support_events"), 0);
  assert.deepEqual(s.order(guest, order.id).payment, order.payment);
  assert.deepEqual(s.order(guest, order.id).portions, order.portions);
  await rpc(
    admin,
    { ...reply(a.thread), message: "Contacter support@example.test" },
    422,
  );
  await rpc(admin, { ...reply(a.thread), topic: "account" }, 422);
  await rpc(
    seller,
    { action: "close", thread: a.thread, version: 1, message: msg.message },
    422,
  );
  s.db.prepare("UPDATE sellers SET company='TEST-X' WHERE id='seller-a'").run();
  await rpc(seller, "?thread=" + a.thread, 404);
  await rpc(admin, reply(a.thread), 404);
  assert.equal((await rpc(seller, "")).total, 0);
});

test("Only account help stays writable for a restricted merchant. A disabled session loses all access", async (t) => {
  const { seller, admin, s, rpc } = fixture(t);
  const msg = opening();
  const { thread } = await rpc(seller, msg);
  s.approve(admin, "seller-a", "suspended");
  await rpc(seller, opening(), 403);
  const detail = await rpc(admin, reply(thread));
  assert.equal(detail.state, "waitingSeller");
  await rpc(seller, reply(thread, 2), 403);
  assert.equal((await rpc(seller, "")).pending, 0);
  const ask = await rpc(seller, opening("account"));
  const response = await rpc(admin, reply(ask.thread));
  assert.equal((await rpc(seller, "")).pending, 1);
  assert.equal((await rpc(seller, "")).accountOnly, true);
  await rpc(seller, {
    thread: ask.thread,
    action: "close",
    version: response.version,
  });
  assert.equal(
    s.db.prepare("SELECT state FROM sellers WHERE id='seller-a'").get().state,
    "suspended",
  );
  s.approve(admin, "seller-a", "approved");
  assert.equal((await rpc(seller, "")).pending, 1);
  s.db.prepare("UPDATE users SET enabled=0 WHERE id='a'").run();
  await rpc(seller, "", 401);
  await rpc(seller, reply(thread, 2), 401);
});

test("Pending work sorts first, oldest first. Paging never imports another shop's counts or messages", async (t) => {
  const { seller, admin, b, rpc, tick } = fixture(t);
  const ids = [];
  for (let i = 0; i < 13; i++) {
    ids.push((await rpc(seller, opening("catalog"))).thread);
    tick(1000);
  }
  await rpc(b, opening());
  const list = await rpc(admin, "");
  assert.equal(list.total, 14);
  assert.equal(list.pending, 14);
  assert.deepEqual(
    list.rows.map((r) => r.thread),
    ids.slice(0, 10),
  );
  assert.equal(list.pages, 2);
  assert.equal((await rpc(seller, "?page=3")).page, 2);
  await rpc(admin, reply(ids[2]));
  assert.equal((await rpc(admin, "")).pending, 13);
  assert.equal((await rpc(admin, "?page=2")).rows.at(-1).thread, ids[2]);
  const mine = await rpc(seller, "");
  assert.equal(mine.rows[0].thread, ids[2]);
  assert.equal(mine.pending, 1);
  assert.equal(mine.total, 13);
  assert.equal((await rpc(b, "")).total, 1);
  assert.equal((await rpc(b, "?summary=1")).pending, 0);
});
test("A missing audit write rolls back the full question. Retrying an old acknowledgement returns the latest thread without a duplicate", async (t) => {
  const { seller, admin, rpc, s, count } = fixture(t);
  const first = opening("stock");
  s.db.exec(
    "CREATE TEMP TRIGGER simulate_full BEFORE INSERT ON audit WHEN NEW.action='merchant-support-event' BEGIN SELECT RAISE(ABORT,'demo'); END",
  );
  await rpc(seller, first, 503);
  assert.equal(count("SELECT count(*) FROM merchant_threads"), 0);
  assert.equal(count("SELECT count(*) FROM merchant_messages"), 0);
  s.db.exec("DROP TRIGGER temp.simulate_full");
  const { thread } = await rpc(seller, first);
  const latest = await rpc(admin, reply(thread));
  assert.deepEqual(await rpc(seller, first), latest);
  assert.equal(count("SELECT count(*) FROM merchant_threads"), 1);
  assert.equal(count("SELECT count(*) FROM merchant_messages"), 2);
  for (let v = 2; v < 40; v++)
    await rpc(v % 2 ? admin : seller, reply(thread, v));
  await rpc(seller, reply(thread, 40), 409);
  const done = await rpc(seller, { thread, version: 40, action: "close" });
  assert.equal(done.events.length, 41);
  assert.equal(done.state, "closed");
});
test("Only a shop can attach a validated GTIN when asking about products or stock. Contacts stay blocked and no product or cross-shop lookup is implied", async (t) => {
  const { s, seller, b, admin, guest, rpc } = fixture(t);
  const scope = opening("catalog"),
    gtin = "2098406000029";
  const before = JSON.stringify(s.catalog());
  for (const bad of [
    "2098406000028",
    "00000000",
    "0612345678",
    "text@example.test",
    2098406000029,
    "",
    null,
  ])
    await rpc(seller, { ...scope, gtin: bad }, 422);
  await rpc(seller, { ...opening("account"), gtin }, 422);
  await rpc(seller, { ...scope, message: "Code in vrije tekst " + gtin }, 422);
  await rpc(guest, { ...scope, gtin }, 403);
  const item = await rpc(seller, { ...scope, gtin });
  assert.equal(item.gtin, gtin);
  assert.equal((await rpc(admin, "?thread=" + item.thread)).gtin, gtin);
  assert.ok(!JSON.stringify(await rpc(admin, "")).includes(gtin));
  assert.deepEqual(
    await rpc(seller, { ...scope, gtin: "02098406000029" }),
    item,
  );
  await rpc(seller, scope, 409);
  await rpc(seller, { ...scope, gtin: "96385074" }, 409);
  await rpc(b, "?thread=" + item.thread, 404);
  await rpc(admin, { ...reply(item.thread), gtin }, 422);
  assert.equal((await rpc(admin, reply(item.thread))).gtin, gtin);
  for (const id of ["96385074", "036000291452", "02098406000029"])
    assert.equal((await rpc(b, { ...opening("stock"), gtin: id })).gtin, id);
  assert.ok(!JSON.stringify(s.admin(admin).audit).includes(gtin));
  assert.equal(JSON.stringify(s.catalog()), before);
});
