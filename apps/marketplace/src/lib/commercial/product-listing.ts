import type { GiftEstimate } from "./gift-selection";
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
  allowDescriptionFallback?: boolean;
  delivered?: ReadonlyMap<string, GiftEstimate>;
};

export function normalizeSearch(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\p{M}ـ]/gu, "")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632))
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/œ/g, "oe")
    .replace(/(\d)\s*x\s*(?=\d)/g, "$1 ")
    .replace(/(\d)(?=\p{L})/gu, "$1 ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

// Search-only vocabulary scoped to synthetic product IDs. It never sets listing copy or SKU data.
const keywords: Record<string, string> = {
  prd_001:
    "eettafels tafels esstische tables dining table tafel eetkamertafel طاوله سفره طاولة خشب",
  prd_002: "couches sofas zitbanken bankstel canapés couch sofa zitbank bank كنبة صوفا كنب",
  prd_004: "staande lampen stehlampen lampadaires standing light اباجورة انارة",
  prd_005: "tapijt carpet بساط سجاد",
  prd_006:
    "pot plantenpotten bloempot plantenbak flowerpot planter pots de fleurs cache pot blumentopf blumentöpfe uebertopf زرع نباتات حوض أصيص",
  prd_007:
    "buiten tafel tuinmeubels tuinsets meubles de jardin gartenmöbel gartenmoebel patio outdoor furniture جلسة خارجية",
  prd_008: "umbrella zonnescherm شمسية",
  prd_009: "vuurkorf fire pit منقل",
  prd_010: "nachtlamp tafellampen tischlampen lampe de chevet bedside light اباجورة",
  prd_011: "borden dishes plates صحون أطباق",
  prd_012: "mand basket سلة",
  prd_013: "deken blanket غطاء",
  prd_014: "pan dutch oven طنجرة",
  prd_015:
    "koptelefoons hoofdtelefoon hoofdtelefoons kopfhörer kopfhoerer funkkopfhörer casque audio casques headphones سماعة سماعات هيدفون",
  prd_016:
    "gsm mobiel mobieltje telefoons mobiele telefoon handys mobiltelefon smartphones téléphone portable téléphone mobile 128go موبايل جوال",
  prd_017:
    "boxje luidspreker bluetooth boxen musikbox lautsprecher enceintes audio speakers مكبر صوت",
  prd_018:
    "fototoestel fotocamera camera's sofortbildkamera fotoapparat appareil photo instantané كاميرا فورية",
  prd_019: "parfums geurtje duft düfte parfüm parfum fragrance عطر",
  prd_020: "föhn foehn fön haartrockner haardrogers sèche cheveux fönen hairdryer سشوار",
  prd_021:
    "stapelspeelgoed regenbogen bouwblokken holzspielzeug jouet bois jouets empilables مكعبات خشبية",
  prd_022: "vrachtwagen kiepauto spielzeugauto lastwagen lkw camion jouet trucks شاحنة",
  prd_023:
    "sportschoenen loopschoenen sportschuhe laufschuh baskets chaussures de sport running shoes حذاء رياضي",
  prd_024: "sportmat fitnessmatte yogamatte yoga mat tapis de yoga حصيرة",
  prd_025:
    "drinkfles waterfles thermoskan trinkflasche thermosflasche gourde isotherme thermos flask قارورة",
  prd_026: "rugzakken rugtas rucksack rucksäcke sac à dos backpacks حقيبة ظهر",
  prd_027:
    "koffers trolley handbagage reis koffer handgepäck handgepaeck rollkoffer valise cabine bagage carry on شنطة سفر",
  prd_028:
    "koffiezetapparaat koffiemachine koffie koffiezetter kaffeemaschine espressomaschine machine à café expresso coffee maker قهوة",
  prd_029:
    "airfryer air fryer friteuses heteluchtfriteuses heissluftfritteuse heissluftfrittoese friteuse sans huile قلاية هوائية",
  prd_030: "waterkokers wasserkocher bouilloires electric kettle غلاية",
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
  delivered?: GiftEstimate;
  pair?: {
    reason: string;
    totalCents: number;
    shippingCents: number;
    orders: number;
    sellers: number;
  };
};

/** Group once by master product. Filter at offer/variant level, then link the winning pair. */
export function listProducts(
  catalog: { products: DemoProduct[]; offers: DemoOffer[] },
  options: ProductQuery,
): ProductListing[] {
  const language = options.language ?? "nl";
  const terms = searchTerms(options.query);
  const price = (o: DemoOffer) => options.delivered?.get(o.id)?.totalCents ?? o.priceCents;
  const byProduct = new Map<string, DemoOffer[]>();
  for (const offer of catalog.offers) {
    if (!soldIn(offer, options.country ?? "NL")) continue;
    if (options.delivered && !options.delivered.has(offer.id)) continue;
    if (options.merchant && options.merchant !== offer.sellerId) continue;
    if (options.inStockOnly && offer.availabilityExample < 1) continue;
    if (options.minCents != null && price(offer) < options.minCents) continue;
    if (options.maxCents != null && price(offer) > options.maxCents) continue;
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
    const [offer] = offers.sort(
      options.delivered ? (a, b) => price(a) - price(b) || compareOffers(a, b) : compareOffers,
    );
    if (!offer) continue;
    relevant.push({
      product,
      offer,
      offers,
      sellers: new Set(offers.map((o) => o.sellerId)).size,
      variants: new Set(offers.map((o) => o.skuId)).size,
      priceRange: offers.some((o) => o.availabilityExample > 0 && price(o) > price(offer)),
      ...(options.delivered && { delivered: options.delivered.get(offer.id) }),
    });
  }
  if (!rows.length && options.allowDescriptionFallback !== false) rows.push(...descriptionOnly);
  const collator = new Intl.Collator(language, { numeric: true, sensitivity: "base" });
  return rows.sort(
    (a, b) =>
      (options.sort === "title"
        ? collator.compare(
            catalogText(a.product.title, language),
            catalogText(b.product.title, language),
          )
        : (options.sort === "price" ? 1 : -1) * (price(a.offer) - price(b.offer))) ||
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
  // An SKU can be sold at several prices. Its selected option must show exactly
  // the offer being purchased, including when the buyer chose a different seller.
  const bySku = new Map<string, DemoOffer>();
  for (const offer of ranked) if (!bySku.has(offer.skuId)) bySku.set(offer.skuId, offer);
  if (active) bySku.set(active.skuId, active);
  return {
    active,
    variants: [...bySku.values()],
    options: ranked.filter((offer) => offer.skuId === active?.skuId),
    changed: Boolean((offerId && !requested) || (skuId && skuId !== active?.skuId)),
  };
}

export function orderedItems(items: ProductListing[], ids: string[]) {
  const byId = new Map(items.map((item) => [item.product.id, item]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

// Small editorial sets for the synthetic range, independent of the shopper,
// language, popularity and commission. Do not fill empty slots with unrelated goods.
const assortments = [
  { theme: "Aan tafel", ids: ["prd_001", "prd_011", "prd_014", "prd_010", "prd_005", "prd_003"] },
  {
    theme: "Voor je leeshoek",
    ids: ["prd_002", "prd_013", "prd_005", "prd_004", "prd_010", "prd_012"],
  },
  { theme: "Buiten eten", ids: ["prd_007", "prd_008", "prd_006", "prd_009", "prd_013", "prd_011"] },
  { theme: "Bij de koffie", ids: ["prd_028", "prd_030", "prd_011", "prd_025"] },
  { theme: "In de keuken", ids: ["prd_029", "prd_014", "prd_011"] },
  { theme: "Muziek onderweg", ids: ["prd_015", "prd_016", "prd_017", "prd_026"] },
  { theme: "Een weekend weg", ids: ["prd_018", "prd_026", "prd_027", "prd_016"] },
  { theme: "Op reis", ids: ["prd_019", "prd_020", "prd_027"] },
  { theme: "Spelen en opruimen", ids: ["prd_021", "prd_022", "prd_012"] },
  { theme: "Voor je sporttas", ids: ["prd_023", "prd_024", "prd_025", "prd_026", "prd_015"] },
];

export function relatedReason(current: DemoProduct, item: DemoProduct) {
  if (current.id === item.id) return null;
  const group = assortments.find(({ ids }) => ids.includes(current.id) && ids.includes(item.id));
  return group?.theme ?? (current.category === item.category ? "Zelfde afdeling" : null);
}

export function relatedItems(rows: ProductListing[], current: ProductListing) {
  const { id, category } = current.product;
  const selected = new Set(assortments.flatMap(({ ids }) => (ids.includes(id) ? ids : [])));
  const eligible = rows.filter((row) => row.product.id !== id && row.offer.availabilityExample > 0);
  const matches = orderedItems(eligible, [...selected]);
  const sameCategory = eligible.filter(
    (row) => !selected.has(row.product.id) && row.product.category === category,
  );
  return [...matches, ...sameCategory].slice(0, 8);
}

// Suggest only after a genuine empty result. A single insertion, deletion,
// substitution or adjacent transposition is cheap to check without a distance matrix.
function singleEdit(a: string, b: string) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) ++i;
  if (a.length > b.length) return a.slice(i + 1) === b.slice(i);
  if (b.length > a.length) return a.slice(i) === b.slice(i + 1);
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  );
}

export function spellingOptions(
  catalog: { products: DemoProduct[]; offers: DemoOffer[] },
  options: ProductQuery,
) {
  const input = options.query.trim().split(/\s+/u);
  if (!options.query.trim() || input.length > 6 || options.query.length > 200) return [];
  const words = input.map(normalizeSearch);
  const possible = words.map((w) => /^\p{L}{4,36}$/u.test(w));
  if (!possible.includes(true)) return [];
  const localized = options.language ?? "nl";
  const results = new Set<string>();
  for (const { product, offer } of listProducts(catalog, {
    ...options,
    query: "",
    inStockOnly: true,
  })) {
    const shown = [
      product.title,
      product.category,
      ...(offer.variant === "Voorbeeldvariant" ? [] : [offer.variant]),
    ]
      .map((value) => catalogText(value, localized))
      .join(" ");
    const normalized = normalizeSearch(shown);
    const missing = words.flatMap((w, i) => (normalized.includes(w) ? [] : [i]));
    if (missing.length !== 1 || !possible[missing[0]]) continue;
    const i = missing[0];
    for (const suggestion of shown.match(/[\p{L}\p{M}]+/gu) ?? []) {
      const candidate = normalizeSearch(suggestion);
      if (candidate.length < 4 || !singleEdit(words[i], candidate)) continue;
      const fixed = input.map((v, j) => (j === i ? suggestion : v)).join(" ");
      // Check the original filters with the normal query engine. Only show a
      // spelling that actually returns the matching offer for this destination.
      if (
        fixed.length <= 200 &&
        !results.has(fixed) &&
        listProducts({ products: [product], offers: [offer] }, { ...options, query: fixed }).length
      )
        results.add(fixed);
      if (results.size >= 3) return [...results];
    }
  }
  return [...results];
}

/** Empty results with a total cap may still have an eligible choice above it.
 * Changing the cap never changes the destination, search, price floor, seller,
 * eligibility or saved list. This read never edits the buyer's actual filters. */
export function overLimit(
  catalog: { products: DemoProduct[]; offers: DemoOffer[] },
  options: ProductQuery,
) {
  const limit = options.maxCents;
  if (!options.delivered || limit == null || (options.minCents ?? 0) > limit) return null;
  const [first] = listProducts(catalog, { ...options, maxCents: null, sort: "price" });
  if (!first?.delivered || first.delivered.totalCents <= limit) return null;
  const { product, offer, delivered } = first;
  return { product, offer, delivered, limit, difference: delivered.totalCents - limit };
}
