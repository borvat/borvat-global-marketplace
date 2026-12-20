/** Reviewed allowlist, no Supabase connection, local in-memory PostgreSQL only. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { createSupabaseInventoryReservations } from "../../../packages/commerce-server/inventory-reservations.mjs";
import {
  paymentHarness,
  cart,
  checkout,
} from "../../../tests/commerce-server/_payments-support.mjs";
import {
  stock,
  privacy,
  candidate,
  companyA,
  companyB,
  fixture,
  seed,
} from "./inputs.mjs";

const pkg = process.env.PGLITE_PACKAGE_DIR;
assert.ok(
  pkg,
  "Point PGLITE_PACKAGE_DIR to the local @electric-sql/pglite 0.6.3 package",
);
const meta = JSON.parse(readFileSync(resolve(pkg, "package.json"), "utf8"));
assert.equal(meta.name, "@electric-sql/pglite");
assert.equal(meta.version, "0.6.3");
const { PGlite } = await import(pathToFileURL(resolve(pkg, "dist/index.js")));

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
        await rows(
          "select 1 from pg_namespace where nspname='inventory_private_v2'",
        ),
        [],
      );
      assert.deepEqual(
        await rows(
          "select 1 from pg_trigger where tgname='order_inventory_binding_v2'",
        ),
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
        "close",
        "close",
        "release",
        "release",
      ]);
      assert.deepEqual(
        store.inventoryRows(id).map((r) => r.status),
        ["released", "released"],
      );
      await assert.rejects(
        call("reserve", { ...line, orderId: id }),
        /inventory_order_closed/,
      );
    },
  );
});
