import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";
import {
  createSupabaseInventoryReservations,
  inventoryReservationsFromEnv,
} from "../../packages/commerce-server/inventory-reservations.mjs";
import { demoProduct } from "../../packages/markets/demo-product.mjs";

const checkout = {
  firstName: "Test", lastName: "Buyer", email: "buyer@example.test",
  phone: "0612345678", street: "Teststraat", houseNumber: "12", addition: "",
  postalCode: "1234 AB", city: "Utrecht", country: "NL",
};

/** Fake unified inventory mirroring the SQL semantics: one unit on hand. */
function fakeInventory() {
  let onHand = 1, reserved = 0, seq = 0;
  const rows = new Map(), calls = [];
  return {
    calls,
    state: () => ({ onHand, reserved }),
    async reserve({ orderId, offerId, quantity, expectedPriceCents }) {
      calls.push(["reserve", orderId, offerId, quantity]);
      if (expectedPriceCents !== 2000) throw new Error("price_changed");
      if (quantity > onHand - reserved) throw new Error("out_of_stock");
      reserved += quantity;
      const row = { id: "inv-" + ++seq, orderId, offerId, quantity,
        status: "active", priceCents: expectedPriceCents,
        expiresAt: new Date(Date.now() + 900000).toISOString() };
      rows.set(row.id, row);
      return { ...row };
    },
    async commit(id) {
      calls.push(["commit", id]);
      const row = rows.get(id);
      if (row.status !== "active") return { ...row };
      row.status = "committed"; onHand -= row.quantity; reserved -= row.quantity;
      return { ...row };
    },
    async release(id) {
      calls.push(["release", id]);
      const row = rows.get(id);
      if (row.status === "active") reserved -= row.quantity;
      else if (row.status === "committed") onHand += row.quantity;
      else return { ...row };
      row.status = "released";
      return { ...row };
    },
  };
}

function fakeReceiver(company) {
  const commands = new Map();
  return {
    mode: "test", durableIdempotency: true,
    availability: async () => ({ "TEST-C1": 100 }),
    lookup: async (e) => commands.has(e.command_id)
      ? { kind: "found", evidence: commands.get(e.command_id) }
      : { kind: "absent", authoritative: true },
    execute: async (e) => {
      const result = { commandId: e.command_id, company, status: "completed",
        references: ["FAKE-" + e.command_id], native: { reference: "FAKE-" + e.command_id } };
      commands.set(e.command_id, result);
      return result;
    },
  };
}

test("order creation reserves, confirmation commits, cancel/expiry release the last unit", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "borvat-inv-"));
  writeFileSync(join(dir, ".borvat-synthetic-only"), "");
  let now = Date.now();
  const inventory = fakeInventory();
  const store = new CommerceStore({
    path: join(dir, "orders.sqlite"), now: () => now,
    receivers: { "TEST-A": fakeReceiver("TEST-A") },
    inventoryReservations: inventory,
  });
  t.after(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });
  store.bootstrap({
    products: ["prd_001"].map(demoProduct),
    sellers: [{ id: "seller-a", company: "TEST-A", name: "Test A" }],
    users: [{ id: "admin", email: "admin@example.test", password: "admin-password-1", role: "admin" }],
    offers: [{ id: "demo-offer-1", product: "prd_001", sku: "TEST-C1",
      seller: "seller-a", price: 2000, pack: 1,
      info: { title: "Test product", variant: "Native component C1" } }],
  });
  const admin = store.login("admin@example.test", "admin-password-1", null, "admin").token;
  store.approve(admin, "seller-a", "approved");
  const guest = store.createSession().token;
  const place = async (key) => {
    const quote = await store.quote(guest, {
      lines: [{ offerId: "demo-offer-1", quantity: 1 }], shippingMethod: "standaard",
    });
    return store.place(guest, { quoteId: quote.id, checkout, idempotencyKey: key });
  };

  // First order: reserve during creation, commit on confirmation.
  const first = await place("inv-1");
  const confirmed = await store.reserveOrder(guest, first.id);
  assert.equal(confirmed.portions[0].state, "reserved");
  assert.deepEqual(inventory.state(), { onHand: 0, reserved: 0 });
  assert.deepEqual(inventory.calls.map(([op]) => op), ["reserve", "commit"]);

  // Second order for the last unit is rejected before any native hold.
  const second = await place("inv-2");
  await assert.rejects(store.reserveOrder(guest, second.id), /INSUFFICIENT_STOCK/);
  assert.equal(store.order(guest, second.id).portions[0].state, "pending_reservation");

  // Cancelling the unpaid first order restocks; the retry then succeeds.
  await store.cancelUnpaid(guest, first.id, "buyer-cancellation");
  assert.deepEqual(inventory.state(), { onHand: 1, reserved: 0 });
  const retried = await store.reserveOrder(guest, second.id);
  assert.equal(retried.portions[0].state, "reserved");
  assert.deepEqual(inventory.state(), { onHand: 0, reserved: 0 });

  // Expiry of the unpaid second order releases/restocks via the sweep.
  now += 901000;
  const sweep = await store.expireUnpaid(admin);
  assert.equal(sweep.results.length, 1);
  assert.deepEqual(inventory.state(), { onHand: 1, reserved: 0 });
  assert.equal(store.order(guest, second.id).portions[0].state, "cancelled");
});

test("supabase bridge is opt-in, fail-closed, and service-role only", async () => {
  assert.equal(inventoryReservationsFromEnv({}), null);
  assert.throws(
    () => inventoryReservationsFromEnv({ BORVAT_INVENTORY_RESERVATIONS: "supabase" }),
    /SUPABASE_URL/,
  );
  const seen = [];
  const bridge = createSupabaseInventoryReservations({
    url: "https://example.supabase.co", serviceRoleKey: "eyJ-service",
    publishableKey: "sb_publishable_x",
    fetchImpl: async (url, init) => {
      seen.push([url, init.headers, JSON.parse(init.body)]);
      return { ok: true, json: async () => [{ id: "r1", order_id: "o1",
        offer_id: "demo-offer-1", quantity: 1, status: "active",
        price_cents: 2000, expires_at: "2026-12-17T12:15:00Z" }] };
    },
  });
  const row = await bridge.reserve({ orderId: "o1", offerId: "demo-offer-1",
    quantity: 1, expectedPriceCents: 2000, ttlSeconds: 900 });
  assert.equal(row.status, "active");
  assert.match(seen[0][0], /\/rest\/v1\/rpc\/reserve_offer_inventory$/);
  assert.equal(seen[0][1].apikey, "sb_publishable_x");
  assert.equal(seen[0][1].authorization, "Bearer eyJ-service");
  assert.equal(seen[0][2].p_idempotency_key, "order:o1:demo-offer-1");
});
