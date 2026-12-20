// Load only the pinned catalogue, role, proposal and decision sections into
// disposable PostgreSQL. There are no connection strings or remote adapters.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { priceScenario } from "../../../packages/markets/price-scenario.mjs";

const pkg = process.env.PGLITE_PACKAGE_DIR;
assert.ok(pkg, "Local PGlite package required");
const meta = JSON.parse(readFileSync(resolve(pkg, "package.json"), "utf8"));
assert.equal(meta.name, "@electric-sql/pglite");
assert.equal(meta.version, "0.6.3");
const { PGlite } = await import(pathToFileURL(resolve(pkg, "dist/index.js")));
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
const source = [
  reviewed(
    base + "20260723113505_4664c694-4392-4872-8635-1d7e84fe7d3d.sql",
    "2abf03a5fbc626251344ab631c4e26c7c9b63fa96642fe24b6467e8765c95789",
    [
      [3, 3],
      [22, 38],
      [51, 91],
    ],
  ),
  reviewed(
    base + "20260723151729_abdb9fc8-b808-4f91-84d4-975d90127826.sql",
    "08304151f0fb0a459eb2f72671fae5bf12b6fc3b73bb8f3ed04f8e5e8e5414fe",
    [
      [1, 51],
      [90, 116],
    ],
  ),
  reviewed(
    base + "20260723152640_8af6146e-5348-4a7d-9a13-4d942e40c6df.sql",
    "e1086bd40079f23d0dd8432d7a7cf6555bfca583ae7c0c01ef9c18ecf33e17b9",
    [
      [1, 13],
      [62, 134],
    ],
  ),
  reviewed(
    base + "20260723201307_cac97cc5-42fc-46aa-a4b6-247da16af185.sql",
    "a896eb7fa5f4343e820c783a37fcff5fccdf3a5703c016683bfc12d992acc45e",
    [
      [35, 48],
      [239, 294],
      [298, 299],
      [308, 309],
    ],
  ),
];
const candidate = reviewed(
  "./record-product-suggestion-v1.sql",
  "3f00af1aff7c5d890eea5cc72ecdd15fe7ae465679b195aa3b19cd806df91644",
);
const id = (n) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [a, b, buyer, product, other] = [1, 2, 3, 4, 5].map(id);
const version = "2026-12-01T10:06:08.321476Z";
const fixture = `
 create role anon;
 create role authenticated;
 create role service_role bypassrls;
 create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$
   select nullif(current_setting('fixture.uid',true),'')::uuid
 $$;
 create function auth.role() returns text language sql stable as $$
   select current_setting('fixture.role',true)
 $$;
 grant usage on schema auth to anon,authenticated,service_role;
 insert into auth.users values ('${a}'),('${b}'),('${buyer}');
`;
const seed = `insert into public.user_roles (user_id,role) values
 ('${a}','seller'),('${b}','seller'),('${buyer}','buyer');
 insert into public.products(id,seller_id,title,price_cents,updated_at,is_active,is_draft)
 values ('${product}','${a}','Lamp',2495,'${version}',false,true),
 ('${other}','${b}','Lamp',2495,'${version}',true,false);`;

