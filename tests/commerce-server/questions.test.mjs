import { test } from "node:test";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { paymentHarness, ORIGIN } from "./_payments-support.mjs";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";

const path = "/api/commerce/questions";
const offer = {
  id: "demo-offer-1",
  productId: "prd_001",
  skuId: "TEST-C1",
  sellerId: "seller-a",
  packQuantity: 1,
};
const opening = () => ({
  action: "open",
  version: 0,
  ref: randomUUID(),
  country: "BE",
  language: "fr",
  message: "Puis-je utiliser cet article sur ma terrasse ?",
});
const write = (
  thread,
  version,
  action = "reply",
  message = "L'article est prévu pour un usage intérieur.",
) => ({ thread, version, action, language: "fr", message });
const invite = (thread, version = 1) =>
  write(
    thread,
    version,
    "consult",
    "Cet article peut-il rester dehors toute l'année ?",
  );
const done = (thread, version) =>
  write(thread, version, "close", "Merci pour votre réponse, tout est clair.");
const contains = (result, ...values) =>
  values.some((value) => JSON.stringify(result).includes(value));

function setup(t) {
  const h = paymentHarness(t);
  const s = h.store,
    db = s.db;
  db.exec(`
    INSERT INTO users SELECT 'b','b@example.test',salt,password,role,'seller-b',1 FROM users WHERE id='a';
    INSERT INTO users SELECT 'dual','dual@example.test',salt,password,role,'seller-a',1 FROM users WHERE id='admin';
    INSERT INTO users SELECT 'second','admin2@example.test',salt,password,role,NULL,1 FROM users WHERE id='admin';
  `);
  const b = s.createSession("b").token,
    visitor = s.createSession().token,
    dual = s.createSession("dual").token,
    second = s.createSession("second").token;
  const rpc = async (cookie, body = "", expected = 200) => {
    const read = typeof body === "string";
    const response = await h.handler(
      h.request(path + (read ? body : ""), {
        cookie,
        method: read ? "GET" : "POST",
        body: read ? undefined : body,
      }),
    );
    assert.equal(
      response.status,
      expected,
      JSON.stringify(await response.clone().json()).slice(0, 200),
    );
    assert.match(response.headers.get("cache-control"), /no-store/);
    return response.json();
  };
  return { ...h, db, b, visitor, dual, second, rpc };
}

test("A general question needs neither checkout nor contact. It can never enter a seller queue", async (t) => {
  const { guest, seller, admin, visitor, b, rpc, count, store, db, second } =
    setup(t);
  const open = opening();
  await rpc(null, "", 401);
  for (const actor of [seller, b, admin]) await rpc(actor, open, 403);
  const created = await rpc(guest, open);
  const { thread } = created,
    url = "?thread=" + thread;
  assert.match(thread, /^[a-f0-9]{64}$/);
  assert.equal(created.version, 1);
  assert.equal(created.state, "waitingPlatform");
  assert.equal(created.offer, null);
  assert.equal(created.country, "BE");
  assert.ok(!contains(created, open.ref, store.identity(guest).owner, guest));
  assert.deepEqual(await rpc(guest, open), created);
  await rpc(guest, { ...open, country: "DE" }, 409);
  await rpc(guest, { ...open, offer }, 409);
  for (const other of [visitor, seller, b]) {
    assert.deepEqual(await rpc(other, "?summary=1"), { total: 0, pending: 0 });
    await rpc(other, url, 404);
    await rpc(other, write(thread, 1), 404);
  }
  assert.equal((await rpc(admin, "?summary=1")).pending, 1);
  assert.ok(
    !contains(
      await rpc(admin),
      open.message,
      store.identity(guest).owner,
      open.ref,
    ),
  );
  const read = await rpc(admin, url);
  assert.equal(read.events[0].message, open.message);
  assert.equal(read.sellerUnavailable, true);
  await rpc(admin, invite(thread), 409);
  const reply = write(thread, 1);
  await rpc(admin, reply);
  await rpc(second, reply, 409);
  assert.equal((await rpc(guest, url)).events[1].message, reply.message);
  assert.equal((await rpc(guest, "?summary=1")).pending, 1);
  const closed = await rpc(guest, done(thread, 2));
  assert.equal(closed.state, "closed");
  assert.deepEqual(await rpc(guest, open), closed);
  assert.deepEqual(await rpc(admin, reply), await rpc(admin, url));
  await rpc(guest, write(thread, 3), 409);
  for (const name of [
    "orders",
    "quotes",
    "payments",
    "support_events",
    "merchant_threads",
  ]) {
    assert.equal(count("SELECT count(*) FROM " + name), 0);
  }
  const audit = db
    .prepare("SELECT actor,resource,change FROM audit WHERE resource=?")
    .all(thread);
  assert.equal(audit.length, 3);
  assert.ok(
    !contains(
      audit,
      open.ref,
      open.message,
      reply.message,
      store.identity(guest).owner,
    ),
  );
});

