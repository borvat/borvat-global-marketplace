// Synthetic consent and document provenance. No invoices or financial
// commands are sent outside the existing local rehearsal.
import test from "node:test";
import assert from "node:assert/strict";
import {
  sellerOverview,
  merchantReview,
} from "../../packages/commerce-server/seller-settlement.mjs";
import { register, assemble } from "./_statement-pages-support.mjs";
import { start } from "./_lab-support.mjs";
import {
  refundCredit,
  testCapture,
} from "../../packages/commerce-server/refunds.mjs";
import { installInvoiceRoutes } from "../../packages/commerce-server/test-invoicing.mjs";

function setup(t, packPrice = 1001) {
  const f = start(t, packPrice, 8);
  const { s, a, provider, admin } = f;
  const book = installInvoiceRoutes(s);
  s.testInvoicing = book;
  const route = (name, version) =>
    book.configure(a, {
      seller: "seller-a",
      version,
      route: name,
      acknowledged: true,
    });
  const act = (id, op, payload = {}) =>
    s.executePortion(a, id, "seller-a", op, payload, op);
  const create = async (key, offer = "a1") => {
    const { id } = await f.place(offer, key);
    await testCapture(s, admin, id, provider);
    for (const op of ["pick", "pack", "ship"]) await act(id, op);
    return id;
  };
  const w = s.receivers["test-a"],
    run = w.execute,
    issued = [];
  w.execute = async (event) => {
    if (["invoice", "credit"].includes(event.operation)) issued.push(event);
    return run(event);
  };
  return { ...f, book, act, create, route, issued, w };
}
const count = (s, op = "invoice") =>
  s.db
    .prepare("select count(*) n from channel_commands where operation=?")
    .get(op).n;

test("persisted assignments cannot fall through to an unscoped issuer while the invoice profile is off", async (t) => {
  const { s, book, act, create, route, issued, a } = setup(t);
  route("delegated", 0);
  const id = await create("protected-delegated");
  s.testInvoicing = null;
  await assert.rejects(act(id, "invoice"), /INVOICE_ROUTE_REQUIRED/);
  assert.equal(issued.length, 0);
  assert.equal(count(s), 0);
  s.testInvoicing = book;
  assert.equal(s.order(a, id).portions[0].state, "shipped");
  await act(id, "invoice");
  assert.equal(issued.length, 1);
  assert.equal(issued[0].payload.invoiceSource.route, "delegated");
});
test("a later valid opt-in cannot be applied retroactively to the first shipped order", async (t) => {
  const { s, book, act, create, route, issued, a } = setup(t);
  const id = await create("pre-consent");
  route("delegated", 0);
  s.db
    .prepare(
      "update test_invoice_bindings set route='delegated',version=1 where order_id=?",
    )
    .run(id);
  await assert.rejects(act(id, "invoice"), /INVOICE_ROUTE_REQUIRED/);
  assert.equal(issued.length, 0);
  assert.equal(count(s), 0);
  assert.throws(() => book.list(a), /INVOICE_ROUTE_REQUIRED/);
});
test("an earlier delegated version cannot be replaced with an equally valid later version while a receiver replies", async (t) => {
  const { s, book, act, create, route, issued, a, w } = setup(t);
  route("delegated", 0);
  const id = await create("issuer-dependency");
  route("seller", 1);
  route("delegated", 2);
  const run = w.execute;
  w.execute = async (event) => {
    const result = await run(event);
    s.db
      .prepare("update test_invoice_bindings set version=3 where order_id=?")
      .run(id);
    return result;
  };
  await assert.rejects(act(id, "invoice"), /INVOICE_ROUTE_REQUIRED/);
  assert.equal(issued.length, 1);
  assert.equal(count(s), 1);
  const part = () =>
    s.db.prepare("select state,refs from portions where order_id=?").get(id);
  assert.equal(part().state, "shipped");
  assert.equal(JSON.parse(part().refs).invoice, undefined);
  assert.throws(() => book.list(a), /INVOICE_ROUTE_REQUIRED/);
  // Restore the independently known fixture assignment. Replay must reconcile
  // the saved command and never ask the warehouse to issue it a second time.
  w.execute = run;
  s.db
    .prepare("update test_invoice_bindings set version=1 where order_id=?")
    .run(id);
  await act(id, "invoice");
  assert.equal(issued.length, 1);
  assert.equal(part().state, "invoiced");
});
test("changing a consent record without its original audit does not authorize an invoice", async (t) => {
  const { s, act, create, route, issued, book, a } = setup(t);
  route("delegated", 0);
  const id = await create("audit-link-required");
  s.db.prepare("delete from audit where action='test-invoice-route'").run();
  await assert.rejects(act(id, "invoice"), /INVOICE_ROUTE_REQUIRED/);
  assert.equal(issued.length, 0);
  assert.throws(() => book.settings(a), /INVOICE_ROUTE_REQUIRED/);
});
test("the legacy local checkout with no assignment system keeps its own contract", async (t) => {
  const { s, a, ship } = start(t);
  const id = await ship();
  await s.executePortion(a, id, "seller-a", "invoice", {}, "invoice");
  assert.equal(s.order(a, id).portions[0].state, "invoiced");
});

