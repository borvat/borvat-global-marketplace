import { test } from "node:test";
import assert from "node:assert/strict";
import { paymentHarness } from "./_payments-support.mjs";
import { orderWindow } from "../../packages/commerce-server/order-feed.mjs";
import { updateCase } from "../../packages/commerce-server/support.mjs";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";

const offerId = "demo-offer-1";
const question = "La trousse rouge est absente, voici ma question privée.";
const follow = "Quelle couleur avez-vous reçue dans la boîte ?";
const request = "Controleer het aantal onderdelen op de pakbon.";
const privateReply = "Onze interne controle toont een fout in de verpakking.";
const answer = "Nous avons identifié l’élément absent dans votre commande.";
const entry = (version, action, message, language = "fr") => ({
  offerId,
  version,
  action,
  topic: "wrongItem",
  message,
  language,
});
async function setup(t) {
  const h = paymentHarness(t);
  const { id } = await h.reservedOrder("new-buyer-request");
  const s = h.store;
  const send = (token, v, action, msg, lang) =>
    updateCase(s, token, id, entry(v, action, msg, lang));
  const view = (token) => s.order(token, id).cases;
  const count = (token, queue = "reply") =>
    orderWindow(s, token, { queue }).orderPage.total;
  const post = (cookie, body) =>
    h.handler(
      h.request("/api/commerce/orders/" + id + "/support", { cookie, body }),
    );
  return { ...h, id, s, send, view, count, post };
}
test("A private buyer question can be resolved entirely at BORVAT without a seller thread or seller inbox entry", async (t) => {
  const { s, send, view, count, guest, seller, admin } = await setup(t);
  const before = s.db
    .prepare("select count(*) n from channel_commands")
    .get().n;
  const initial = send(guest, 0, "open", question);
  assert.equal(initial.state, "waitingPlatform");
  assert.equal(initial.version, 1);
  assert.equal(count(admin), 1);
  assert.equal(count(seller), 0);
  assert.equal(count(seller, "support"), 0);
  assert.deepEqual(view(seller), []);
  assert.throws(
    () => send(seller, 1, "reply", privateReply),
    /CASE_ACTION_UNAVAILABLE|NOT_FOUND/,
  );
  assert.throws(
    () => send(guest, 1, "consult", request),
    /CASE_ACTION_UNAVAILABLE/,
  );
  send(admin, 1, "reply", follow);
  assert.equal(count(guest), 1);
  assert.equal(count(admin), 0);
  send(guest, 2, "reply", "Il manque la pièce rouge du grand modèle.");
  assert.equal(count(admin), 1);
  send(admin, 3, "reply", answer);
  send(guest, 4, "close", "Merci, vous avez résolu ma demande.");
  assert.equal(view(guest)[0].state, "closed");
  assert.equal(view(admin)[0].events.length, 5);
  assert.equal(count(seller, "support"), 0);
  assert.deepEqual(view(seller), []);
  assert.equal(
    s.db.prepare("select count(*) n from channel_commands").get().n,
    before,
  );
});

