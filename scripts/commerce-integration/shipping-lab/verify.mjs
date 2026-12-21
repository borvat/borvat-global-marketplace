// No deployed API, login or live seller data.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  install,
  control,
  protectedDB,
  check,
  org,
  other,
  shop,
  second,
  foreign,
  person,
  admin,
  visitor,
  alt,
  sku,
  product,
  id,
  lane,
  west,
  east,
  args,
} from "./fixture.mjs";
import { candidate } from "./inputs.mjs";

async function setup(t) {
  const db = await protectedDB();
  t.after(() => db.close());
  return db;
}
const baseline = [
  {
    country: "NL",
    price: 2495,
    until: null,
    conflict: false,
    tax: true,
    step: "configured",
  },
  {
    country: "BE",
    price: 2795,
    until: null,
    conflict: false,
    tax: true,
    step: "configured",
  },
  {
    country: "DE",
    price: null,
    until: null,
    conflict: false,
    tax: false,
    step: "binding",
  },
  {
    country: "FR",
    price: null,
    until: null,
    conflict: false,
    tax: false,
    step: "lane",
  },
];
test("a single four-market observation keeps legal company, shop and product identity", async (t) => {
  const db = await setup(t);
  const first = await check(db);
  assert.deepEqual(first, {
    actor: person,
    company: org,
    store: shop,
    slug: "linde-west",
    name: "Linde West",
    mode: "barcode",
    key: args.p_key,
    observed: first.observed,
    expires: first.expires,
    item: { sku, product, code: "SKU-00000", title: "Bureaulamp" },
    markets: baseline,
  });
  const ms = Date.parse(first.expires) - Date.parse(first.observed);
  assert.ok(ms > 0 && ms <= 60000);
  const sibling = await check(db, {
    p_store: second,
    p_mode: "sku",
    p_key: "sku-00000",
  });
  assert.equal(sibling.name, "Linde Oost");
  assert.deepEqual(
    sibling.markets.map((r) => [r.price, r.step]),
    [
      [1195, "configured"],
      [null, "lane"],
      [null, "lane"],
      [null, "lane"],
    ],
  );
  const selected = await check(db, { p_company: other, p_store: foreign });
  assert.equal(selected.item, null);
  assert.deepEqual(selected.markets, []);
  assert.doesNotMatch(
    JSON.stringify(first),
    /@|PRIVATE|:(?:7823|2300)[,}]|TEST_HOME|Europe|fulfillment_|calendar_|address|support_email/i,
  );
});