test("An offer question only reaches the named shop on explicit consultation. Neither side gets a forwarded message, a session or an actor identity", async (t) => {
  const { guest, seller, admin, b, visitor, dual, second, store, rpc, count } =
    setup(t);
  const open = { ...opening(), offer };
  const created = await rpc(guest, open);
  const { thread } = created,
    url = "?thread=" + thread;
  assert.equal(created.offer.title, "Test product");
  assert.equal(created.offer.sellerName, "Test A");
  assert.equal(created.offer.variant, "Native component C1");
  assert.ok(!contains(created, "TEST-A", "company", "actor", "owner", "@"));
  assert.equal((await rpc(seller)).total, 0);
  await rpc(seller, url, 404);
  await rpc(seller, write(thread, 1), 404);
  await rpc(guest, invite(thread), 409);
  await rpc(admin, { ...invite(thread), message: open.message }, 422);
  const q = invite(thread);
  const consulted = await rpc(admin, q);
  assert.equal(consulted.events.length, 2);
  assert.equal(consulted.state, "waitingSeller");
  assert.equal((await rpc(admin, "?summary=1")).pending, 0);
  assert.equal((await rpc(seller, "?summary=1")).pending, 1);
  for (const other of [visitor, b, dual]) {
    assert.deepEqual(await rpc(other, "?summary=1"), { total: 0, pending: 0 });
    await rpc(other, url, 404);
    await rpc(other, write(thread, 2), 404);
  }
  const shop = await rpc(seller, url);
  assert.equal(shop.version, 2);
  assert.deepEqual(
    shop.events.map((e) => e.message),
    [q.message],
  );
  assert.ok(
    !contains(
      shop,
      open.message,
      open.ref,
      store.identity(guest).owner,
      "TEST-A",
      "actor",
      "owner",
    ),
  );
  assert.ok(!contains(await rpc(seller), open.message, q.message));
  const answer = write(thread, 2);
  await rpc(admin, { ...answer, action: "consult" }, 409);
  const received = await rpc(seller, answer);
  assert.equal(received.state, "waitingPlatform");
  assert.deepEqual(
    received.events.map((e) => e.message),
    [q.message, answer.message],
  );
  assert.ok(!contains(await rpc(guest, url), q.message, answer.message));
  assert.equal((await rpc(admin)).pending, 1);
  await rpc(admin, write(thread, 3), 422);
  const final = write(
    thread,
    3,
    "reply",
    "Il vaut mieux garder cet article à l'intérieur.",
  );
  const visible = await rpc(admin, final);
  assert.equal(visible.events.length, 4);
  assert.deepEqual(
    (await rpc(guest, url)).events.map((e) => e.message),
    [open.message, final.message],
  );
  assert.ok(!contains(await rpc(seller, url), open.message, final.message));
  await rpc(second, final, 409);
  assert.deepEqual(await rpc(seller, answer), await rpc(seller, url));
  await rpc(
    seller,
    { ...answer, message: "Un autre message du magasin." },
    409,
  );
  const closed = await rpc(guest, done(thread, 4));
  assert.equal(closed.version, 5);
  assert.equal(closed.events.length, 3);
  assert.ok(!contains(await rpc(seller, url), done(thread, 4).message));
  assert.equal(count("SELECT count(*) FROM question_events"), 5);
});

