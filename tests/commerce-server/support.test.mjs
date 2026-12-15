import { test } from "node:test";
import assert from "node:assert/strict";
import { paymentHarness } from "./_payments-support.mjs";
import { orderWindow } from "../../packages/commerce-server/order-feed.mjs";
import { updateCase } from "../../packages/commerce-server/support.mjs";
import { actionOptions, caseMessage } from "../../packages/markets/support.mjs";
const offerId = "demo-offer-1";
const open = {
  offerId,
  version: 0,
  action: "open",
  topic: "delivery",
  language: "nl",
  message: "Mijn pakket is nog niet bezorgd.",
};
const withAction = (version, action, message) => ({
  ...open,
  version,
  action,
  message,
});
const referral = withAction(
  1,
  "consult",
  "Wilt u de laatste bezorgscan controleren?",
);
const response = withAction(
  2,
  "reply",
  "Ik controleer de levering bij onze vervoerder.",
);
const escalation = withAction(
  3,
  "escalate",
  "Het pakket is nog steeds niet aangekomen.",
);
const decision = withAction(
  4,
  "decline",
  "Wij vragen om de bevestiging van bezorging.",
);
const appeal = withAction(
  5,
  "appeal",
  "Ik heb in het gebouw rondgevraagd zonder resultaat.",
);
const revise = withAction(
  6,
  "revise",
  "De afleverbewijzen horen bij een andere bestelling.",
);
function otherAdmin(store) {
  store.db.exec(
    `INSERT INTO users SELECT 'second','second@example.test',salt,password,role,NULL,1 FROM users WHERE id='admin'`,
  );
  return store.createSession("second").token;
}
test("a private delivery dispute uses the purchased line, independent second review and no stock or money commands", async (t) => {
  const h = paymentHarness(t),
    s = h.store;
  const o = await h.reservedOrder(),
    id = o.id;
  const events = (token, input) => updateCase(s, token, id, input);
  const lead = otherAdmin(s);
  const before = h.count("SELECT count(*) FROM channel_commands");
  const created = events(h.guest, {
    ...open,
    sellerId: "seller-b",
    role: "admin",
    at: "2000-01-01",
    state: "closed",
  });
  assert.equal(created.events[0].role, "buyer");
  assert.equal(created.sellerId, "seller-a");
  assert.equal(created.state, "waitingPlatform");
  assert.equal(Date.parse(created.dueAt) - s.now(), 2 * 86400000);
  assert.deepEqual(events(h.guest, open), created);
  assert.throws(
    () =>
      events(h.guest, {
        ...open,
        message: "Een ander bericht over het pakket.",
      }),
    /STALE_CASE/,
  );
  assert.throws(
    () => events(h.seller, { ...response, version: 1 }),
    /CASE_ACTION_UNAVAILABLE/,
  );
  assert.throws(
    () => events(h.admin, { ...referral, message: open.message }),
    /WRITE_NEW_MESSAGE/,
  );
  assert.equal(events(h.admin, referral).state, "waitingSeller");
  assert.throws(() => events(lead, referral), /STALE_CASE/);
  assert.equal(events(h.seller, response).state, "waitingPlatform");
  assert.throws(
    () => events(h.admin, { ...response, version: 3 }),
    /WRITE_NEW_MESSAGE/,
  );
  assert.equal(events(h.guest, escalation).state, "review");
  assert.throws(() => events(h.seller, decision), /CASE_ACTION_UNAVAILABLE/);
  const outcome = events(h.admin, decision);
  assert.equal(outcome.state, "decided");
  assert.equal(Date.parse(outcome.dueAt) - s.now(), 14 * 86400000);
  assert.equal(events(h.guest, appeal).state, "appealed");
  assert.throws(() => events(h.admin, revise), /INDEPENDENT_REVIEW_REQUIRED/);
  const pending = (operator) => orderWindow(s, operator, { queue: "reply" });
  assert.equal(pending(h.admin).orderPage.total, 0);
  assert.equal(pending(lead).orderPage.replies.conversations, 1);
  assert.equal(s.order(h.admin, id).cases[0].needsAnotherReviewer, true);
  assert.equal(s.order(lead, id).cases[0].needsAnotherReviewer, undefined);
  assert.equal(s.order(h.guest, id).cases[0].needsAnotherReviewer, undefined);
  assert.equal(s.order(h.seller, id).cases[0].needsAnotherReviewer, undefined);
  const repeated = await h.handler(
    h.request("/api/commerce/orders/" + id + "/support", {
      cookie: h.admin,
      body: revise,
    }),
  );
  assert.equal(repeated.status, 403);
  assert.equal((await repeated.json()).error, "INDEPENDENT_REVIEW_REQUIRED");
  assert.equal(pending(lead).orders[0].cases[0].events.length, 6);
  assert.equal(events(lead, revise).state, "closed");
  assert.equal(events(lead, revise).events.length, 7);
  assert.equal(s.order(h.seller, id).cases[0].outcome, "revise");
  assert.deepEqual(
    s.order(h.seller, id).cases[0].events.map((e) => e.message),
    [referral.message, response.message],
  );
  assert.equal(pending(lead).orderPage.total, 0);
  assert.throws(
    () => events(h.guest, { ...appeal, version: 7 }),
    /CASE_ACTION_UNAVAILABLE/,
  );
  const result = s.order(h.guest, id);
  assert.equal(result.cases.length, 1);
  assert.equal(result.cases[0].events.at(-1).message, revise.message);
  assert.deepEqual(result.portions, o.portions);
  assert.deepEqual(result.payment, o.payment);
  assert.equal(result.totalCents, o.totalCents);
  assert.equal(h.count("SELECT count(*) FROM channel_commands"), before);
  assert.equal(
    h.count("SELECT count(*) FROM audit WHERE action='support-event'"),
    7,
  );
  assert.ok(!JSON.stringify(s.admin(h.admin).audit).includes(open.message));
  assert.ok(!JSON.stringify(result.cases).includes("second"));
});
test("support via HTTP remains inside the order and seller, including two stores of the same product", async (t) => {
  const h = paymentHarness(t),
    s = h.store;
  const { id } = await h.reservedOrder(),
    path = "/api/commerce/orders/" + id + "/support";
  const send = (cookie, body) => h.handler(h.request(path, { cookie, body }));
  assert.equal((await send(h.seller, open)).status, 409);
  assert.equal((await send(s.createSession().token, open)).status, 404);
  assert.equal(
    (await send(h.guest, { ...open, offerId: "not-in-order" })).status,
    404,
  );
  assert.equal(
    (
      await send(h.guest, {
        ...open,
        message: "Doe een mail naar x@test.invalid.",
      })
    ).status,
    422,
  );
  const other = {
    ...open,
    offerId: "demo-offer-alternative",
    message: "Een privévraag voor onze tweede winkel.",
  };
  assert.equal((await send(h.guest, other)).status, 200);
  assert.equal(
    (await send(h.seller, { ...response, offerId: other.offerId })).status,
    404,
  );
  assert.equal((await send(h.guest, open)).status, 200);
  assert.deepEqual(s.list(h.seller)[0].cases, []);
  assert.equal((await send(h.admin, referral)).status, 200);
  assert.equal((await send(h.seller, response)).status, 200);
  assert.equal(s.list(h.seller)[0].cases.length, 1);
  assert.ok(!JSON.stringify(s.list(h.seller)).includes(other.message));
  assert.equal(s.order(h.admin, id).cases.length, 2);
  assert.equal(
    (
      await send(
        h.guest,
        withAction(3, "close", "De buren hebben mijn pakket ontvangen."),
      )
    ).status,
    200,
  );
  assert.equal(
    s.order(h.guest, id).cases.find((c) => c.offerId === offerId).state,
    "closed",
  );
});
test("the test appeal period is checked on the server and a suspended seller cannot answer", async (t) => {
  const h = paymentHarness(t),
    s = h.store;
  const { id } = await h.reservedOrder();
  const send = (token, body) => updateCase(s, token, id, body);
  send(h.guest, open);
  send(h.admin, referral);
  s.approve(h.admin, "seller-a", "suspended");
  assert.throws(() => send(h.seller, response), /FORBIDDEN/);
  assert.equal(s.order(h.seller, id).cases[0].sellerReadOnly, true);
  assert.equal(s.order(h.guest, id).cases[0].sellerReadOnly, undefined);
  assert.equal(orderWindow(s, h.seller, { queue: "reply" }).orderPage.total, 0);
  s.approve(h.admin, "seller-a", "approved");
  assert.equal(orderWindow(s, h.seller, { queue: "reply" }).orderPage.total, 1);
  assert.equal(s.order(h.seller, id).cases[0].sellerReadOnly, undefined);
  s.approve(h.admin, "seller-a", "suspended");
  send(h.guest, { ...escalation, version: 2 });
  const resolved = send(h.admin, { ...decision, version: 3, action: "accept" });
  h.tick(14 * 86400000);
  assert.deepEqual(actionOptions(resolved, "buyer", s.now()), []);
  assert.throws(
    () => send(h.guest, { ...appeal, version: 4 }),
    /CASE_ACTION_UNAVAILABLE/,
  );
  assert.equal(s.order(h.guest, id).cases[0].events.length, 3);
  for (const sample of [
    "test",
    "A".repeat(751),
    "https://test.invalid",
    "Contact ٠٠٠ ٠٠٠ ٠٠٠",
    "Voorbeeld 0612345678",
    "test@test.invalid",
  ])
    assert.equal(caseMessage(sample), null);
});
