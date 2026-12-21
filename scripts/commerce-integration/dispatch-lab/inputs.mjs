// Read only the pinned DDL, company checks and role grants in this fixture.
// No purge, identity enrollment, queue processing or supplier operation.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const snippets = [
  [
    "20260723113505_4664c694-4392-4872-8635-1d7e84fe7d3d.sql",
    "2abf03a5fbc626251344ab631c4e26c7c9b63fa96642fe24b6467e8765c95789",
    [
      [3, 3],
      [23, 33],
    ],
  ],
  [
    "20260723201307_cac97cc5-42fc-46aa-a4b6-247da16af185.sql",
    "a896eb7fa5f4343e820c783a37fcff5fccdf3a5703c016683bfc12d992acc45e",
    [
      [35, 63],
      [80, 101],
      [298, 301],
      [304, 305],
    ],
  ],
  [
    "20260723205432_8880115d-cabb-4b72-ad4a-69604973601f.sql",
    "2f2cf0414208817b4a92dda3610ce8200388f83fe2f10ab20a58043898c64fa4",
    [[10, 10]],
  ],
  [
    "20260723211753_14b2847c-774e-4459-b31d-d26561805b6b.sql",
    "43eebd18d58ff0dabfd3a49415539c1eb5b396f3bd781affe572a6909c552d9b",
    [[262, 291]],
  ],
  [
    "20260723225908_2c345c8b-3cbf-4252-80a7-766f8ea9dccc.sql",
    "7a86b0396a8aeb5e827eb9d80b5745c4785bf9a27dc1447972257bb273a08925",
    [[105, 121]],
  ],
  [
    "20260723230949_0df12683-6bb0-434c-af8c-c5eb74d9687e.sql",
    "6feec8c83f4779e9c3c4d13ee9360af32713441795e647848e5dff82ce956358",
    [[7, 125]],
  ],
  [
    "20260724003715_7e73d357-0c2e-4d9d-9140-9f9db893344e.sql",
    "5dd8c115f2d97c5ac224060b7b1e964590b226dc2b472ef8d2fdbe1d672edaa5",
    [[80, 231]],
  ],
  [
    "20260724222835_0c93a28a-8f84-4b32-b9cf-2af64605c422.sql",
    "3a3bb773baa96a8156a992b52ceddf5882dd0a054461e416e77a9b9dd734b8dd",
    [[7, 35]],
  ],
  [
    "20260731232446_f9ee9ffa-914e-4ad3-845d-40d8e570b23c.sql",
    "6af0045465a9c349c88e3b35d088e77f345d9e59236ad58f253204edca69f488",
    [
      [70, 70],
      [80, 83],
      [87, 88],
      [117, 118],
    ],
  ],
];
const hash = (body) => createHash("sha256").update(body).digest("hex");
export const original = snippets
  .flatMap(([name, digest, ranges]) => {
    const body = readFileSync(
      new URL(
        "../../../apps/marketplace/supabase/migrations/" + name,
        import.meta.url,
      ),
      "utf8",
    );
    assert.equal(
      hash(body),
      digest,
      "Check the reviewed boundaries before using this migration",
    );
    return ranges.map(([a, b]) => {
      const text = body
        .split("\n")
        .slice(a - 1, b)
        .join("\n");
      assert.ok(text.endsWith(";"), a + ".." + b);
      return text;
    });
  })
  .join("\n");

export const roles = `
create role authenticated;
create role anon;
create role service_role bypassrls;
create role dispatch_reader_v1 nologin noinherit nobypassrls;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('fixture.uid',true),'')::uuid
$$;
create function auth.role() returns text language sql stable as $$
 select nullif(current_setting('fixture.role',true),'')
$$;
grant usage on schema auth to anon,authenticated,service_role,dispatch_reader_v1;
create table public.companies(id uuid primary key);
create table public.merchant_stores(id uuid primary key,company_id uuid);
create table public.company_members(id uuid primary key,company_id uuid, user_id uuid,status text);
create table public.company_member_roles(member_id uuid,role_id uuid);
create table public.permissions(id uuid primary key,key text);
create table public.role_permissions(role_id uuid,permission_id uuid);
create table public.catalog_skus(id uuid primary key,company_id uuid);
create table public.channel_sync_runs(id uuid primary key);
create table public.inventory_reservation_allocations(id uuid primary key);
create table public.channel_imported_offers(id uuid primary key);
create table public.inventory_reservation_headers(id uuid primary key);
`;

const reviewedDigest =
  "ed4ba2c6e956d2d3e6fa39b1b660e15ac2b29ecaf4c022025d2c9d2e4d296736";
export function candidate() {
  const sql = readFileSync(
    new URL("./dispatch-v1.sql", import.meta.url),
    "utf8",
  );
  assert.equal(
    hash(sql),
    reviewedDigest,
    "Review the isolated projection before changing the digest",
  );
  return sql;
}
