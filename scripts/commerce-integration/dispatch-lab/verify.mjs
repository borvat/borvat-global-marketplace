// Use only the scoped native test fixture. No access to an existing server.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  control,
  sources,
  protectedDB,
  dispatch,
  C,
  person,
  alt,
  org,
  other,
  direct,
  id,
  order,
  line,
  parcel,
  examples,
  install,
  u,
  signature,
  controlCounts,
} from "./fixture.mjs";

test("the web roles have no direct read path to any column of an order, delivery or outbound message", async (t) => {
  const db = await protectedDB();
  t.after(db.close);
  const flags = await db.run(
    `select x, r, has_any_column_privilege(r, 'public.'||x, 'select') as exposed
     from unnest($1::text[]) x cross join unnest(array['anon','authenticated']) r`,
    [sources.map(([name]) => name)],
  );
  assert.equal(flags.rows.filter((r) => r.exposed).length, 0);
});

test("a named seller can see only the assigned slots and safe statuses", async (t) => {
  const db = await protectedDB();
  t.after(db.close);
  await examples(db, 10);
  const x = await dispatch(db);
  assert.deepEqual(x.accounts, [
    { slot: 1, id: C.first },
    { slot: 2, id: C.linked },
  ]);
  assert.equal(x.page, null);
  const result = await dispatch(db, { account: C.first });
  assert.deepEqual(result.page.counts, {
    all: 10,
    check: 2,
    waiting: 3,
    managed: 2,
    closed: 3,
  });
});

import { candidate } from "./inputs.mjs";

const refused = (db, p, code = "42501") =>
  assert.rejects(dispatch(db, p), { code });
const account = C.first;
const twelve = "036000291452",
  canonical = "00036000291452";
const byLine = (x, i) => x.page.entries.find((r) => r.line === line(i));
const noSecrets = (x) => {
  assert.doesNotMatch(
    JSON.stringify(x),
    /@|private|hidden|NOT-SHARED|TEST|tracking|customer|buyer|total_amount|price|payout|receipt|payload|metadata|external_ref|last_error/i,
  );
};
test("local guard, restoration and atomic refusal of unexpected inherited grants", async (t) => {
  const db = await control();
  t.after(db.close);
  await examples(db, 10);
  const old = await controlCounts(db, person);
  const restored = async () => {
    assert.deepEqual(await controlCounts(db, person), old);
    const res = await db.run(
      "select to_regnamespace('dispatch_private_v1') as n, to_regprocedure($1) as f",
      [signature],
    );
    assert.deepEqual(res.rows, [{ n: null, f: null }]);
  };
  await assert.rejects(
    db.run(candidate()),
    /isolated channel fixture required/,
  );
  await restored();
  await install(db, { rollback: true });
  await restored();
  await db.run(
    "create role legacy_reader; grant select (buyer_email) on public.channel_orders to legacy_reader; grant legacy_reader to authenticated",
  );
  await assert.rejects(install(db), /incomplete raw channel boundary/);
  await restored();
  await db.run("revoke legacy_reader from authenticated");
  await install(db);
  await assert.rejects(controlCounts(db, person), { code: "42501" });
  assert.equal((await dispatch(db, { account })).page.entries.length, 10);
});
test("no login, no RLS bypass, a worker still sees its eight sources and no web role can provision itself", async (t) => {
  const db = await protectedDB();
  t.after(db.close);
  await examples(db, 10);
  const rows = await db.run(
    `select x, r, has_column_privilege(r, 'public.'||x, c, 'select') as exposed
    from unnest($1::text[],$2::text[]) m(x,c)
    cross join unnest(array['anon','authenticated','service_role','dispatch_reader_v1']) r`,
    [sources.map(([s]) => s), sources.map(([, c]) => c)],
  );
  assert.equal(rows.rowCount, 32);
  for (const entry of rows.rows)
    assert.equal(
      entry.exposed,
      entry.r === "service_role",
      entry.x + " " + entry.r,
    );
  const flags = await db.run(
    `select p.prosecdef, p.provolatile, p.proconfig,
    has_schema_privilege(r.oid,'public','create') as can_create,
    has_schema_privilege('authenticated','dispatch_private_v1','usage') as can_assign,
    pg_has_role('authenticated',r.oid,'member') as inherits_role,
    r.rolname,r.rolbypassrls,r.rolcanlogin,r.rolsuper,r.rolinherit
    from pg_proc p join pg_roles r on r.oid=p.proowner where p.oid=$1::regprocedure`,
    [signature],
  );
  assert.deepEqual(flags.rows, [
    {
      prosecdef: true,
      provolatile: "s",
      proconfig: ['search_path=""', "TimeZone=UTC"],
      can_create: false,
      can_assign: false,
      inherits_role: false,
      rolname: "dispatch_reader_v1",
      rolbypassrls: false,
      rolcanlogin: false,
      rolsuper: false,
      rolinherit: false,
    },
  ]);
  for (const role of ["anon", "authenticated", "service_role"]) {
    await assert.rejects(
      db.as(
        person,
        (c) => c.query("select actor from dispatch_private_v1.assignments"),
        role,
      ),
      { code: "42501" },
    );
    if (role !== "authenticated") await refused(db, { role, account });
  }
  for (const role of ["anon", "authenticated", "dispatch_reader_v1"]) {
    for (const [name, col] of sources)
      await assert.rejects(
        db.as(
          person,
          (c) => c.query(`select count(${col}) from public.${name}`),
          role,
        ),
        { code: "42501" },
      );
  }
  await examples(db, 10, C.private);
  await examples(db, 10, C.abroad);
  const few = await db.as(
    person,
    (c) =>
      c.query(
        "select row_security_active('public.channel_order_lines') as guarded, count(id)::int as n from public.channel_order_lines",
      ),
    "dispatch_reader_v1",
  );
  assert.deepEqual(few.rows, [{ guarded: true, n: 20 }]);
});

