import { supabase } from "@/integrations/supabase/client";
import type { InventoryResolution } from "./domain";
import { readPublicStock } from "./public-stock";

// Types are derived from the Reels migrations (not drifted staging).
const db = supabase;

const PUBLIC_COLUMNS =
  "commerce_seller_id,product_id,offer_id,sku_id,variant_name,pack_quantity,price_cents,available_quantity,is_low_stock,offer_state";

/**
 * Public read of published server-owned snapshots. A successful query is
 * authoritative for the requested IDs, including absence (unpublished).
 * Query failure is explicitly unavailable rather than masquerading as an
 * empty authoritative result.
 */
export async function fetchInventorySnapshots(
  offerIds: string[],
  client = db,
): Promise<InventoryResolution> {
  const ids = [...new Set(offerIds.filter(Boolean))];
  if (ids.length === 0) return { status: "loaded", requestedOfferIds: [], snapshots: [] };
  try {
    const { data, error } = await client
      .from("offer_inventory_public")
      .select(PUBLIC_COLUMNS)
      .in("offer_id", ids);
    if (error || !data) return { status: "unavailable", requestedOfferIds: ids, snapshots: [] };
    return readPublicStock(ids, data);
  } catch {
    return { status: "unavailable", requestedOfferIds: ids, snapshots: [] };
  }
}

// Reservations are intentionally NOT exposed to browser clients. Only the
// order server may reserve/commit/release, via order-reservation.server.ts
// and the service-role-only SQL functions.
