import test from "node:test";
import assert from "node:assert/strict";
import { start } from "./_lab-support.mjs";
import { ORIGIN } from "./_payments-support.mjs";
import { installInvoiceRoutes } from "../../packages/commerce-server/test-invoicing.mjs";
import { testCapture } from "../../packages/commerce-server/refunds.mjs";
import { createCommerceHandler } from "../../packages/commerce-server/http.mjs";
function fixture(t) {
  const f = start(t, 1001, 8);
  const { s, a, admin, buyer, provider } = f;
  const book = installInvoiceRoutes(s);
  s.testInvoicing = book;
  const input = {
    seller: "seller-a",
    route: "delegated",
    version: 0,
    acknowledged: true,
  };
  const act = (id, op, payload = {}) =>
    s.executePortion(a, id, "seller-a", op, payload, op);
  const create = async (key) => {
    const { id } = await f.place("a1", key);
    await testCapture(s, admin, id, provider);
    for (const op of ["pick", "pack", "ship"]) await act(id, op);
    return id;
  };
  const get = (id, token = buyer) =>
    s.order(token, id).portions[0].testDocuments;
  return { ...f, book, input, create, act, get };
}
test("Each accepted seller portion has a single document source. Changing the option cannot re-issue a prior order or its credit", async (t) => {
  const { s, book, input, a, admin, buyer, create, act, get } = fixture(t);
  const first = await create("external-order");
  assert.equal(get(first).route, "seller");
  book.configure(a, input);
  const second = await create("delegated-order");
  assert.equal(get(second).route, "delegated");
  book.configure(a, { ...input, route: "seller", version: 1 });
  assert.equal(book.settings(a).route, "seller");
  for (const [id, prefix] of [
    [first, "TEST-SELLER-ERP"],
    [second, "TEST-ACCOUNTING"],
  ]) {
    assert.ok(!get(id).invoice);
    await act(id, "invoice");
    const before = get(id);
    assert.ok(before.invoice.id.startsWith(prefix));
    assert.equal(before.invoice.totalCents, 3490);
    assert.deepEqual(get(id, a), before);
    assert.deepEqual(get(id, admin), before);
    await act(id, "invoice");
    assert.deepEqual(get(id), before);
    await act(id, "receipt");
    s.requestReturn(buyer, id, "a1", 1);
    s.seeReturn(a, id, "seller-a");
    await act(id, "return", { lineId: "pot-single", quantity: 1 });
    await act(id, "credit");
    const after = get(id);
    assert.equal(after.invoice.id, before.invoice.id);
    assert.equal(after.credits.length, 1);
    assert.ok(after.credits[0].id.startsWith(prefix));
    assert.equal(after.credits[0].totalCents, 3490);
  }
  assert.equal(
    s.db.prepare("SELECT count(*) n FROM test_invoice_bindings").get().n,
    2,
  );
});
test("Explicit choice, approved shop and revision required. No cross-shop or buyer controls", async (t) => {
  const { book, input, a, b, admin, buyer, s, act, create } = fixture(t);
  assert.throws(() => book.configure(admin, input), /FORBIDDEN/);
  assert.throws(() => book.configure(buyer, input), /FORBIDDEN/);
  assert.throws(() => book.configure(b, input), /FORBIDDEN/);
  assert.throws(
    () => book.configure(a, { ...input, acknowledged: false }),
    /INVALID_INVOICE_CHOICE/,
  );
  assert.throws(
    () => book.configure(a, { ...input, extra: 0 }),
    /INVALID_INVOICE_CHOICE/,
  );
  book.configure(a, input);
  assert.throws(() => book.configure(a, input), /INVOICE_CHOICE_CHANGED/);
  assert.equal(book.settings(b).version, 0);
  const id = await create("merchant-order");
  await assert.rejects(
    act(id, "invoice", { invoiceSource: { route: "seller" } }),
    /INVALID_ACTION_PAYLOAD/,
  );
  assert.throws(() => s.order(b, id), /NOT_FOUND/);
  s.approve(admin, "seller-a", "suspended");
  assert.throws(() => book.settings(a), /FORBIDDEN/);
});
test("An inconsistent reply cannot attach the wrong issuer to an order", async (t) => {
  const { book, input, a, s, create, act } = fixture(t);
  book.configure(a, input);
  const id = await create("linked-order");
  const w = s.receivers["test-a"],
    run = w.execute;
  w.execute = async (e) => {
    const reply = await run(e);
    reply.native.testIssuer.company = "another";
    return reply;
  };
  await assert.rejects(act(id, "invoice"), /INVOICE_ROUTE_REQUIRED/);
  assert.equal(s.order(a, id).portions[0].state, "shipped");
});
test("Lab configuration endpoint is unavailable to other profiles", async (t) => {
  const { s, a, provider, input } = fixture(t);
  const send = async (origin, profile, enableTestCapture = true) => {
    const run = createCommerceHandler({
      store: s,
      origin,
      testMerchants: profile,
      payments: { provider, enableTestCapture },
    });
    return run(
      new Request(origin + "/api/commerce/merchant-invoicing", {
        method: "POST",
        headers: {
          origin,
          "content-type": "application/json",
          cookie:
            (origin.startsWith("https") ? "__Host-" : "") + "borvat-test=" + a,
        },
        body: JSON.stringify(input),
      }),
    );
  };
  const profile = { scope: "test-merchant-desk-v1" };
  assert.equal((await send(ORIGIN, null)).status, 404);
  assert.equal((await send(ORIGIN, profile, false)).status, 404);
  assert.equal((await send("https://lab.invalid", profile)).status, 404);
  const ok = await send(ORIGIN, profile);
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { route: "delegated", version: 1 });
});

