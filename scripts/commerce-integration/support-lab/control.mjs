import assert from "node:assert/strict";
import { test } from "node:test";
import { freshPostgres } from "../disposable-postgres.mjs";

test("two independent database sessions on a fresh Unix socket support rollback", async (t) => {
  const pg = await freshPostgres();
  t.after(() => pg.close());
  t.diagnostic(pg.version);
  const a = await pg.pool.connect(),
    b = await pg.pool.connect();
  try {
    assert.notEqual(a.processID, b.processID);
    await a.query("create table public.boundary (id int)");
    await a.query("begin; insert into public.boundary values(1)");
    assert.equal((await b.query("select * from public.boundary")).rowCount, 0);
    assert.equal((await a.query("select * from public.boundary")).rowCount, 1);
    await a.query("rollback");
    assert.equal((await b.query("select * from public.boundary")).rowCount, 0);
  } finally {
    a.release();
    b.release();
  }
});

import { control, U, C } from "./fixture.mjs";
test("reviewed order reads separate the buyer address from two sellers and lack an authoritative shop key", async (t) => {
  const db = await control();
  t.after(() => db.close());
  const read = (who, sql) => db.as(who, async (c) => (await c.query(sql)).rows);
  assert.deepEqual(
    (await read(U.seller, "select id from public.order_items order by id")).map(
      (x) => x.id,
    ),
    [C.line, C.unbound],
  );
  assert.deepEqual(
    (await read(U.external, "select id from public.order_items")).map(
      (x) => x.id,
    ),
    [C.split],
  );
  assert.deepEqual(
    await read(U.seller, "select shipping_address from public.orders"),
    [],
  );
  assert.equal((await read(U.buyer, "select id from public.orders")).length, 2);
  assert.equal(
    (await read(U.other, "select id from public.order_items")).length,
    0,
  );
  assert.equal(
    (await read(U.seller, "select id from public.merchant_stores")).length,
    3,
  );
  assert.equal(
    (
      await db.run(
        "select column_name from information_schema.columns where table_schema='public' and table_name='order_items' and column_name in ('company_id','merchant_store_id')",
      )
    ).rowCount,
    0,
  );
  assert.equal(
    (
      await db.run(
        "select to_regprocedure('public.support_service_v1(uuid,jsonb)') as f",
      )
    ).rows[0].f,
    null,
  );
});