test("provider refunds and credit records keep the assignment accepted before the merchant opted out", async (t) => {
  const { s, a, buyer, admin, provider, create, route, issued, act, book } =
    setup(t);
  route("delegated", 0);
  const id = await create("refund-route");
  await act(id, "invoice");
  route("seller", 1);
  const pause = async (op) => {
    s.testInvoicing = undefined;
    await assert.rejects(act(id, op), /INVOICE_ROUTE_REQUIRED/);
    assert.equal(count(s, op), 0);
    s.testInvoicing = book;
    await act(id, op);
  };
  await pause("receipt");
  s.requestReturn(buyer, id, "a1", 1);
  s.seeReturn(a, id, "seller-a");
  await act(id, "return", { lineId: "pot-single", quantity: 1 });
  await pause("credit");
  assert.deepEqual(
    issued.map((e) => e.payload.invoiceSource.route),
    ["delegated", "delegated"],
  );
  assert.equal(issued[1].payload.invoiceSource.version, 1);
  s.testInvoicing = undefined;
  const refund = () =>
    refundCredit(s, admin, id, { sellerId: "seller-a" }, provider);
  await assert.rejects(refund(), /INVOICE_ROUTE_REQUIRED/);
  assert.equal(count(s, "provider-refund"), 0);
  s.testInvoicing = book;
  await refund();
  await pause("refund");
  await refund();
  assert.equal(count(s, "provider-refund"), 1);
  const reg = book.list(a);
  assert.equal(reg.usage.weeks[0].quantity, 1);
  assert.equal(reg.orders[0].credits.length, 1);
  assert.equal(
    reg.orders[0].credits[0].totalCents,
    reg.orders[0].invoice.totalCents,
  );
});
test("an acknowledged choice cannot be replaced or deleted, even with recursive triggers off", async (t) => {
  const { s, route, book, a } = setup(t);
  const accepted = route("delegated", 0);
  s.db.exec("pragma recursive_triggers=off");
  for (const op of [
    "update test_invoice_choices set route='seller'",
    "delete from test_invoice_choices",
    "insert or replace into test_invoice_choices select * from test_invoice_choices",
    "insert or replace into test_invoice_choices(rowid,seller,company,version,actor,at,route,acknowledged) select rowid,seller,company,version+1,actor,at,'seller',1 from test_invoice_choices",
  ]) {
    assert.throws(() => s.db.exec(op), /IMMUTABLE_INVOICE_CHOICE/);
    assert.deepEqual(book.settings(a), accepted);
  }
});
test("same-millisecond decisions are ordered by the acceptance record on each side of the change", async (t) => {
  const { s, route, book, act, a, create } = setup(t);
  const at = Date.parse("2026-12-06T22:59:59.999Z");
  s.now = () => at;
  const first = await create("tie-a");
  route("delegated", 0);
  const second = await create("tie-b");
  route("seller", 1);
  const third = await create("tie-c");
  const read = (id) => s.order(a, id).portions[0].testDocuments.route;
  assert.deepEqual(
    [read(first), read(second), read(third)],
    ["seller", "delegated", "seller"],
  );
  for (const id of [second, third, first]) await act(id, "invoice");
  const view = book.list(a);
  assert.equal(view.usage.weeks[0].quantity, 1);
  assert.equal(view.usage.weeks[0].feeCents, 0);
  assert.equal(view.orders.filter((e) => e.issuedAt !== undefined).length, 1);
  assert.equal(view.orders.find((e) => e.issuedAt !== undefined).order, second);
});
test("a missing or duplicate acceptance is never skipped in the document register", async (t) => {
  const { s, route, book, act, a, create } = setup(t);
  route("delegated", 0);
  const id = await create("acceptance-required");
  const duplicate = s.db
    .prepare(
      `INSERT INTO audit(actor,action,resource,at,change)
 SELECT actor,action,resource,at,change FROM audit WHERE resource=? AND action='order-created'`,
    )
    .run(id);
  assert.throws(() => book.list(a), /INVOICE_ROUTE_REQUIRED/);
  await assert.rejects(act(id, "invoice"), /INVOICE_ROUTE_REQUIRED/);
  s.db.prepare("delete from audit where seq=?").run(duplicate.lastInsertRowid);
  assert.equal(book.list(a).orders.length, 1);
  s.db
    .prepare("delete from audit where resource=? AND action='order-created'")
    .run(id);
  assert.throws(() => book.list(a), /INVOICE_ROUTE_REQUIRED/);
  await assert.rejects(act(id, "invoice"), /INVOICE_ROUTE_REQUIRED/);
  assert.equal(count(s), 0);
});