test("The service refuses changed product, country, seller, message, role and contact fields before writing", async (t) => {
  const { guest, admin, seller, rpc, db, count } = setup(t);
  const open = { ...opening(), offer };
  for (const extra of [
    { country: "ES" },
    { language: "zz" },
    { version: 1 },
    { ref: "wrong" },
    { offer: null },
    { offer: { id: offer.id } },
    { offer: { ...offer, email: "a@b.test" } },
    { sellerId: "seller-b" },
    { actor: "admin" },
    { orderId: "demo" },
    { message: "Email is contact＠example.test" },
    { message: "Téléphone ０６ １２ ３４ ５６ ７８" },
    { message: "Contactez-moi par le site maison.fr" },
    { message: "Zoey (at) example (dot) be" },
    { message: "short" },
    { message: "x".repeat(751) },
  ])
    await rpc(guest, { ...open, ...extra }, 422);
  for (const changed of [
    { sellerId: "seller-b" },
    { id: "demo-offer-alternative" },
    { skuId: "another" },
    { packQuantity: 2 },
    { productId: "prd_002" },
  ])
    await rpc(guest, { ...open, offer: { ...offer, ...changed } }, 409);
  db.prepare(
    "UPDATE offers SET info=json_set(info,'$.countries',json_array('FR')) WHERE id=?",
  ).run(offer.id);
  await rpc(guest, open, 409);
  assert.equal(count("SELECT count(*) FROM buyer_questions"), 0);
  const created = await rpc(guest, { ...open, country: "FR" });
  const { thread } = created;
  await rpc(admin, { ...invite(thread), email: "unknown" }, 422);
  await rpc(admin, { ...invite(thread), seller: "seller-b" }, 422);
  for (const action of [
    "accept",
    "escalate",
    "appeal",
    "revise",
    "decline",
    "confirm",
  ])
    await rpc(admin, write(thread, 1, action), 422);
  for (const key of [
    "?summary=1&page=2",
    "?summary=0",
    "?page=2&page=1",
    "?owner=admin",
    "?page=-10",
    "?thread=all",
  ])
    await rpc(guest, key, 422);
  await rpc(admin, invite(thread));
  await rpc(
    seller,
    write(
      thread,
      2,
      "reply",
      "Stuur gerust een bericht naar iemand@example.test",
    ),
    422,
  );
  assert.equal(count("SELECT count(*) FROM question_events"), 2);
});

test("An offer stays bound to its initial company. Suspension or a changed item sends the action back to BORVAT", async (t) => {
  const { guest, seller, admin, b, rpc, db, store } = setup(t);
  const open = { ...opening(), offer };
  const { thread } = await rpc(guest, open),
    url = "?thread=" + thread;
  db.prepare("UPDATE offers SET seller='seller-b' WHERE id=?").run(offer.id);
  await rpc(admin, invite(thread), 409);
  assert.equal((await rpc(admin, url)).sellerUnavailable, true);
  assert.equal((await rpc(guest, url)).offer.sellerName, "Test A");
  await rpc(b, url, 404);
  db.prepare("UPDATE offers SET seller='seller-a' WHERE id=?").run(offer.id);
  await rpc(admin, invite(thread));
  assert.equal((await rpc(admin)).pending, 0);
  store.approve(admin, "seller-a", "suspended");
  assert.equal((await rpc(admin)).pending, 1);
  assert.equal((await rpc(seller)).total, 0);
  await rpc(seller, url, 404);
  await rpc(seller, write(thread, 2), 404);
  await rpc(guest, { ...open, ref: randomUUID() }, 409);
  store.approve(admin, "seller-a", "approved");
  assert.equal((await rpc(seller)).pending, 1);
  db.prepare("UPDATE offers SET state='draft' WHERE id=?").run(offer.id);
  assert.equal((await rpc(admin)).pending, 1);
  assert.equal((await rpc(seller)).pending, 0);
  await rpc(seller, write(thread, 2), 404);
  db.prepare("UPDATE offers SET state='published' WHERE id=?").run(offer.id);
  db.prepare("UPDATE sellers SET company='MOVED' WHERE id='seller-a'").run();
  assert.equal((await rpc(seller)).total, 0);
  await rpc(seller, url, 404);
  const answer = await rpc(admin, write(thread, 2));
  assert.equal(answer.state, "waitingBuyer");
  assert.ok(!contains(await rpc(guest, url), invite(thread).message));
});

