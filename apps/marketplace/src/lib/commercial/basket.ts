import { sameRate } from "../../../../../packages/markets/delivery-rates.mjs";
import {
  validWindow,
  type DeliveryWindow,
} from "../../../../../packages/markets/delivery-calendar.mjs";
import { SHIPPING_POLICY, type CheckoutPolicy } from "../../../../../packages/markets/delivery.mjs";
import type { DemoCartLine, DemoSnapshot } from "./demo-adapter";
import {
  rateForLines,
  lineTotalCents,
  maxOrderable,
  orderTotals,
  type ShippingMethodId,
} from "./shop-pricing";
import { soldIn } from "./product-listing";
import type { BuyerCountry } from "./buyer-discovery";
import { tierPricing, type BundleResolution } from "../bundles/domain";

export function cartSelection(snapshot: DemoSnapshot, sellerId: string | null = null) {
  if (sellerId === null) return snapshot.cart;
  const ids = new Set(snapshot.offers.filter((o) => o.sellerId === sellerId).map((o) => o.id));
  return snapshot.cart.filter((line) => ids.has(line.offerId));
}

/** Resolve from the same authoritative offer identity used by the cart command. */
export function cartLines(
  snapshot: DemoSnapshot,
  country: BuyerCountry,
  sellerId: string | null = null,
  bundles?: BundleResolution,
) {
  const offers = new Map(snapshot.offers.map((o) => [o.id, o]));
  const products = new Map(snapshot.products.map((p) => [p.id, p]));
  return cartSelection(snapshot, sellerId).map((line) => {
    const offer = offers.get(line.offerId);
    const product = offer && products.get(offer.productId);
    const available = offer && soldIn(offer, country) ? offer.availabilityExample : 0;
    const max = maxOrderable(available);
    const priceChanged =
      offer?.state === "published" &&
      line.previousCents != null &&
      line.previousCents !== offer.priceCents;
    const issue =
      !offer || !product || offer.state !== "published"
        ? "Dit artikel is niet meer beschikbaar. Verwijder het uit je mandje."
        : !soldIn(offer, country)
          ? "Niet leverbaar in dit land."
          : available < 1
            ? "Dit artikel is momenteel niet leverbaar."
            : priceChanged
              ? "De prijs is gewijzigd. Bevestig de nieuwe prijs in je mandje."
              : line.quantity > max
                ? "Pas het aantal aan de beschikbare voorraad aan."
                : "";
    const baseUnitPriceCents = offer?.priceCents ?? 0;
    const bundle =
      offer && bundles
        ? tierPricing({
            offerId: offer.id,
            sellerId: offer.sellerId,
            baseUnitPriceCents,
            quantity: line.quantity,
            availableQuantity: available,
            resolution: bundles,
          })
        : null;
    const unitPriceCents = bundle?.unitPriceCents ?? baseUnitPriceCents;
    return {
      ...line,
      offer,
      product,
      issue,
      priceChanged,
      max,
      baseUnitPriceCents,
      bundle,
      unitPriceCents,
      lineTotal: lineTotalCents(unitPriceCents, line.quantity),
    };
  });
}

type BasketLine = ReturnType<typeof cartLines>[number];
export function sellerGroups(lines: BasketLine[], country: BuyerCountry) {
  const groups = new Map<string, BasketLine[]>();
  for (const line of lines) {
    const id = line.offer?.sellerId ?? "";
    const group = groups.get(id) ?? [];
    group.push(line);
    groups.set(id, group);
  }
  return [...groups].map(([sellerId, items]) => ({
    sellerId,
    name: items[0].offer?.sellerName ?? "Onbekende verkoper",
    items,
    blocked: !sellerId || items.some((item) => !!item.issue),
    totals: orderTotals(items, "standaard", country),
  }));
}

/** Compare only the price change. The current destination, pack quantities,
 * checkout policy and delivery terms are identical on the two sides. */
export function priceImpact(
  lines: BasketLine[],
  country: BuyerCountry,
  checkout: CheckoutPolicy = "combined",
) {
  if (
    !lines.some((l) => l.priceChanged) ||
    lines.some(
      (l) =>
        !l.product ||
        l.offer?.state !== "published" ||
        l.quantity > l.max ||
        l.quantity < 1 ||
        (!!l.issue && !l.priceChanged),
    )
  )
    return null;

  const total = (basket: BasketLine[]) => {
    const groups =
      checkout === "separate"
        ? sellerGroups(basket, country).map((g) => g.totals)
        : [orderTotals(basket, "standaard", country)];
    const items = groups.reduce((sum, group) => sum + group.subtotalCents, 0);
    const shipping = groups.reduce((sum, group) => sum + group.shippingCents, 0);
    return { items, shipping, total: items + shipping };
  };
  const before = total(
    lines.map((l) =>
      l.priceChanged && l.previousCents != null ? { ...l, unitPriceCents: l.previousCents } : l,
    ),
  );
  const after = total(lines);
  return {
    before,
    after,
    shippingOutweighsSaving: after.items < before.items && after.total > before.total,
  };
}

