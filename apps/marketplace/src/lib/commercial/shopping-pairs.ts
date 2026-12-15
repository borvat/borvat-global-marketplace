/** Choose a companion by the price of this exact combination. The caller
 * supplies a country-filtered catalogue. Never optimise away the buyer's
 * chosen offer, change a pack size or treat an existing basket as empty. */
import type { DemoOffer } from "./demo-adapter";
import type { BuyerCountry, MarketLanguage } from "../../../../../packages/markets/index.mjs";
import type { CheckoutPolicy } from "../../../../../packages/markets/delivery.mjs";
import { deliveryPrice, sameRate } from "../../../../../packages/markets/delivery-rates.mjs";
import { onePack } from "./one-pack";
import { relatedItems, relatedReason, type ProductListing } from "./product-listing";

export function pairEstimate(
  first: DemoOffer,
  next: DemoOffer,
  country: BuyerCountry,
  policy: CheckoutPolicy,
) {
  if (
    first.productId === next.productId ||
    first.id === next.id ||
    first.skuId === next.skuId ||
    !first.sellerId ||
    !next.sellerId
  )
    return null;
  const a = first.rates?.[country],
    b = next.rates?.[country];
  const same = first.sellerId === next.sellerId;
  if (same && !sameRate(a, b)) return null;
  if (policy !== "separate" && (policy !== "combined" || a || b)) return null;
  const left = onePack(first, country, null),
    right = onePack(next, country, null);
  if (!left || !right) return null;
  const groups = same || policy === "combined" ? 1 : 2;
  const items = first.priceCents + next.priceCents;
  if (!Number.isSafeInteger(items)) return null;
  const shippingCents =
    groups === 1 ? deliveryPrice("standaard", items, a) : left.shippingCents + right.shippingCents;
  const totalCents = items + shippingCents;
  if (!Number.isSafeInteger(totalCents)) return null;
  return { totalCents, shippingCents, orders: groups, sellers: same ? 1 : 2 };
}

export function pairedItems(
  rows: ProductListing[],
  current: ProductListing,
  active: DemoOffer,
  country: BuyerCountry,
  policy: CheckoutPolicy,
) {
  if (active.productId !== current.product.id || !current.offers.includes(active)) return [];
  return relatedItems(rows, current).flatMap((row) => {
    const reason = relatedReason(current.product, row.product);
    if (!reason) return [];
    // Only rank offers for the SKU shown on the card. Other variants have
    // different attributes even when they share the same master product.
    const options = row.offers
      .flatMap((offer) => {
        if (offer.skuId !== row.offer.skuId || offer.packQuantity !== row.offer.packQuantity)
          return [];
        const estimate = pairEstimate(active, offer, country, policy);
        return estimate ? [{ offer, estimate }] : [];
      })
      .sort(
        (a, b) =>
          a.estimate.totalCents - b.estimate.totalCents ||
          a.offer.priceCents - b.offer.priceCents ||
          a.offer.id.localeCompare(b.offer.id, "en"),
      );
    if (!options.length) return [];
    const { offer, estimate } = options[0];
    // This card names an exact seller and price, never a "from" amount.
    return [
      { ...row, offer, delivered: undefined, priceRange: false, pair: { reason, ...estimate } },
    ];
  });
}

export function exactProductPath(
  offer: DemoOffer,
  country: BuyerCountry,
  language: MarketLanguage,
) {
  const clean = new URLSearchParams({
    country,
    lang: language,
    sku: offer.skuId,
    offer: offer.id,
    price: "delivered",
  });
  return "/product/" + encodeURIComponent(offer.productId) + "?" + clean;
}
