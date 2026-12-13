import type { BuyerCountry } from "../../../../../packages/markets/index.mjs";
import { catalogLabels, catalogText, type MarketLanguage } from "./catalog-locale";
import { productDetails } from "./demo-product-details";
import type { DemoOffer, DemoProduct } from "./demo-adapter";

export type ProductSort = "title" | "price" | "price-desc";
export type ProductQuery = {
  query: string;
  category: string;
  sort: ProductSort;
  language?: MarketLanguage;
  country?: BuyerCountry;
  minCents?: number | null;
  maxCents?: number | null;
  inStockOnly?: boolean;
  merchant?: string | null;
  includeIds?: ReadonlySet<string>;
};

export function normalizeSearch(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\p{M}ـ]/gu, "")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632))
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const keywords: Record<string, string> = {
  prd_001: "dining table tafel eetkamertafel طاوله سفره طاولة خشب",
  prd_002: "couch sofa zitbank bank كنبة صوفا كنب",
  prd_004: "staande lamp standing light اباجورة انارة",
  prd_005: "tapijt carpet بساط سجاد",
  prd_006: "pot plantenbak flowerpot زرع نباتات حوض",
  prd_007: "buiten tafel tuinmeubels patio outdoor furniture جلسة خارجية",
  prd_008: "umbrella zonnescherm شمسية",
  prd_009: "vuurkorf fire pit منقل",
  prd_010: "nachtlamp bedside light اباجورة",
  prd_011: "borden dishes plates صحون أطباق",
  prd_012: "mand basket سلة",
  prd_013: "deken blanket غطاء",
  prd_014: "pan dutch oven طنجرة",
};

function searchTerms(value: string) {
  return normalizeSearch(value.slice(0, 200))
    .split(" ")
    .filter(Boolean)
    .map((term) => (/^ال[ء-ي]{3,}/.test(term) ? term.slice(2) : term));
}

function searchable(source: string) {
  return normalizeSearch([source, ...(catalogLabels[source] ?? [])].join(" "));
}

/** Prefer a purchasable offer. A sold-out SKU must never set the price of an in-stock card. */
export function compareOffers(a: DemoOffer, b: DemoOffer) {
  return (
    Number(a.availabilityExample < 1) - Number(b.availabilityExample < 1) ||
    a.priceCents - b.priceCents ||
    a.id.localeCompare(b.id, "en")
  );
}

export function soldIn(offer: DemoOffer, country: BuyerCountry) {
  return offer.state === "published" && (!offer.countries || offer.countries.includes(country));
}

export type ProductListing = {
  product: DemoProduct;
  offer: DemoOffer;
  sellers: number;
  priceRange: boolean;
  variants: number;
  offers: DemoOffer[];
};

/** Group once by master product. Filter at offer/variant level, then link the winning pair. */
export function listProducts(
  catalog: { products: DemoProduct[]; offers: DemoOffer[] },
  options: ProductQuery,
): ProductListing[] {
  const language = options.language ?? "nl";
  const terms = searchTerms(options.query);
  const byProduct = new Map<string, DemoOffer[]>();
  for (const offer of catalog.offers) {
    if (!soldIn(offer, options.country ?? "NL")) continue;
    if (options.merchant && options.merchant !== offer.sellerId) continue;
    if (options.inStockOnly && offer.availabilityExample < 1) continue;
    if (options.minCents != null && offer.priceCents < options.minCents) continue;
    if (options.maxCents != null && offer.priceCents > options.maxCents) continue;
    const offers = byProduct.get(offer.productId) ?? [];
    offers.push(offer);
    byProduct.set(offer.productId, offers);
  }
  const rows: ProductListing[] = [];
  const descriptionOnly: ProductListing[] = [];
  for (const product of catalog.products) {
    if (options.includeIds && !options.includeIds.has(product.id)) continue;
    if (options.category !== "Alles" && product.category !== options.category) continue;
    let offers = byProduct.get(product.id);
    if (!offers) continue;
    let relevant = rows;
    if (terms.length) {
      const details = productDetails(product.id);
      const text = [
        searchable(product.title),
        searchable(product.category),
        ...details.specs.flatMap(([key, value]) =>
          key === "Materiaal" ? [searchable(value)] : [],
        ),
        normalizeSearch(keywords[product.id] ?? ""),
      ].join(" ");
      const variantTerms = terms.filter((term) => !text.includes(term));
      if (variantTerms.length) {
        const matches = offers.filter((o) => {
          const variant = searchable(o.variant);
          return variantTerms.every((term) => variant.includes(term));
        });
        if (matches.length) offers = matches;
        else {
          const description = searchable(details.description);
          offers = offers.filter((o) =>
            variantTerms.every(
              (term) => description.includes(term) || searchable(o.variant).includes(term),
            ),
          );
          // A throw mentioning a sofa is only a fallback when no actual sofa matches.
          relevant = descriptionOnly;
        }
      }
    }
    const [offer] = offers.sort(compareOffers);
    if (!offer) continue;
    relevant.push({
      product,
      offer,
      offers,
      sellers: new Set(offers.map((o) => o.sellerId)).size,
      variants: new Set(offers.map((o) => o.skuId)).size,
      priceRange: offers.some((o) => o.availabilityExample > 0 && o.priceCents > offer.priceCents),
    });
  }
  if (!rows.length) rows.push(...descriptionOnly);
  const collator = new Intl.Collator(language, { numeric: true, sensitivity: "base" });
  return rows.sort(
    (a, b) =>
      (options.sort === "title"
        ? collator.compare(
            catalogText(a.product.title, language),
            catalogText(b.product.title, language),
          )
        : (options.sort === "price" ? 1 : -1) * (a.offer.priceCents - b.offer.priceCents)) ||
      a.product.id.localeCompare(b.product.id, "en"),
  );
}

export function selectDemoProducts(
  snapshot: { products: DemoProduct[]; offers: DemoOffer[] },
  options: ProductQuery,
) {
  return listProducts(snapshot, options).map((row) => row.product);
}

export function chooseOffer(offers: DemoOffer[], skuId: string | null, offerId: string | null) {
  const ranked = [...offers].sort(compareOffers);
  const requested = ranked.find(
    (offer) => offer.id === offerId && (!skuId || offer.skuId === skuId),
  );
  const active = requested ?? ranked.find((offer) => offer.skuId === skuId) ?? ranked[0];
  return {
    active,
    options: ranked.filter((offer) => offer.skuId === active?.skuId),
    changed: Boolean((offerId && !requested) || (skuId && skuId !== active?.skuId)),
  };
}

export function orderedItems(items: ProductListing[], ids: string[]) {
  const byId = new Map(items.map((item) => [item.product.id, item]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}