test("the SQL refuses a non-fixture install and every private permission remains independent", async (t) => {
  const db = await control();
  t.after(() => db.close());
  await assert.rejects(
    db.run(candidate()),
    /isolated shipping fixture required/,
  );
  await install(db);
  const {
    rows: [owner],
  } =
    await db.run(`select pg_get_userbyid(proowner) as role,prosecdef,provolatile,proconfig
   from pg_proc where oid='public.seller_shipping_check_v1(uuid,uuid,uuid,text,text)'::regprocedure`);
  assert.deepEqual(owner, {
    role: "shipping_reader_v1",
    prosecdef: true,
    provolatile: "s",
    proconfig: [
      'search_path=""',
      "TimeZone=UTC",
      "borvat.shipping_by_id=",
      "borvat.shipping_by_code=",
    ],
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
      `select has_function_privilege($1,
     'public.seller_shipping_check_v1(uuid,uuid,uuid,text,text)','execute') as run,
     has_schema_privilege($1,'shipping_private_v1','usage') as internal,
     has_schema_privilege($1,'internal_shipping','usage') as eta,
     has_function_privilege($1,'internal_shipping.resolve_final_eta(uuid,uuid,timestamptz)','execute') as dates`,
      [role],
    );
    assert.deepEqual(rights, {
      run: ["authenticated", "shipping_reader_v1"].includes(role),
      internal: role === "shipping_reader_v1",
      eta: false,
      dates: false,
    });
    if (role !== "authenticated")
      await assert.rejects(check(db, {}, person, role), { code: "42501" });
  }
  for (const source of [
    "support_email from public.merchant_stores",
    "description from public.catalog_products",
    "label from public.merchant_fulfillment_origins",
    "postal_code from public.merchant_fulfillment_origins",
    "customer_charge_amount_minor from public.shipping_rate_rules",
    "free_above_merchandise_amount_minor from public.shipping_rate_rules",
    "blackout_date from public.shipping_calendar_blackout_dates",
    "rate_basis_points from public.tax_rate_versions",
    "id from auth.users",
  ])
    await assert.rejects(
      db.as(person, (c) => c.query("select " + source), "shipping_reader_v1"),
      { code: "42501" },
    );
  for (const name of [
    "shipping_rate_cards",
    "merchant_store_sku_shipping_packages",
    "shipping_rate_rules",
    "merchant_store_offer_prices",
    "delivery_promise_profiles",
  ]) {
    await assert.rejects(
      db.as(person, (c) => c.query("select * from public." + name)),
      { code: "42501" },
    );
    assert.deepEqual(
      (
        await db.run(
          "select has_table_privilege('shipping_reader_v1',$1,'INSERT,DELETE,UPDATE,TRUNCATE') as change",
          [name],
        )
      ).rows,
      [{ change: false }],
    );
  }
  await assert.rejects(
    db.as(person, (c) =>
      c.query("select shipping_private_v1.structure(null,null,null)"),
    ),
    { code: "42501" },
  );
  const trial = await db.as(
    alt,
    (c) => c.query("select id from public.merchant_stores"),
    "shipping_reader_v1",
  );
  assert.equal(trial.rowCount, 0);
});
test("the actor, role, membership, privilege and active store are required on every call", async (t) => {
  const db = await setup(t);
  for (const actor of [null, admin, visitor, alt, id(3000000)])
    await assert.rejects(check(db, { p_actor: actor }, actor), {
      code: "42501",
    });
  for (const spec of [
    { p_company: null },
    { p_company: other },
    { p_store: null },
    { p_store: foreign },
    { p_actor: alt },
    { p_actor: null },
  ])
    await assert.rejects(check(db, spec), { code: "42501" });
  const reset = async (sql, reverse) => {
    assert.deepEqual((await check(db)).markets, baseline);
    await db.run(sql);
    await assert.rejects(check(db), { code: "42501" });
    await db.run(reverse);
  };
  await reset(
    `update public.merchant_stores set status='suspended' where id='${shop}'`,
    `update public.merchant_stores set status='active' where id='${shop}'`,
  );
  await reset(
    `update public.company_members set status='suspended' where user_id='${person}'`,
    `update public.company_members set status='active' where user_id='${person}'`,
  );
  await reset(
    "delete from public.role_permissions",
    `insert into public.role_permissions values ('${id(61)}','${id(60)}')`,
  );
  await reset(
    `delete from public.user_roles where user_id='${person}'`,
    `insert into public.user_roles(user_id,role) values ('${person}','seller')`,
  );
});
test("GTIN forms, numeric seller codes and inactive products never collapse into another match", async (t) => {
  const db = await setup(t);
  const lookup = (p_key, p_mode = "sku") => check(db, { p_mode, p_key });
  for (const s of [
    "",
    "00000000000000",
    "036000291452",
    "00036000291453",
    "00036000291452 ",
    "0".repeat(15),
    null,
  ]) {
    await assert.rejects(lookup(s, "barcode"), { code: "22023" });
  }
  for (const key of [
    "",
    "www.shop.nl",
    "abc@abc.nl",
    "12:5",
    "-",
    " A",
    "A\n",
    "é",
    "a".repeat(121),
    null,
  ])
    await assert.rejects(lookup(key), { code: "22023" });
  for (const mode of ["gtin", "SKU", "", null])
    await assert.rejects(lookup("SKU-00000", mode), { code: "22023" });
  assert.equal((await lookup("SKU-00002")).item, null);
  assert.equal(
    (await lookup("SKU-00001")).markets.every((r) => r.step === "profile"),
    true,
  );
  await db.run("update public.catalog_skus set code=$1 where id=$2", [
    args.p_key,
    id(100001),
  ]);
  assert.equal((await lookup(args.p_key)).item.title, "Pennenbakje");
  assert.equal((await check(db)).item.title, "Bureaulamp");
  const map = (n, value) =>
    db.run(
      "insert into public.channel_ean_map(company_id,sku_id,ean) values ($1,$2,$3)",
      [org, n, value],
    );
  await map(sku, "0036000291452");
  assert.deepEqual((await check(db)).markets, baseline);
  await map(id(100001), args.p_key);
  for (const trial of [
    await check(db),
    await lookup(args.p_key),
    await lookup("SKU-00000"),
  ]) {
    assert.equal(trial.item, null);
    assert.deepEqual(trial.markets, []);
  }
  await db.run("delete from public.channel_ean_map where ean=$1", [args.p_key]);
  await map(sku, "BAD-CODE");
  assert.equal((await check(db)).item, null);
  await db.run("delete from public.channel_ean_map where ean='BAD-CODE'");
  await db.run(
    "update public.catalog_products set status='draft' where id=$1",
    [product],
  );
  assert.equal((await check(db)).item, null);
});

