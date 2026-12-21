import { test } from "node:test";
import assert from "node:assert/strict";
import { control, person, west, lane, east } from "./fixture.mjs";

test("the historical internal computation remains private", async (t) => {
  const db = await control();
  t.after(() => db.close());
  const identity = "internal_shipping.resolve_final_eta(uuid,uuid,timestamptz)";
  const {
    rows: [info],
  } = await db.run(
    "select provolatile,prosecdef,pg_get_userbyid(proowner) as owner from pg_proc where oid=$1::regprocedure",
    [identity],
  );
  assert.deepEqual(info, {
    provolatile: "s",
    prosecdef: false,
    owner: "postgres",
  });
  for (const role of [
    "anon",
    "authenticated",
    "service_role",
    "sandbox_exec",
    "shipping_reader_v1",
  ]) {
    const {
      rows: [rights],
    } = await db.run(
      "select has_schema_privilege($1,'internal_shipping','USAGE') as usage,has_function_privilege($1,$2,'execute') as run",
      [role, identity],
    );
    assert.deepEqual(rights, { usage: false, run: false });
    await assert.rejects(
      db.as(
        person,
        (c) =>
          c.query(
            "select * from internal_shipping.resolve_final_eta(null,null,now())",
          ),
        role,
      ),
      { code: "42501" },
    );
  }
});

// Private historical control. The synthetic cluster owner is the only caller.
// These dates and identifiers must never cross the seller boundary.
async function historical(
  db,
  at = "2026-03-27T15:00:00Z",
  path = lane(),
  assignment = west.assignment,
) {
  const {
    rows: [row],
  } = await db.run(
    `select resolution_status as status,reason_code as reason,accepted_order_local_date::text as accepted,
 shipment_ready_date::text as ready,carrier_handover_date::text as hand,
 earliest_delivery_date::text as first,latest_delivery_date::text as last,
 configuration_version_evidence as note from internal_shipping.resolve_final_eta($1,$2,$3)`,
    [assignment, path.id, at],
  );
  assert.match(row.note, /commercial_shipping_resolved=false/);
  delete row.note;
  return row;
}
const expected = (day, first, last = first, hand = day) => ({
  status: "resolved",
  reason: "ok",
  accepted: day,
  ready: day,
  hand,
  first,
  last,
});
test("private cutoff is inclusive in Amsterdam before and after DST in spring and autumn", async (t) => {
  const db = await control();
  t.after(() => db.close());
  for (const [time, day, next, first, last] of [
    [
      "2026-03-27T15:00:00",
      "2026-03-27",
      "2026-03-30",
      "2026-03-31",
      "2026-04-01",
    ],
    [
      "2026-10-23T14:00:00",
      "2026-10-23",
      "2026-10-26",
      "2026-10-27",
      "2026-10-28",
    ],
  ]) {
    assert.deepEqual(await historical(db, time + "Z"), expected(day, next));
    assert.deepEqual(
      await historical(db, time + ".000001Z"),
      expected(next, first, last),
    );
    const hour = day.includes("03-27") ? "14" : "15";
    assert.deepEqual(
      await historical(db, next + "T" + hour + ":00:00Z"),
      expected(next, first, last),
    );
    assert.equal(
      (await historical(db, next + "T" + hour + ":00:00.000001Z")).accepted,
      first,
    );
  }
});

test("each private calendar changes only its own stage and transit counts days outside its own blackouts", async (t) => {
  const db = await control();
  t.after(() => db.close());
  const path = lane();
  const block = (calendar, date) =>
    db.run(
      "insert into public.shipping_calendar_blackout_dates(shipping_calendar_profile_id,blackout_date,reason_code) values ($1,$2,'public_holiday')",
      [calendar, date],
    );
  await block(path.originCalendar, "2026-03-27");
  assert.deepEqual(
    await historical(db),
    expected("2026-03-27", "2026-03-31", "2026-04-01", "2026-03-30"),
  );
  await block(path.transitCalendar, "2026-03-31");
  assert.deepEqual(
    await historical(db),
    expected("2026-03-27", "2026-04-01", "2026-04-02", "2026-03-30"),
  );
  await block(path.destinationCalendar, "2026-04-01");
  assert.deepEqual(
    await historical(db),
    expected("2026-03-27", "2026-04-02", "2026-04-02", "2026-03-30"),
  );
});

test("whole-package policy, tenant checks and missing lane bindings remain independent", async (t) => {
  const db = await control();
  t.after(() => db.close());
  assert.equal(
    (await historical(db, undefined, lane(3), east.assignment)).status,
    "resolved",
  );
  assert.equal(
    (await historical(db, undefined, lane(3))).reason,
    "cross_tenant_rate_card",
  );
  assert.equal(
    (await historical(db, undefined, lane(2))).reason,
    "lane_has_no_binding",
  );
  const set = (
    s,
    p = "merchant_store_sku_shipping_packages",
    key = "shipping_profile_id",
  ) => db.run(`update public.${p} set ${s} where ${key}=$1`, [west.profile]);
  await set("weight_grams=31500,length_mm=1750");
  assert.equal((await historical(db)).status, "resolved");
  for (const changes of [
    "weight_grams=31501",
    "weight_grams=500,length_mm=1751",
    "length_mm=230,width_mm=1751",
    "width_mm=230,height_mm=1751",
  ]) {
    await set(changes);
    const v = await historical(db);
    assert.equal(v.reason, "pallet_requirement_unresolved");
    assert.equal(v.first, null);
  }
  await set("height_mm=140");
  for (const [changes, reason] of [
    ["handling_class='bulky'", "ok"],
    ["pickup_only=true", "pickup_only"],
    ["pickup_only=false,dangerous_goods=true", "dangerous_goods"],
    ["dangerous_goods=false,handling_class='cold_chain'", "cold_chain"],
    [
      "handling_class='standard',oversized=true",
      "oversized_without_carrier_capability",
    ],
  ]) {
    await set(changes, "merchant_store_sku_shipping_profiles", "id");
    assert.equal((await historical(db)).reason, reason);
  }
});
test("a private calendar result on its own cannot prove packaging or a commercial route", async (t) => {
  const db = await control();
  t.after(() => db.close());
  await db.run(
    "delete from public.shipping_rate_rules where shipping_rate_lane_id=$1",
    [lane().id],
  );
  assert.equal((await historical(db)).status, "resolved");
  await db.run(
    "delete from public.merchant_store_sku_shipping_packages where shipping_profile_id=$1",
    [west.profile],
  );
  assert.equal((await historical(db)).status, "resolved");
});
