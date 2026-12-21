// Separate disposable databases retain one seller per company and separate
// sessions. The fixed roster is not derived from products, stock or a login.
import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { setupLab } from "../../scripts/commerce-integration/lab/setup.mjs";
import { checkout } from "./_payments-support.mjs";
import {
  refundCredit,
  testCapture,
} from "../../packages/commerce-server/refunds.mjs";
import {
  installInvoiceRoutes,
  testCompanyOriginals,
} from "../../packages/commerce-server/test-invoicing.mjs";
import { testCompanyReview } from "../../packages/commerce-server/test-company-reader.mjs";

const company = "test-works";
const unavailable = { state: "unavailable" };
function fixture(t) {
  let at = Date.parse("2026-12-06T22:15:00Z");
  const clock = () => at;
  function outlet(seller, owner = company) {
    const lab = setupLab({
      mode: "synthetic-memory-only",
      version: "borvat.catalog.v1",
      products: [{ id: "pot", category: "Tuin", title: "Test pot", media: [] }],
      skus: [
        {
          id: "pot-single",
          productId: "pot",
          packQuantity: 1,
          variant: "M",
          references: [],
        },
      ],
      stores: [{ id: seller, companyId: owner, name: "Demo " + seller }],
      offers: [
        {
          id: "fixture",
          storeId: seller,
          skuId: "pot-single",
          priceCents: 2995,
          countries: ["NL", "BE"],
          state: "published",
          availabilityExample: 128,
        },
      ],
    });
    t.after(lab.close);
    const { store, provider } = lab;
    store.now = clock;
    const book = (store.testInvoicing = installInvoiceRoutes(store));
    const login = (id) => {
      const user = lab.users.find((u) => u.id === id);
      return store.login(user.email, user.password, null, "company-reader")
        .token;
    };
    const token = login(seller),
      admin = login("admin"),
      buyer = store.createSession().token;
    function route(next) {
      return book.configure(token, {
        seller,
        route: next,
        version: book.settings(token).version,
        acknowledged: true,
      });
    }
    const act = (order, op, payload = {}) =>
      store.executePortion(token, order, seller, op, payload, op);
    let serial = 0;
    async function issue({ tick = true } = {}) {
      if (tick) at += 1000;
      const quote = await store.quote(buyer, {
        country: "NL",
        lines: [{ offerId: "fixture", quantity: 1 }],
      });
      const { id } = store.place(buyer, {
        quoteId: quote.id,
        checkout,
        idempotencyKey: "issue-" + ++serial,
      });
      await store.reserveOrder(buyer, id);
      await testCapture(store, admin, id, provider);
      for (const op of ["pick", "pack", "ship", "invoice", "receipt"])
        await act(id, op);
      return {
        order: id,
        id: store.order(token, id).portions[0].references.invoice.reference,
      };
    }
    async function correct(order) {
      store.requestReturn(buyer, order, "fixture", 1);
      store.seeReturn(token, order, seller);
      await act(order, "return", { lineId: "pot-single", quantity: 1 });
      await act(order, "credit");
      await refundCredit(store, admin, order, { sellerId: seller }, provider);
      await act(order, "refund");
    }
    return {
      seller,
      store,
      admin,
      buyer,
      token,
      route,
      login,
      issue,
      correct,
      book,
      act,
    };
  }
  const west = outlet("west"),
    east = outlet("east");
  const outlets = [west, east].map(({ seller, store }) => ({ seller, store }));
  const grants = new Map([
    [west.seller, west.token],
    [east.seller, east.token],
  ]);
  const reader = testCompanyReview({ outlets, clock, company });
  return {
    clock,
    west,
    east,
    outlets,
    grants,
    outlet,
    reader,
    set(value) {
      at = Date.parse(value);
    },
  };
}
const changes = ({ outlets }) =>
  outlets.map(
    ({ store }) => store.db.prepare("select total_changes() n").get().n,
  );

