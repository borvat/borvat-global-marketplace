// The disposable harness reads only the listed ranges. It does not import data,
// apply complete migration history or enable hosted fulfillment procedures.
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
    [
      [9, 38],
      [42, 63],
    ],
  ],
  [
    "20260723225908_2c345c8b-3cbf-4252-80a7-766f8ea9dccc.sql",
    "7a86b0396a8aeb5e827eb9d80b5745c4785bf9a27dc1447972257bb273a08925",
    [[105, 121]],
  ],
  [
    "20260724221616_ca682252-4df7-41a0-bd5e-d6fd877ed780.sql",
    "bf90d77f8900332006533649e840abc0ba9c9bda08f3130e21fde3ce3e4c49b2",
    [[6, 78]],
  ],
  [
    "20260726093908_70ac2449-599a-4444-b350-4ff5d05feee5.sql",
    "7a692224613281c9d24296d3cd14aa15a1a6f43f37e8c679f811734e943091e0",
    [
      [10, 10],
      [15, 34],
      [57, 100],
      [110, 153],
    ],
  ],
  [
    "20260726101032_8e632f41-8849-45ed-9592-f6b38b9172d9.sql",
    "a1f4c11a8ab2456543dc788cefac9d6a8e7654e621fce8386b3edb877347f53c",
    [
      [7, 51],
      [255, 263],
    ],
  ],
  [
    "20260726125706_ceb5ea9d-3f8b-4368-bb2e-34bafdf4e7cb.sql",
    "f6239a9a25095db818885700c5bd10d79bc936d1d4ab1ae4bc03553150fe19d0",
    [
      [10, 190],
      [240, 252],
    ],
  ],
  [
    "20260726135031_079b314e-4bf1-4e75-a591-87fb9a91809d.sql",
    "d69edf42ec977bd97ce35cfe9c3601b0eff543a0f71c6dffdb9f16dc42b9cfd1",
    [
      [11, 161],
      [386, 398],
    ],
  ],
  [
    "20260726142003_e576889e-9353-41da-a6e3-f226363e43a3.sql",
    "dd599edd2e478e2bffd10cb030c398de1d370b33611da2da5c0cb69a9157e681",
    [
      [13, 125],
      [356, 365],
    ],
  ],
  [
    "20260726145235_3f228759-0ea6-4096-add6-0fc7592c05e4.sql",
    "bd42afda47103a6272dc3b19ee44df6ebfd0b759713bf4d8944541ba44e204ab",
    [
      [9, 92],
      [285, 289],
    ],
  ],
  [
    "20260726150928_f60ba0f7-8276-41e9-a2a1-4f35f5718452.sql",
    "6acd4baba868e94e68f9210758d25bf1c240b76b8736f492dc2efbca8d3698b8",
    [
      [7, 202],
      [568, 579],
    ],
  ],
  [
    "20260726160351_66a1da93-1b4b-46e3-a65f-8783e23a15f7.sql",
    "68875ce6e4f749f4397a897ac57a81740e320a4ec174f8eeabe10673926fe699",
    [
      [8, 42],
      [326, 327],
    ],
  ],
  [
    "20260726162558_35b31159-1fb7-4617-9bc1-a0228707d217.sql",
    "2a9e36ee609142b749a1307f7d30dafce7ddd09b0604af6cacb8f4e9d31888ce",
    [[3, 531]],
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
create role postgres nologin noinherit;
create role sandbox_exec nologin;
create role authenticated;
create schema extensions;
set search_path = public,extensions;
create role anon;
create role service_role bypassrls;
create role shipping_reader_v1 nologin noinherit nobypassrls;
create schema auth;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('fixture.uid',true),'')::uuid
$$;
create function auth.role() returns text language sql stable as $$
 select nullif(current_setting('fixture.role',true),'')
$$;
grant usage on schema auth to anon,authenticated,service_role,shipping_reader_v1;
create table public.companies(id uuid primary key);
create table public.company_members(id uuid primary key,company_id uuid, user_id uuid,status text);
create table public.company_member_roles(member_id uuid,role_id uuid);
create table public.permissions(id uuid primary key,key text);
create table public.role_permissions(role_id uuid,permission_id uuid);
create table public.categories(id uuid primary key);
create table public.warehouses(id uuid primary key, company_id uuid);
create table public.warehouse_locations(id uuid primary key, warehouse_id uuid);
`;

const reviewedDigest =
  "434d675774b82798abb6e91f4a8af9a16f834a6ef31c3dd78f301ff376cd7bd6";
export function candidate() {
  const sql = readFileSync(
    new URL("./shipping-check-v1.sql", import.meta.url),
    "utf8",
  );
  assert.equal(
    hash(sql),
    reviewedDigest,
    "Review the isolated projection before changing the digest",
  );
  return sql;
}
