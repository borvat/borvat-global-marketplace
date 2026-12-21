import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { freshPostgres } from "../disposable-postgres.mjs";
const base = "../../../apps/marketplace/supabase/migrations/";
function reviewed(path, digest, lines) {
  const content = readFileSync(new URL(path, import.meta.url), "utf8");
  assert.equal(
    createHash("sha256").update(content).digest("hex"),
    digest,
    "unreviewed SQL " + path,
  );
  return lines
    ? lines
        .map(([first, last]) =>
          content
            .split("\n")
            .slice(first - 1, last)
            .join("\n"),
        )
        .join("\n")
    : content;
}

// Exact original tables and selected final predicates only. Omitted
// functions, signup triggers, policies and platform roles are out of scope.
function originals() {
  return [
    reviewed(
      base + "20260723113505_4664c694-4392-4872-8635-1d7e84fe7d3d.sql",
      "2abf03a5fbc626251344ab631c4e26c7c9b63fa96642fe24b6467e8765c95789",
      [
        [3, 3],
        [23, 38],
        [52, 91],
        [108, 143],
      ],
    ),
    reviewed(
      base + "20260723151729_abdb9fc8-b808-4f91-84d4-975d90127826.sql",
      "08304151f0fb0a459eb2f72671fae5bf12b6fc3b73bb8f3ed04f8e5e8e5414fe",
      [[3, 3]],
    ),
    reviewed(
      base + "20260723152640_8af6146e-5348-4a7d-9a13-4d942e40c6df.sql",
      "e1086bd40079f23d0dd8432d7a7cf6555bfca583ae7c0c01ef9c18ecf33e17b9",
      [[2, 19]],
    ),
    reviewed(
      base + "20260723194859_c42c8642-3f61-477a-bf8a-8b06581de0a4.sql",
      "6bb92659d782ff6bb934ab99650b7435ad6ca987dd7d3852dc372215b1f193ec",
      [[7, 37]],
    ),
    reviewed(
      base + "20260723201307_cac97cc5-42fc-46aa-a4b6-247da16af185.sql",
      "a896eb7fa5f4343e820c783a37fcff5fccdf3a5703c016683bfc12d992acc45e",
      [[50, 63]],
    ),
    reviewed(
      base + "20260724221616_ca682252-4df7-41a0-bd5e-d6fd877ed780.sql",
      "bf90d77f8900332006533649e840abc0ba9c9bda08f3130e21fde3ce3e4c49b2",
      [[6, 78]],
    ),
    reviewed(
      base + "20260726125706_ceb5ea9d-3f8b-4368-bb2e-34bafdf4e7cb.sql",
      "f6239a9a25095db818885700c5bd10d79bc936d1d4ab1ae4bc03553150fe19d0",
      [[10, 11]],
    ),
    reviewed(
      base + "20260731235603_61a36e53-e5d9-4915-9bf3-69bd97aafd51.sql",
      "9e9d7b469e4aed302c59c6c39d2e05c0e465e169259e6b501034f1ec8ba7e62d",
      [
        [1, 1],
        [20, 47],
      ],
    ),
  ].join("\n");
}
export function id(n) {
  assert.ok(Number.isInteger(n) && n > 0 && n < 100000);
  return "86000000-0000-4000-8000-" + String(n).padStart(12, "0");
}
export const U = {
  buyer: id(1),
  other: id(2),
  seller: id(3),
  colleague: id(4),
  staff: id(5),
  reviewer: id(6),
  admin: id(7),
  external: id(8),
  service: id(9),
  affiliate: id(10),
  author: id(11),
};
export const C = {
  org: id(20),
  org2: id(21),
  external: id(22),
  shop: id(30),
  east: id(31),
  north: id(32),
  foreign: id(33),
  article: id(40),
  other: id(41),
  draft: id(42),
  receipt: id(50),
  legacy: id(51),
  line: id(60),
  split: id(61),
  unbound: id(62),
};
const seed = `
  insert into auth.users(id) values ${Object.values(U)
    .map((s) => `('${s}')`)
    .join(",")};
  insert into public.user_roles(user_id,role) select id,'buyer' from auth.users;
  insert into public.user_roles(user_id,role) values
    ('${U.seller}','seller'),('${U.external}','seller'),('${U.colleague}','seller'),
    ('${U.staff}','admin'),('${U.admin}','admin'),('${U.reviewer}','admin'),
    ('${U.service}','admin'),('${U.affiliate}','admin'),('${U.author}','admin');
  insert into public.companies(id,name,slug,owner_user_id) values
    ('${C.org}','Linde Groep','linde','${U.seller}'),
    ('${C.org2}','Noord Handel','noord','${U.seller}'),
    ('${C.external}','Zuid Groep','zuid','${U.external}');
  insert into public.company_members(company_id,user_id) values
    ('${C.org}','${U.seller}'),('${C.org}','${U.colleague}'),
    ('${C.org}','${U.affiliate}'),('${C.org2}','${U.seller}'),
    ('${C.external}','${U.external}');
  insert into public.merchant_stores (id,company_id,slug,display_name,status,support_email) values
    ('${C.shop}','${C.org}','west','Linde West','active','seller@example.invalid'),
    ('${C.east}','${C.org}','east','Linde Oost','active',null),
    ('${C.north}','${C.org2}','north','Noord Centrum','active',null),
    ('${C.foreign}','${C.external}','foreign','Zuid Buiten','active',null);
  insert into public.products(id,seller_id,title,price_cents,is_draft,stock) values
    ('${C.article}','${U.seller}','Eiken eettafel',12995,false,7),
    ('${C.other}','${U.external}','Stoel',2995,false,8),
    ('${C.draft}','${U.seller}','Privé ontwerp',13995,true,1);
  insert into public.orders(id,user_id,total_cents,status,shipping_address) values
    ('${C.receipt}','${U.buyer}',18985,'paid','{"email":"client@example.invalid","phone":"0600000001","postcode":"1000AA"}'),
    ('${C.legacy}','${U.buyer}',12995,'processing','{"email":"legacy@example.invalid"}');
  insert into public.order_items(id,order_id,product_id,seller_id,title,price_cents,quantity,status) values
    ('${C.line}','${C.receipt}','${C.article}','${U.seller}','Eiken eettafel',12995,1,'shipped'),
    ('${C.split}','${C.receipt}','${C.other}','${U.external}','Stoel',2995,2,'processing'),
    ('${C.unbound}','${C.legacy}','${C.article}','${U.seller}','Eiken eettafel',12995,1,'processing');
`;

