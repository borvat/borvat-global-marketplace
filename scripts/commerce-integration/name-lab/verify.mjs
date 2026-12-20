// Consent and visibility checks use only disposable, in-memory PostgreSQL.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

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
      [3, 38],
      [51, 91],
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
    [[3, 13]],
  ),
  reviewed(
    base + "20260724003715_7e73d357-0c2e-4d9d-9140-9f9db893344e.sql",
    "5dd8c115f2d97c5ac224060b7b1e964590b226dc2b472ef8d2fdbe1d672edaa5",
    [[5, 8]],
  ),
  reviewed(
    base + "20260731235603_61a36e53-e5d9-4915-9bf3-69bd97aafd51.sql",
    "9e9d7b469e4aed302c59c6c39d2e05c0e465e169259e6b501034f1ec8ba7e62d",
    [[1, 12]],
  ),
  reviewed(
    base + "20261217250000_borvat_first_merchant_approval_gate.sql",
    "5e9a7ff2c6f9bbd1c208f148bfee18c1bd1dc881e48e318589a67354c3ea3458",
    [[12, 95]],
  ),
];
const id = (n) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [a, b, buyer, p1, p2, company, other] = [1, 2, 3, 4, 5, 6, 7].map(id);
const stamp = "2026-12-01T10:06:08.321476Z";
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
 create table public.company_members(user_id uuid,company_id uuid,status text);
 create table public.seller_applications(company_id uuid,status text);
 create table public.company_legal_identities(company_id uuid,verification_status text);
 insert into public.company_members values ('${a}','${company}','active'),('${b}','${other}','active');
 insert into public.seller_applications values ('${company}','approved'),('${other}','approved');
 insert into public.company_legal_identities values ('${company}','approved'),('${other}','approved');
`;
const seed = `
 insert into public.profiles(id,email,full_name,seller_shop_name,updated_at) values
 ('${a}','first@example.invalid','Owner One','Legacy','${stamp}'),
 ('${b}','second@example.invalid','Owner Two',null,'${stamp}'),
 ('${buyer}','buyer@example.invalid','Buyer Private','Buyer Shop','${stamp}');
 insert into public.user_roles (user_id,role) values
 ('${a}','seller'),('${b}','seller'),('${buyer}','buyer');
 insert into public.products(id,seller_id,title,price_cents,is_active,is_draft)
 values ('${p1}','${a}','Lamp',2495,true,false), ('${p2}','${b}','Lampje',1195,false,true);
