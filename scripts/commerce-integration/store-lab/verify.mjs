// Non-networked, disposable test. No connection string, local data directory
// or original migration runner is accepted.
import test from "node:test";
import { checkFacts } from "../../../apps/marketplace/src/lib/catalog/store-facts.ts";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  person,
  org,
  other,
  shop,
  second,
  foreign,
  alt,
  keyFor as key,
} from "../route-fixture/register.mjs";
const pkg = process.env.PGLITE_PACKAGE_DIR;
assert.ok(pkg);
const meta = JSON.parse(readFileSync(resolve(pkg, "package.json"), "utf8"));
assert.deepEqual([meta.name, meta.version], ["@electric-sql/pglite", "0.6.3"]);
const { PGlite } = await import(pathToFileURL(resolve(pkg, "dist/index.js")));
const base = "../../../apps/marketplace/supabase/migrations/";
function reviewed(path, digest, from, to) {
  const text = readFileSync(new URL(path, import.meta.url), "utf8");
  assert.equal(
    createHash("sha256").update(text).digest("hex"),
    digest,
    "unreviewed SQL " + path,
  );
  return from
    ? text
        .split("\n")
        .slice(from - 1, to)
        .join("\n")
    : text;
}
const oldReports = reviewed(
  base + "20260726214308_03045e91-363a-4f08-9b6c-b3bbec0edc45.sql",
  "e25ac01131718074538e86e7e4d35ca53b83e28391a47ac61f262a08c4990b38",
  111,
  309,
);
const oldHold = reviewed(
  base + "20260723211217_bdbee695-4b09-4f95-9e8d-a80f53321cd2.sql",
  "d876144524d8d37f6ed79299b2e6feb4f4507a32ba455785d611bc78111a33b9",
  114,
  124,
);
const sku = key(100000),
  product = key(200000),
  origin = key(52);