test("two verified registers share ten free originals, credits change no positions and each export contains its own references", async (t) => {
  const f = fixture(t);
  const { west, east, reader, outlets, grants, clock, set } = f;
  const own = await west.issue();
  west.route("delegated");
  east.route("delegated");
  const left = [],
    right = [];
  for (let i = 0; i < 6; i++) left.push(await west.issue());
  for (let i = 0; i < 8; i++) right.push(await east.issue());
  const before = changes(f);
  const full = reader.review(grants);
  assert.equal(full.state, "ready");
  assert.equal(full.asOf, clock());
  assert.equal(full.company, company);
  assert.equal(full.simulation, true);
  const week = full.weeks[0];
  assert.deepEqual(week, {
    from: "2026-11-30",
    through: "2026-12-06",
    quantity: 14,
    feeCents: 28,
    stores: [
      { store: "east", own: 0, quantity: 8, free: 4, feeCents: 28 },
      { store: "west", own: 1, quantity: 6, free: 6, feeCents: 0 },
    ],
  });
  assert.equal(full.weeks.length, 1);
  assert.deepEqual(
    testCompanyReview({ outlets: outlets.toReversed(), clock, company }).review(
      grants,
    ),
    full,
  );
  assert.doesNotMatch(
    JSON.stringify(full),
    /TEST-ACCOUNTING|TEST-SELLER|@|command|order|token|email|actor/,
  );
  const input = { revision: full.revision, week: week.from, store: "east" };
  const result = reader.exportShop(grants, input);
  assert.equal(result.state, "ready");
  assert.equal(result.csv.trimEnd().split("\r\n").length, 9);
  assert.equal(reader.exportShop(grants, input).csv, result.csv);
  for (const [i, row] of right.entries()) {
    assert.ok(
      result.csv.includes(
        "," + (i + 7) + "," + row.id + "," + (i < 4 ? 0 : 7) + ",EUR\r\n",
      ),
    );
    assert.ok(!result.csv.includes(row.order));
  }
  for (const item of [...left, own]) assert.ok(!result.csv.includes(item.id));
  for (const { token } of [west, east])
    assert.ok(!(JSON.stringify(full) + result.csv).includes(token));
  assert.deepEqual(changes(f), before);
  await west.act(left[0].order, "invoice");
  await east.correct(right[2].order);
  west.route("seller");
  assert.deepEqual(reader.review(grants).weeks, full.weeks);
  assert.equal(reader.exportShop(grants, input).csv, result.csv);
  await west.issue();
  assert.deepEqual(reader.exportShop(grants, input), unavailable);
  assert.equal(reader.review(grants).weeks[0].feeCents, 28);
  set("2026-12-06T23:00:00Z");
  assert.deepEqual(
    reader.review(grants).weeks.map((e) => [e.from, e.quantity, e.feeCents]),
    [
      ["2026-12-07", 0, 0],
      ["2026-11-30", 14, 28],
    ],
  );
});

test("the same articles in two warehouses cannot combine the free allowance of independent companies", async (t) => {
  const { west, outlet, clock } = fixture(t);
  const partner = outlet("partner", "test-independent");
  const pair = [west, partner];
  const grants = new Map(pair.map((o) => [o.seller, o.token]));
  for (const [index, o] of pair.entries()) {
    o.route("delegated");
    for (let i = 0; i < 6 + 2 * index; i++) await o.issue();
    const reader = testCompanyReview({
      outlets: [o],
      company: index ? "test-independent" : company,
      clock,
    });
    const result = reader.review(new Map([[o.seller, o.token]]));
    assert.deepEqual(
      result.weeks.map((w) => [w.quantity, w.feeCents]),
      [[6 + 2 * index, 0]],
    );
  }
  for (const id of [company, "test-independent"]) {
    const reader = testCompanyReview({ outlets: pair, company: id, clock });
    assert.deepEqual(reader.review(grants), unavailable);
  }
  assert.throws(
    () =>
      testCompanyOriginals(west.store, west.token, company, "west", clock()),
    /INVOICE_ROUTE_REQUIRED/,
  );
});