test("proposal recording and the original seller decision on in-memory PostgreSQL", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const rows = async (q, values) => (await db.query(q, values)).rows;
  const one = async (...args) => (await rows(...args))[0];
  const actor = (uid = a, role = "authenticated") =>
    db.exec(
      `reset role; set role ${role};set fixture.uid='${uid}';set fixture.role='${role}';`,
    );
  const offer = {
    id: product,
    kind: "title",
    version,
    before: { value: "Lamp" },
    after: { value: "Lamp met klem" },
    note: null,
  };
  const send = async (changes = {}) => {
    const args = { ...offer, ...changes };
    const row = await one(
      "select public.record_product_suggestion_v1($1,$2,$3,$4,$5,$6) as result",
      [
        args.id,
        args.version,
        args.kind,
        JSON.stringify(args.before),
        JSON.stringify(args.after),
        args.note,
      ],
    );
    return row.result;
  };
  const decide = async (id, accept) =>
    (
      await one(
        "select public.decide_product_suggestion($1,$2,null) as result",
        [id, accept],
      )
    ).result;
  const list = () =>
    rows("select id,status from public.product_suggestions order by id");
  const article = () =>
    one(
      "select title,description,price_cents,is_active,is_draft from public.products where id=$1",
      [product],
    );
  const raw = () =>
    rows(
      `insert into public.product_suggestions(seller_id,product_id,suggestion_type,suggested_value)
 values ($1,$2,'title','{"value":"Lamp met klem"}') returning id`,
      [a, product],
    );
  await db.exec(fixture);
  for (const sql of source) await db.exec(sql);
  await db.exec(seed);
  await actor();
  const initial = await article();
  await t.test(
    "the original authenticated role cannot insert even its own suggestion",
    async () => {
      await assert.rejects(raw, { code: "42501" });
      await assert.rejects(send(), { code: "42883" });
      assert.deepEqual(await list(), []);
    },
  );
  await t.test(
    "rolling back removes the candidate, the pending row and its decision",
    async () => {
      await db.exec("reset role;begin");
      await db.exec(candidate);
      await actor();
      const s = await send();
      assert.equal((await decide(s.id, true)).accepted, true);
      assert.equal((await article()).title, "Lamp met klem");
      await db.exec("rollback");
      await actor();
      assert.deepEqual(await list(), []);
      await assert.rejects(send(), { code: "42883" });
      assert.deepEqual(await article(), initial);
    },
  );
  await db.exec("reset role");
  await db.exec(candidate);
  await t.test(
    "anonymous, service, buyer and other seller calls cannot write or read the first seller's private draft",
    async () => {
      for (const [uid, role] of [
        ["", "anon"],
        [a, "service_role"],
        [buyer, "authenticated"],
      ]) {
        await actor(uid, role);
        await assert.rejects(send(), { code: "42501" });
      }
      await actor(b);
      await assert.rejects(send(), /not available/);
      assert.equal(await article(), undefined);
      await actor();
      await assert.rejects(send({ id: other }), /not available/);
      await assert.rejects(raw, { code: "42501" });
      assert.deepEqual(await list(), []);
    },
  );
  await t.test(
    "invalid versions, values and notes leave no suggestion",
    async () => {
      for (const args of [
        { version: "2026-12-01T10:06:08.321475Z" },
        { version: null },
        { kind: "new_product" },
        { before: { value: "Lamp 2" } },
        { after: { value: "Lamp" } },
        { after: { value: "Lamp", status: "accepted" } },
        { after: { value: "a@example.invalid" } },
        { note: "https://example.invalid" },
        { after: { value: "A".repeat(201) } },
        { after: null },
        { kind: null },
      ]) {
        await assert.rejects(send(args));
      }
      assert.deepEqual(await list(), []);
    },
  );
  await t.test(
    "retry and rejection do not change any product fields or re-open an old decision",
    async () => {
      const saved = await send();
      assert.deepEqual(saved, {
        status: "pending",
        reused: false,
        id: saved.id,
      });
      assert.deepEqual(await send(), { ...saved, reused: true });
      assert.deepEqual(await list(), [{ id: saved.id, status: "pending" }]);
      assert.deepEqual(await article(), initial);
      await actor(b);
      assert.deepEqual(await list(), []);
      await assert.rejects(decide(saved.id, true), /not your suggestion/);
      await actor();
      assert.deepEqual(await decide(saved.id, false), {
        ok: true,
        accepted: false,
        applied: {},
      });
      await assert.rejects(decide(saved.id, true), /already decided/);
      await assert.rejects(send(), /already decided/);
      assert.deepEqual(await article(), initial);
    },
  );

  const scenario = {
    purchaseCents: 1000,
    shippingCents: 350,
    storageCents: 35,
    returnsCents: 65,
    otherCents: 20,
    feeBase: "gross",
    feeBps: 1000,
    vatBps: 2100,
    targetBps: 2000,
  };
  const pricing = (patch = {}) => {
    const basis = { ...scenario, ...patch };
    const floor = priceScenario(basis, 2495).minimum.priceCents;
    return {
      kind: "price",
      before: { price_cents: 2495, scenario: basis, model: "pack-eur-v1" },
      after: { price_cents: floor, price_floor_cents: floor },
    };
  };
  await t.test(
    "integer prices and explicit fees, valid margins for both bases, no leaked cost in approval log",
    async () => {
      const price = pricing();
      assert.equal(price.after.price_cents, 2620);
      const broken = (patch) => ({
        ...price,
        before: { ...price.before, scenario: { ...scenario, ...patch } },
      });
      for (const args of [
        broken({ vatBps: 3001 }),
        broken({ feeBps: null }),
        broken({ purchaseCents: "1000" }),
        broken({ storageCents: -1 }),
        broken({ otherCents: undefined }),
        broken({ extra: true }),
        broken({ feeBase: "unknown" }),
        { ...price, after: { price_cents: 2619, price_floor_cents: 2619 } },
        { ...price, after: { price_cents: 2620, price_floor_cents: 2541 } },
        { ...price, before: { ...price.before, price_cents: 2496 } },
        { ...price, after: { price_cents: 2495, price_floor_cents: 2495 } },
      ])
        await assert.rejects(send(args));
      const otherBasis = await send(pricing({ feeBase: "net" }));
      assert.equal((await decide(otherBasis.id, false)).accepted, false);
      const prior = await send({
        kind: "description",
        before: { value: null },
        after: { value: "Voor op je bureau." },
      });
      const created = await send(price);
      assert.deepEqual(await send(price), { ...created, reused: true });
      assert.deepEqual(await article(), initial);
      const accepted = await decide(created.id, true);
      assert.deepEqual(accepted, {
        ok: true,
        accepted: true,
        applied: { price_cents: 2620 },
      });
      assert.deepEqual(await article(), { ...initial, price_cents: 2620 });
      await assert.rejects(decide(created.id, true), /already decided/);
      await assert.rejects(decide(prior.id, true), /modified/);
      assert.equal((await decide(prior.id, false)).accepted, false);
      await assert.rejects(send(price), /not available/);
      const logs = await rows(
        "select input_summary,output_summary from public.agent_audit_log",
      );
      assert.equal(logs.length, 4);
      assert.doesNotMatch(
        JSON.stringify(logs),
        /purchase|scenario|storage|returnsCents|otherCents/i,
      );
    },
  );
});