test("actor, membership, seller role, both company rights and a live personal channel assignment are all necessary", async (t) => {
  const db = await protectedDB();
  t.after(db.close);
  for (const k of [account, C.linked, C.private, C.abroad])
    await examples(db, 31, k);
  for (const p of [
    { user: null },
    { actor: null },
    { actor: alt },
    { user: alt },
    { company: other },
    { company: null },
    ...Object.values(u).map((user) => ({ user })),
    ...[C.private, C.paused, direct, C.abroad, id(8000)].map((account) => ({
      account,
    })),
  ])
    await refused(db, { account, ...p });
  const empty = await dispatch(db, { company: other });
  assert.deepEqual(empty.accounts, [{ slot: 1, id: C.abroad }]);
  const privateData = await dispatch(db, { user: alt, account: C.private });
  assert.deepEqual(privateData.accounts, [{ slot: 3, id: C.private }]);
  assert.ok(byLine(privateData, 20001));
  assert.equal(byLine(privateData, 1), undefined);
  const get = () => dispatch(db, { account });
  const p1 = await get();
  const next = { account, page: 2, revision: p1.page.revision };
  const page2 = await dispatch(db, next);
  assert.equal(page2.page.entries.length, 7);
  for (const key of ["channels.read", "orders.read"]) {
    const remove = await db.run(
      "delete from public.role_permissions where role_id=$1 and permission_id=(select id from public.permissions where key=$2) returning permission_id",
      [C.team, key],
    );
    await refused(db, next);
    await refused(db, {});
    await db.run("insert into public.role_permissions values ($1,$2)", [
      C.team,
      remove.rows[0].permission_id,
    ]);
  }
  await db.run(
    "update public.company_members set status='suspended' where user_id=$1 and company_id=$2",
    [person, org],
  );
  await refused(db, next);
  assert.ok((await dispatch(db, { company: other, account: C.abroad })).page);
  await db.run(
    "update public.company_members set status='active' where user_id=$1 and company_id=$2",
    [person, org],
  );
  await db.run("delete from public.user_roles where user_id=$1", [person]);
  await refused(db, next);
  await db.run(
    "insert into public.user_roles(user_id,role) values ($1,'seller')",
    [person],
  );
  for (const mode of ["paused", "shadow"]) {
    await db.run(
      "update public.channel_accounts set control_state=$2 where id=$1",
      [account, mode],
    );
    await refused(db, next);
    assert.deepEqual((await dispatch(db)).accounts, [
      { id: C.linked, slot: 2 },
    ]);
  }
  await db.run(
    "update public.channel_accounts set control_state='active' where id=$1",
    [account],
  );
  assert.equal((await get()).page.counts.all, 31);
  await db.run(
    "update dispatch_private_v1.assignments set until_at=statement_timestamp() where actor=$1 and company=$2",
    [person, org],
  );
  await refused(db, next);
  assert.deepEqual((await dispatch(db)).accounts, []);
});
test("GTIN matches keep original leading zeroes, require one coherent mapping and disappear with catalogue access", async (t) => {
  const db = await protectedDB();
  t.after(db.close);
  await examples(db, 10);
  const filtered = await dispatch(db, { account, gtin: canonical });
  assert.deepEqual(filtered.page.entries.map((x) => x.ean).sort(), [
    canonical,
    ...Array(6).fill(twelve),
  ]);
  const all = await dispatch(db, { account });
  for (const i of [1, 4, 5]) assert.equal(byLine(all, i).ean, null);
  assert.equal(
    (await dispatch(db, { account, gtin: "04006381333931" })).page.counts.all,
    0,
  );
  for (const c of [
    twelve,
    "",
    canonical + " ",
    "00000000000000",
    "bad@private.invalid",
    "00036000291451",
  ])
    await refused(db, { account, gtin: c }, "22023");
  await db.run(
    "insert into public.channel_ean_map(company_id,sku_id,ean) values ($1,$2,$3)",
    [org, id(100000), "0036000291452"],
  );
  assert.deepEqual(
    (await dispatch(db, { account, gtin: canonical })).page,
    filtered.page,
  );
  await db.run(
    "insert into public.channel_ean_map(company_id,sku_id,ean) values ($1,$2,$3)",
    [org, id(100001), canonical],
  );
  assert.equal(
    (await dispatch(db, { account, gtin: canonical })).page.counts.all,
    0,
  );
  await refused(db, { account, revision: all.page.revision }, "40001");
  await db.run("delete from public.channel_ean_map where ean=$1", [canonical]);
  const visible = await dispatch(db, { account });
  assert.equal(byLine(visible, 3).ean, canonical);
  await db.run(
    "delete from public.role_permissions where role_id=$1 and permission_id=(select id from public.permissions where key='catalog.read')",
    [C.team],
  );
  const hidden = await dispatch(db, { account });
  assert.equal(hidden.barcode, false);
  assert.equal(hidden.page.counts.all, 10);
  assert.ok(hidden.page.entries.every((x) => x.ean === null));
  await refused(db, { account, gtin: canonical }, "22023");
  await refused(db, { account, revision: all.page.revision }, "40001");
});

