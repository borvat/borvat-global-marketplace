import { test } from "node:test";
import assert from "node:assert/strict";
import { cart, checkout, paymentHarness } from "./_payments-support.mjs";
import { orderWindow } from "../../packages/commerce-server/order-feed.mjs";
import { updateCase } from "../../packages/commerce-server/support.mjs";
const offerId = "demo-offer-1";
const question = {
  offerId,
  topic: "delivery",
  language: "nl",
  action: "open",
  version: 0,
  message: "Waar is mijn pakket gebleven?",
};
const consult = {
  ...question,
  version: 1,
  action: "consult",
  message: "Controleer de laatste scan bij de vervoerder.",
};
const answer = {
  ...question,
  version: 3,
  action: "reply",
  message: "Wij zoeken de datum van levering voor u op.",
};
test("an older dispute can be reached beyond the 100-order legacy window with stable tie ordering", async (t) => {
  const h = paymentHarness(t),
    s = h.store;
  const { id } = await h.reservedOrder("earliest");
  h.tick(1);
  const items = [id];
  for (let i = 0; i < 101; i++) {
    const q = await s.quote(h.guest, cart);
    items.push(
      s.place(h.guest, {
        quoteId: q.id,
        checkout,
        idempotencyKey: "page-order-" + i,
      }).id,
    );
  }
  updateCase(s, h.guest, id, question);
  const get = async (token, params, admin = false) => {
    const path = admin ? "/api/commerce/admin" : "/api/commerce/orders";
    const r = await h.handler(
      h.request(path + "?" + new URLSearchParams(params), {
        cookie: token,
        method: "GET",
      }),
    );
    assert.equal(r.status, 200);
    return r.json();
  };
  const seen = [];
  for (let n = 1; n <= 11; n++) {
    const result = await get(h.guest, { orderPage: n });
    assert.deepEqual(result.orderPage, {
      page: n,
      pages: 11,
      total: 102,
      number: "",
      queue: "all",
    });
    assert.ok(result.orders.length <= 10);
    seen.push(...result.orders.map((o) => o.id));
  }
  assert.deepEqual(seen, [...items.slice(1).sort().reverse(), id]);
  assert.equal((await get(h.seller, { orderPage: 100 })).orderPage.page, 11);
  assert.equal(
    (await get(h.seller, { orderQueue: "reply" })).orderPage.total,
    0,
  );
  assert.equal(
    (await get(h.admin, { orderQueue: "reply" }, true)).orders[0].id,
    id,
  );
  updateCase(s, h.admin, id, consult);
  assert.equal((await get(h.seller, { orderQueue: "reply" })).orders[0].id, id);
  assert.equal(
    (await get(h.admin, { orderQueue: "reply" }, true)).orderPage.total,
    0,
  );
  assert.equal(
    (await get(h.admin, { orderQueue: "support" }, true)).orders[0].id,
    id,
  );
  assert.equal(
    (await get(h.guest, { orderNumber: id.toLowerCase() })).orderPage.total,
    1,
  );
  assert.equal(
    (await get(s.createSession().token, { orderNumber: id })).orderPage.total,
    0,
  );
  for (const q of [
    "orderPage=0",
    "orderPage=abc",
    "orderQueue=stale",
    "orderNumber=%2F",
  ]) {
    const r = await h.handler(
      h.request("/api/commerce/orders?" + q, {
        method: "GET",
        cookie: h.guest,
      }),
    );
    assert.equal(r.status, 422);
  }
});
test("case and return filters count only a participating seller and follow the latest action", async (t) => {
  const h = paymentHarness(t),
    s = h.store;
  const order = await h.reservedOrder(),
    id = order.id;
  const count = (token, queue) =>
    orderWindow(s, token, { queue }).orderPage.total;
  const send = (token, input) =>
    updateCase(s, token, id, { ...question, ...input });
  send(h.guest, { offerId: "demo-offer-alternative" });
  assert.equal(count(h.seller, "support"), 0);
  assert.equal(count(h.admin, "support"), 1);
  assert.equal(count(h.admin, "reply"), 1);
  send(h.admin, { ...answer, offerId: "demo-offer-alternative", version: 1 });
  send(h.guest, {
    action: "close",
    offerId: "demo-offer-alternative",
    version: 2,
  });
  send(h.guest, {});
  assert.equal(count(h.seller, "reply"), 0);
  send(h.admin, consult);
  assert.equal(count(h.seller, "reply"), 1);
  send(h.seller, {
    action: "reply",
    version: 2,
    message: "Wij vragen de vervoerder om uitleg.",
  });
  assert.equal(count(h.admin, "reply"), 1);
  assert.equal(count(h.guest, "reply"), 0);
  send(h.admin, answer);
  assert.equal(count(h.guest, "reply"), 1);
  assert.equal(count(h.seller, "reply"), 0);
  send(h.guest, {
    action: "escalate",
    version: 4,
    message: "Er is nog geen bericht ontvangen.",
  });
  assert.equal(count(h.admin, "reply"), 1);
  assert.equal(count(h.guest, "reply"), 0);
  s.simulatePayment(h.admin, id, {
    status: "succeeded",
    eventId: "test-search",
    reference: "SIM-SEARCH",
  });
  s.requestReturn(h.guest, id, "demo-offer-alternative", 1);
  assert.equal(count(h.seller, "returns"), 0);
  assert.equal(count(h.guest, "returns"), 1);
  assert.equal(count(h.admin, "returns"), 1);
});

