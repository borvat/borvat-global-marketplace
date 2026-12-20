// Shared, checksum-pinned inputs for the two local SQL engines only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const base = "../../../apps/marketplace/supabase/migrations/";
const reviewed = new Map([
  [
    base + "20261217130000_borvat_unified_inventory.sql",
    "ef04ebf4ba790c52f0f4a6d217f71020aea33f42cd44daf8d74dbe07ebc375ad",
  ],
  [
    base + "20261217200000_borvat_inventory_public_privacy.sql",
    "346cbce310b6a6b9ff0774745111622b786f33a9716006c9f4e1a2d65d57ee9d",
  ],
  [
    "./order-inventory-v2.sql",
    "1ff68822183fbcd5ff12e5427d4c65b50453ec5b8bf772918a42527ef6823672",
  ],
]);
const [stock, privacy, candidate] = [...reviewed].map(([path, hash]) => {
  const sql = readFileSync(new URL(path, import.meta.url), "utf8");
  assert.equal(
    createHash("sha256").update(sql).digest("hex"),
    hash,
    "unreviewed SQL " + path,
  );
  return sql;
});
const companyA = "00000000-0000-4000-8000-000000000001";
const companyB = "00000000-0000-4000-8000-000000000002";
const fixture = `
  create role anon;
  create role authenticated;
  -- Model the server-only role for the test observer. The browser roles
  -- above have normal row policies and are exercised independently.
  create role service_role bypassrls;
  create schema auth;
  create table auth.users(id uuid primary key);
  create function auth.role() returns text language sql stable as $$
    select current_setting('fixture.role',true)
  $$;
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('fixture.uid',true),'')::uuid
  $$;
  grant usage on schema auth to anon,authenticated,service_role;
  create function public.reels_is_admin() returns boolean language sql as $$select false$$;
  create table public.product_reels(
    id uuid primary key, seller_id uuid, offer_id text, status text, price_cents_snapshot integer,
    offer_state text, current_price_cents integer, stock_quantity integer, offer_state_checked_at timestamptz);
  create table public.seller_commerce_identities(seller_id uuid,commerce_seller_id text,active boolean);
  insert into auth.users values ('${companyA}'),('${companyB}');
  insert into public.seller_commerce_identities values
    ('${companyA}','seller-a',true),('${companyB}','seller-b',true);
  insert into public.product_reels(id,seller_id,offer_id,status,price_cents_snapshot)
    values (gen_random_uuid(),'${companyA}','demo-offer-1','published',2000);
`;
const seed = `
  insert into public.offer_inventory_snapshots(
    seller_id,commerce_seller_id,product_id,offer_id,sku_id,variant_name,
    pack_quantity,price_cents,on_hand_quantity,offer_state)
    values ('${companyA}','seller-a','prd_001','demo-offer-1','TEST-C1','M',1,2000,2,'published'),
           ('${companyB}','seller-b','prd_001','demo-offer-alternative','TEST-C1','M',1,2000,2,'published'),
           ('${companyB}','seller-b','prd_001','draft','TEST-C1','M',1,2000,20,'draft');
`;

export { stock, privacy, candidate, companyA, companyB, fixture, seed };