test("price boundaries, classification date and card changes shorten the observed result", async (t) => {
  const db = await setup(t);
  const close = async (statement, limit) => {
    const {
      rows: [at],
    } = await db.run(statement);
    const v = await check(db);
    const end = Date.parse(v.expires);
    assert.ok(
      end <= at.bound.getTime() && end - Date.parse(v.observed) <= limit,
    );
    return v;
  };
  const before = await close(
    `update public.merchant_store_offer_prices
   set valid_to=now()+interval '33 seconds' where merchant_store_id='${shop}' and destination_country_code='NL' returning valid_to as bound`,
    33000,
  );
  assert.equal(before.markets[0].price, 2495);
  assert.ok(Date.parse(before.markets[0].until) >= Date.parse(before.expires));
  await db.run(
    `update public.merchant_store_offer_prices set valid_to=now() where merchant_store_id='${shop}' and destination_country_code='NL'`,
  );
  const after = await check(db);
  assert.deepEqual(after.markets[0], { ...baseline[0], price: null });
  const future = await close(
    `insert into public.merchant_store_offer_prices(merchant_store_id,catalog_sku_id,destination_country_code,currency_code,gross_amount_minor,valid_from,status)
  values ('${shop}','${sku}','NL','EUR',9995,now()+interval '27 seconds','active') returning valid_from as bound`,
    27000,
  );
  assert.deepEqual(future.markets[0], after.markets[0]);
  await db.run(
    `update public.catalog_product_tax_classifications set valid_to=(now() at time zone 'Europe/Brussels')::date where country_code='BE'`,
  );
  const card = await close(
    `update public.shipping_rate_cards set valid_to=now()+interval '15 seconds' where id='${west.card}' returning valid_to as bound`,
    15000,
  );
  assert.deepEqual(card.markets[1], { ...baseline[1], tax: false });
  await db.run(
    "update public.shipping_rate_cards set valid_to=now() where id=$1",
    [west.card],
  );
  assert.deepEqual(
    (await check(db)).markets.map((x) => x.step),
    Array(4).fill("lane"),
  );
  assert.equal(
    (await check(db, { p_store: second })).markets[0].step,
    "configured",
  );
});

async function mutation(db, change, expected) {
  const c = await db.pool.connect();
  try {
    await c.query("begin");
    await c.query(change);
    await c.query("set local role authenticated");
    await c.query(
      "select set_config('fixture.uid',$1,true),set_config('fixture.role','authenticated',true)",
      [person],
    );
    const {
      rows: [{ view }],
    } = await c.query(
      "select public.seller_shipping_check_v1($1,$2,$3,$4,$5) as view",
      Object.values(args),
    );
    const steps =
      typeof expected === "string" ? Array(4).fill(expected) : expected;
    assert.deepEqual(
      view.markets,
      baseline.map((v, i) => ({ ...v, step: steps[i] })),
      change,
    );
  } finally {
    try {
      await c.query("rollback");
    } finally {
      c.release();
    }
  }
}

