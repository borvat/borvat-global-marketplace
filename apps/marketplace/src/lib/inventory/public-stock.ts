import { filled, whole } from "../catalog/evidence";
import {
  reelPromotionDecision,
  type InventoryResolution,
  type PublicInventorySnapshot,
} from "./domain";

/** Copy only the declared public projection. Preserve nulls as missing proof.
 * Parsing a missing price as zero or an unknown state as published is unsafe. */
export function publicStock(row: Record<string, unknown>): PublicInventorySnapshot | null {
  const {
    commerce_seller_id: commerceSellerId,
    product_id: productId,
    offer_id: offerId,
    sku_id: skuId,
    variant_name: variantName,
    pack_quantity: packQuantity,
    price_cents: priceCents,
    available_quantity: availableQuantity,
    is_low_stock: isLowStock,
    offer_state: offerState,
  } = row;
  if (
    !filled(commerceSellerId) ||
    !filled(productId) ||
    !filled(offerId) ||
    !filled(skuId) ||
    !filled(variantName) ||
    !whole(packQuantity, 1) ||
    !whole(priceCents) ||
    !whole(availableQuantity) ||
    typeof isLowStock !== "boolean" ||
    offerState !== "published"
  )
    return null;
  return {
    commerceSellerId,
    productId,
    offerId,
    skuId,
    variantName,
    packQuantity,
    priceCents,
    availableQuantity,
    isLowStock,
    offerState,
  };
}
export function readPublicStock(
  ids: string[],
  rows: Record<string, unknown>[],
): InventoryResolution {
  const snapshots: PublicInventorySnapshot[] = [];
  const seen = new Set<string>();
  const invalid = new Set<string>();
  for (const row of rows) {
    const item = publicStock(row);
    if (!item || seen.has(item.offerId)) {
      if (filled(row.offer_id)) invalid.add(row.offer_id);
      continue;
    }
    if (ids.includes(item.offerId)) snapshots.push(item);
    seen.add(item.offerId);
  }
  return {
    status: "loaded",
    requestedOfferIds: ids,
    snapshots: snapshots.filter((s) => !invalid.has(s.offerId)),
  };
}
export type InventorySelection = Pick<
  PublicInventorySnapshot,
  "commerceSellerId" | "productId" | "offerId" | "skuId" | "variantName" | "packQuantity"
> & { priceCentsSnapshot: number };
export function stockForSelection(
  key: InventorySelection,
  answer: InventoryResolution,
): PublicInventorySnapshot | null {
  if (answer.status !== "loaded" || !answer.requestedOfferIds.includes(key.offerId)) return null;
  const matches = answer.snapshots.filter((s) => s.offerId === key.offerId);
  if (matches.length !== 1) return null;
  const [snapshot] = matches;
  if (
    ![key.commerceSellerId, key.productId, key.offerId, key.skuId, key.variantName].every(filled) ||
    !whole(key.packQuantity, 1) ||
    snapshot.commerceSellerId !== key.commerceSellerId ||
    snapshot.productId !== key.productId ||
    snapshot.skuId !== key.skuId ||
    snapshot.variantName !== key.variantName ||
    snapshot.packQuantity !== key.packQuantity
  )
    return null;
  return reelPromotionDecision({ snapshot, reelPriceCentsSnapshot: key.priceCentsSnapshot })
    .promoting
    ? snapshot
    : null;
}