for (const [name, damage] of [
  [
    "one cent extra without a delivery fee",
    (reply) => reply.native.totalCents++,
  ],
  ["a different currency", (reply) => (reply.native.currency = "USD")],
  ["an unconfirmed shipping fee", (reply) => (reply.native.shippingCents = 1)],
  [
    "an unrelated external reference",
    (reply) => {
      reply.native.reference = "TEST-OTHER-ORDER";
      reply.references = [reply.native.reference];
    },
  ],
  [
    "an extra returned document",
    (reply) => reply.references.push("TEST-OTHER-ORDER"),
  ],
  [
    "an issue before order acceptance",
    (reply) => (reply.native.testIssuedAt = 1),
  ],
  [
    "a date beyond the current clock",
    (reply) => (reply.native.testIssuedAt += 24 * 3600000),
  ],
]) {
  test("an acknowledged delegated reply cannot confirm " + name, async (t) => {
    const { w, s, act, create, route } = setup(t, 5990);
    route("delegated", 0);
    const id = await create("contract-a", "a2");
    const run = w.execute;
    w.execute = async (event) => {
      const response = await run(event);
      assert.equal(response.native.totalCents, 5990);
      assert.equal(response.native.shippingCents, 0);
      damage(response);
      return response;
    };
    await assert.rejects(act(id, "invoice"), /INVOICE_ROUTE_REQUIRED/);
    assert.equal(
      s.db.prepare("select state from portions where order_id=?").get(id).state,
      "shipped",
    );
    assert.equal(
      s.db
        .prepare(
          "select count(*) n from audit where action='invoice' and resource=?",
        )
        .get(id).n,
      0,
    );
  });
}

function references(store, id, update) {
  const snapshot = store.db
    .prepare("select refs from portions where order_id=? and seller='seller-a'")
    .get(id).refs;
  const body = JSON.parse(snapshot);
  const write = store.db.prepare(
    "update portions set refs=? where order_id=? and seller='seller-a'",
  );
  update(body);
  write.run(JSON.stringify(body), id);
  return () => write.run(snapshot, id);
}

for (const [label, change] of [
  ["reference", (d) => (d.reference += "-other")],
  ["date", (d) => (d.testIssuedAt -= 1)],
  ["amount", (d) => d.totalCents++],
  ["shipping", (d) => d.shippingCents++],
])
  test(
    "dependent proof must reject a different applied invoice " +
      label +
      " during the receipt",
    async (t) => {
      const { s, w, act, create, route, a, book } = setup(t);
      route("delegated", 0);
      const id = await create("keep-applied-proof");
      await act(id, "invoice");
      const run = w.execute;
      let restore,
        sent = 0;
      w.execute = async (e) => {
        sent++;
        const response = await run(e);
        restore = references(s, id, (r) => change(r.invoice));
        return response;
      };
      await assert.rejects(act(id, "receipt"), /INVOICE_ROUTE_REQUIRED/);
      assert.equal(s.order(a, id).portions[0].state, "invoiced");
      assert.equal(book.list(a).usage.state, "review");
      restore();
      await act(id, "receipt");
      assert.equal(sent, 1);
      assert.equal(s.order(a, id).portions[0].state, "receipted");
    },
  );
