/** The isolated storefront and the loopback order lab already carry
 * server/fixture inventory on their own catalogue. Never mix that scope
 * with a hosted Supabase session. Keep the public representation narrow. */
import type { InventoryOfferLike, InventoryResolution } from "./inventory-projection";
import { ISOLATED_COMMERCE } from "./runtime-mode";

export function rehearsalInventory(
  offers: readonly InventoryOfferLike[],
  isolated = ISOLATED_COMMERCE,
): InventoryResolution {
  const requestedOfferIds = offers.map((o) => o.id);
  if (
    !isolated ||
    new Set(requestedOfferIds).size !== offers.length ||
    offers.some(
      (o) =>
        ![o.id, o.sellerId, o.productId, o.skuId].every((s) => typeof s === "string" && s.trim()) ||
        !Number.isSafeInteger(o.packQuantity) ||
        o.packQuantity < 1 ||
        !Number.isSafeInteger(o.availabilityExample) ||
        o.availabilityExample < 0 ||
        !Number.isSafeInteger(o.priceCents) ||
        o.priceCents < 0,
    )
  )
    return { status: "unavailable", requestedOfferIds, snapshots: [] };
  return {
    status: "loaded",
    requestedOfferIds,
    snapshots: offers
      .filter((o) => o.state === "published")
      .map((o) => ({
        offerId: o.id,
        commerceSellerId: o.sellerId,
        productId: o.productId,
        skuId: o.skuId,
        variantName: o.variant,
        packQuantity: o.packQuantity,
        priceCents: o.priceCents,
        availableQuantity: o.availabilityExample,
        isLowStock: false,
        offerState: "published",
      })),
  };
}