test("unresolved packaging, fulfillment and promise inputs never become an automatic commitment", async (t) => {
  const db = await setup(t);
  const update = (table, change, key = "shipping_profile_id") =>
    `update public.${table} set ${change} where ${key}='${west.profile}'`;
  const prof = (s) => update("merchant_store_sku_shipping_profiles", s, "id");
  const parcel = (s) => update("merchant_store_sku_shipping_packages", s);
  const cal = (s) =>
    `update public.delivery_promise_profiles set ${s} where id='${west.promise}'`;
  const asg = (s) =>
    update("merchant_store_sku_delivery_promise_assignments", s);
  for (const [operation, step] of [
    [prof("status='inactive'"), "profile"],
    [prof("oversized=true"), "special"],
    [prof("dangerous_goods=true"), "special"],
    [prof("pickup_only=true"), "special"],
    [prof("handling_class='cold_chain'"), "special"],
    [prof("handling_class='bulky'"), "special"],
    [prof("handling_class='fragile'"), "special"],
    [prof("handling_class='high_value'"), "special"],
    [parcel("quantity_per_package=2"), "multi"],
    [parcel("weight_grams=31501"), "special"],
    [
      parcel("weight_grams=31500,length_mm=1750"),
      ["configured", "configured", "binding", "lane"],
    ],
    [parcel("length_mm=1751"), "special"],
    [parcel("width_mm=1751"), "special"],
    [parcel("height_mm=1751"), "special"],
    [
      `insert into public.merchant_store_sku_shipping_packages(shipping_profile_id,company_id,merchant_store_id,package_number,quantity_per_package,weight_grams,length_mm,width_mm,height_mm)
    values ('${west.profile}','${org}','${shop}',2,1,500,310,220,140)`,
      "multi",
    ],
    [
      `delete from public.merchant_store_sku_shipping_packages where shipping_profile_id='${west.profile}'`,
      "package",
    ],
    [
      update("merchant_store_sku_fulfillment_origins", "status='inactive'"),
      "origin",
    ],
    [
      `update public.merchant_fulfillment_origins set status='inactive' where id='${west.origin}'`,
      "origin",
    ],
    [asg("status='inactive'"), "promise"],
    [cal("status='inactive'"), "promise"],
    [cal("timezone_name='Nowhere/Unknown'"), "schedule"],
    [
      `delete from public.delivery_promise_weekly_schedules where delivery_promise_profile_id='${west.promise}' and weekday_iso=7`,
      "schedule",
    ],
    [
      `update public.delivery_promise_weekly_schedules set accepts_orders=false,order_cutoff_local_time=null where delivery_promise_profile_id='${west.promise}'`,
      "schedule",
    ],
    [
      `update public.delivery_promise_weekly_schedules set handover_enabled=false where delivery_promise_profile_id='${west.promise}'`,
      "schedule",
    ],
  ])
    await mutation(db, operation, step);
});