test("test operators use a separate buyer session for shopping", async (t) => {
  const h = paymentHarness(t);
  const quote = await h.store.quote(h.guest, cart);
  for (const token of [h.seller, h.admin]) {
    await assert.rejects(h.store.quote(token, cart), /FORBIDDEN/);
    assert.throws(
      () =>
        h.store.place(token, {
          quoteId: quote.id,
          checkout,
          idempotencyKey: "operator",
        }),
      /FORBIDDEN/,
    );
  }
  assert.equal(h.store.list(h.admin).length, 0);
});

test("the reply clock ranks eligible threads before paging and separates late, six-hour and later targets", async (t) => {
  const h = paymentHarness(t),
    s = h.store;
  const hour = 3600000;
  const ids = [];
  for (let i = 0; i < 13; i++) {
    const q = await s.quote(h.guest, cart);
    ids.push(
      s.place(h.guest, {
        quoteId: q.id,
        checkout,
        idempotencyKey: "deadline-order-" + i,
      }).id,
    );
    h.tick(1);
  }
  const inbox = (input = {}) =>
    orderWindow(s, h.seller, { queue: "reply", ...input });
  const originals = [...ids.slice(1, 6), ids[0], ...ids.slice(6)];
  const start = s.now();
  for (const id of originals) {
    updateCase(s, h.guest, id, question);
    updateCase(s, h.admin, id, consult);
    h.tick(1);
  }
  const page = inbox();
  assert.equal(page.orderPage.pages, 2);
  assert.deepEqual(
    page.orders.map((o) => o.id),
    originals.slice(0, 10),
  );
  assert.deepEqual(
    inbox({ page: 2 }).orders.map((o) => o.id),
    originals.slice(10),
  );
  const first = originals[0];
  const firstDue = new Date(start + 48 * hour).toISOString();
  assert.deepEqual(page.orderPage.replies, {
    asOf: new Date(s.now()).toISOString(),
    conversations: 13,
    orders: 13,
    overdue: 0,
    soon: 0,
    firstDue,
  });
  assert.deepEqual(
    orderWindow(s, h.seller, { queue: "all" }).orderPage.replies,
    page.orderPage.replies,
  );
  assert.equal(
    orderWindow(s, h.guest, { queue: "all" }).orderPage.replies,
    undefined,
  );
  assert.equal(
    orderWindow(s, h.admin, { queue: "all" }).orderPage.replies,
    undefined,
  );
  h.tick(42 * hour - (s.now() - start));
  assert.equal(inbox().orderPage.replies.soon, 1);
  h.tick(6 * hour);
  const due = inbox().orderPage.replies;
  assert.equal(due.overdue, 1);
  assert.equal(due.soon, 12);
  assert.equal(
    orderWindow(s, h.admin, { queue: "reply" }).orderPage.replies.overdue,
    1,
  );
  assert.equal(
    inbox({ number: first.toLowerCase() }).orderPage.replies.orders,
    1,
  );
  assert.equal(inbox({ number: "unrelated" }).orderPage.replies.orders, 0);
  updateCase(s, h.seller, first, {
    ...question,
    version: 2,
    action: "reply",
    message: "Ik zoek de verzending voor je op.",
  });
  assert.equal(inbox().orderPage.replies.overdue, 0);
  assert.equal(inbox().orderPage.total, 12);
  assert.equal(orderWindow(s, h.admin, { queue: "reply" }).orders[0].id, first);
  updateCase(s, h.admin, first, answer);
  assert.equal(orderWindow(s, h.guest, { queue: "reply" }).orders[0].id, first);
  updateCase(s, h.guest, first, {
    ...question,
    version: 4,
    action: "reply",
    message: "Kunt u ook de bezorgdatum nakijken?",
  });
  updateCase(s, h.admin, first, { ...consult, version: 5 });
  assert.equal(inbox({ page: 2 }).orders.at(-1).id, first);
  assert.equal(inbox().orderPage.replies.soon, 12);
  assert.equal(inbox().orderPage.replies.conversations, 13);
});

test("the deadline board counts conversations separately on one order, ignores another seller and does not duplicate ties", async (t) => {
  const h = paymentHarness(t),
    s = h.store;
  const { id } = await h.reservedOrder("two-cases-on-one-sale");
  const other = "demo-offer-alternative";
  for (const offerId of [question.offerId, other]) {
    updateCase(s, h.guest, id, { ...question, offerId });
  }
  const scope = (token) => orderWindow(s, token, { queue: "reply" }).orderPage;
  assert.equal(scope(h.admin).replies.conversations, 2);
  assert.equal(scope(h.seller).replies.conversations, 0);
  updateCase(s, h.admin, id, consult);
  assert.equal(scope(h.seller).replies.conversations, 1);
  updateCase(s, h.guest, id, {
    ...question,
    offerId: other,
    action: "escalate",
    version: 1,
  });
  assert.equal(scope(h.seller).replies.conversations, 1);
  assert.equal(scope(h.admin).replies.conversations, 1);
  updateCase(s, h.guest, id, { ...question, action: "escalate", version: 2 });
  const page = scope(h.admin);
  assert.equal(page.replies.conversations, 2);
  assert.equal(page.total, 1);
  assert.equal(page.replies.orders, 1);
  assert.equal(scope(h.seller).total, 0);
  h.tick(48 * 3600000);
  assert.equal(scope(h.admin).replies.overdue, 2);
  assert.equal(scope(h.admin).replies.soon, 0);
  assert.equal(scope(h.admin).total, 1);
  updateCase(s, h.admin, id, {
    ...question,
    offerId: other,
    action: "decline",
    version: 2,
  });
  assert.equal(scope(h.admin).replies.overdue, 1);
  assert.equal(scope(h.admin).total, 1);
  assert.deepEqual(Object.keys(page.replies).sort(), [
    "asOf",
    "conversations",
    "firstDue",
    "orders",
    "overdue",
    "soon",
  ]);
});
