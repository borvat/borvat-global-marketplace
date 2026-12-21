// Every scenario owns a new private cluster. No external connection string.
import assert from "node:assert/strict";
import { freshPostgres } from "../disposable-postgres.mjs";
import {
  keyFor as id,
  storeSample,
  person,
  alt,
  org,
  other,
  shop,
  second,
  foreign,
} from "../route-fixture/register.mjs";
import { roles, original, candidate } from "./inputs.mjs";

export { id, person, alt, org, other, shop, second, foreign };
export const admin = id(310),
  visitor = id(311);
export const sku = id(100000),
  product = id(200000);
export const west = {
  store: shop,
  origin: id(501),
  profile: id(502),
  promise: id(503),
  assignment: id(504),
  card: id(505),
};
export const east = {
  store: second,
  origin: id(511),
  profile: id(512),
  promise: id(513),
  assignment: id(514),
  card: id(515),
};
export const lane = (seq = 0) => ({
  id: id(530 + seq),
  transit: id(540 + seq),
  originCalendar: id(550 + seq),
  transitCalendar: id(560 + seq),
  destinationCalendar: id(570 + seq),
});
const seed = `
insert into auth.users values ('${person}'),('${alt}'),('${admin}'),('${visitor}');
insert into public.user_roles(user_id,role) values
 ('${person}','seller'),('${alt}','seller'),('${admin}','admin'),('${visitor}','buyer');
insert into public.companies values ('${org}'),('${other}');
insert into public.company_members values
 ('${id(50)}','${org}','${person}','active'),('${id(51)}','${other}','${person}','active'),
 ('${id(52)}','${org}','${alt}','active'),('${id(53)}','${org}','${visitor}','active');
insert into public.permissions values ('${id(60)}','catalog.read');
insert into public.role_permissions values ('${id(61)}','${id(60)}');
insert into public.company_member_roles select id,'${id(61)}' from public.company_members where user_id<>'${alt}';
`;
async function catalogue(connection) {
  const { tables } = storeSample(53);
  for (const name of [
    "merchant_stores",
    "catalog_products",
    "catalog_skus",
    "channel_ean_map",
  ]) {
    const rows = tables[name],
      columns = Object.keys(rows[0]);
    assert.ok(columns.every((key) => /^[a-z_]+$/.test(key)));
    const values = [];
    const fields = rows
      .map(
        (row) =>
          "(" +
          columns.map((key) => "$" + values.push(row[key])).join(",") +
          ")",
      )
      .join(",");
    await connection.query(
      `insert into public.${name}(${columns.join(",")}) values ${fields}`,
      values,
    );
  }
  await connection.query(`
  insert into public.tax_categories(id,code,label) values ('${id(70)}','test','local only');
  insert into public.tax_rate_versions(country_code,tax_category_id,rate_basis_points,valid_from,status,approved_by,approved_at)
    select country,'${id(70)}',2300,'2026-01-01','approved','${admin}',now() from unnest(array['NL','BE','DE','FR']) country;
  insert into public.catalog_product_tax_classifications(product_id,country_code,tax_category_id,valid_from,status,approved_by,approved_at)
    select '${product}',country,'${id(70)}','2026-01-01','approved','${admin}',now() from unnest(array['NL','BE']) country;
  insert into public.merchant_store_offer_prices(merchant_store_id,catalog_sku_id,destination_country_code,currency_code,gross_amount_minor,valid_from,status) values
    ('${shop}','${sku}','NL','EUR',2495,'2026-01-01','active'),
    ('${shop}','${sku}','BE','EUR',2795,'2026-01-01','active'),
    ('${second}','${sku}','NL','EUR',1195,'2026-01-01','active');
  `);
}
function profile({ store, origin, profile, promise, assignment, card }) {
  return `
insert into public.merchant_fulfillment_origins
 (id,company_id,merchant_store_id,origin_type,label,country_code,postal_code,status)
 values ('${origin}','${org}','${store}','store','Depot PRIVATE','NL','0137 PRIVATE','active');
insert into public.merchant_store_sku_shipping_profiles
 (id,company_id,merchant_store_id,catalog_sku_id,status)
 values ('${profile}','${org}','${store}','${sku}','active');
insert into public.merchant_store_sku_shipping_packages
 (shipping_profile_id,company_id,merchant_store_id,package_number,quantity_per_package,weight_grams,length_mm,width_mm,height_mm)
 values ('${profile}','${org}','${store}',1,1,500,310,220,140);
insert into public.merchant_store_sku_fulfillment_origins
 (shipping_profile_id,fulfillment_origin_id,company_id,merchant_store_id,priority,is_default,status)
 values ('${profile}','${origin}','${org}','${store}',1,true,'active');
insert into public.delivery_promise_profiles
 (id,scope_type,company_id,merchant_store_id,profile_code,version_number,display_name,timezone_name,handling_business_days,status)
 values ('${promise}','merchant_store','${org}','${store}','test_home',1,'PRIVATE','Europe/Amsterdam',0,'active');
insert into public.delivery_promise_weekly_schedules
 (delivery_promise_profile_id,weekday_iso,accepts_orders,order_cutoff_local_time,handover_enabled)
 select '${promise}',day,day<=5,case when day<=5 then time '16:00' end,day<=5 from generate_series(1,7) day;
insert into public.merchant_store_sku_delivery_promise_assignments
 (id,company_id,merchant_store_id,shipping_profile_id,fulfillment_origin_id,delivery_promise_profile_id,fulfillment_mode,version_number,status)
 values ('${assignment}','${org}','${store}','${profile}','${origin}','${promise}','merchant_fulfilled',1,'active');
insert into public.shipping_rate_cards
 (id,scope_type,company_id,merchant_store_id,carrier_code,service_code,currency_code,status,valid_from)
 values ('${card}','merchant_store','${org}','${store}','TEST','HOME','EUR','active','2026-01-01');
`;
}