test("each row projects the quantity ordered, not a parcel count, receipt, stock mutation or settlement", async (t) => {
  const db = await protectedDB();
  t.after(db.close);
  await examples(db, 10);
  const x = await dispatch(db, { account });
  noSecrets(x);
  assert.deepEqual(Object.keys(x).sort(), [
    "accounts",
    "actor",
    "barcode",
    "company",
    "expires",
    "observed",
    "page",
    "scope",
  ]);
  assert.deepEqual(Object.keys(x.page).sort(), [
    "account",
    "counts",
    "entries",
    "group",
    "gtin",
    "number",
    "revision",
  ]);
  const states = [
    "unlinked",
    "managedByBol",
    "waitingReservation",
    "reserved",
    "cancelled",
    "pendingConfirmation",
    "retry",
    "confirmed",
    "reportedDelivered",
    "reportedReturn",
  ];
  assert.deepEqual(
    x.page.entries.map((r) => r.line),
    [1, 7, 3, 4, 6, 2, 8, 5, 9, 10].map(line),
  );
  for (const [j, state] of states.entries()) {
    const i = j + 1,
      r = byLine(x, i);
    assert.deepEqual(Object.keys(r).sort(), [
      "ean",
      "group",
      "line",
      "order",
      "ordered",
      "state",
      "units",
    ]);
    assert.equal(r.state, state);
    assert.equal(r.order, order(i));
    assert.equal(r.units, (i % 3) + 1);
    assert.equal(Date.parse(r.ordered), Date.UTC(2026, 11, 1, 10, j));
  }
  await db.run(
    "update public.channel_shipments set terminal_at=null where id=$1",
    [parcel(9)],
  );
  await db.run(
    "update public.channel_shipments set shipped_at=bol_confirmed_at+interval '1 minute' where id=$1",
    [parcel(8)],
  );
  await db.run(
    "update public.shipment_outbox_events set status='failed' where channel_shipment_id=$1",
    [parcel(10)],
  );
  await db.run(
    "delete from public.shipment_outbox_events where channel_shipment_id=$1",
    [parcel(6)],
  );
  await db.run(
    "update public.channel_order_lines set status='cancelled' where id=$1",
    [line(7)],
  );
  const y = await dispatch(db, { account });
  for (const i of [6, 7, 8, 9, 10])
    assert.equal(byLine(y, i).state, "needsReview");
  assert.deepEqual(y.page.counts, {
    all: 10,
    check: 6,
    managed: 1,
    closed: 1,
    waiting: 2,
  });
  noSecrets(y);
});
test("pages and groups refer to one exact revision and never mask an unrelated order join", async (t) => {
  const db = await protectedDB();
  t.after(db.close);
  await examples(db, 117);
  await examples(db, 10, C.private);
  const empty = await dispatch(db, { account: C.linked });
  assert.deepEqual(empty.page.entries, []);
  assert.equal(empty.page.counts.all, 0);
  const x = await dispatch(db, { account });
  const { revision, counts } = x.page;
  assert.deepEqual(counts, {
    all: 117,
    check: 24,
    waiting: 36,
    managed: 23,
    closed: 34,
  });
  const groups = [];
  for (const group of ["all", "check", "waiting", "managed", "closed"]) {
    const count = counts[group];
    const found = [];
    for (let page = 1; page <= Math.ceil(count / 24); page++) {
      const r = await dispatch(db, { account, group, revision, page });
      noSecrets(r);
      assert.equal(r.page.number, page);
      assert.equal(r.page.group, group);
      assert.deepEqual(r.page.counts, counts);
      assert.equal(r.page.revision, revision);
      for (const row of r.page.entries) {
        if (group !== "all") assert.equal(row.group, group);
        found.push(row);
      }
    }
    assert.equal(found.length, count);
    assert.equal(new Set(found.map((r) => r.line)).size, count);
    groups.push(found);
    await refused(
      db,
      { account, group, revision, page: Math.ceil(count / 24) + 1 },
      "22023",
    );
  }
  assert.deepEqual(groups[0], groups.slice(1).flat());
  for (const option of [
    { page: null },
    { page: 0 },
    { page: 210, revision },
    { page: 2 },
    { group: null },
    { group: "new" },
    { revision: "1" },
    { account: null, revision },
    { account: null, gtin: canonical },
  ])
    await refused(db, { account, ...option }, "22023");
  await refused(db, { account: C.linked, revision }, "40001");
  await refused(db, { account, gtin: canonical, revision }, "40001");
  await db.run(
    "update public.channel_order_lines set quantity=quantity+1 where id=$1",
    [line(115)],
  );
  await refused(db, { account, page: 2, revision }, "40001");
  const y = await dispatch(db, { account });
  assert.notEqual(y.page.revision, revision);
  await db.run(
    "update public.channel_order_lines set order_id=$1 where id=$2",
    [order(20001), line(1)],
  );
  await refused(db, { account }, "40001");
  await refused(db, { account, gtin: canonical }, "40001");
  await db.run(
    "update public.channel_order_lines set order_id=$1 where id=$2",
    [order(1), line(1)],
  );
  for (const date of ["infinity", "-infinity", "3000-01-01T10:00:00Z"]) {
    await db.run(
      "update public.channel_orders set order_placed_at=$1 where id=$2",
      [date, order(1)],
    );
    await refused(db, { account }, "40001");
  }
});

