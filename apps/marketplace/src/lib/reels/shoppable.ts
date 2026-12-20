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
  reel: Pick<ProductReel, "status" | "productId" | "offerId" | "priceCentsSnapshot"> &
    Partial<Pick<ProductReel, "commerceSellerId" | "skuId" | "variantName" | "packQuantity">>;
  offers: ShoppableOffer[];
  selectedOfferId: string | null;
  quantityInCart?: number;
}): ShoppableState {
  if (input.reel.status !== "published") return { visible: false, reason: "reel_not_published" };
  const offers = input.offers.filter(
    (offer) =>
      offer.id === input.reel.offerId &&
      offer.productId === input.reel.productId &&
      (input.reel.commerceSellerId === undefined ||
        offer.sellerId === input.reel.commerceSellerId) &&
      (input.reel.skuId === undefined || offer.skuId === input.reel.skuId) &&
      (input.reel.packQuantity === undefined || offer.packQuantity === input.reel.packQuantity) &&
      (input.reel.variantName === undefined || offer.variant === input.reel.variantName) &&
      Number.isSafeInteger(offer.packQuantity) &&
      offer.packQuantity > 0 &&
      Number.isSafeInteger(offer.priceCents) &&
      offer.priceCents >= 0 &&
      Number.isSafeInteger(offer.availabilityExample) &&
      offer.availabilityExample >= 0 &&
      offer.state === "published",
  );
  if (offers.length !== 1 || input.offers.filter((o) => o.id === input.reel.offerId).length !== 1)
    return { visible: false, reason: "product_unpublished" };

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
  const inCart = input.quantityInCart ?? 0;
  const remainingStock =
    Number.isSafeInteger(inCart) && inCart >= 0
      ? Math.max(0, selected.availabilityExample - inCart)
      : 0;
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