test("An escalated two-seller order has separate buyer and merchant texts, visible only to the correct recipient and platform", async (t) => {
  const { guest, seller, admin, s, id, send, view, count, post } =
    await setup(t);
  s.db.exec(
    "INSERT INTO users SELECT 'b','b@example.test',salt,password,role,'seller-b',1 FROM users WHERE id='a'",
  );
  const b = s.createSession("b").token;
  const opened = await post(guest, {
    ...entry(0, "open", question),
    seller: "seller-b",
    role: "seller",
    recipient: "everyone",
  });
  assert.equal(opened.status, 200);
  assert.equal(JSON.stringify(await opened.json()).includes("everyone"), false);
  assert.deepEqual(view(b), []);
  assert.deepEqual(view(seller), []);
  const result = await post(admin, entry(1, "consult", request, "nl"));
  assert.equal(result.status, 200);
  assert.equal(count(seller), 1);
  assert.equal(count(admin), 0);
  assert.equal(count(b), 0);
  assert.deepEqual(view(b), []);
  const brief = view(seller)[0];
  assert.equal(brief.version, 2);
  assert.deepEqual(
    brief.events.map((r) => r.message),
    [request],
  );
  assert.equal(brief.events[0].language, "nl");
  assert.equal(brief.state, "waitingSeller");
  assert.equal(JSON.stringify(view(guest)).includes(request), false);
  assert.ok(!JSON.stringify(s.list(seller)).includes(question));
  const sent = await post(seller, entry(2, "reply", privateReply, "nl"));
  assert.equal(sent.status, 200);
  const reader = await sent.json();
  assert.equal(reader.state, "waitingPlatform");
  assert.ok(!JSON.stringify(reader).includes(question));
  assert.deepEqual(
    await (await post(seller, entry(2, "reply", privateReply, "nl"))).json(),
    reader,
  );
  assert.equal((await post(b, entry(2, "reply", privateReply))).status, 404);
  assert.equal(count(seller), 0);
  assert.equal(count(guest), 0);
  assert.equal(count(admin), 1);
  assert.equal(JSON.stringify(view(guest)).includes(privateReply), false);
  assert.equal((await post(admin, entry(2, "reply", answer))).status, 409);
  send(admin, 3, "reply", answer);
  assert.equal(count(guest), 1);
  assert.deepEqual(
    view(guest)[0].events.map((e) => e.message),
    [question, answer],
  );
  assert.equal(view(guest)[0].version, 4);
  assert.deepEqual(
    view(seller)[0].events.map((e) => e.message),
    [request, privateReply],
  );
  send(guest, 4, "close", "Parfait, merci pour votre réponse.");
  assert.equal(view(seller)[0].state, "closed");
  assert.equal(view(admin)[0].events.length, 5);
  assert.deepEqual(view(b), []);
  for (const text of [question, request, privateReply, answer])
    assert.ok(!JSON.stringify(s.admin(admin).audit).includes(text));
  const copy = new CommerceStore({
    path: s.db.location(),
    receivers: s.receivers,
    now: s.now,
  });
  try {
    assert.deepEqual(copy.order(seller, id).cases, view(seller));
    assert.deepEqual(copy.order(guest, id).cases, view(guest));
  } finally {
    copy.db.close();
  }
});

test("An unapproved shop cannot be asked to respond. An unanswered referral returns to the BORVAT queue for follow-up", async (t) => {
  const { s, send, count, seller, guest, admin, tick } = await setup(t);
  send(guest, 0, "open", question);
  s.approve(admin, "seller-a", "suspended");
  assert.throws(
    () => send(admin, 1, "consult", request),
    /SELLER_SUSPENDED|CASE_ACTION_UNAVAILABLE/,
  );
  assert.equal(count(admin), 1);
  s.approve(admin, "seller-a", "approved");
  send(admin, 1, "consult", request, "nl");
  assert.equal(count(admin), 0);
  assert.equal(count(seller), 1);
  s.approve(admin, "seller-a", "suspended");
  assert.equal(count(admin), 1);
  assert.equal(count(seller), 0);
  s.approve(admin, "seller-a", "approved");
  tick(48 * 3600000);
  assert.equal(count(admin), 1);
  assert.equal(count(seller), 1);
  send(admin, 2, "reply", answer);
  assert.equal(count(admin), 0);
  assert.equal(count(seller), 0);
  assert.equal(count(guest), 1);
  assert.throws(() => send(seller, 2, "reply", privateReply), /STALE_CASE/);
});
test("Older unanswered records are routed to support. No referral, message or reviewer privilege is inferred from old state", async (t) => {
  const { s, send, view, count, seller, guest, admin } = await setup(t);
  send(guest, 0, "open", question);
  s.db
    .prepare("UPDATE support_events SET state='waitingSeller' WHERE version=1")
    .run();
  assert.equal(count(admin), 1);
  assert.equal(count(seller), 0);
  assert.equal(count(seller, "support"), 0);
  assert.deepEqual(view(seller), []);
  assert.equal(view(guest)[0].state, "waitingPlatform");
  assert.equal(view(admin)[0].state, "waitingPlatform");
  assert.throws(
    () => send(seller, 1, "reply", privateReply),
    /CASE_ACTION_UNAVAILABLE/,
  );
  s.db.exec(
    "INSERT INTO users SELECT 'dual','dual@example.test',salt,password,role,'seller-a',1 FROM users WHERE id='admin'",
  );
  const dual = s.createSession("dual").token;
  assert.equal(count(dual), 0);
  assert.equal(count(dual, "support"), 0);
  assert.deepEqual(view(dual), []);
  assert.throws(
    () => send(dual, 1, "consult", request),
    /INDEPENDENT_REVIEW_REQUIRED/,
  );
  send(admin, 1, "escalate", "Controleer deze interne toelichting.", "nl");
  assert.equal(view(guest)[0].state, "review");
  assert.deepEqual(
    view(guest)[0].events.map((e) => e.message),
    [question],
  );
  assert.deepEqual(view(seller), []);
  assert.equal(view(admin)[0].events.length, 2);
});
test("A legacy direct seller answer never leaves the buyer waiting on an invisible response", async (t) => {
  const { s, send, view, count, seller, admin, guest, tick } = await setup(t);
  send(guest, 0, "open", question);
  send(admin, 1, "reply", answer);
  s.db
    .prepare(
      "UPDATE support_events SET role='seller', actor='a',message=? WHERE version=2",
    )
    .run(privateReply);
  assert.equal(count(guest), 0);
  assert.equal(count(seller), 0);
  assert.equal(count(admin), 1);
  assert.equal(view(guest)[0].state, "waitingPlatform");
  assert.ok(!JSON.stringify(view(guest)).includes(privateReply));
  assert.deepEqual(view(seller), []);
  const due = orderWindow(s, admin, { queue: "reply" }).orderPage.replies
    .firstDue;
  assert.equal(due, view(admin)[0].dueAt);
  tick(48 * 3600000);
  assert.equal(
    orderWindow(s, admin, { queue: "reply" }).orderPage.replies.overdue,
    1,
  );
  send(admin, 2, "reply", follow);
  assert.equal(count(guest), 1);
  assert.equal(count(admin), 0);
  assert.deepEqual(
    view(guest)[0].events.map((e) => e.message),
    [question, follow],
  );
});

