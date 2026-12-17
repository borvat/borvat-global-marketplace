import { supabase } from "@/integrations/supabase/client";
import type { InventoryResolution, PublicInventorySnapshot } from "./domain";

// Types are derived from the Reels migrations (not drifted staging).
const db = supabase;

const PUBLIC_COLUMNS =
  "commerce_seller_id,product_id,offer_id,sku_id,variant_name,pack_quantity,price_cents,available_quantity,is_low_stock,offer_state";

function mapSnapshot(row: Record<string, unknown>): PublicInventorySnapshot {
  return {
    commerceSellerId: String(row.commerce_seller_id),
    productId: String(row.product_id),
    offerId: String(row.offer_id),
    skuId: String(row.sku_id),
    variantName: String(row.variant_name),
    packQuantity: Number(row.pack_quantity),
    priceCents: Number(row.price_cents),
    availableQuantity: Math.max(0, Number(row.available_quantity)),
    isLowStock: Boolean(row.is_low_stock),
    offerState: "published",
  };
}

/**
 * Public read of published server-owned snapshots. A successful query is
 * authoritative for the requested IDs, including absence (unpublished).
 * Query failure is explicitly unavailable rather than masquerading as an
 * empty authoritative result.
 */
export async function fetchInventorySnapshots(offerIds: string[]): Promise<InventoryResolution> {
  const ids = [...new Set(offerIds.filter(Boolean))];
  if (ids.length === 0) return { status: "loaded", requestedOfferIds: [], snapshots: [] };
  try {
    const { data, error } = await db
      .from("offer_inventory_public")
      .select(PUBLIC_COLUMNS)
      .in("offer_id", ids);
    if (error || !data) return { status: "unavailable", requestedOfferIds: ids, snapshots: [] };
    return {
      status: "loaded",
      requestedOfferIds: ids,
      snapshots: (data as Record<string, unknown>[]).map(mapSnapshot),
    };
  } catch {
    return { status: "unavailable", requestedOfferIds: ids, snapshots: [] };
  }
}

// Reservations are intentionally NOT exposed to browser clients. Only the
// order server may reserve/commit/release, via order-reservation.server.ts
// and the service-role-only SQL functions.
