/**
 * Bundle / quantity-offer pricing, grounded in server records only.
 *
 * A saving exists only as arithmetic between two server prices: the
 * inventory snapshot base price and a seller-defined quantity tier (or a
 * pack offer versus the equivalent singles from the same seller). Nothing
 * here invents a discount, and shipping is unified once per seller group,
 * never merged across sellers.
 */
export interface PublicQuantityTier {
  commerceSellerId: string;
  productId: string;
  offerId: string;
  skuId: string;
  packQuantity: number;
  baseUnitPriceCents: number;
  minQuantity: number;
  tierUnitPriceCents: number;
  availableQuantity: number;
  isLowStock: boolean;
}

export interface BundleResolution {
  status: "loading" | "loaded" | "unavailable";
  requestedOfferIds: string[];
  tiers: PublicQuantityTier[];
}

export interface TierPricing {
  baseUnitPriceCents: number;
  unitPriceCents: number;
  tierMinQuantity: number | null;
  savingCents: number;
  nextTier: { minQuantity: number; unitPriceCents: number; addQuantity: number } | null;
}

function validTier(tier: PublicQuantityTier, offerId: string, sellerId: string): boolean {
  return (
    tier.offerId === offerId &&
    tier.commerceSellerId === sellerId &&
    Number.isSafeInteger(tier.minQuantity) &&
    tier.minQuantity >= 2 &&
    tier.minQuantity <= 10 &&
    Number.isSafeInteger(tier.tierUnitPriceCents) &&
    tier.tierUnitPriceCents > 0 &&
    Number.isSafeInteger(tier.baseUnitPriceCents) &&
    tier.tierUnitPriceCents <= tier.baseUnitPriceCents &&
    tier.availableQuantity > 0
  );
}

/**
 * Price one cart line from the tiers the quantity actually reaches.
 * Tiers for another seller/offer, above-base prices, or a resolution that
 * is not loaded/authoritative for this offer are ignored (base price),
 * so stale or foreign data can never create a discount.
 */
export function tierPricing(input: {
  offerId: string;
  sellerId: string;
  baseUnitPriceCents: number;
  quantity: number;
  availableQuantity: number;
  resolution: BundleResolution;
}): TierPricing {
  const base = {
    baseUnitPriceCents: input.baseUnitPriceCents,
    unitPriceCents: input.baseUnitPriceCents,
    tierMinQuantity: null,
    savingCents: 0,
    nextTier: null,
  } satisfies TierPricing;
  if (
    input.resolution.status !== "loaded" ||
    !input.resolution.requestedOfferIds.includes(input.offerId) ||
    !Number.isSafeInteger(input.quantity) ||
    input.quantity < 1
  ) {
    return base;
  }
  const tiers = input.resolution.tiers
    .filter(
      (tier) =>
        validTier(tier, input.offerId, input.sellerId) &&
        tier.baseUnitPriceCents === input.baseUnitPriceCents,
    )
    .sort((a, b) => a.minQuantity - b.minQuantity);
  // Defence in depth: drop any tier that breaks monotonicity.
  const monotonic: PublicQuantityTier[] = [];
  for (const tier of tiers) {
    if (monotonic.some((kept) => kept.tierUnitPriceCents < tier.tierUnitPriceCents)) continue;
    monotonic.push(tier);
  }
  const applied = [...monotonic].reverse().find((tier) => tier.minQuantity <= input.quantity);
  const next = monotonic.find(
    (tier) =>
      tier.minQuantity > input.quantity &&
      tier.minQuantity <= input.availableQuantity &&
      tier.tierUnitPriceCents < (applied?.tierUnitPriceCents ?? input.baseUnitPriceCents),
  );
  const unitPriceCents = applied?.tierUnitPriceCents ?? input.baseUnitPriceCents;
  return {
    baseUnitPriceCents: input.baseUnitPriceCents,
    unitPriceCents,
    tierMinQuantity: applied?.minQuantity ?? null,
    savingCents: (input.baseUnitPriceCents - unitPriceCents) * input.quantity,
    nextTier: next
      ? {
          minQuantity: next.minQuantity,
          unitPriceCents: next.tierUnitPriceCents,
          addQuantity: next.minQuantity - input.quantity,
        }
      : null,
  };
}

export interface BundleOfferLike {
  id: string;
  productId: string;
  sellerId: string;
  skuId: string;
  packQuantity: number;
  priceCents: number;
  availabilityExample: number;
  state: "published" | "draft" | "review";
}

/**
 * A pack/bundle offer is only a saving when the same seller sells the
 * equivalent singles for more in total. Equal or higher pack prices are
 * reported as no saving, never dressed up as a discount.
 */
export function packBundleSaving(input: {
  pack: BundleOfferLike;
  singles: BundleOfferLike[];
}): { equivalentSinglesCents: number; savingCents: number } | null {
  const { pack } = input;
  if (pack.state !== "published" || pack.packQuantity < 2 || pack.availabilityExample < 1) {
    return null;
  }
  const single = input.singles
    .filter(
      (offer) =>
        offer.id !== pack.id &&
        offer.sellerId === pack.sellerId &&
        offer.productId === pack.productId &&
        offer.packQuantity === 1 &&
        offer.state === "published" &&
        offer.availabilityExample >= pack.packQuantity &&
        offer.priceCents > 0,
    )
    .sort((a, b) => a.priceCents - b.priceCents)[0];
  if (!single) return null;
  const equivalentSinglesCents = single.priceCents * pack.packQuantity;
  return {
    equivalentSinglesCents,
    savingCents: Math.max(0, equivalentSinglesCents - pack.priceCents),
  };
}
