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

// Reservations are intentionally NOT exposed to browser clients. Only the
// order server may reserve/commit/release, via order-reservation.server.ts
// and the service-role-only SQL functions.