function route(config, k, destination, { exact = true, bind = true } = {}) {
  const x = lane(k);
  const { store, origin, card } = config;
  const direction = exact
    ? `'exact_origin','${origin}'`
    : "'origin_country',null";
  const code = "parcel_" + k;
  return (
    `
insert into public.shipping_rate_lanes
 (id,shipping_rate_card_id,card_company_id,card_merchant_store_id,origin_scope_type,fulfillment_origin_id,origin_country_code,destination_country_code,status)
 values ('${x.id}','${card}','${org}','${store}',${direction},'NL','${destination}','active');
insert into public.shipping_rate_rules
 (shipping_rate_lane_id,handling_class,billable_weight_from_grams,billable_weight_to_grams,parcel_count_from,parcel_count_to,customer_charge_amount_minor)
 values ('${x.id}','standard',0,31500,1,1,7823);
` +
    (!bind
      ? ""
      : `
insert into public.shipping_transit_time_profiles
 (id,scope_type,company_id,merchant_store_id,profile_code,version_number,carrier_code,service_code,origin_scope_type,fulfillment_origin_id,origin_country_code,destination_country_code,status)
 values ('${x.transit}','merchant_store','${org}','${store}','${code}',1,'TEST','HOME',${direction},'NL','${destination}','active');
insert into public.shipping_transit_time_weekday_rules
 (shipping_transit_time_profile_id,handover_weekday_iso,handover_supported,transit_min_business_days,transit_max_business_days)
 select '${x.transit}',w,w<=5,case when w<=5 then 1 end,case when w<=5 then 2 end from generate_series(1,7) w;
insert into public.shipping_transit_delivery_weekdays
 (shipping_transit_time_profile_id,delivery_weekday_iso,delivery_enabled)
 select '${x.transit}',w,w<=5 from generate_series(1,7) w;
insert into public.shipping_rate_lane_transit_profile_bindings
 (shipping_rate_lane_id,shipping_transit_time_profile_id,version_number,status)
 values ('${x.id}','${x.transit}',1,'active');
insert into public.shipping_calendar_profiles
 (id,scope_type,company_id,merchant_store_id,calendar_code,version_number,calendar_type,country_code,timezone_name,status)
 values ('${x.originCalendar}','merchant_store','${org}','${store}','${code}_out',1,'origin_handover','NL','Europe/Amsterdam','active'),
        ('${x.transitCalendar}','merchant_store','${org}','${store}','${code}_via',1,'carrier_transit',null,'Europe/Amsterdam','active'),
        ('${x.destinationCalendar}','merchant_store','${org}','${store}','${code}_in',1,'destination_delivery','${destination}','Europe/${destination === "BE" ? "Brussels" : "Amsterdam"}','active');
insert into public.shipping_transit_time_profile_calendars
 (shipping_transit_time_profile_id,shipping_calendar_profile_id,calendar_role)
 select '${x.transit}',id,calendar_type from public.shipping_calendar_profiles
 where id in ('${x.originCalendar}','${x.transitCalendar}','${x.destinationCalendar}');
`)
  );
}
export async function control() {
  const pg = await freshPostgres();
  const run = (text, values) => pg.pool.query(text, values);
  try {
    const connection = await pg.pool.connect();
    try {
      await connection.query(roles);
      await connection.query(original);
      await connection.query(seed);
      await catalogue(connection);
      await connection.query(profile(west) + profile(east));
      await connection.query(
        route(west, 0, "NL") +
          route(west, 1, "BE", { exact: false }) +
          route(west, 2, "DE", { bind: false }) +
          route(east, 3, "NL"),
      );
    } finally {
      connection.release();
    }
    async function as(actor, fn, role = "authenticated") {
      assert.ok(
        [
          "anon",
          "authenticated",
          "service_role",
          "shipping_reader_v1",
          "sandbox_exec",
        ].includes(role),
      );
      const c = await pg.pool.connect();
      try {
        await c.query("begin read only");
        await c.query("set local role " + role);
        await c.query(
          "select set_config('fixture.uid',$1,true),set_config('fixture.role',$2,true)",
          [actor ?? "", role],
        );
        const out = await fn(c);
        await c.query("commit");
        return out;
      } catch (e) {
        await c.query("rollback");
        throw e;
      } finally {
        c.release();
      }
    }
    return { ...pg, run, as };
  } catch (e) {
    await pg.close();
    throw e;
  }
}

export async function install(db) {
  const c = await db.pool.connect();
  try {
    await c.query("begin");
    await c.query("set local borvat.fixture='shipping-native-test-v1'");
    await c.query(candidate());
    await c.query("commit");
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}
export async function protectedDB() {
  const db = await control();
  try {
    await install(db);
    return db;
  } catch (e) {
    await db.close();
    throw e;
  }
}
export const args = {
  p_actor: person,
  p_company: org,
  p_store: shop,
  p_mode: "barcode",
  p_key: "00036000291452",
};
export async function check(
  db,
  overrides = {},
  actor = person,
  role = "authenticated",
) {
  const { p_actor, p_company, p_store, p_mode, p_key } = {
    ...args,
    ...overrides,
  };
  return db.as(
    actor,
    async (c) => {
      const {
        rows: [row],
      } = await c.query(
        "select public.seller_shipping_check_v1($1,$2,$3,$4,$5) as view",
        [p_actor, p_company, p_store, p_mode, p_key],
      );
      return row.view;
    },
    role,
  );
}
