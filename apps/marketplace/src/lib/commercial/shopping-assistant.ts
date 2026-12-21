/** Read-only pilot. The only text an assistant may receive comes from the
 * reviewed seed dictionary. Publication, stock and price always come from
 * this read of the catalogue. No profile, review text, URL or model prompt. */
import { z } from "zod";
import {
  COUNTRIES,
  isCountry,
  LANGUAGES,
  MARKETS,
  type BuyerCountry,
  type MarketLanguage,
} from "../../../../../packages/markets/index.mjs";
import { isRate } from "../../../../../packages/markets/delivery-rates.mjs";
import { catalogText, translated } from "./catalog-locale";
import type { DemoOffer, DemoSnapshot } from "./demo-adapter";
import { offerSpecs, productDetails } from "./demo-product-details";
import { listProducts, normalizeSearch, type ProductListing } from "./product-listing";
import { packEstimates, type PackEstimate } from "./one-pack";
import { shoppingCopy } from "./shopping-copy";
import { exactProductPath, pairedItems } from "./shopping-pairs";
import { offerReference, publicOfferKey } from "./offer-reference";
import { applyInventorySnapshots, type InventoryResolution } from "./inventory-projection";

const market = {
  country: z
    .enum(COUNTRIES)
    .describe("Delivery destination. Ask if it is unknown. Never infer it from the language."),
  language: z
    .enum(LANGUAGES)
    .optional()
    .describe(
      "Display language. Defaults to the destination language. Belgian buyers can use nl or fr.",
    ),
};
const offerId = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,80}$/)
  .describe("Exact public offerId returned by BORVAT.");
const budget = z
  .int()
  .min(0)
  .max(99999999)
  .optional()
  .describe("Maximum in EUR cents including standard delivery, inclusive.");