/** Do not remove another seller's items or a quantity added during a server round-trip. */
export function remainingCart(cart: DemoCartLine[], accepted: DemoCartLine[]) {
  const ordered = new Map(accepted.map((l) => [l.offerId, l.quantity]));
  return cart.flatMap((line) => {
    const quantity = line.quantity - (ordered.get(line.offerId) ?? 0);
    return quantity > 0 ? [{ ...line, quantity }] : [];
  });
}

export function priceAgreement(
  lines: BasketLine[],
  shippingMethod: ShippingMethodId,
  country: BuyerCountry,
  checkoutPolicy: CheckoutPolicy = "combined",
) {
  if (!lines.length || lines.some((l) => l.issue))
    throw new Error("Een artikel in je mandje is niet meer beschikbaar.");
  const rate = rateForLines(lines, country);
  if (
    (checkoutPolicy === "separate" && new Set(lines.map((l) => l.offer?.sellerId)).size !== 1) ||
    (rate && checkoutPolicy !== "separate")
  )
    throw Error("Reken in deze testwinkel per verkoper af.");
  const totals = orderTotals(lines, shippingMethod, country);
  return {
    country,
    shippingMethod,
    shippingPolicy: SHIPPING_POLICY,
    ...(rate && { deliveryRate: rate }),
    checkoutPolicy,
    subtotalCents: totals.subtotalCents,
    shippingCents: totals.shippingCents,
    totalCents: totals.totalCents,
    // Arithmetic saving from seller quantity tiers actually applied above;
    // zero when no tier was reached. The server quote must echo the tier
    // fields per line or matchesQuote fails closed.
    bundleSavingCents: lines.reduce((sum, line) => sum + (line.bundle?.savingCents ?? 0), 0),
    lines: lines.map(({ offer, quantity, unitPriceCents, baseUnitPriceCents, bundle }) => ({
      offerId: offer!.id,
      productId: offer!.productId,
      skuId: offer!.skuId,
      sellerId: offer!.sellerId,
      packQuantity: offer!.packQuantity,
      unitPriceCents,
      quantity,
      ...(bundle?.tierMinQuantity != null
        ? {
            baseUnitPriceCents,
            tierMinQuantity: bundle.tierMinQuantity,
            bundleSavingCents: bundle.savingCents,
          }
        : {}),
    })),
  };
}
export type PriceAgreement = ReturnType<typeof priceAgreement>;
export type ServerQuote = PriceAgreement & {
  id: string;
  expiresAt: number;
  deliveryWindow?: DeliveryWindow;
  currency: string;
  tax: string;
};
export function matchesQuote(quote: ServerQuote, agreement: PriceAgreement) {
  if (
    !quote ||
    typeof quote.id !== "string" ||
    !quote.id ||
    quote.currency !== "EUR" ||
    !Number.isSafeInteger(quote.expiresAt) ||
    quote.tax !== "synthetic-native-zero-v1" ||
    !Array.isArray(quote.lines) ||
    quote.lines.some((line) => !line || typeof line.offerId !== "string") ||
    quote.country !== agreement.country ||
    quote.shippingPolicy !== agreement.shippingPolicy ||
    !sameRate(quote.deliveryRate, agreement.deliveryRate) ||
    (!!quote.deliveryRate && !quote.deliveryWindow) ||
    (quote.deliveryWindow !== undefined &&
      (!validWindow(
        quote.deliveryWindow,
        agreement.country,
        agreement.shippingMethod,
        agreement.deliveryRate,
      ) ||
        quote.deliveryWindow.quotedAt + 300_000 !== quote.expiresAt)) ||
    quote.checkoutPolicy !== agreement.checkoutPolicy ||
    quote.shippingMethod !== agreement.shippingMethod ||
    quote.subtotalCents !== agreement.subtotalCents ||
    quote.totalCents !== agreement.totalCents ||
    quote.shippingCents !== agreement.shippingCents ||
    (agreement.bundleSavingCents > 0 && quote.bundleSavingCents !== agreement.bundleSavingCents) ||
    quote.lines.length !== agreement.lines.length
  )
    return false;
  const byId = new Map(quote.lines.map((l) => [l.offerId, l]));
  return agreement.lines.every((line) => {
    const accepted = byId.get(line.offerId);
    return (
      !!accepted &&
      Object.entries(line).every(([key, v]) => v === accepted[key as keyof typeof line])
    );
  });
}