test("recheck all shop sessions and company memberships for every overview and every export", async (t) => {
  const { west, east, reader, outlets, grants, clock } = fixture(t);
  east.route("delegated");
  await east.issue();
  const view = reader.review(grants);
  const input = {
    revision: view.revision,
    week: view.weeks[0].from,
    store: "east",
  };
  const reject = (tokens = grants) => {
    assert.deepEqual(reader.review(tokens), unavailable);
    assert.deepEqual(reader.exportShop(tokens, input), unavailable);
  };
  reject(null);
  reject(new Map([["east", east.token]]));
  reject(new Map([["west", west.token]]));
  for (const token of ["no", east.token, east.admin, west.admin, west.buyer])
    reject(new Map(grants).set("west", token));
  reject(new Map(grants).set("unknown", west.admin));
  assert.deepEqual(reader.review(grants, ["east"]), unavailable);
  for (const change of [
    { revision: "invalid" },
    { store: "south" },
    { week: "2026-10-19" },
    { seller: "east" },
    { price: 0 },
  ])
    assert.deepEqual(
      reader.exportShop(grants, { ...input, ...change }),
      unavailable,
    );
  const book = west.store.testInvoicing;
  west.store.testInvoicing = east.store.testInvoicing;
  reject();
  west.store.testInvoicing = null;
  reject();
  west.store.testInvoicing = book;
  west.store.approve(west.admin, "west", "suspended");
  reject();
  west.store.approve(west.admin, "west", "approved");
  assert.deepEqual(reader.review(grants), view);
  assert.throws(
    () =>
      testCompanyReview({
        company,
        outlets: [outlets[0], { ...outlets[0], seller: "again" }],
        clock,
      }),
    /TEST_ROSTER_REQUIRED/,
  );
  assert.throws(
    () =>
      testCompanyReview({
        company,
        outlets: [outlets[0], { ...outlets[1], seller: "west" }],
        clock,
      }),
    /TEST_ROSTER_REQUIRED/,
  );
  const fake = testCompanyReview({
    company,
    outlets: [outlets[0], { ...outlets[1], seller: "renamed" }],
    clock,
  });
  assert.deepEqual(
    fake.review(
      new Map([
        ["west", west.token],
        ["renamed", east.token],
      ]),
    ),
    unavailable,
  );
  outlets.splice(0, 1);
  assert.deepEqual(reader.review(grants), view);
  west.store.logout(west.token);
  reject();
  const renewed = new Map(grants).set("west", west.login("west"));
  assert.deepEqual(reader.review(renewed), view);
  assert.equal(reader.exportShop(renewed, input).state, "ready");
});

test("one missing or pending command prevents a partial answer, including a merchant-issued original", async (t) => {
  const { east, west, reader, grants } = fixture(t);
  const own = await west.issue();
  east.route("delegated");
  const other = await east.issue();
  const control = reader.review(grants);
  const input = {
    revision: control.revision,
    week: control.weeks[0].from,
    store: "east",
  };
  for (const [outlet, issued] of [
    [west, own],
    [east, other],
  ]) {
    const db = outlet.store.db;
    const saved = db
      .prepare("select * from channel_commands where operation='invoice'")
      .get();
    const update = db.prepare(
      "update channel_commands set state=?,payload_hash=?,envelope=? where id=?",
    );
    for (const delta of [
      { state: "unknown" },
      { state: "pending" },
      { state: "rejected" },
      { payload_hash: "unreconciled" },
      {
        envelope: JSON.stringify({
          payload: { orderId: "other", sellerId: outlet.seller },
        }),
      },
      { envelope: "{" },
    ]) {
      const next = { ...saved, ...delta };
      update.run(next.state, next.payload_hash, next.envelope, saved.id);
      assert.deepEqual(reader.review(grants), unavailable);
      assert.deepEqual(reader.exportShop(grants, input), unavailable);
    }
    update.run(saved.state, saved.payload_hash, saved.envelope, saved.id);
    assert.deepEqual(reader.review(grants), control);
    const remove = db
      .prepare(
        "delete from audit where action='invoice' and resource=? returning *",
      )
      .get(issued.order);
    assert.deepEqual(reader.review(grants), unavailable);
    db.prepare(
      "insert into audit(seq,actor,action,resource,at,change) values(?,?,?,?,?,?)",
    ).run(
      remove.seq,
      remove.actor,
      remove.action,
      remove.resource,
      remove.at,
      remove.change,
    );
    assert.deepEqual(reader.review(grants), control);
  }
  // An unexplained original cannot be lost to a join, even without an order.
  east.store.db
    .prepare(
      `INSERT INTO channel_commands(id,company,source,operation,external_key,payload_hash,envelope,state,created_at,updated_at)
    VALUES('unknown',?,'borvat-test','invoice','pending','missing','{}','unknown',1,1)`,
    )
    .run(company);
  assert.deepEqual(reader.review(grants), unavailable);
});