test("dimensions, routes, bindings, weekdays and calendar roles have separate outcomes", async (t) => {
  const db = await setup(t);
  const x = lane();
  const rule = (s) =>
    `update public.shipping_rate_rules set ${s} where shipping_rate_lane_id='${x.id}'`;
  const service = (s) =>
    `update public.shipping_transit_time_profiles set ${s} where id='${x.transit}'`;
  const days = (s) =>
    `update public.shipping_transit_time_weekday_rules set ${s} where shipping_transit_time_profile_id='${x.transit}'`;
  const cal = (s) =>
    `update public.shipping_calendar_profiles set ${s} where id='${x.originCalendar}'`;
  const calendar = (key) =>
    `delete from public.shipping_transit_time_profile_calendars where shipping_calendar_profile_id='${key}'`;
  for (const [operation, step] of [
    [
      rule(
        "max_length_mm=310,max_height_mm=140,max_width_mm=220,billable_weight_to_grams=500",
      ),
      "configured",
    ],
    [rule("billable_weight_from_grams=500"), "configured"],
    [rule("max_length_mm=309"), "rule"],
    [rule("max_width_mm=219"), "rule"],
    [rule("max_height_mm=139"), "rule"],
    [rule("parcel_count_from=2,parcel_count_to=2"), "rule"],
    [rule("billable_weight_to_grams=499"), "rule"],
    [rule("handling_class='oversized'"), "rule"],
    [
      `delete from public.shipping_rate_rules where shipping_rate_lane_id='${x.id}'`,
      "rule",
    ],
    [
      `update public.shipping_rate_lanes set status='inactive' where id='${x.id}'`,
      "lane",
    ],
    [
      `update public.shipping_rate_lane_transit_profile_bindings set status='inactive' where shipping_rate_lane_id='${x.id}'`,
      "binding",
    ],
    [service("carrier_code='WRONG'"), "binding"],
    [service("service_code='WRONG'"), "binding"],
    [service("origin_country_code='DE'"), "binding"],
    [service("destination_country_code='DE'"), "binding"],
    [
      service("origin_scope_type='origin_country',fulfillment_origin_id=null"),
      "configured",
    ],
    [service("status='inactive'"), "binding"],
    [
      `update public.shipping_rate_lane_transit_profile_bindings set shipping_transit_time_profile_id='${lane(3).transit}' where shipping_rate_lane_id='${x.id}'`,
      "binding",
    ],
    [
      `delete from public.shipping_transit_time_weekday_rules where shipping_transit_time_profile_id='${x.transit}' and handover_weekday_iso=7`,
      "weekdays",
    ],
    [
      days(
        "handover_supported=false,transit_min_business_days=null,transit_max_business_days=null",
      ),
      "weekdays",
    ],
    [
      `update public.shipping_transit_delivery_weekdays set delivery_enabled=false where shipping_transit_time_profile_id='${x.transit}'`,
      "weekdays",
    ],
    [cal("status='inactive'"), "calendar"],
    [cal("country_code='DE'"), "calendar"],
    [cal("timezone_name='Nowhere/Missing'"), "calendar"],
    [calendar(x.originCalendar), "calendar"],
    [calendar(x.transitCalendar), "calendar"],
    [calendar(x.destinationCalendar), "calendar"],
    [
      `update public.shipping_transit_time_profile_calendars set shipping_calendar_profile_id='${lane(3).destinationCalendar}' where shipping_calendar_profile_id='${x.destinationCalendar}'`,
      "calendar",
    ],
  ])
    await mutation(db, operation, [step, "configured", "binding", "lane"]);
  await mutation(
    db,
    `update public.shipping_rate_cards set volumetric_divisor=5000 where id='${west.card}'`,
    ["volume", "volume", "volume", "lane"],
  );
  await mutation(
    db,
    `update public.shipping_transit_time_profiles set origin_scope_type='exact_origin',fulfillment_origin_id='${west.origin}' where id='${lane(1).transit}'`,
    ["configured", "binding", "binding", "lane"],
  );
});

test("the first structural tier is unambiguous or sent to review without choosing a service", async (t) => {
  const db = await setup(t);
  const add = (n, store, exact, withRule = false) => {
    const card = id(800 + n),
      road = id(900 + n),
      co = store ? `'${org}'` : "null",
      st = store ? `'${shop}'` : "null";
    return (
      `insert into public.shipping_rate_cards(id,scope_type,company_id,merchant_store_id,carrier_code,service_code,currency_code,status,valid_from)
   values ('${card}','${store ? "merchant_store" : "platform"}',${co},${st},'TEST_${n}','PARCEL','EUR','active',now()-interval '1 minute');
   insert into public.shipping_rate_lanes
   (id,shipping_rate_card_id,card_company_id,card_merchant_store_id,origin_scope_type,fulfillment_origin_id,origin_country_code,destination_country_code,status)
   values ('${road}','${card}',${co},${st},${exact ? `'exact_origin','${west.origin}'` : "'origin_country',null"},'NL','NL','active');
   ` +
      (withRule
        ? `insert into public.shipping_rate_rules(shipping_rate_lane_id,handling_class,billable_weight_from_grams,billable_weight_to_grams,customer_charge_amount_minor)
    values ('${road}','standard',0,500,700);`
        : "")
    );
  };
  const off = `update public.shipping_rate_lanes set status='inactive' where id='${lane().id}';`;
  const company = add(1, true, false);
  const platform = add(2, false, true, true);
  const nationwide = add(3, false, false);
  const checkTier = (sql, step) =>
    mutation(db, sql, [step, "configured", "binding", "lane"]);
  await checkTier(company + platform + nationwide, "configured");
  await checkTier(off + company + platform + nationwide, "rule");
  await checkTier(off + platform + nationwide, "binding");
  await checkTier(off + nationwide, "rule");
  await checkTier(off, "lane");
  await checkTier(add(4, true, true, true), "selection");
  await checkTier(off + company + add(5, true, false, true), "selection");
});