const selection = z.strictObject({ ...market, offerId });
export const shoppingInputs = {
  search_borvat: z.strictObject({
    ...market,
    query: z
      .string()
      .min(1)
      .max(80)
      .regex(/^[\p{L}\p{N}\p{M} '+&,.×()–-]+$/u)
      .refine((q) => normalizeSearch(q).length > 0)
      .describe(
        "Only short product keywords, such as thermos or koptelefoon. Never send a conversation or personal details.",
      ),
    maxDeliveredCents: budget,
    arriveBy: z.iso
      .date()
      .optional()
      .describe("YYYY-MM-DD. The whole estimated arrival window must fit."),
    limit: z.int().min(1).max(8).optional(),
  }),
  get_borvat_product: selection,
  compare_borvat_offers: z.strictObject({
    ...market,
    offerIds: z
      .array(offerId)
      .min(2)
      .max(4)
      .refine((a) => new Set(a).size === a.length)
      .describe("Two to four different exact offer IDs from the latest results."),
  }),
  find_borvat_pairings: z.strictObject({ ...market, offerId, maxPairCents: budget }),
};
export type ShoppingTool = keyof typeof shoppingInputs;
export type ShoppingInput<N extends ShoppingTool> = z.infer<(typeof shoppingInputs)[N]>;
type Market = Pick<ShoppingInput<"search_borvat">, "country" | "language">;
type Selected = ShoppingInput<"get_borvat_product">;
type Catalogue = Pick<DemoSnapshot, "products" | "offers" | "checkoutPolicy" | "productSheets">;
type Reference = Pick<Catalogue, "products" | "offers">;
type ShopContext = {
  country: BuyerCountry;
  language: MarketLanguage;
  rows: ProductListing[];
  prices: Map<string, PackEstimate>;
};

function unique<T extends { id: string }>(records: T[]) {
  const map = new Map(records.map((row) => [row.id, row]));
  if (map.size !== records.length) throw Error("CATALOGUE_UNAVAILABLE");
  return map;
}

/** Never treat text added by a seller or new associations between IDs as reviewed copy. */
function visible(reference: Reference, source: Catalogue) {
  const productLabels = unique(reference.products),
    offerLabels = unique(reference.offers);
  unique(source.offers);
  unique(source.products);
  const products = source.products.flatMap((p) => {
    const checked = productLabels.get(p.id);
    const sheet = source.productSheets?.[p.id];
    if (
      !checked ||
      p.title !== checked.title ||
      p.category !== checked.category ||
      (source.productSheets !== undefined &&
        (!sheet || sheet.productId !== p.id || sheet.restricted !== false))
    )
      return [];
    return [checked];
  });
  const allowed = new Set(products.map((p) => p.id));
  const offers = source.offers.flatMap((o) => {
    const identity = offerLabels.get(o.id);
    if (
      !identity ||
      identity.state !== "published" ||
      o.state !== "published" ||
      !allowed.has(o.productId) ||
      identity.productId !== o.productId ||
      identity.skuId !== o.skuId ||
      identity.variant !== o.variant ||
      identity.packQuantity !== o.packQuantity ||
      identity.sellerId !== o.sellerId ||
      identity.sellerName !== o.sellerName ||
      !Number.isSafeInteger(o.priceCents) ||
      o.priceCents < 1 ||
      o.priceCents > 99999999 ||
      !Number.isSafeInteger(o.availabilityExample) ||
      o.availabilityExample < 1 ||
      (o.countries !== undefined &&
        (!Array.isArray(o.countries) || !o.countries.every(isCountry))) ||
      (o.rates &&
        (source.checkoutPolicy !== "separate" ||
          Object.values(o.rates).some((rate) => !isRate(rate))))
    )
      return [];
    const countries = COUNTRIES.filter(
      (c) =>
        (!identity.countries || identity.countries.includes(c)) &&
        (!o.countries || o.countries.includes(c)),
    );
    return [
      { ...identity, countries, priceCents: o.priceCents, availabilityExample: 1, rates: o.rates },
    ];
  });
  return { products, offers };
}

function item(c: ShopContext, row: ProductListing, offer: DemoOffer) {
  const { country, language, prices } = c;
  const price = prices.get(offer.id);
  if (!price) throw Error("CATALOGUE_UNAVAILABLE");
  const tx = (s: string) => catalogText(s, language);
  const terms = {
    packCents: offer.priceCents,
    deliveryCents: price.shippingCents,
    estimatedArrival: price.arrival ? { from: price.arrival.from, to: price.arrival.to } : null,
  };
  return {
    productId: row.product.id,
    title: tx(row.product.title),
    skuId: offer.skuId,
    offerId: offer.id,
    variant: offer.variant === "Voorbeeldvariant" ? null : tx(offer.variant),
    packQuantity: offer.packQuantity,
    seller: tx(offer.sellerName),
    ...terms,
    deliveredCents: price.totalCents,
    shopCode: offerReference(publicOfferKey(offer), country, language, terms),
    productPath: exactProductPath(offer, country, language),
  };
}
export type ShoppingItem = ReturnType<typeof item>;

function locate(c: ShopContext, id: string) {
  for (const row of c.rows) {
    const offer = row.offers.find((o) => o.id === id);
    if (offer) return { row, offer };
  }
  return null;
}
function details(c: ShopContext, row: ProductListing, o: DemoOffer) {
  const tx = (value: string) => catalogText(value, c.language);
  return {
    ...item(c, row, o),
    description: tx(productDetails(o.productId).description),
    specifications: offerSpecs(o.productId, o.skuId).map(([name, value]) => ({
      name: tx(name),
      value: tx(value),
    })),
  };
}

/**
 * Bind assistant catalogue prices/stock to offer_inventory_public.
 * Only a loaded resolution covering every catalogue offer is authoritative:
 * present rows override price/availability (delivered totals are then
 * recomputed from that pack price), absent rows are unpublished and cleared.
 * Loading/unavailable/partial coverage must never fall back to stale
 * catalogue price or stock, so it fails closed as CATALOGUE_UNAVAILABLE.
 */
export function groundShoppingCatalogue<T extends Catalogue>(
  source: T,
  resolution: InventoryResolution,
): T {
  const requested = new Set(resolution.requestedOfferIds);
  if (resolution.status !== "loaded" || source.offers.some((offer) => !requested.has(offer.id))) {
    throw Error("CATALOGUE_UNAVAILABLE");
  }
  // A changed pack is a different purchase. Do not silently substitute
  // its price, or select the last of two conflicting public observations.
  const expected = new Map(source.offers.map((offer) => [offer.id, offer]));
  const seen = new Set<string>();
  for (const record of resolution.snapshots) {
    const offer = expected.get(record.offerId);
    if (
      !offer ||
      seen.has(record.offerId) ||
      record.packQuantity !== offer.packQuantity ||
      record.skuId !== offer.skuId ||
      record.productId !== offer.productId ||
      record.commerceSellerId !== offer.sellerId ||
      record.offerState !== "published" ||
      !Number.isSafeInteger(record.priceCents) ||
      record.priceCents < 0 ||
      !Number.isSafeInteger(record.availableQuantity) ||
      record.availableQuantity < 0
    )
      throw Error("CATALOGUE_UNAVAILABLE");
    seen.add(record.offerId);
  }
  return { ...source, offers: applyInventorySnapshots(source.offers, resolution) };
}

export function shoppingDesk(reference: Reference, source: Catalogue, at: number | null) {
  const catalogue = visible(reference, source);
  const checkoutPolicy = source.checkoutPolicy ?? "combined";
  function view({ country, language = MARKETS[country].language }: Market) {
    const prices = packEstimates(catalogue.offers, country, at);
    const rows = listProducts(catalogue, {
      country,
      language,
      query: "",
      category: "Alles",
      sort: "price",
      inStockOnly: true,
      delivered: prices,
    });
    return { country, language, rows, prices };
  }
  function context(c: ShopContext) {
    return {
      mode: "synthetic-read-only" as const,
      country: c.country,
      language: c.language,
      currency: "EUR" as const,
      observedAt: at === null ? null : new Date(at).toISOString(),
      pricing: "one-pack-standard-delivery" as const,
      estimatesOnly: true as const,
      verifyInShop: true as const,
    };
  }
  function search(input: ShoppingInput<"search_borvat">) {
    const options = shoppingInputs.search_borvat.parse(input);
    const c = view(options);
    const eligible = new Map(
      [...c.prices].filter(
        ([, p]) => !options.arriveBy || (!!p.arrival && p.arrival.to <= options.arriveBy),
      ),
    );
    const rows = listProducts(catalogue, {
      country: c.country,
      language: c.language,
      category: "Alles",
      sort: "price",
      inStockOnly: true,
      query: options.query,
      delivered: eligible,
      maxCents: options.maxDeliveredCents,
      allowDescriptionFallback: false,
    });
    const results = rows.slice(0, options.limit ?? 5).map((row) => ({
      ...item(c, row, row.offer),
      matchingOffers: row.offers.length,
      matchingVariants: row.variants,
      // Hand the host exactly the public alternatives that still fit the
      // search. Product detail may also contain a different colour or pack.
      matchingOfferIds: row.offers.map((o) => o.id),
    }));
    return { ...context(c), matchCount: rows.length, results };
  }
  function product(input: Selected) {
    const q = selection.parse(input);
    const c = view(q),
      hit = locate(c, q.offerId);
    if (!hit) return { ...context(c), selected: null, otherSellers: [], otherVariants: [] };
    const { row, offer } = hit;
    return {
      ...context(c),
      selected: details(c, row, offer),
      otherSellers: row.offers
        .filter((o) => o.skuId === offer.skuId && o.id !== offer.id)
        .map((o) => item(c, row, o)),
      otherVariants: row.offers.filter((o) => o.skuId !== offer.skuId).map((o) => item(c, row, o)),
    };
  }
  function compare(input: ShoppingInput<"compare_borvat_offers">) {
    const q = shoppingInputs.compare_borvat_offers.parse(input);
    const c = view(q);
    const results = q.offerIds.map((id) => {
      const hit = locate(c, id);
      // A null keeps the requested position without echoing a private or invented identifier.
      return hit ? details(c, hit.row, hit.offer) : null;
    });
    const samePack = results.every(
      (a) =>
        a !== null && a.skuId === results[0]?.skuId && a.packQuantity === results[0]?.packQuantity,
    );
    return { ...context(c), samePack, results };
  }
  function pairings(input: ShoppingInput<"find_borvat_pairings">) {
    const q = shoppingInputs.find_borvat_pairings.parse(input);
    const c = view(q),
      hit = locate(c, q.offerId);
    const rows = hit ? pairedItems(c.rows, hit.row, hit.offer, c.country, checkoutPolicy) : [];
    const combinations = rows
      .filter(({ pair }) => q.maxPairCents === undefined || pair.totalCents <= q.maxPairCents)
      .map((row) => ({
        companion: item(c, row, row.offer),
        reason: translated(shoppingCopy, row.pair.reason, c.language) ?? row.pair.reason,
        pairDeliveredCents: row.pair.totalCents,
        pairDeliveryCents: row.pair.shippingCents,
        orders: row.pair.orders,
        sellers: row.pair.sellers,
      }));
    return { ...context(c), selected: hit ? item(c, hit.row, hit.offer) : null, combinations };
  }
  return { search, product, compare, pairings };
}
export type ShoppingDesk = ReturnType<typeof shoppingDesk>;
