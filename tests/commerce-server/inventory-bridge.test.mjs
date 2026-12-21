import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createSupabaseInventoryReservations,
  inventoryReservationsFromEnv,
} from "../../packages/commerce-server/inventory-reservations.mjs";

const line = Object.freeze({
  orderId: "order-1",
  offerId: "offer-x",
  expectedPriceCents: 1500,
  sellerId: "shop-1",
  productId: "sku-parent",
  skuId: "box-3",
  packQuantity: 3,
  quantity: 1,
});
const proof = {
  id: "hold-1",
  order_id: "order-1",
  offer_id: "offer-x",
  price_cents: 1500,
  commerce_seller_id: "shop-1",
  product_id: "sku-parent",
  sku_id: "box-3",
  pack_quantity: 3,
  quantity: 1,
  status: "active",
  expires_at: "2026-12-20T13:02:01.123456+00:00",
};
const url = "https://inventory.example.test";
const fake = (result, ok = true) =>
  createSupabaseInventoryReservations({
    url,
    serviceRoleKey: "test-value",
    requireBoundLine: true,
    fetchImpl: async () => ({ ok, json: async () => result }),
  });

test("no accidental downgrade, remote plain HTTP, userinfo, query or credential forwarding", async () => {
  assert.throws(
    () =>
      inventoryReservationsFromEnv({
        BORVAT_INVENTORY_RESERVATIONS: "supabse",
      }),
    /INVALID_/,
  );
  for (const endpoint of [
    "http://inventory.example.test",
    url + "?id=x",
    "https://guest@inventory.example.test",
    url + "/redirect",
  ])
    assert.throws(
      () =>
        createSupabaseInventoryReservations({
          url: endpoint,
          serviceRoleKey: "x",
        }),
      /inventory_endpoint_invalid/,
    );
  const seen = [];
  const adapter = createSupabaseInventoryReservations({
    url,
    serviceRoleKey: "test-value",
    requireBoundLine: true,
    fetchImpl: async (uri, init) => {
      seen.push({ uri, redirect: init.redirect, body: JSON.parse(init.body) });
      return { ok: true, json: async () => proof };
    },
  });
  await adapter.reserve({
    ...line,
    email: "unused@example.test",
    phone: "unused",
  });
  await assert.rejects(adapter.reserve({ ...line, skuId: undefined }));
  await assert.rejects(adapter.reserve({ ...line, buyerId: "do-not-send" }));
  await assert.rejects(adapter.release("hold-1"));
  assert.deepEqual(seen, [
    {
      uri: url + "/rest/v1/rpc/order_inventory_v2",
      redirect: "error",
      body: {
        p_action: "reserve",
        p_line: line,
        p_reservation_id: null,
        p_ttl_seconds: 900,
      },
    },
  ]);
});

test("reject ambiguous, malformed, wrongly bound or foreign receipts without replaying on another RPC", async () => {
  for (const row of [
    null,
    [],
    [proof, proof],
    "not a row",
    ...[
      { id: "" },
      { quantity: "1" },
      { price_cents: null },
      { commerce_seller_id: "someone-else" },
      { order_id: "order-2" },
      { offer_id: "offer-y" },
      { product_id: "different" },
      { sku_id: "box-4" },
      { pack_quantity: 2 },
      { quantity: 2 },
      { price_cents: 1501 },
      { expires_at: "bad" },
      { status: "approved" },
    ].map((patch) => ({ ...proof, ...patch })),
  ])
    await assert.rejects(fake(row).reserve(line), /inventory_reservation_/);
  await assert.rejects(
    fake(proof).commit("wrong-hold", line),
    /inventory_reservation_mismatch/,
  );
  await assert.rejects(
    fake(proof).release("wrong-hold", line),
    /inventory_reservation_mismatch/,
  );
  assert.equal(await fake(null).lookup(line), null);
  await assert.rejects(
    fake({ message: "private upstream diagnostics" }, false).reserve(line),
    /^Error: inventory_rpc_unavailable$/,
  );
});

test("closing the order key needs a matching permanent acknowledgement even when no hold was found", async () => {
  const absent = { closed: true, line, receipt: null };
  for (const result of [
    null,
    proof,
    {},
    { closed: true, line },
    { ...absent, closed: 1 },
    { ...absent, line: { ...line, packQuantity: 1 } },
    { ...absent, line: { ...line, orderId: "another" } },
    { ...absent, receipt: { ...proof, order_id: "another" } },
    { ...absent, receipt: [] },
    { ...absent, line: { ...line, details: "extra" } },
  ])
    await assert.rejects(fake(result).close(line), /inventory_reservation_/);
  assert.equal(await fake(absent).close(line), null);
  assert.equal(
    (await fake({ ...absent, receipt: proof }).close(line)).id,
    proof.id,
  );
});