const db = new PGlite();
const sql = (text) => db.exec(text);
const query = async (text, params = []) => (await db.query(text, params)).rows;
const schema = `
 create schema auth;
 create role authenticated nologin;
 create role anon nologin;
 grant usage on schema auth to authenticated,anon;
 create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('borvat.actor',true),'')::uuid $$;
 create table company_members(company_id uuid,user_id uuid,status text);
 create table permissions(actor uuid,company_id uuid,action text);
 create function is_company_member(uuid,uuid) returns boolean language sql stable as $$
 select exists(select 1 from public.company_members where company_id=$1 and user_id=$2 and status='active') $$;
 create function company_member_has_permission(uuid,uuid,text) returns boolean language sql stable as $$
 select public.is_company_member($1,$2) and exists(select 1 from public.permissions where company_id=$1 and actor=$2 and action=$3) $$;
 create table merchant_stores(id uuid,company_id uuid,status text);
 create table catalog_skus(id uuid,product_id uuid,company_id uuid,code text,status text);
 create table catalog_products(id uuid,company_id uuid,title text,brand text,status text);
 create table inventory_balances(company_id uuid,sku_id uuid,warehouse_id uuid,location_id uuid,disposition text,quantity integer,updated_at timestamptz);
 create table inventory_reservation_headers(id uuid,company_id uuid,status text);
 create table inventory_reservation_lines(reservation_id uuid,sku_id uuid,required_base_quantity integer,consumed_quantity integer,released_quantity integer);
 create table warehouses(id uuid,company_id uuid,code text,name text);
 create table warehouse_locations(id uuid,code text);
 create table merchant_store_offer_prices(merchant_store_id uuid,catalog_sku_id uuid,destination_country_code text,currency_code text,gross_amount_minor bigint,status text,version bigint,valid_from timestamptz,valid_to timestamptz);
 alter table merchant_store_offer_prices enable row level security;
 alter table merchant_store_offer_prices force row level security;
 create table catalog_product_tax_classifications(product_id uuid,country_code text,status text,valid_from date,valid_to date);
 create table merchant_store_sku_shipping_profiles(id uuid,company_id uuid,merchant_store_id uuid,catalog_sku_id uuid,status text);
 create table merchant_store_sku_delivery_promise_assignments(company_id uuid,merchant_store_id uuid,shipping_profile_id uuid,fulfillment_origin_id uuid,delivery_promise_profile_id uuid,fulfillment_mode text,version_number integer,status text);
 create table merchant_store_sku_fulfillment_origins(shipping_profile_id uuid,fulfillment_origin_id uuid,company_id uuid,merchant_store_id uuid,status text,is_default boolean,priority integer);
 create table merchant_fulfillment_origins(id uuid,company_id uuid,merchant_store_id uuid,label text,status text);
 create table delivery_promise_profiles(id uuid,company_id uuid,merchant_store_id uuid,scope_type text,status text);
 create table delivery_promise_weekly_schedules(delivery_promise_profile_id uuid);
 create table channel_accounts(id uuid,company_id uuid,merchant_store_id uuid,provider text);
 create table channel_listings(id uuid,company_id uuid,channel_account_id uuid,sku_id uuid,offer_id uuid,units_per_offer integer,published_quantity integer);
 create table borvat_direct_listing_publications(channel_listing_id uuid,publication_status text,status_changed_at timestamptz);
 insert into company_members values ('${org}','${person}','active'),('${org}','${alt}','inactive');
 insert into permissions values ('${person}','${org}','catalog.read'),('${person}','${org}','channels.read'),('${person}','${org}','listings.read');
 insert into merchant_stores values ('${shop}','${org}','active'),('${second}','${org}','active'),('${foreign}','${other}','active');
 insert into catalog_products values ('${product}','${org}','Bureaulamp','Linde','active');
 insert into catalog_skus values ('${sku}','${product}','${org}','A','active');
 insert into catalog_skus select md5(i::text)::uuid,'${product}','${org}','X'||i,'active' from generate_series(1,305)i;
 insert into catalog_skus values ('${key(150000)}',null,'${other}','Z','active');
 insert into warehouses values ('${key(20)}','${org}','WH-A','A'),('${key(21)}','${org}','WH-B','B');
 insert into inventory_balances values
 ('${org}','${sku}','${key(20)}',null,'sellable',8,now()),
 ('${org}','${sku}','${key(21)}',null,'sellable',7,now()),
 ('${org}','${sku}','${key(21)}',null,'quarantine',3,now());
 insert into inventory_balances select company_id,id,'${key(20)}',null,'sellable',3,now() from catalog_skus where code like 'X%';
 insert into inventory_reservation_headers values ('${key(72)}','${org}','active');
 insert into inventory_reservation_lines values ('${key(72)}','${sku}',12,3,1);
 insert into merchant_store_offer_prices values
 ('${shop}','${sku}','NL','EUR',2495,'active',1,now()-interval '2 days',now()+interval '1 day'),
 ('${shop}','${sku}','BE','EUR',2795,'active',2,now()-interval '2 days',null),
 ('${shop}','${sku}','NL','EUR',9995,'active',3,now()+interval '1 day',null),
 ('${second}','${sku}','NL','EUR',1195,'active',1,now()-interval '2 days',null);
 insert into catalog_product_tax_classifications values
 ('${product}','NL','approved',current_date-2,null),
 ('${product}','FR','approved',current_date-8,current_date-2);
 insert into merchant_store_sku_shipping_profiles values ('${key(51)}','${org}','${shop}','${sku}','active');
 insert into merchant_fulfillment_origins values ('${origin}','${org}','${shop}','Depot A','active');
 insert into merchant_store_sku_fulfillment_origins values ('${key(51)}','${origin}','${org}','${shop}','active',true,1);
 insert into merchant_store_sku_delivery_promise_assignments values ('${org}','${shop}','${key(51)}','${origin}','${key(53)}','merchant_fulfilled',1,'active');
 insert into delivery_promise_profiles values ('${key(53)}','${org}','${shop}','merchant_store','active');
 insert into delivery_promise_weekly_schedules select '${key(53)}' from generate_series(1,7);
 insert into channel_accounts values ('${key(9)}','${org}','${shop}','borvat_direct'),('${key(10)}','${org}','${second}','borvat_direct');
 insert into channel_listings values ('${key(74)}','${org}','${key(9)}','${sku}',null,1,0),('${key(75)}','${org}','${key(10)}','${sku}',null,1,700);
 insert into borvat_direct_listing_publications values ('${key(74)}','not_ready',now()-interval '1 day'),('${key(75)}','published',now());
 set borvat.actor='${person}';
`;
await sql(schema);
await sql(oldHold);
await sql(oldReports);
test.after(async () => db.close());
test("unmodified legacy control exposes both row limits, wrong price window and cross-store status in the synthetic catalogue", async () => {
  const catalog = await query(
    "select * from public.seller_list_catalog($1,$2,500,0)",
    [org, shop],
  );
  assert.equal(catalog.length, 200);
  assert.equal(catalog[0].sku_id, sku);
  assert.equal(catalog[0].price_minor, 9995);
  assert.equal(catalog[0].publication_status, "published");
  assert.deepEqual([catalog[0].available, catalog[0].reserved], [15, 8]);
  const inventory = await query(
    "select * from public.seller_list_inventory($1,$2,500,0)",
    [org, shop],
  );
  assert.equal(inventory.length, 300);
  const bins = inventory.filter((r) => r.sku_id === sku);
  assert.equal(bins.length, 2);
  assert.equal(
    bins.reduce((n, r) => n + r.reserved, 0),
    16,
  );
  assert.equal(bins[0].published_quantity, 700);
});

