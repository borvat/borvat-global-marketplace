import { supabase } from "@/integrations/supabase/client";
import type { BundleResolution, PublicQuantityTier } from "./domain";

const PUBLIC_COLUMNS =
  "commerce_seller_id,product_id,offer_id,sku_id,pack_quantity,base_unit_price_cents,min_quantity,tier_unit_price_cents,available_quantity,is_low_stock";

function mapTier(row: Record<string, unknown>): PublicQuantityTier {
  return {
    commerceSellerId: String(row.commerce_seller_id),
    productId: String(row.product_id),
    offerId: String(row.offer_id),
    skuId: String(row.sku_id),
    packQuantity: Number(row.pack_quantity),
    baseUnitPriceCents: Number(row.base_unit_price_cents),
    minQuantity: Number(row.min_quantity),
    tierUnitPriceCents: Number(row.tier_unit_price_cents),
    availableQuantity: Math.max(0, Number(row.available_quantity)),
    isLowStock: Boolean(row.is_low_stock),
  };
}

/**
 * Public read of seller quantity tiers on published snapshots. A successful
 * query is authoritative for the requested IDs (absence = no tier); failure
 * is unavailable and must never be treated as a discount or as no-tier proof
 * for checkout. Until the migration is applied this returns unavailable.
 */
export async function fetchQuantityTiers(offerIds: string[]): Promise<BundleResolution> {
  const ids = [...new Set(offerIds.filter(Boolean))];
  if (ids.length === 0) return { status: "loaded", requestedOfferIds: [], tiers: [] };
  try {
    const { data, error } = await supabase
      .from("offer_quantity_tiers_public")
      .select(PUBLIC_COLUMNS)
      .in("offer_id", ids);
    if (error || !data) return { status: "unavailable", requestedOfferIds: ids, tiers: [] };
    return {
      status: "loaded",
      requestedOfferIds: ids,
      tiers: (data as Record<string, unknown>[]).map(mapTier),
    };
  } catch {
    return { status: "unavailable", requestedOfferIds: ids, tiers: [] };
  }
}