test("one common instant, both stores locked throughout the read, no partial result during a stale session or a changed clock", async (t) => {
  const f = fixture(t);
  const { west, east, reader, grants, set } = f;
  const control = reader.review(grants);
  const external = new DatabaseSync(east.store.db.location());
  t.after(() => external.close());
  external.exec("pragma busy_timeout=1");
  let checks = 0;
  const original = west.store.require.bind(west.store);
  const spy = t.mock.method(west.store, "require", (...args) => {
    checks++;
    assert.ok(east.store.db.isTransaction && west.store.db.isTransaction);
    assert.throws(() => external.exec("BEGIN IMMEDIATE"), /locked/);
    return original(...args);
  });
  assert.deepEqual(reader.review(grants), control);
  assert.ok(checks >= 2);
  spy.mock.restore();
  assert.ok(!west.store.db.isTransaction && !east.store.db.isTransaction);
  external.exec("BEGIN IMMEDIATE; ROLLBACK;");
  const first = east.store.now;
  east.store.now = () => first() + 1;
  assert.deepEqual(reader.review(grants), unavailable);
  east.store.now = first;
  const advance = t.mock.method(west.store, "require", (...args) => {
    set("2026-12-06T23:00:00Z");
    return original(...args);
  });
  assert.deepEqual(reader.review(grants), unavailable);
  advance.mock.restore();
  assert.ok(!west.store.db.isTransaction && !east.store.db.isTransaction);
  assert.equal(reader.review(grants).weeks[0].from, "2026-12-07");
});

for (const [label, damage] of [
  [
    "stripped original while receipted",
    (db) => {
      db.exec(
        "delete from audit where action='invoice'; delete from channel_commands where operation='invoice'; update portions set refs=json_remove(refs,'$.invoice')",
      );
    },
  ],
  [
    "unlinked invoice command",
    (db) => {
      db.prepare(
        `INSERT INTO channel_commands(id,company,source,operation,external_key,payload_hash,envelope,state,created_at,updated_at)
      VALUES('unknown',?,'borvat-test','invoice','pending','missing','{}','unknown',1,1)`,
      ).run(company);
    },
  ],
  [
    "portion assigned to the wrong company",
    (db) => db.exec("update portions set company='test-changed'"),
  ],
])
  test(
    "incomplete register cannot produce a zero or partial allowance - " + label,
    async (t) => {
      const { east, west, reader, grants } = fixture(t);
      east.route("delegated");
      await east.issue();
      const control = west.book.overview(west.token);
      const local = () => east.book.overview(east.token);
      assert.equal(local().usage.weeks[0].quantity, 1);
      damage(east.store.db);
      const read = () => {
        try {
          return local().usage.state;
        } catch (e) {
          assert.equal(e.message, "INVOICE_ROUTE_REQUIRED");
          return "review";
        }
      };
      assert.equal(read(), "review");
      assert.deepEqual(reader.review(grants), unavailable);
      assert.deepEqual(west.book.overview(west.token), control);
    },
  );
