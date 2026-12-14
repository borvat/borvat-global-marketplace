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