test("several eligible origins or fulfillment modes keep a decision outstanding", async (t) => {
  const db = await setup(t);
  const another = `insert into public.merchant_fulfillment_origins
    (id,company_id,merchant_store_id,origin_type,label,country_code,status)
    values ('${id(950)}','${org}','${shop}','store','PRIVATE','BE','active');
    insert into public.merchant_store_sku_fulfillment_origins
     (shipping_profile_id,fulfillment_origin_id,company_id,merchant_store_id,priority,is_default,status)
    values ('${west.profile}','${id(950)}','${org}','${shop}',2,false,'active');`;
  await mutation(db, another, "selection");
  const pp = id(951);
  const platform = `insert into public.delivery_promise_profiles
    (id,scope_type,profile_code,version_number,display_name,timezone_name,handling_business_days,status)
   values ('${pp}','platform','stocked',1,'PRIVATE','Europe/Brussels',1,'active');
   insert into public.delivery_promise_weekly_schedules
   (delivery_promise_profile_id,weekday_iso,accepts_orders,order_cutoff_local_time,handover_enabled)
   select '${pp}',day,day<=5,case when day<=5 then time '14:00' end,day<=5 from generate_series(1,7) day;
   insert into public.merchant_store_sku_delivery_promise_assignments
   (company_id,merchant_store_id,shipping_profile_id,fulfillment_origin_id,delivery_promise_profile_id,fulfillment_mode,version_number,status)
   values ('${org}','${shop}','${west.profile}','${west.origin}','${pp}','platform_fulfilled',1,'active');`;
  await mutation(db, platform, "selection");
  await mutation(
    db,
    platform +
      `update public.merchant_store_sku_delivery_promise_assignments set status='inactive' where id='${west.assignment}'`,
    baseline.map((x) => x.step),
  );
});