test("5,000 order lines stop at 24 per response and 5,001 blocks every narrowing filter", async (t) => {
  const db = await protectedDB();
  t.after(db.close);
  await examples(db, 5001);
  await refused(db, { account }, "54000");
  await refused(db, { account, group: "check", gtin: canonical }, "54000");
  await db.run("delete from public.channel_order_lines where id=$1", [
    line(5001),
  ]);
  await db.run("analyze");
  const started = performance.now();
  const first = await dispatch(db, { account });
  const ready = performance.now();
  const last = await dispatch(db, {
    account,
    page: 209,
    revision: first.page.revision,
  });
  const done = performance.now();
  assert.deepEqual(first.page.counts, {
    all: 5000,
    check: 1000,
    waiting: 1500,
    managed: 1000,
    closed: 1500,
  });
  assert.equal(first.page.entries.length, 24);
  assert.equal(last.page.entries.length, 8);
  assert.equal(last.page.entries.at(-1).line, line(5000));
  const size = Buffer.byteLength(JSON.stringify(first));
  assert.ok(size < 8000);
  assert.ok(done > ready && ready > started);
  t.diagnostic(
    JSON.stringify({
      version: db.version,
      total: 5000,
      bytes: size,
      firstMs: +(ready - started).toFixed(2),
      lastMs: +(done - ready).toFixed(2),
    }),
  );
});

test("the display budget covers no more than one minute and never outlasts the earliest listed assignment", async (t) => {
  const db = await protectedDB();
  t.after(db.close);
  const a = await dispatch(db);
  assert.equal(Date.parse(a.expires) - Date.parse(a.observed), 60000);
  const clock = await db.run(
    "update dispatch_private_v1.assignments set until_at=statement_timestamp()+interval '10 seconds' where account=$1 and actor=$2 returning until_at",
    [C.linked, person],
  );
  const b = await dispatch(db, { account });
  assert.equal(Date.parse(b.expires), +clock.rows[0].until_at);
  assert.ok(Date.parse(b.expires) > Date.parse(b.observed));
  await db.run(
    "update dispatch_private_v1.assignments set until_at=statement_timestamp() where account=$1 and actor=$2",
    [C.linked, person],
  );
  await refused(db, { account, revision: b.page.revision }, "40001");
  const c = await dispatch(db, { account });
  assert.equal(Date.parse(c.expires) - Date.parse(c.observed), 60000);
  assert.deepEqual(c.accounts, [{ slot: 1, id: C.first }]);
});