import { randomUUID } from "node:crypto";
import { postQuestion } from "../../packages/commerce-server/questions.mjs";

test("The buyer badge counts only unresolved BORVAT replies. A competing guest, merchant, old response or hidden consultation cannot populate it", async (t) => {
  const { guest, seller, admin, s, id, send, count, handler, request } =
    await setup(t);
  const visitor = s.createSession().token;
  async function check(
    cookie,
    orders = 0,
    questions = 0,
    status = 200,
    query = "",
  ) {
    const response = await handler(
      request("/api/commerce/answers" + query, { method: "GET", cookie }),
    );
    assert.equal(response.status, status);
    assert.ok(response.headers.get("cache-control").includes("no-store"));
    if (status === 200)
      assert.deepEqual(await response.json(), { orders, questions });
  }
  await check(guest);
  await check(null, 0, 0, 401);
  for (const staff of [seller, admin]) await check(staff, 0, 0, 403);
  await check(guest, 0, 0, 422, "?owner=x");
  send(guest, 0, "open", question);
  send(admin, 1, "consult", "Kunt u de inhoud van de doos controleren?", "nl");
  await check(guest);
  send(seller, 2, "reply", privateReply, "nl");
  await check(guest);
  send(admin, 3, "reply", answer);
  await check(guest, 1);
  const sendOther = (token, v, action, message) =>
    updateCase(s, token, id, {
      ...entry(v, action, message),
      offerId: "demo-offer-alternative",
    });
  sendOther(guest, 0, "open", question);
  sendOther(admin, 1, "reply", answer);
  assert.equal(count(guest), 1);
  await check(guest, 1);
  const { thread } = postQuestion(s, guest, {
    action: "open",
    version: 0,
    ref: randomUUID(),
    country: "BE",
    language: "nl",
    message: "Waar vind ik het land voor bezorging?",
  });
  await check(guest, 1);
  postQuestion(s, admin, {
    action: "reply",
    version: 1,
    thread,
    language: "nl",
    message: "Kies het land bovenaan de pagina.",
  });
  await check(guest, 1, 1);
  await check(visitor);
  await check(seller, 0, 0, 403);
  send(guest, 4, "reply", "Merci pour le détail de la livraison.");
  await check(guest, 1, 1);
  sendOther(guest, 2, "close", "Merci, tout est clair.");
  await check(guest, 0, 1);
  postQuestion(s, guest, {
    action: "close",
    version: 2,
    thread,
    language: "nl",
    message: "Bedankt voor de tip.",
  });
  await check(guest);
  assert.equal(count(guest), 0);
});
