import type { ProductReel } from "./domain";

export interface ShoppableOffer {
  id: string;
  productId: string;
  sellerId: string;
  sellerName: string;
  skuId: string;
  variant: string;
  packQuantity: number;
  priceCents: number;
  availabilityExample: number;
  state: "published" | "draft" | "review";
}

export type ShoppableState =
  | { visible: false; reason: "reel_not_published" | "product_unpublished" }
  | {
      visible: true;
      offers: ShoppableOffer[];
      selected: ShoppableOffer | null;
      canAdd: boolean;
      reason: "variant_required" | "out_of_stock" | "price_changed" | null;
      remainingStock: number;
    };

/**
 * Pure shoppable-reel decision used by the overlay and tests.
 * Price/stock always come from the live commerce snapshot (`offers`), never
 * from reel copy. MVP purchase is limited to the reel's originally linked
 * offer so cart and attribution cannot diverge; other sellers/variants stay
 * on the product page. The linked variant must be explicitly selected.
 */
export function shoppableReelState(input: {
  reel: Pick<ProductReel, "status" | "productId" | "offerId" | "priceCentsSnapshot">;
  offers: ShoppableOffer[];
  selectedOfferId: string | null;
  quantityInCart?: number;
}): ShoppableState {
  if (input.reel.status !== "published") return { visible: false, reason: "reel_not_published" };
  const offers = input.offers.filter(
    (offer) =>
      offer.id === input.reel.offerId &&
      offer.productId === input.reel.productId &&
      offer.state === "published",
  );
  if (offers.length === 0) return { visible: false, reason: "product_unpublished" };

  const selected = offers.find((offer) => offer.id === input.selectedOfferId) ?? null;
  if (!selected) {
    return {
      visible: true,
      offers,
      selected: null,
      canAdd: false,
      reason: "variant_required",
      remainingStock: 0,
    };
  }
  const remainingStock = Math.max(0, selected.availabilityExample - (input.quantityInCart ?? 0));
  if (selected.priceCents !== input.reel.priceCentsSnapshot) {
    return {
      visible: true,
      offers,
      selected,
      canAdd: false,
      reason: "price_changed",
      remainingStock,
    };
  }
  if (remainingStock < 1) {
    return {
      visible: true,
      offers,
      selected,
      canAdd: false,
      reason: "out_of_stock",
      remainingStock,
    };
  }
  return { visible: true, offers, selected, canAdd: true, reason: null, remainingStock };
}
