import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  applyInventorySnapshots,
  assertCommitAllowed,
  assertReservationAllowed,
  availableQuantity,
  canSellerManageInventory,
  isLowStock,
  reelPromotionDecision,
  releaseReservation,
  type InventorySnapshot,
} from "../src/lib/inventory/domain";

const snapshot: InventorySnapshot = {
  sellerId: "seller-a",
  commerceSellerId: "commerce-a",
  productId: "product-1",
  offerId: "offer-1",
  skuId: "sku-1",
  variantName: "Black",
  packQuantity: 1,
  priceCents: 1999,
  onHandQuantity: 5,
  reservedQuantity: 2,
  availableQuantity: 3,
  lowStockThreshold: 3,
  offerState: "published",
  version: 4,
  updatedAt: "2026-12-17T12:00:00Z",
};

test("available quantity subtracts active reservations", () => {
  assert.equal(availableQuantity(snapshot), 3);
  assert.equal(isLowStock(snapshot), true);
  assert.equal(isLowStock({ ...snapshot, reservedQuantity: 0 }), false);
});

test("reservation guard prevents oversell and stale-price purchase", () => {
  const reserved = assertReservationAllowed({
    snapshot,
    quantity: 3,
    expectedPriceCents: 1999,
  });
  assert.equal(reserved.availableQuantity, 0);
  assert.throws(
    () => assertReservationAllowed({ snapshot: reserved, quantity: 1 }),
    /out_of_stock/,
  );
  assert.throws(
    () => assertReservationAllowed({ snapshot, quantity: 1, expectedPriceCents: 1899 }),
    /price_changed/,
  );
  const released = releaseReservation(reserved, 2);
  assert.equal(released.availableQuantity, 2);
});

test("reel promotion pauses on stock/price and resumes when sellable again", () => {
  assert.deepEqual(reelPromotionDecision({ reelPriceCentsSnapshot: 1999, snapshot }), {
    promoting: true,
    reason: null,
  });
  assert.equal(
    reelPromotionDecision({
      reelPriceCentsSnapshot: 1999,
      snapshot: { ...snapshot, reservedQuantity: 5 },
    }).reason,
    "out_of_stock",
  );
  assert.equal(
    reelPromotionDecision({
      reelPriceCentsSnapshot: 1999,
      snapshot: { ...snapshot, priceCents: 2099 },
    }).reason,
    "price_changed",
  );
  assert.equal(
    reelPromotionDecision({
      reelPriceCentsSnapshot: 2099,
      snapshot: { ...snapshot, priceCents: 2099, reservedQuantity: 1 },
    }).promoting,
    true,
  );
});

test("same snapshot overrides product, reel and cart offer state", () => {
  const offers = [
    {
      id: "offer-1",
      productId: "product-1",
      sellerId: "commerce-a",
      skuId: "sku-1",
      variant: "Old",
      packQuantity: 2,
      priceCents: 1000,
      availabilityExample: 99,
      state: "published" as const,
    },
    {
      id: "offer-2",
      productId: "product-1",
      sellerId: "commerce-b",
      skuId: "sku-1",
      variant: "Other seller",
      packQuantity: 1,
      priceCents: 1800,
      availabilityExample: 7,
      state: "published" as const,
    },
  ];
  const applied = applyInventorySnapshots(offers, [snapshot]);
  assert.equal(applied[0].priceCents, 1999);
  assert.equal(applied[0].availabilityExample, 3);
  assert.equal(applied[0].variant, "Black");
  assert.deepEqual(applied[1], offers[1]);
});

test("seller isolation and migration guards", () => {
  assert.equal(canSellerManageInventory("seller-a", snapshot), true);
  assert.equal(canSellerManageInventory("seller-b", snapshot), false);
  const migration = readFileSync(
    new URL("../supabase/migrations/20261217130000_borvat_unified_inventory.sql", import.meta.url),
    "utf8",
  );
  assert.match(migration, /for update/);
  assert.match(migration, /seller_id = auth\.uid\(\)/);
  assert.match(migration, /revoke insert, update, delete on public\.offer_inventory_snapshots/);
  assert.match(migration, /reel_promotion_pauses/);
  assert.match(migration, /offer_inventory_alerts/);
  assert.match(migration, /NOT applied by this PR/);
});

test("last unit cannot be reserved twice and expired active hold cannot commit", () => {
  const lastUnit = { ...snapshot, onHandQuantity: 1, reservedQuantity: 0, availableQuantity: 1 };
  const first = assertReservationAllowed({ snapshot: lastUnit, quantity: 1 });
  assert.equal(first.availableQuantity, 0);
  assert.throws(() => assertReservationAllowed({ snapshot: first, quantity: 1 }), /out_of_stock/);
  assert.throws(
    () =>
      assertCommitAllowed(
        { status: "active", quantity: 1, expiresAt: "2026-12-17T11:00:00Z" },
        new Date("2026-12-17T12:00:00Z"),
      ),
    /inventory_reservation_expired/,
  );
  const migration = readFileSync(
    new URL("../supabase/migrations/20261217130000_borvat_unified_inventory.sql", import.meta.url),
    "utf8",
  );
  // Order-server only: no browser/buyer/seller execute grants remain.
  assert.match(migration, /inventory_reservation_order_server_only/);
  assert.doesNotMatch(
    migration,
    /to anon, authenticated, service_role;\s*\n\ncreate or replace function public\.release/,
  );
  assert.match(
    migration,
    /revoke execute on function public\.reserve_offer_inventory[\s\S]*?from public, anon, authenticated;/,
  );
  assert.match(
    migration,
    /revoke execute on function public\.commit_offer_inventory_reservation\(uuid\)\s*from public, anon, authenticated;/,
  );
  // Expiry is checked before the committed update in the commit function.
  const commit = migration.slice(
    migration.indexOf("commit_offer_inventory_reservation(p_reservation_id"),
  );
  assert.ok(commit.indexOf("expires_at <= now()") < commit.indexOf("set status = 'committed'"));
  const reelCard = readFileSync(
    new URL("../src/components/reels/reel-card.tsx", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(reelCard, /reserveInventory/);
});