const candidate = reviewed(
  "./seller-store-facts-v1.sql",
  "2535ce3acaa66294451506efc104faf7c780098f0ee791c0cb7094b102d8f8e3",
);
async function facts(store = shop, market = "NL", ids = [sku], owner = org) {
  const rows = await query(
    "select public.seller_store_facts_v1($1,$2,$3,$4) as page",
    [owner, store, market, ids],
  );
  return rows[0].page;
}
test("a trial can be rolled back, and the original price table still cannot be read by the caller", async () => {
  await sql("begin;" + candidate + "rollback;");
  assert.equal(
    (
      await query(
        "select to_regprocedure('public.seller_store_facts_v1(uuid,uuid,text,uuid[])') as found",
      )
    )[0].found,
    null,
  );
  await sql(candidate);
  await sql("set role authenticated");
  await assert.rejects(
    query("select * from public.merchant_store_offer_prices"),
    /permission denied/,
  );
  await sql("set role anon");
  await assert.rejects(facts(), /permission denied/);
  await sql("reset role");
});
test("one statement chooses the active EUR price for the exact shop, date and destination", async () => {
  await sql("set role authenticated");
  const nl = await facts(),
    be = await facts(shop, "BE"),
    fr = await facts(shop, "FR"),
    east = await facts(second);
  for (const [response, store, market] of [
    [nl, shop, "NL"],
    [be, shop, "BE"],
    [fr, shop, "FR"],
    [east, second, "NL"],
  ]) {
    assert.deepEqual(
      checkFacts(response, { actor: person, company: org, store }, market, [
        { sku, product },
      ]),
      response,
    );
  }
  assert.equal(nl.items[0].price_minor, 2495);
  assert.equal(nl.items[0].publication, "not_ready");
  assert.equal(nl.items[0].tax_approved, true);
  assert.ok(Date.parse(nl.items[0].price_until) > Date.parse(nl.observed));
  assert.deepEqual(nl.items[0].assignments, [
    { origin: "Depot A", mode: "merchant_fulfilled" },
  ]);
  assert.equal(be.items[0].price_minor, 2795);
  assert.equal(be.items[0].tax_approved, false);
  assert.equal(fr.items[0].price_minor, null);
  assert.equal(fr.items[0].tax_approved, false);
  assert.equal(east.items[0].price_minor, 1195);
  assert.equal(east.items[0].publication, "published");
  assert.deepEqual(east.items[0].assignments, []);
  await sql("reset role");
});
test("scope swaps, missing SKUs, a different company, repeated IDs and oversized pages fail", async () => {
  await sql("set role authenticated");
  await assert.rejects(facts(foreign), /store_unavailable/);
  await assert.rejects(facts(foreign, "NL", [sku], other), /store_unavailable/);
  await assert.rejects(facts(shop, "GB"), /invalid_selection/);
  for (const rows of [
    [],
    [sku, sku],
    [sku, null],
    [key(150000)],
    [key(150001)],
    Array(25).fill(sku),
  ]) {
    await assert.rejects(facts(shop, "NL", rows), /invalid_selection/);
  }
  await sql(
    "reset role; set borvat.actor='" + alt + "'; set role authenticated;",
  );
  await assert.rejects(facts(), /store_unavailable/);
  await sql("reset role; set borvat.actor='" + person + "';");
});
test("preserves selection order and reports no publication if listings.read is absent", async () => {
  const ids = (
    await query(
      "select id from catalog_skus where company_id=$1 order by code desc limit 24",
      [org],
    )
  ).map((r) => r.id);
  ids[2] = sku;
  await sql(
    "begin;delete from permissions where action='listings.read';set role authenticated;",
  );
  const report = await facts(shop, "NL", ids);
  assert.deepEqual(
    report.items.map((r) => r.sku),
    ids,
  );
  assert.equal(report.items[2].publication, null);
  assert.equal(report.items[2].price_minor, 2495);
  await sql("rollback;");
});
test("a changed origin, mismatched schedule or different tenant's promise cannot appear on the row", async () => {
  for (const change of [
    "update merchant_fulfillment_origins set status='inactive'",
    "update merchant_store_sku_fulfillment_origins set status='inactive'",
    "update delivery_promise_profiles set merchant_store_id='" + second + "'",
    "delete from delivery_promise_weekly_schedules",
    "update merchant_store_sku_shipping_profiles set merchant_store_id='" +
      second +
      "'",
  ]) {
    await sql("begin;" + change + ";set role authenticated;");
    assert.deepEqual((await facts()).items[0].assignments, []);
    await sql("rollback;");
  }
});
test("ambiguous prices are flagged, and a multi-unit publication never becomes a single-SKU claim", async () => {
  // Deliberately broken fixture, outside the real no-overlap constraint.
  await sql(
    "begin;insert into merchant_store_offer_prices select * from merchant_store_offer_prices where gross_amount_minor=2495;update channel_listings set units_per_offer=6;set role authenticated;",
  );
  const page = await facts();
  assert.equal(page.items[0].price_minor, null);
  assert.equal(page.items[0].price_conflict, true);
  assert.equal(page.items[0].publication, null);
  await sql("rollback;");
});