test("Only a proven delegated original consumes the weekly allowance. Reading an invoice, a replay and a credit cost nothing", async (t) => {
  const { s, book, input, a, b, admin, buyer, create, act, get } = fixture(t);
  const external = await create("merchant-ledger");
  await act(external, "invoice");
  book.configure(a, input);
  const own = await create("borvat-ledger");
  const count = () =>
    book.list(a).usage.weeks.reduce((n, w) => n + w.quantity, 0);
  assert.equal(count(), 0);
  await act(own, "invoice");
  const usage = book.list(a).usage;
  const entries = book.list(a).orders;
  const stamp = entries.find((x) => x.order === own).issuedAt;
  assert.ok(Number.isSafeInteger(stamp));
  assert.equal(entries.find((x) => x.order === external).issuedAt, undefined);
  assert.equal(usage.scope, "invoice-fee-preview-v1");
  assert.equal(usage.state, "ready");
  assert.equal(count(), 1);
  assert.equal(usage.weeks[0].feeCents, 0);
  for (const token of [a, admin, buyer]) {
    assert.equal(get(own, token).usage, undefined);
    assert.equal(get(own, token).issuedAt, undefined);
    assert.ok(get(own, token).invoice);
  }
  assert.equal(book.list(b).usage.weeks[0].quantity, 0);
  assert.throws(() => book.list(admin), /FORBIDDEN/);
  assert.throws(() => book.list(buyer), /FORBIDDEN/);
  await act(own, "invoice");
  book.configure(a, { ...input, route: "seller", version: 1 });
  await act(own, "receipt");
  s.requestReturn(buyer, own, "a1", 1);
  s.seeReturn(a, own, "seller-a");
  await act(own, "return", { lineId: "pot-single", quantity: 1 });
  await act(own, "credit");
  assert.equal(get(own).credits.length, 1);
  assert.equal(
    book.list(a).orders.find((x) => x.order === own).issuedAt,
    stamp,
  );
  assert.deepEqual(book.list(a).usage, usage);
  const serialized = JSON.stringify(usage);
  for (const item of [
    own,
    external,
    get(own).invoice.id,
    get(own).credits[0].id,
    "email",
    "checkout",
    "testIssuer",
    "ciphertext",
  ])
    assert.ok(!serialized.includes(item));
  const history = () => s.db.prepare("SELECT count(*) n FROM audit").get().n;
  const before = history();
  assert.deepEqual(book.list(a).usage, usage);
  assert.equal(history(), before);
});
test("A Sunday order invoiced Monday uses Monday. A lost invoice reply needs verification, retains its issue time and never issues twice", async (t) => {
  const { s, book, input, a, create, act } = fixture(t);
  let clock = Date.parse("2026-12-06T22:59:30Z");
  s.now = () => clock;
  book.configure(a, input);
  const id = await create("week-changes-before-invoice");
  clock += 60000;
  const issued = clock;
  const receiver = s.receivers["test-a"],
    original = receiver.execute;
  let dispatched = 0;
  receiver.execute = async (e) => {
    const accepted = await original(e);
    dispatched++;
    throw Error("lost receipt");
  };
  const lost = await act(id, "invoice");
  assert.equal(lost.command.state, "unknown");
  assert.equal(book.list(a).usage.state, "review");
  clock += 60000;
  const retry = await act(id, "invoice");
  assert.equal(retry.command.state, "completed");
  assert.equal(retry.command.result.native.testIssuedAt, issued);
  assert.equal(dispatched, 1);
  assert.equal(book.list(a).orders[0].issuedAt, issued);
  assert.deepEqual(book.list(a).usage.weeks, [
    { from: "2026-12-07", through: "2026-12-13", quantity: 1, feeCents: 0 },
  ]);
});
test("An original with missing, conflicting or unaudited issue evidence stays readable with no amount forecast", async (t) => {
  const { s, book, input, a, create, act } = fixture(t);
  book.configure(a, input);
  const id = await create("pre-timestamp");
  const reply = await act(id, "invoice");
  const sql = "SELECT refs FROM portions WHERE order_id=?";
  const refs = s.db.prepare(sql).get(id).refs;
  const proof = JSON.parse(refs);
  const update = (value) =>
    s.db.prepare("UPDATE portions SET refs=? WHERE order_id=?").run(value, id);
  const hold = () => {
    const reg = book.list(a);
    assert.ok(reg.orders[0].invoice);
    assert.equal(reg.orders[0].issuedAt, undefined);
    assert.deepEqual(reg.usage, {
      scope: "invoice-fee-preview-v1",
      state: "review",
    });
  };
  for (const value of [undefined, 0, "old", proof.invoice.testIssuedAt - 1]) {
    const changed = structuredClone(proof);
    changed.invoice.testIssuedAt = value;
    update(JSON.stringify(changed));
    hold();
  }
  update(refs);
  assert.equal(book.list(a).usage.state, "ready");
  s.db
    .prepare("UPDATE channel_commands SET payload_hash='other' WHERE id=?")
    .run(reply.command.id);
  hold();
});
test("A read of the weekly invoice register cannot be widened by a seller or date selector", async (t) => {
  const { s, a, provider } = fixture(t);
  const handle = createCommerceHandler({
    store: s,
    origin: ORIGIN,
    testMerchants: { scope: "test-merchant-desk-v1" },
    payments: { provider, enableTestCapture: true },
  });
  const read = (query) =>
    handle(
      new Request(ORIGIN + "/api/commerce/merchant-invoicing" + query, {
        headers: { cookie: "borvat-test=" + a },
      }),
    );
  assert.equal((await read("?seller=seller-b")).status, 422);
  assert.equal((await read("?asOf=2026-12-11")).status, 422);
  assert.equal((await read("")).status, 200);
});