test("a scan stays bounded as the catalogue grows past 10000 rows", async (t) => {
  const db = await setup(t);
  const observe = async () => {
    const results = [];
    for (const key of [null, "SKU-00000", null, "sku-00000", null]) {
      const start = performance.now();
      const v = await check(db, key ? { p_mode: "sku", p_key: key } : {});
      const ms = Number((performance.now() - start).toFixed(2));
      assert.deepEqual(v.markets, baseline);
      const bytes = Buffer.byteLength(JSON.stringify(v));
      assert.ok(bytes < 1400);
      results.push({ mode: v.mode, ms, bytes });
    }
    return results;
  };
  const before = await observe();
  // Synthetic neighbours deliberately share the company and a common prefix.
  await db.run(`with more as (
    insert into public.catalog_products(company_id,title,status)
    select '${org}','Test '||n,'active' from generate_series(1,10000) n returning id,title
  ), skus as (
    insert into public.catalog_skus(company_id,product_id,code,status)
    select '${org}',id,'SKU-'||(10000+split_part(title,' ',2)::int),'active' from more returning id,code
  ), codes as (
    select id,'0802123'||right(code,5) as body from skus
  )
  insert into public.channel_ean_map(company_id,sku_id,ean)
  select '${org}',id,body||(select ((10-sum(substr(body,pos,1)::int*(case when pos%2=0 then 3 else 1 end))%10)%10) from generate_series(1,12) pos) from codes;
  analyze public.catalog_skus; analyze public.catalog_products; analyze public.channel_ean_map;`);
  const {
    rows: [row],
  } = await db.run("select count(*)::int as n from public.catalog_skus");
  assert.equal(row.n, 10053);
  const after = await observe();
  const v = await check(db, { p_mode: "sku", p_key: "SKU-20000" });
  assert.equal(v.item.title, "Test 10000");
  assert.equal(v.markets[0].step, "profile");
  t.diagnostic(
    JSON.stringify({
      before: { rows: 53, results: before },
      after: { rows: row.n, results: after },
    }),
  );
  let maxRead = 0;
  for (const [mode, code] of [
    ["barcode", args.p_key],
    ["sku", "sku-00000"],
    ["barcode", "00000040000022"],
    ["sku", "sku-20000"],
    ["sku", "missing"],
  ]) {
    const visits = await db.as(person, async (c) => {
      const stats = async () =>
        (
          await c.query(`select relname as source,seq_tup_read::int as sequential,idx_tup_fetch::int as indexed
        from pg_stat_xact_user_tables
        where schemaname='public' and relname in ('catalog_skus','catalog_products','channel_ean_map')
        order by relname`)
        ).rows;
      const base = await stats();
      await c.query("select public.seller_shipping_check_v1($1,$2,$3,$4,$5)", [
        person,
        org,
        shop,
        mode,
        code,
      ]);
      return (await stats()).map((row, i) => {
        assert.equal(row.source, base[i].source);
        const sequential = row.sequential - base[i].sequential,
          indexed = row.indexed - base[i].indexed;
        assert.ok(sequential >= 0 && indexed >= 0);
        return { source: row.source, sequential, indexed };
      });
    });
    t.diagnostic(JSON.stringify({ mode, code, visits }));
    assert.equal(visits.length, 3);
    for (const entry of visits)
      maxRead = Math.max(maxRead, entry.sequential + entry.indexed);
  }
  assert.ok(
    maxRead < 200,
    "lookup should not scan a 10053-row catalogue: " + maxRead,
  );
});

test("caller settings cannot select an unrelated item or survive as an internal lookup on a pooled connection", async (t) => {
  const db = await setup(t);
  await db.as(person, async (c) => {
    const settings =
      "select current_setting('borvat.shipping_by_id',true) as id,current_setting('borvat.shipping_by_code',true) as code";
    await c.query(
      "select set_config('borvat.shipping_by_id','malformed',true),set_config('borvat.shipping_by_code','sku-00001',true)",
    );
    const before = (await c.query(settings)).rows;
    const call = async (input) => {
      const {
        rows: [row],
      } = await c.query(
        "select public.seller_shipping_check_v1($1,$2,$3,$4,$5) as view",
        Object.values({ ...args, ...input }),
      );
      assert.deepEqual((await c.query(settings)).rows, before);
      return row.view;
    };
    assert.deepEqual((await call({})).markets, baseline);
    assert.equal(
      (await call({ p_mode: "sku", p_key: "sku-00001" })).item.title,
      "Pennenbakje",
    );
    assert.equal((await call({ p_mode: "sku", p_key: "missing" })).item, null);
    assert.equal(
      (await call({ p_company: other, p_store: foreign })).item,
      null,
    );
    assert.deepEqual((await call({})).markets, baseline);
    await c.query("savepoint invalid");
    await assert.rejects(call({ p_actor: visitor }), { code: "42501" });
    await c.query("rollback to savepoint invalid");
    assert.deepEqual((await c.query(settings)).rows, before);
    assert.deepEqual((await call({})).markets, baseline);
  });
  const blocked = await db.as(
    alt,
    async (c) => {
      await c.query(
        "select set_config('borvat.shipping_by_id',$1,true),set_config('borvat.shipping_by_code','sku-00000',true)",
        [sku],
      );
      return c.query("select id from public.catalog_skus where company_id=$1", [
        org,
      ]);
    },
    "shipping_reader_v1",
  );
  assert.equal(blocked.rowCount, 0);
});