test("Queues sort the earliest unanswered question first across pages, including late referrals, without storing messages in summaries", async (t) => {
  const { guest, seller, admin, rpc, tick } = setup(t);
  const first = await rpc(guest, { ...opening(), offer });
  await rpc(admin, invite(first.thread));
  tick(48 * 3600_000 - 1);
  assert.equal((await rpc(seller, "?thread=" + first.thread)).overdue, false);
  assert.equal((await rpc(admin)).pending, 0);
  tick(1);
  assert.equal((await rpc(seller, "?thread=" + first.thread)).overdue, true);
  assert.equal((await rpc(admin)).pending, 1);
  for (let n = 0; n < 11; n++) {
    tick(10);
    await rpc(guest, opening());
  }
  const queue = await rpc(admin);
  assert.equal(queue.total, 12);
  assert.equal(queue.pending, 12);
  assert.equal(queue.pages, 2);
  assert.equal(queue.rows.length, 10);
  assert.equal(queue.rows[0].thread, first.thread);
  assert.equal(queue.rows[0].pending, true);
  assert.equal((await rpc(admin, "?page=40")).rows.length, 2);
  assert.equal((await rpc(seller)).total, 1);
  await rpc(admin, write(first.thread, 2));
  assert.equal((await rpc(seller)).pending, 0);
  assert.equal((await rpc(guest)).rows[0].thread, first.thread);
  assert.equal((await rpc(admin, "?summary=1")).pending, 11);
});

test("The last buyer follow-up reserves a BORVAT reply and a close, even after 40 messages", async (t) => {
  const { guest, admin, rpc } = setup(t);
  const { thread } = await rpc(guest, { ...opening(), offer });
  for (let i = 1; i < 40; i++) {
    const actor = i % 2 ? admin : guest;
    const message =
      i % 2
        ? "Merci pour votre nouvelle question."
        : "Pouvez-vous me donner plus de détails ?";
    if (i === 39) await rpc(admin, invite(thread, i), 409);
    await rpc(actor, write(thread, i, "reply", message));
  }
  await rpc(guest, write(thread, 40), 409);
  assert.equal((await rpc(guest, done(thread, 40))).state, "closed");
});

test("The same nonce in two buyers' sessions is independent. A second process can retry without a duplicate or forwarding", async (t) => {
  const { guest, admin, seller, visitor, rpc, db, store, count, request } =
    setup(t);
  const open = { ...opening(), offer };
  const { thread } = await rpc(guest, open);
  const other = await rpc(visitor, open);
  assert.notEqual(thread, other.thread);
  await rpc(admin, invite(thread));
  const second = new CommerceStore({
    path: db
      .prepare("PRAGMA database_list")
      .all()
      .find((r) => r.name === "main").file,
    now: store.now,
    receivers: store.receivers,
  });
  try {
    const handle = createCommerceHandler({ store: second, origin: ORIGIN });
    const answer = write(thread, 2);
    const post = async (cookie, body) =>
      handle(request(path, { cookie, body }));
    assert.deepEqual(
      await (await post(guest, open)).json(),
      await rpc(guest, "?thread=" + thread),
    );
    assert.deepEqual(
      await (await post(seller, answer)).json(),
      await rpc(seller, answer),
    );
    assert.equal((await post(visitor, done(thread, 3))).status, 404);
    assert.equal(count("SELECT count(*) FROM buyer_questions"), 2);
    assert.equal(count("SELECT count(*) FROM question_events"), 4);
  } finally {
    second.close();
  }
});

test("An interrupted audit leaves no partially created thread or referral", async (t) => {
  const { guest, admin, seller, rpc, store, count } = setup(t);
  const open = { ...opening(), offer };
  const audit = store.audit;
  const faulty = () => {
    throw new Error("Synthetic interrupted audit");
  };
  store.audit = faulty;
  const fail = await rpc(guest, open, 503);
  assert.ok(
    !contains(fail, open.message, open.ref, "Synthetic interrupted audit"),
  );
  store.audit = audit;
  assert.equal(count("SELECT count(*) FROM buyer_questions"), 0);
  assert.equal(count("SELECT count(*) FROM question_events"), 0);
  const { thread } = await rpc(guest, open);
  store.audit = faulty;
  await rpc(admin, invite(thread), 503);
  store.audit = audit;
  assert.equal((await rpc(seller)).total, 0);
  assert.equal(count("SELECT count(*) FROM question_events"), 1);
  assert.equal((await rpc(admin, invite(thread))).state, "waitingSeller");
});
