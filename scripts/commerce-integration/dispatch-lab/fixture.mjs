// A fresh native cluster and test memberships, with no supplied database URLs.
import assert from "node:assert/strict";
import { freshPostgres } from "../disposable-postgres.mjs";
import {
  keyFor as id,
  person,
  alt,
  org,
  other,
  shop,
  second,
  foreign,
  direct,
} from "../route-fixture/register.mjs";
import { roles, original, candidate } from "./inputs.mjs";

export { id, person, alt, org, other, direct };
export const C = {
  first: id(300),
  linked: id(301),
  private: id(302),
  abroad: id(303),
  paused: id(304),
  team: id(75),
  assistant: id(76),
};
export const u = {
  visitor: id(3),
  admin: id(99),
  operator: id(74),
  inactive: id(70),
};
const actors = [person, alt, ...Object.values(u)];
export const sources = [
  ["channel_orders", "buyer_email"],
  ["channel_order_inbox", "raw_payload"],
  ["channel_order_lines", "exception_reason"],
  ["channel_order_events", "payload"],
  ["channel_shipments", "last_error"],
  ["channel_shipment_events", "metadata"],
  ["shipment_outbox_events", "payload"],
  ["shipment_outbox_dead_letters", "last_error"],
];

const seed = `
insert into auth.users values ${actors.map((a) => "('" + a + "')").join(",")};
insert into public.user_roles(user_id,role) select id,'seller' from auth.users where id not in ('${u.admin}','${u.visitor}');
insert into public.user_roles(user_id,role) values ('${u.admin}','admin'),('${u.visitor}','buyer');
insert into public.companies values ('${org}'),('${other}');
insert into public.merchant_stores values ('${shop}','${org}'),('${second}','${org}'),('${foreign}','${other}');
insert into public.company_members values
  ('${id(50)}','${org}','${person}','active'),('${id(51)}','${other}','${person}','active'),
  ('${id(52)}','${org}','${alt}','active'),('${id(53)}','${org}','${u.operator}','active'),
  ('${id(54)}','${org}','${u.inactive}','suspended'),('${id(55)}','${org}','${u.visitor}','active'),
  ('${id(56)}','${org}','${u.admin}','active');
insert into public.permissions values ('${id(60)}','orders.read'),('${id(61)}','channels.read'),('${id(62)}','catalog.read');
insert into public.role_permissions select '${C.team}',id from public.permissions;
insert into public.role_permissions values ('${C.assistant}','${id(61)}');
insert into public.company_member_roles select id,case when user_id='${u.operator}' then '${C.assistant}'::uuid else '${C.team}'::uuid end from public.company_members;
insert into public.channel_accounts(id,company_id,provider,display_name,external_account_id,control_state,status,merchant_store_id) values
  ('${C.first}','${org}','bol','desk@private.invalid','NOT-SHARED','read_only_import','active',null),
  ('${C.linked}','${org}','bol','Second','hidden-2','read_only_import','active',null),
  ('${C.private}','${org}','bol','Private','hidden-3','read_only_import','active',null),
  ('${C.paused}','${org}','bol','Paused','hidden-4','paused','inactive',null),
  ('${direct}','${org}','borvat_direct','Linde',null,'paused','draft','${shop}'),
  ('${C.abroad}','${other}','bol','Other','hidden-5','read_only_import','active',null);
insert into public.catalog_skus values ('${id(100000)}','${org}'),('${id(100001)}','${org}'),('${id(100002)}','${other}');
insert into public.channel_ean_map(company_id,sku_id,ean) values
 ('${org}','${id(100000)}','036000291452'),
 ('${org}','${id(100001)}','4006381333931'),
 ('${other}','${id(100002)}','4006381333931');
insert into public.inventory_reservation_allocations values ('${id(200)}');
`;

