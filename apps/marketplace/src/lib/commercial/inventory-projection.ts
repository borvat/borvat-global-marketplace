/** Minimal buyer-facing projection from offer_inventory_public. */
export interface PublicInventorySnapshot {
  commerceSellerId: string;
  productId: string;
  offerId: string;
  skuId: string;
  variantName: string;
  packQuantity: number;
  priceCents: number;
  availableQuantity: number;
  isLowStock: boolean;
  offerState: "published";
}

/**
 * A loaded resolution is authoritative for the requested offer IDs: an ID
 * absent from snapshots is unpublished (or has no public snapshot) and must
 * not retain stale commerce price/availability. Loading/unavailable is not
 * authoritative, so pre-migration/demo surfaces keep their commerce state.
 */
export interface InventoryResolution {
  status: "loading" | "loaded" | "unavailable";
  requestedOfferIds: string[];
  snapshots: PublicInventorySnapshot[];
}

export interface InventoryOfferLike {
  id: string;
  productId: string;
  sellerId: string;
  skuId: string;
  variant: string;
  packQuantity: number;
  priceCents: number;
  availabilityExample: number;
  state: "published" | "draft" | "review";
}

/**
 * One state for product, reel and cart. A loaded public-inventory resolution
 * is authoritative for its requested IDs: present rows override price and
 * availability; absent rows are unpublished and are cleared to draft/0/0 so
 * no stale price or stock can be displayed or purchased. IDs outside the
 * request, and loading/unavailable resolutions, keep commerce state.
 */
export function applyInventorySnapshots<T extends InventoryOfferLike>(
  offers: T[],
  resolution: InventoryResolution,
): T[] {
  if (resolution.status !== "loaded") return offers;
  const requested = new Set(resolution.requestedOfferIds);
  const byOffer = new Map(resolution.snapshots.map((snapshot) => [snapshot.offerId, snapshot]));
  return offers.map((offer) => {
    if (!requested.has(offer.id)) return offer;
    const snapshot = byOffer.get(offer.id);
    if (
      !snapshot ||
      snapshot.productId !== offer.productId ||
      snapshot.skuId !== offer.skuId ||
      snapshot.commerceSellerId !== offer.sellerId
    ) {
      return {
        ...offer,
        priceCents: 0,
        availabilityExample: 0,
        state: "draft" as const,
      };
    }
    return {
      ...offer,
      variant: snapshot.variantName,
      packQuantity: snapshot.packQuantity,
      priceCents: snapshot.priceCents,
      availabilityExample: snapshot.availableQuantity,
      state: snapshot.offerState,
    };
  });
}