export async function control() {
  const pg = await freshPostgres();
  const run = (text, values) => pg.pool.query(text, values);
  try {
    await run(`
      create schema auth;
      create role anon;
      create role authenticated;
      create role service_role;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('borvat.fixture_actor',true),'')::uuid
      $$;
      create function auth.role() returns text language sql stable as $$
        select nullif(current_setting('borvat.fixture_role',true),'')
      $$;
      grant usage on schema auth to anon,authenticated,service_role;
      ${originals()}
      ${seed}
    `);
    async function as(actor, fn, role = "authenticated") {
      assert.ok(["anon", "authenticated", "service_role"].includes(role));
      const conn = await pg.pool.connect();
      try {
        await conn.query("begin");
        await conn.query("set local role " + role);
        await conn.query(
          "select set_config('borvat.fixture_actor',$1,true),set_config('borvat.fixture_role',$2,true)",
          [actor ?? "", role],
        );
        const out = await fn(conn);
        await conn.query("commit");
        return out;
      } catch (e) {
        await conn.query("rollback");
        throw e;
      } finally {
        conn.release();
      }
    }
    return { ...pg, run, as };
  } catch (e) {
    await pg.close();
    throw e;
  }
}

// Nobody obtains support rights via signup or an application. These
// assignments and exact purchase bindings are invented by the lab only.
const candidateHash =
  "a04b5658190e991b4e23b0626849493264766f3b27631d37b11a9190452169f9";
export function candidate() {
  return reviewed("./support-v1.sql", candidateHash);
}
export async function provision(db) {
  await db.run(`
  insert into support_private_v1.agents(actor,customers,merchants,until_at) values
    ('${U.staff}',true,false,now()+interval '1 day'),
    ('${U.reviewer}',true,true,now()+interval '1 day'),
    ('${U.service}',false,true,now()+interval '1 day'),
    ('${U.affiliate}',true,true,now()+interval '1 day'),
    ('${U.author}',true,true,now()+interval '1 day');
  insert into support_private_v1.representatives(actor,company,shop) values
    ('${U.seller}','${C.org}','${C.shop}'),
    ('${U.seller}','${C.org}','${C.east}'),
    ('${U.seller}','${C.org2}','${C.north}'),
    ('${U.external}','${C.external}','${C.foreign}'),
    ('${U.colleague}','${C.org}','${C.shop}');
  insert into support_private_v1.bindings(kind,ref,company,shop,owner_id,receipt,product,seller,units,unit_price,label)
    values
    ('order','${C.line}','${C.org}','${C.shop}','${U.buyer}','${C.receipt}','${C.article}','${U.seller}',1,12995,'Eiken eettafel'),
    ('order','${C.split}','${C.external}','${C.foreign}','${U.buyer}','${C.receipt}','${C.other}','${U.external}',2,2995,'Stoel'),
    ('product','${C.article}','${C.org}','${C.east}',null,null,'${C.article}','${U.seller}',1,12995,'Eiken eettafel');
  `);
}
export const rpc = async (conn, actor, req) =>
  (
    await conn.query(
      "select public.support_service_v1($1::uuid,$2::jsonb) as result",
      [actor, JSON.stringify(req)],
    )
  ).rows[0].result;
export async function support() {
  const db = await control();
  try {
    await db.run(candidate());
    await provision(db);
    const call = (actor, req, claim = actor) =>
      db.as(actor, (c) => rpc(c, claim, req));
    return { ...db, call };
  } catch (e) {
    await db.close();
    throw e;
  }
}
