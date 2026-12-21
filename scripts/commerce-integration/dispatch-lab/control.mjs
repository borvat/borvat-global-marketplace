import { test } from "node:test";
import assert from "node:assert/strict";
import { control, org, direct, C } from "./fixture.mjs";
test("reviewed channel DDL prohibits attaching an external account to a BORVAT shop", async (t) => {
  const db = await control();
  t.after(db.close);
  const a = await db.run(
    "select id,merchant_store_id from public.channel_accounts where id in ($1,$2)",
    [direct, C.first],
  );
  assert.equal(a.rowCount, 2);
  assert.equal(a.rows.find((r) => r.id === C.first).merchant_store_id, null);
  await assert.rejects(
    db.run(
      "update public.channel_accounts set merchant_store_id=(select merchant_store_id from public.channel_accounts where id=$1) where company_id=$2 and id=$3",
      [direct, org, C.first],
    ),
    { code: "23514" },
  );
});

import { examples, controlCounts, person, alt, u } from "./fixture.mjs";
test("historical control measures eight synthetic fields once per membership without fetching any personal value", async (t) => {
  const db = await control();
  t.after(db.close);
  for (const k of [C.first, C.private, C.abroad]) await examples(db, 10, k);
  assert.deepEqual(
    await controlCounts(db, u.inactive),
    [0, 0, 0, 0, 0, 0, 0, 0],
  );
  assert.deepEqual(
    await controlCounts(db, person),
    [30, 3, 30, 3, 15, 3, 15, 3],
  );
  for (const user of [alt, u.operator, u.visitor]) {
    assert.deepEqual(
      await controlCounts(db, user),
      [20, 2, 20, 2, 10, 2, 10, 2],
    );
  }
  const priv = await db.as(u.operator, (c) =>
    c.query(
      "select public.company_member_has_permission($1,$2,'orders.read') as allowed",
      [org, u.operator],
    ),
  );
  assert.equal(priv.rows[0].allowed, false);
});