export async function control() {
  const pg = await freshPostgres();
  const run = (text, values) => pg.pool.query(text, values);
  try {
    await run(roles);
    await run(original);
    await run(seed);
    async function as(actor, fn, role = "authenticated") {
      assert.ok(
        [
          "anon",
          "authenticated",
          "service_role",
          "dispatch_reader_v1",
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

// The eight protected columns intentionally contain the same synthetic marker.
// All references are local UUIDs. No real address, tracking data or external ID.
const marker = "dispatch-test@private.invalid";
const uid = (prefix) =>
  `('32000000-0000-4000-8000-' || lpad((${prefix} + i)::text,12,'0'))::uuid`;
export const line = (i) => id(1100000 + i);
export const order = (i) => id(1000000 + i);
export const parcel = (i) => id(1200000 + i);
export async function examples(db, count = 31, channel = C.first) {
  const orgId = channel === C.abroad ? other : org;
  const offset = [C.first, C.linked, C.private, C.abroad].indexOf(channel);
  assert.ok(
    Number.isInteger(count) && count > 0 && count <= 5100 && offset >= 0,
  );
  const lo = offset * 10000 + 1,
    hi = offset * 10000 + count;
  const kind = `((i-1)%10)`;
  const sample = `from generate_series(${lo},${hi}) i`;
  const refs = `'${orgId}', '${channel}'`;
  const ts = `('2026-12-01 10:00:00Z'::timestamptz + interval '1 minute' * (i-${lo}))`;
  const code = orgId === other ? id(100002) : id(100000);
  await db.run(`
  insert into public.channel_orders(id,company_id,channel_account_id,bol_order_id,order_placed_at,buyer_email,last_observed_at)
   select ${uid(1000000)},${refs},'PRIVATE-'||i,${ts},'${marker}',${ts}+interval '1 minute' ${sample};
  insert into public.channel_order_lines(id,company_id,channel_account_id,order_id,bol_order_item_id,bol_offer_id,ean,quantity,unit_price_cents,fulfilment_method,sku_id,status,exception_reason)
   select ${uid(1100000)},${refs},${uid(1000000)},'PRIVATE-item-'||i,'PRIVATE-offer-'||i,
    case when ${kind}=0 then 'bad@private.invalid' when ${kind}=4 then '4006381333932'
      when ${kind}=3 then '4006381333931' when ${kind}=2 then '00036000291452'
      when '${orgId}'='${other}' then '4006381333931' else '036000291452' end,
    i%3+1,770,(case when ${kind}=1 then 'FBB' else 'FBR' end)::public.p4_fulfilment_method,
    case when ${kind}=0 then null else '${code}'::uuid end,
    (case ${kind} when 0 then 'exception_offer_not_linked' when 1 then 'exception_fbb'
      when 2 then 'pending_reservation' when 3 then 'reserved' when 4 then 'cancelled'
      else 'shipped' end)::public.p4_order_line_status,'${marker}' ${sample};
  insert into public.channel_shipments(id,company_id,channel_account_id,channel_order_line_id,allocation_id,transporter_code,track_and_trace,status,last_error,shipped_at,bol_confirmed_at,terminal_at)
   select ${uid(1200000)},${refs},${uid(1100000)},'${id(200)}','TEST','TEST-PRIVATE',
    case ${kind} when 7 then 'bol_confirmed' when 8 then 'delivered' when 9 then 'returned' else 'pending_bol_confirmation' end,
    '${marker}',${ts}+interval '15 minutes',case when ${kind}>=7 then ${ts}+interval '20 minutes' end,
    case when ${kind}>=8 then ${ts}+interval '1 day' end
   ${sample} where ${kind}>=5;
  insert into public.shipment_outbox_events(id,company_id,channel_account_id,channel_shipment_id,event_kind,payload,status,last_error)
   select ${uid(1300000)},${refs},${uid(1200000)},'bol.shipment.confirm',
    jsonb_build_object('sample','${marker}'),case ${kind} when 5 then 'pending' when 6 then 'dead' else 'succeeded' end,'${marker}'
   ${sample} where ${kind}>=5;
  insert into public.channel_order_inbox(company_id,channel_account_id,provider,bol_order_id,raw_payload)
   values(${refs},'bol','SAMPLE',jsonb_build_object('sample','${marker}'));
  insert into public.channel_order_events(order_line_id,company_id,event_type,payload)
   values('${line(lo)}','${orgId}','demo',jsonb_build_object('sample','${marker}'));
  insert into public.channel_shipment_events(shipment_id,company_id,to_status,source,metadata)
   select ${uid(1200000)},'${orgId}','pending_bol_confirmation','worker',jsonb_build_object('sample','${marker}') ${sample} where ${kind}=5;
  insert into public.shipment_outbox_dead_letters(original_event_id,company_id,channel_account_id,channel_shipment_id,event_kind,payload,attempts,last_error)
   select ${uid(1300000)},${refs},${uid(1200000)},'bol.shipment.confirm','{}',1,'${marker}' ${sample} where ${kind}=6;
  `);
}
export async function controlCounts(db, actor) {
  return db.as(actor, async (c) => {
    const counts = [];
    for (const [name, col] of sources) {
      const result = await c.query(
        `select count(*)::int as n from public.${name} where ${col}::text like $1`,
        ["%" + marker + "%"],
      );
      counts.push(result.rows[0].n);
    }
    return counts;
  });
}

export function install(db, { rollback = false } = {}) {
  return transaction(
    db,
    async (c) => {
      await c.query("set local borvat.fixture='dispatch-native-test-v1'");
      await c.query(candidate());
      for (const [a, company, channel, slot] of [
        [person, org, C.first, 1],
        [person, org, C.linked, 2],
        [person, org, C.paused, 3],
        [person, org, direct, 4],
        [person, other, C.abroad, 1],
        [alt, org, C.private, 3],
        ...Object.values(u).map((a) => [a, org, C.first, 1]),
      ]) {
        await c.query(
          "insert into dispatch_private_v1.assignments values ($1,$2,$3,$4,now()+interval '1 hour')",
          [a, company, channel, slot],
        );
      }
    },
    rollback,
  );
}
export async function transaction(db, execute, rollback = false) {
  const c = await db.pool.connect();
  try {
    await c.query("begin");
    const result = await execute(c);
    await c.query(rollback ? "rollback" : "commit");
    return result;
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
export const signature =
  "public.seller_dispatch_v1(uuid,uuid,uuid,text,text,integer,text)";
export function dispatch(
  db,
  {
    user = person,
    actor = user,
    company = org,
    account = null,
    group = "all",
    gtin = null,
    page = 1,
    revision = null,
    role = "authenticated",
  } = {},
) {
  return db.as(
    user,
    async (c) =>
      (
        await c.query(
          "select public.seller_dispatch_v1($1,$2,$3,$4,$5,$6,$7) as body",
          [actor, company, account, group, gtin, page, revision],
        )
      ).rows[0].body,
    role,
  );
}