test("dependent proof rechecks the credit on a provider refund before enqueue", async (t) => {
  const { s, a, act, create, route, admin, provider, buyer } = setup(t);
  const id = await create("keep-credit-proof");
  route("delegated", 0);
  await act(id, "invoice");
  await act(id, "receipt");
  s.requestReturn(buyer, id, "a1", 1);
  s.seeReturn(a, id, "seller-a");
  await act(id, "return", { lineId: "pot-single", quantity: 1 });
  await act(id, "credit");
  const restore = references(s, id, (r) => (r.credit.reference += "-other"));
  const pay = () =>
    refundCredit(s, admin, id, { sellerId: "seller-a" }, provider);
  await assert.rejects(pay(), /INVOICE_ROUTE_REQUIRED/);
  assert.equal(count(s, "provider-refund"), 0);
  restore();
  s.testInvoicing = installInvoiceRoutes(s);
  await pay();
  assert.equal(count(s, "provider-refund"), 1);
});
for (const [label, update] of [
  [
    "unrelated",
    "update audit set change=json_set(change,'$.references[0]','TEST-DIFFERENT') where resource=? and action='invoice'",
  ],
  [
    "duplicate",
    "insert into audit(actor,action,resource,at,change) select actor,action,resource,at,change from audit where resource=? and action='invoice'",
  ],
  ["missing", "delete from audit where resource=? and action='invoice'"],
  [
    "inconsistent command",
    "update channel_commands set payload_hash='other' where json_extract(envelope,'$.payload.orderId')=? and operation='invoice'",
  ],
])
  test(
    "dependent proof requires one authentic invoice application record - " +
      label,
    async (t) => {
      const { s, a, act, create, route, book } = setup(t);
      route("delegated", 0);
      const id = await create("require-application");
      await act(id, "invoice");
      assert.equal(s.db.prepare(update).run(id).changes, 1);
      await assert.rejects(act(id, "receipt"), /INVOICE_ROUTE_REQUIRED/);
      assert.equal(count(s, "receipt"), 0);
      assert.equal(book.list(a).usage.state, "review");
    },
  );

test("dependent proof cannot disappear together with the original while the portion is still invoiced", async (t) => {
  const { s, act, create, route } = setup(t);
  route("delegated", 0);
  const id = await create("missing-both");
  await act(id, "invoice");
  references(s, id, (r) => delete r.invoice);
  s.db
    .prepare("delete from audit where action='invoice' and resource=?")
    .run(id);
  await assert.rejects(act(id, "receipt"), /INVOICE_ROUTE_REQUIRED/);
  assert.equal(count(s, "receipt"), 0);
});

for (const op of ["invoice", "credit"])
  test(
    "statement proof is required for " +
      op +
      " even when the applied amounts still add up",
    async (t) => {
      const f = setup(t);
      const { s, act, create, a, b, buyer, admin, route, provider, book } = f;
      route("delegated", 0);
      const at = s.now();
      s.now = () => at;
      const id = await create("proof-and-payout");
      await act(id, "invoice");
      await act(id, "receipt");
      if (op === "credit") {
        s.requestReturn(buyer, id, "a1", 1);
        s.seeReturn(a, id, "seller-a");
        await act(id, "return", { lineId: "pot-single", quantity: 1 });
        await act(id, "credit");
        await refundCredit(s, admin, id, { sellerId: "seller-a" }, provider);
        await act(id, "refund");
      }
      const { call, ok } = await register(f);
      const read = () => sellerOverview(s, a);
      const control = read();
      assert.deepEqual((await assemble(ok)).data, control);
      const other = sellerOverview(s, b);
      const replace = s.db.prepare(
        "update channel_commands set payload_hash=? where operation=? and company='test-a'",
      );
      const saved = s.db
        .prepare(
          "select payload_hash from channel_commands where operation=? and company='test-a'",
        )
        .get(op);
      assert.equal(replace.run("other", op).changes, 1);
      assert.throws(read, /INVOICE_ROUTE_REQUIRED|SETTLEMENT_REVIEW_REQUIRED/);
      const result = await call({ action: "open" });
      assert.equal(result.status, 409);
      assert.doesNotMatch(
        JSON.stringify(result.body),
        /heldCents|upcomingCents|TEST-ACCOUNTING|seller-a/,
      );
      assert.deepEqual(sellerOverview(s, b), other);
      const platform = merchantReview(s, admin);
      assert.equal(
        platform.rows.find((r) => r.seller === "seller-a").statement,
        null,
      );
      assert.ok(platform.rows.find((r) => r.seller === "seller-b").statement);
      assert.equal(
        book.list(a).usage.state,
        op === "invoice" ? "review" : "ready",
      );
      assert.equal(replace.run(saved.payload_hash, op).changes, 1);
      assert.deepEqual(read(), control);
      assert.deepEqual((await assemble(ok)).data, control);
    },
  );
