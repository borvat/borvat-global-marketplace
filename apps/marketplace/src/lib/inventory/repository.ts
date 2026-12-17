import { supabase } from "@/integrations/supabase/client";
import type { InventorySnapshot } from "./domain";

// Inventory tables are added by a Draft migration that is not applied yet;
// generated types will include them after staging application + regeneration.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

function mapSnapshot(row: Record<string, unknown>): InventorySnapshot {
  const onHandQuantity = Number(row.on_hand_quantity);
  const reservedQuantity = Number(row.reserved_quantity);
  return {
    sellerId: String(row.seller_id),
    commerceSellerId: String(row.commerce_seller_id),
    productId: String(row.product_id),
    offerId: String(row.offer_id),
    skuId: String(row.sku_id),
    variantName: String(row.variant_name),
    packQuantity: Number(row.pack_quantity),
    priceCents: Number(row.price_cents),
    onHandQuantity,
    reservedQuantity,
    availableQuantity: Math.max(
      0,
      Number(row.available_quantity ?? onHandQuantity - reservedQuantity),
    ),
    lowStockThreshold: Number(row.low_stock_threshold ?? 0),
    offerState: row.offer_state as InventorySnapshot["offerState"],
    version: Number(row.version ?? 1),
    updatedAt: String(row.updated_at),
  };
}

/**
 * Public read of the server-owned snapshot. Returns [] before the migration
 * is applied so existing surfaces keep their commerce state; once snapshots
 * exist they override price/stock on product, reel and cart alike.
 */
export async function fetchInventorySnapshots(offerIds: string[]): Promise<InventorySnapshot[]> {
  const ids = [...new Set(offerIds.filter(Boolean))];
  if (ids.length === 0) return [];
  try {
    const { data, error } = await db.from("offer_inventory_public").select("*").in("offer_id", ids);
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map(mapSnapshot);
  } catch {
    return [];
  }
}

export interface InventoryReservation {
  id: string;
  offerId: string;
  quantity: number;
  status: "active" | "committed" | "released" | "expired";
  priceCents: number;
  expiresAt: string;
}

/**
 * Atomic server reservation (row lock + availability check in SQL).
 * Returns null only when the inventory migration is not applied yet;
 * real refusals (out_of_stock / price_changed) throw.
 */
export async function reserveInventory(input: {
  offerId: string;
  quantity: number;
  expectedPriceCents: number;
  idempotencyKey: string;
  ttlSeconds?: number;
}): Promise<InventoryReservation | null> {
  const { data, error } = await db.rpc("reserve_offer_inventory", {
    p_offer_id: input.offerId,
    p_quantity: input.quantity,
    p_expected_price_cents: input.expectedPriceCents,
    p_idempotency_key: input.idempotencyKey,
    p_ttl_seconds: input.ttlSeconds ?? 900,
  });
  if (error) {
    const message = String(error.message ?? error);
    if (/reserve_offer_inventory|offer_inventory|schema cache|does not exist/i.test(message)) {
      return null;
    }
    throw new Error(message);
  }
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null;
  if (!row) return null;
  return {
    id: String(row.id),
    offerId: String(row.offer_id),
    quantity: Number(row.quantity),
    status: row.status as InventoryReservation["status"],
    priceCents: Number(row.price_cents),
    expiresAt: String(row.expires_at),
  };
}

export async function releaseInventoryReservation(reservationId: string): Promise<void> {
  const { error } = await db.rpc("release_offer_inventory_reservation", {
    p_reservation_id: reservationId,
  });
  if (error) throw new Error(String(error.message ?? error));
}