`;
async function setup(t) {
  const db = new PGlite();
  t.after(() => db.close());
  const rows = async (q, values) => (await db.query(q, values)).rows;
  const one = async (...args) => (await rows(...args))[0];
  const actor = async (uid = a, role = "authenticated") => {
    assert.ok(
      [a, b, buyer, ""].includes(uid) &&
        ["authenticated", "anon", "service_role"].includes(role),
    );
    await db.exec(
      `reset role;set role ${role};set fixture.uid='${uid}';set fixture.role='${role}'`,
    );
  };
  await db.exec(fixture);
  for (const section of source) await db.exec(section);
  await db.exec(seed);
  return { db, rows, one, actor };
}

test("original controls show an approved product and hide its private seller profile from third parties", async (t) => {
  const { rows, actor } = await setup(t);
  for (const [uid, role] of [
    ["", "anon"],
    [buyer, "authenticated"],
    [b, "authenticated"],
  ]) {
    await actor(uid, role);
    assert.deepEqual(
      await rows("select id from public.products where seller_id=$1", [a]),
      [{ id: p1 }],
    );
    assert.deepEqual(
      await rows(
        "select id,seller_shop_name from public.profiles where id=$1",
        [a],
      ),
      [],
    );
    assert.deepEqual(
      await rows("select email,full_name from public.profiles where id=$1", [
        a,
      ]),
      [],
    );
  }
  await actor(a);
  assert.deepEqual(
    await rows("select id,seller_shop_name from public.profiles where id=$1", [
      a,
    ]),
    [{ id: a, seller_shop_name: "Legacy" }],
  );
  assert.deepEqual(
    await rows("select email,full_name from public.profiles where id=$1", [
      buyer,
    ]),
    [],
  );
});

test("public names require a separate choice, ownership, approval and a published listing", async (t) => {
  const { db, rows, one, actor } = await setup(t);
  const candidate = reviewed(
    "./name-consent-v1.sql",
    "a4d1ac7367266be1b2653cd0663ce981f59891ee6ef2d742703a6431fb993221",
  );
  await db.exec(candidate);
  const see = (ids = [a, b, buyer]) =>
    rows("select * from public.public_seller_names_v1($1::uuid[])", [ids]);
  const state = async () =>
    (await one("select public.seller_name_state_v1() as s")).s;
  const display = (name = "Étoile & Zo B.V.") => ({ seller_shop_name: name });
  const named = (id = a, name) => ({ id, ...display(name) });
  const change = (
    value,
    { id = a, previous = "Legacy", revision = 0, seen = stamp } = {},
  ) =>
    one(
      "select public.seller_set_public_name_v1($1,$2,$3,$4,$5::jsonb) as receipt",
      [id, previous, seen, revision, JSON.stringify(value)],
    );
  const privateState = async (id) =>
    one(
      "select seller_shop_name as previous,updated_at::text as seen from public.profiles where id=$1",
      [id],
    );
  const admin = async (sql) => db.exec("reset role;" + sql);
  const denied = async (p) =>
    assert.rejects(p, (e) => ["42501", "22023", "40001"].includes(e.code));
  await t.test(
    "no backfill from any historical field, no raw consent read and no anonymous changes",
    async () => {
      await actor("", "anon");
      assert.deepEqual(await see(), []);
      await denied(rows("select * from public.seller_name_choices_v1"));
      await denied(state());
      await denied(change(display()));
      await actor(buyer);
      assert.deepEqual(await see(), []);
      await denied(change(display()));
      await denied(change(display(), { id: buyer, previous: "Buyer Shop" }));
      await denied(rows("select * from public.seller_name_choices_v1"));
      await actor(a);
      assert.deepEqual(await state(), {
        id: a,
        revision: 0,
        chosen: null,
        eligible: true,
        visible: false,
      });
      await denied(
        rows("insert into public.seller_name_choices_v1 values($1,$2,$3)", [
          a,
          "Unauthorised",
          1,
        ]),
      );
    },
  );
  await t.test(
    "exact profile, full timestamp, revision and contact-free trading name before consent",
    async () => {
      await actor(a);
      await denied(change(display(), { id: b, previous: null }));
      await denied(change(display(), { previous: "Changed" }));
      await denied(change(display(), { seen: "2026-12-01T10:06:08.321Z" }));
      await denied(change(display(), { revision: 1 }));
      for (const invalid of [
        "owner one",
        "Owner  One",
        "BORVAT",
        "Borvat Service",
        " www.test",
        "a@example.invalid",
        "test.nl",
        "Shop +31 12345678",
        "a\nb",
        "A".repeat(81),
        "",
        "<b>Shop</b>",
        "Shop at mail dot nl",
        "Order 0 1 2 3 4 5 6",
        2345,
      ]) {
        await denied(change(display(invalid)));
      }
      await denied(change({ ...display(), email: "private" }));
      await denied(change({}));
      assert.deepEqual(await see(), []);
      assert.equal((await privateState(a)).previous, "Legacy");
      assert.equal((await state()).revision, 0);
    },
  );
  await t.test(
    "public reply carries just matching seller IDs and names. The buyer profile remains private",
    async () => {
      await actor(a);
      await change(display());
      assert.deepEqual(await state(), {
        id: a,
        revision: 1,
        chosen: display().seller_shop_name,
        eligible: true,
        visible: true,
      });
      await denied(change(display("Contradiction")));
      assert.equal(
        (await privateState(a)).previous,
        display().seller_shop_name,
      );
      for (const [uid, role] of [
        ["", "anon"],
        [a, "authenticated"],
        [b, "authenticated"],
        [buyer, "authenticated"],
      ]) {
        await actor(uid, role);
        assert.deepEqual(await see(), [named()]);
        assert.deepEqual(await see([buyer, b]), []);
        if (uid !== a)
          assert.deepEqual(
            await rows("select * from public.profiles where id=$1", [a]),
            [],
          );
        if (uid !== buyer)
          assert.deepEqual(
            await rows(
              "select email,full_name from public.profiles where id=$1",
              [buyer],
            ),
            [],
          );
      }
      for (const invalid of [
        [],
        [a, a],
        [null, a],
        null,
        Array.from({ length: 51 }, (_, i) => id(i + 1)),
      ])
        await denied(see(invalid));
    },
  );
  await t.test(
    "draft-only shops stay hidden, approval changes take effect and the account controls just its own label",
    async () => {
      await actor(b);
      await change(display("Lampenhuis"), { id: b, previous: null });
      assert.deepEqual(await see(), [named()]);
      assert.equal((await state()).visible, false);
      await admin(
        `update public.products set is_active=true,is_draft=false where id='${p2}'`,
      );
      await actor("", "anon");
      assert.deepEqual(await see([b, a]), [named(b, "Lampenhuis"), named()]);
      await admin(
        `update public.company_legal_identities set verification_status='rejected' where company_id='${other}'`,
      );
      await actor(b);
      assert.deepEqual(await see(), [named()]);
      assert.equal((await state()).eligible, false);
      await denied(
        change(display("Other Name"), {
          id: b,
          revision: 1,
          ...(await privateState(b)),
        }),
      );
      await admin(`update public.company_legal_identities set verification_status='approved';
       update public.company_members set status='inactive' where user_id='${b}'`);
      await actor(b);
      assert.deepEqual(await see(), [named()]);
      await admin(`update public.company_members set status='active';
       update public.seller_applications set status='submitted' where company_id='${other}'`);
      await actor(b);
      assert.deepEqual(await see(), [named()]);
      await admin(`update public.seller_applications set status='approved';
       delete from public.user_roles where user_id='${b}'`);
      await actor(b);
      assert.deepEqual(await see(), [named()]);
      await change(display(null), {
        id: b,
        revision: 1,
        ...(await privateState(b)),
      });
      assert.equal((await state()).chosen, null);
      await admin(
        `insert into public.user_roles(user_id,role)values('${b}','seller')`,
      );
      await actor(b);
      assert.deepEqual(await see(), [named()]);
    },
  );
  await t.test(
    "editing a private profile never publishes the new value, and stale tabs cannot undo withdrawal",
    async () => {
      await actor(a);
      const v1 = { ...(await privateState(a)), revision: 1 };
      await rows(
        "update public.profiles set seller_shop_name='Private' where id=$1",
        [a],
      );
      assert.deepEqual(await see(), []);
      await denied(change(display("Old tab"), v1));
      const observed = { ...(await privateState(a)), revision: 1 };
      await change(display("Linde Noord"), observed);
      assert.deepEqual(await see(), [named(a, "Linde Noord")]);
      const second = { ...(await privateState(a)), revision: 2 };
      await change(display(null), second);
      await denied(change(display("Old tab"), second));
      assert.deepEqual(await state(), {
        id: a,
        chosen: null,
        revision: 3,
        visible: false,
        eligible: true,
      });
      await rows(
        "update public.profiles set seller_shop_name='Linde Noord' where id=$1",
        [a],
      );
      assert.deepEqual(await see(), []);
    },
  );
  await t.test(
    "public trading names preserve accents, punctuation and writing systems without interpreting a word as contact",
    async () => {
      await actor(a);
      let revision = 3;
      for (const name of [
        "Étoile & Zo B.V.",
        "L'Étape",
        "Le Point de Vue",
        "Käthe & Söhne",
        "Bureau 42",
        "Coöperatie Utrecht",
        "Studio + Licht",
        "العالم للتجارة",
      ]) {
        await change(display(name), {
          ...(await privateState(a)),
          revision: revision++,
        });
        assert.deepEqual(await see(), [named(a, name)]);
      }
    },
  );
});
