/** Reviewed allowlist, no Supabase connection, local in-memory PostgreSQL only. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { createSupabaseInventoryReservations } from "../../../packages/commerce-server/inventory-reservations.mjs";
import {
  paymentHarness,
  cart,
  checkout,
} from "../../../tests/commerce-server/_payments-support.mjs";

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
    "b0322eabd17d384b38e7b7902bb253d8e511c771f42feeeea261f818d3cc2d77",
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
const pkg = process.env.PGLITE_PACKAGE_DIR;
assert.ok(
  pkg,
  "Point PGLITE_PACKAGE_DIR to the local @electric-sql/pglite 0.6.3 package",
);
const meta = JSON.parse(readFileSync(resolve(pkg, "package.json"), "utf8"));
assert.equal(meta.name, "@electric-sql/pglite");
assert.equal(meta.version, "0.6.3");
const { PGlite } = await import(pathToFileURL(resolve(pkg, "dist/index.js")));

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

test("stock and payment boundary against ephemeral PostgreSQL", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const rows = async (q, args) => (await db.query(q, args)).rows;
  const snapshot = () =>
    rows(`select offer_id,on_hand_quantity,reserved_quantity from
    public.offer_inventory_snapshots where offer_state='published' order by offer_id`);
  const role = (r, uid = companyA) =>
    db.exec(
      `reset role; set role ${r}; set fixture.role='${r}'; set fixture.uid='${uid}';`,
    );
  await db.exec(fixture);
  await db.exec(stock);
  await db.exec(privacy);
  await db.exec(seed);
  const before = await snapshot();
  const statement =
    "select public.order_inventory_v2($1,$2::jsonb,$3::uuid,$4) as receipt";
  const line = {
    orderId: "order1",
    offerId: "demo-offer-1",
    sellerId: "seller-a",
    productId: "prd_001",
    skuId: "TEST-C1",
    packQuantity: 1,
    quantity: 2,
    expectedPriceCents: 2000,
  };
  const call = async (action, data = line, id = null, ttl = 900) =>
    (await rows(statement, [action, JSON.stringify(data), id, ttl]))[0].receipt;
  await t.test(
    "rollback removes the candidate and the synthetic reservation in one transaction",
    async () => {
      await db.exec("begin");
      await db.exec(candidate);
      await role("service_role");
      assert.equal((await call("reserve")).status, "active");
      await db.exec("rollback");
      assert.deepEqual(await snapshot(), before);
      assert.deepEqual(
        await rows("select 1 from pg_proc where proname='order_inventory_v2'"),
        [],
      );
      assert.deepEqual(
        await rows("select 1 from public.offer_inventory_reservations"),
        [],
      );
      await db.exec(candidate);
    },
  );
  await t.test(
    "browser roles cannot reserve or read private snapshots across companies",
    async () => {
      for (const r of ["anon", "authenticated"]) {
        await role(r);
        await assert.rejects(call("reserve"), /permission denied/);
        const visible = await rows(
          "select * from public.offer_inventory_public",
        );
        assert.equal(visible.length, 2);
        for (const field of [
          "seller_id",
          "on_hand_quantity",
          "reserved_quantity",
          "low_stock_threshold",
        ])
          assert.equal(field in visible[0], false);
      }
      const mine = await rows(
        "select offer_id from public.offer_inventory_snapshots",
      );
      assert.deepEqual(mine, [{ offer_id: line.offerId }]);
      await role("service_role");
      await db.exec("set fixture.role='authenticated'");
      await assert.rejects(call("reserve"), /order_server_only/);
      await role("service_role");
    },
  );
  await t.test(
    "wrong seller, offer, product, SKU, pack, price or quantity cannot take stock",
    async () => {
      for (const patch of [
        { sellerId: "seller-b" },
        { offerId: "demo-offer-alternative" },
        { productId: "other" },
        { skuId: "other" },
        { packQuantity: 2 },
        { expectedPriceCents: 1999 },
        { quantity: 0 },
        { buyerId: companyB },
      ])
        await assert.rejects(
          call("reserve", { ...line, ...patch }),
          /binding_changed|price_changed|request_invalid/,
        );
      assert.deepEqual(await snapshot(), before);
    },
  );
  await t.test(
    "same-key lookup, last two units, replay, eventual expiry and promotion resumption",
    async () => {
      const held = await call("reserve");
      assert.equal((await call("lookup")).id, held.id);
      assert.equal((await call("reserve")).id, held.id);
      assert.equal(await call("lookup", { ...line, orderId: "other" }), null);
      await assert.rejects(
        call("reserve", { ...line, orderId: "other" }),
        /out_of_stock/,
      );
      await assert.rejects(
        call("release", { ...line, orderId: "other" }, held.id),
        /not_found/,
      );
      await assert.rejects(
        call("commit", { ...line, quantity: 1 }, held.id),
        /key_conflict/,
      );
      assert.deepEqual(
        await rows("select active,reason from public.reel_promotion_pauses"),
        [{ active: true, reason: "out_of_stock" }],
      );
      await role("authenticated", companyB);
      assert.deepEqual(
        await rows("select * from public.offer_inventory_reservations"),
        [],
      );
      await role("service_role");
      await db.exec(
        "update public.offer_inventory_reservations set expires_at=now()-interval '1 second'",
      );
      assert.equal((await call("commit", line, held.id)).status, "expired");
      const fresh = await call("reserve");
      assert.notEqual(fresh.id, held.id);
      for (let i = 0; i < 2; i++)
        assert.equal(
          (await call("commit", line, fresh.id)).status,
          "committed",
        );
      assert.equal((await snapshot())[0].on_hand_quantity, 0);
      for (let i = 0; i < 2; i++)
        assert.equal(
          (await call("release", line, fresh.id)).status,
          "released",
        );
      assert.deepEqual(await snapshot(), before);
      assert.deepEqual(
        await rows("select active from public.reel_promotion_pauses"),
        [{ active: false }],
      );
    },
  );
  await t.test(
    "order server through the real bridge with only transport substituted, including a lost reply",
    async (t) => {
      const { store, guest } = paymentHarness(t);
      const calls = [];
      let lose = true;
      store.inventoryReservations = createSupabaseInventoryReservations({
        url: "https://stock.example.test",
        serviceRoleKey: "sb_secret_test",
        requireBoundLine: true,
        fetchImpl: async (url, init) => {
          assert.equal(
            url,
            "https://stock.example.test/rest/v1/rpc/order_inventory_v2",
          );
          assert.equal(init.redirect, "error");
          const { p_action, p_line, p_reservation_id, p_ttl_seconds } =
            JSON.parse(init.body);
          calls.push(p_action);
          const data = await call(
            p_action,
            p_line,
            p_reservation_id,
            p_ttl_seconds,
          );
          if (lose) {
            lose = false;
            throw new Error("transport interrupted after write");
          }
          return { ok: true, json: async () => data };
        },
      });
      const quote = await store.quote(guest, cart);
      const { id } = store.place(guest, {
        quoteId: quote.id,
        checkout,
        idempotencyKey: "database-lab",
      });
      await assert.rejects(
        store.reserveOrder(guest, id),
        /RESERVATION_NOT_CONFIRMED/,
      );
      assert.deepEqual(calls, ["reserve", "lookup", "release"]);
      assert.deepEqual(await snapshot(), before);
      const order = await store.reserveOrder(guest, id);
      assert.ok(order.portions.every((p) => p.state === "reserved"));
      assert.deepEqual(
        (await snapshot()).map((r) => r.on_hand_quantity),
        [0, 0],
      );
      await store.cancelUnpaid(guest, id);
      assert.deepEqual(await snapshot(), before);
      assert.deepEqual(calls.slice(3), [
        "reserve",
        "reserve",
        "commit",
        "commit",
        "release",
        "release",
      ]);
    },
  );
});