test("The weekly document register projects only issuer records. It never needs a buyer receipt, private case or contact data", async (t) => {
  const { s, a, book, input, create, act } = fixture(t);
  book.configure(a, input);
  const id = await create("private-register");
  const submitted = await act(id, "invoice");
  const issuedAt = submitted.command.result.native.testIssuedAt;
  assert.ok(Number.isSafeInteger(issuedAt));
  const order = s.order(a, id);
  const expected = order.portions[0].testDocuments;
  s.order = () => {
    throw Error("invoicing must not load a full order");
  };
  const r = book.list(a);
  assert.deepEqual(r.orders, [
    { order: id, created: Date.parse(order.createdAt), ...expected, issuedAt },
  ]);
  assert.equal(r.usage.weeks[0].quantity, 1);
  const body = s.db.prepare("SELECT body FROM orders WHERE id=?").get(id).body;
  const changed = JSON.parse(body);
  changed.lines[0].sellerId = "seller-b";
  s.db
    .prepare("UPDATE orders SET body=? WHERE id=?")
    .run(JSON.stringify(changed), id);
  assert.throws(() => book.list(a), /NOT_FOUND|INVOICE_ROUTE_REQUIRED/);
});

test("Missing route evidence cannot silently remove an applied invoice from the seller's register", async (t) => {
  const { s, a, book, input, create, act } = fixture(t);
  book.configure(a, input);
  const id = await create("missing-binding");
  await act(id, "invoice");
  assert.equal(book.list(a).usage.weeks[0].quantity, 1);
  s.db.prepare("DELETE FROM test_invoice_bindings WHERE order_id=?").run(id);
  assert.throws(() => book.list(a), /INVOICE_ROUTE_REQUIRED/);
});
