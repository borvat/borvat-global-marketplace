import assert from "node:assert/strict";
import test from "node:test";
import { start } from "./_lab-support.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
import {
  commandReview,
  checkCommand,
} from "../../packages/commerce-server/command-review.mjs";
import {
  refundCredit,
  testCapture,
} from "../../packages/commerce-server/refunds.mjs";

const seller = "seller-a",
  origin = "http://127.0.0.1:4262";
const decision = ({ id, revision }) => ({ id, revision });
async function example(t, payment = false) {
  const h = start(t);
  const { s, a, admin, buyer, provider } = h;
  const receiver = s.receivers["test-a"];
  const step = (action, data = {}) =>
    s.executePortion(a, id, seller, action, data);
  let id;
  if (payment) {
    const order = await h.place("a2", "interrupted");
    id = order.id;
    await testCapture(s, admin, id, provider);
    for (const name of ["pick", "pack", "ship"]) await step(name);
  } else id = await h.ship();
  const list = (page = 1) => commandReview(s, admin, page, provider);
  const port = async (user, body, options = {}) => {
    const url = options.secure ? "https://example.invalid" : origin;
    const handler = createCommerceHandler({
      store: s,
      origin: url,
      payments: { provider, enableTestCapture: !options.off },
    });
    const r = await handler(
      new Request(
        url + "/api/commerce/admin/command-review" + (options.query ?? ""),
        {
          method: body ? "POST" : "GET",
          headers: {
            origin: url,
            "content-type": "application/json",
            cookie: (options.secure ? "__Host-" : "") + "borvat-test=" + user,
          },
          body: body ? JSON.stringify(body) : undefined,
        },
      ),
    );
    return { status: r.status, ...(await r.json()) };
  };
  const lost = async (action = "invoice") => {
    const execute = receiver.execute;
    receiver.execute = async (event) => {
      const result = await execute(event);
      receiver.execute = execute;
      assert.equal(result.status, "completed");
      throw Error("Reply lost");
    };
    const out = await step(action);
    assert.equal(out.command.state, "unknown");
    assert.equal(list().total, 1);
    return list().entries[0];
  };
  return {
    ...h,
    step,
    id,
    port,
    list,
    lost,
    receiver,
    part: () => s.order(buyer, id).portions[0],
  };
}
test("a local admin can reattach the one issued document without transmitting a second instruction", async (t) => {
  const h = await example(t),
    { s, id, a, b, buyer, admin, port, lost, part, list, receiver } = h;
  assert.equal(list().total, 0);
  const job = await lost();
  assert.equal(job.operation, "invoice");
  assert.equal(job.state, "unknown");
  assert.equal(job.order, id);
  assert.equal(job.canCheck, true);
  assert.equal(job.attempts, 1);
  assert.equal(part().state, "shipped");
  const payload = decision(job);
  for (const user of [a, b, buyer]) {
    assert.equal((await port(user)).status, 403);
    assert.equal((await port(user, payload)).status, 403);
  }
  assert.equal((await port(admin, payload, { secure: true })).status, 404);
  assert.equal(
    (await port(admin, undefined, { query: "?commandPage=0" })).status,
    422,
  );
  const answer = await port(admin);
  assert.equal(answer.status, 200);
  assert.equal(answer.total, 1);
  assert.doesNotMatch(
    JSON.stringify(answer),
    /email|reference|address|customer|checkout|envelope|payload|user|@|cookie|price|password|\.test/i,
  );
  for (const invalid of [
    { ...payload, value: 0 },
    { ...payload, quantity: 55 },
    { id: payload.id },
    { ...payload, revision: "stale" },
    { ...payload, order: id },
    { ...payload, action: "refund" },
  ])
    assert.equal((await port(admin, invalid)).status, 422);
  assert.equal(
    (await port(admin, { ...payload, revision: "0".repeat(64) })).status,
    409,
  );
  let sent = 0;
  receiver.execute = async () => {
    sent++;
    throw Error("unexpected send");
  };
  assert.deepEqual(await port(admin, payload), {
    status: 200,
    outcome: "applied",
    order: id,
    seller,
    operation: "invoice",
  });
  assert.equal(sent, 0);
  assert.equal(part().state, "invoiced");
  assert.ok(part().references.invoice.reference);
  assert.equal(list().total, 0);
  assert.equal((await port(admin, payload)).status, 409);
  const events = s.db
    .prepare("SELECT action,actor FROM audit WHERE resource=? ORDER BY seq")
    .all(job.id);
  assert.deepEqual(
    events.map((x) => [x.action, x.actor]),
    [
      ["command-check", "admin"],
      ["command-result", "admin"],
    ],
  );
});
test("no receipt or receiver outage leaves a new version open, even when lookup reports authoritative absence", async (t) => {
  const { receiver, step, admin, list, part, port } = await example(t);
  const send = receiver.execute;
  let attempts = 0;
  receiver.execute = async () => {
    attempts++;
    throw Error("transport");
  };
  await step("invoice");
  const inspect = async () => {
    const entry = list().entries[0],
      ticket = decision(entry);
    assert.equal((await port(admin, ticket)).outcome, "pending");
    assert.notEqual(list().entries[0].revision, entry.revision);
    assert.equal((await port(admin, ticket)).status, 409);
  };
  await inspect();
  const known = receiver.lookup;
  receiver.lookup = async () => {
    throw Error("unavailable");
  };
  await inspect();
  receiver.lookup = known;
  assert.equal(attempts, 1);
  assert.equal(part().state, "shipped");
  receiver.execute = send;
  const completed = await step("invoice");
  assert.equal(completed.command.dispatches, 2);
  assert.equal(completed.command.state, "completed");
  assert.equal(list().total, 0);
});
test("a completed command still needs its application audit after the original operator stops", async (t) => {
  const { receiver, s, id, admin, a, step, list, port, part } =
    await example(t);
  const send = receiver.execute;
  receiver.execute = async (event) => {
    const result = await send(event);
    s.logout(a);
    return result;
  };
  await assert.rejects(step("invoice"));
  assert.equal(part().state, "shipped");
  const before = list().entries[0];
  assert.equal(before.state, "recorded");
  let remote = 0;
  receiver.execute = receiver.lookup = async () => {
    remote++;
    throw Error("Already recorded");
  };
  assert.equal((await port(admin, decision(before))).outcome, "applied");
  assert.equal(part().state, "invoiced");
  assert.equal(remote, 0);
  for (let i = 0; i < 110; i++)
    s.audit("admin", "test-review", id, { test: i });
  assert.equal(list().total, 0);
});
test("an active lease stays busy until a verified response. Losing admin rights during a lookup blocks application", async (t) => {
  const { receiver, admin, s, list, lost, part, port } = await example(t);
  const current = decision(await lost());
  const lookup = receiver.lookup;
  const enter = Promise.withResolvers(),
    release = Promise.withResolvers();
  receiver.lookup = async (e) => {
    enter.resolve();
    await release.promise;
    return lookup(e);
  };
  const pending = port(admin, current);
  await enter.promise;
  const waiting = list().entries[0];
  assert.equal(waiting.state, "busy");
  assert.equal(waiting.canCheck, false);
  assert.equal((await port(admin, current)).status, 409);
  assert.equal((await port(admin, decision(waiting))).status, 409);
  s.logout(admin);
  release.resolve();
  assert.ok([401, 403].includes((await pending).status));
  assert.equal(part().state, "shipped");
  const other = s.createSession("appeals").token;
  const again = (await port(other)).entries[0];
  assert.equal(again.state, "recorded");
  assert.equal((await port(other, decision(again))).outcome, "applied");
});
test("a suspension or faulty binding suppresses verification and an explicit rejection never resends", async (t) => {
  const { s, list, lost, port, admin, part, receiver } = await example(t);
  const entry = await lost();
  s.approve(admin, seller, "suspended");
  assert.equal(list().entries[0].state, "review");
  assert.equal((await port(admin, decision(entry))).status, 409);
  s.approve(admin, seller, "approved");
  const reject = async (e) => ({
    kind: "found",
    evidence: {
      commandId: e.command_id,
      company: e.company_id,
      status: "rejected",
      references: [],
    },
  });
  // Independent receiver visibly rejects the original operation.
  receiver.lookup = reject;
  assert.equal(
    (await port(admin, decision(list().entries[0]))).outcome,
    "review",
  );
  assert.equal(list().entries[0].state, "rejected");
  assert.equal(list().entries[0].canCheck, false);
  assert.equal(part().state, "shipped");
  assert.equal((await port(admin, decision(list().entries[0]))).status, 409);
});
test("review uses the original provider refund receipt and callback scope. It cannot initiate a payment", async (t) => {
  const { s, id, step, admin, provider, buyer, port, part, list } =
    await example(t, true);
  await step("invoice");
  await step("receipt");
  s.requestReturn(buyer, id, "a2", 1);
  await step("return", { lineId: "pot-pack", quantity: 1 });
  await step("credit");
  const submit = provider.refund.bind(provider);
  let sent = 0;
  provider.refund = async (p) => {
    await submit(p);
    sent++;
    throw Error("lost receipt");
  };
  await assert.rejects(
    refundCredit(s, admin, id, { sellerId: seller }, provider),
    /REFUND_CHECK_REQUIRED/,
  );
  assert.equal(part().refund.state, "checking");
  const entry = list().entries[0],
    ticket = decision(entry);
  assert.equal(entry.operation, "provider-refund");
  assert.equal(entry.amountCents, 2995);
  assert.equal(entry.round, 1);
  assert.equal(
    (await port(admin, undefined, { off: true })).entries[0].state,
    "review",
  );
  assert.equal((await port(admin, ticket, { off: true })).status, 409);
  assert.equal((await port(admin, ticket)).outcome, "applied");
  assert.equal(sent, 1);
  assert.equal(part().refund.state, "confirmed");
  assert.equal(part().state, "credited");
  assert.equal(list().total, 0);
});
test("unexpected external identifiers and modified stored requests never qualify for lookup", async (t) => {
  const { s, lost, list, admin, part } = await example(t);
  const x = await lost();
  s.db
    .prepare("UPDATE channel_commands SET payload_hash=? WHERE id=?")
    .run("1".repeat(64), x.id);
  assert.equal(list().entries[0].state, "review");
  await assert.rejects(
    checkCommand(s, admin, decision(x)),
    /COMMAND_REVIEW_CHANGED/,
  );
  assert.equal(part().state, "shipped");
});
