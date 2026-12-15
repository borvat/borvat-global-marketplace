/** Internal review only. A preview is never a channel enrolment, an
 * indexable page, a submission, an approval or a live stock update. */
import { z } from "zod";
import {
  COUNTRIES,
  type BuyerCountry,
  type MarketLanguage,
} from "../../../../../packages/markets/index.mjs";
import { gtinKey } from "../../../../../packages/markets/gtin.mjs";
import { hasContact } from "../../../../../packages/markets/private-contact.mjs";
import { exactProductPath } from "./shopping-pairs";
import { onePack } from "./one-pack";
import { catalogText } from "./catalog-locale";
import { productDetails } from "./demo-product-details";
import { soldIn } from "./product-listing";
import type { DemoOffer, DemoSnapshot } from "./demo-adapter";
export const launchViews = [
  { country: "NL", language: "nl" },
  { country: "BE", language: "nl" },
  { country: "BE", language: "fr" },
  { country: "DE", language: "de" },
  { country: "FR", language: "fr" },
] as const;
type View = { country: BuyerCountry; language: MarketLanguage };
const id = z.string().regex(/^[A-Za-z0-9_-]{1,50}$/);
const label = z
  .string()
  .trim()
  .min(1)
  .max(150)
  .refine((v) => !hasContact(v) && !/[<>]/.test(v));
const money = z.int().min(0).max(100_000_000);
const market = z.strictObject({ country: z.enum(COUNTRIES), language: z.enum(["nl", "fr", "de"]) });
const assignment = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("assigned"),
    gtin: z.string().refine((v) => !!gtinKey(v)),
    verifiedForSku: id,
  }),
  z.strictObject({ status: z.literal("unassigned"), mpn: label.optional() }),
]);
const characteristics = z.strictObject({
  color: label.optional(),
  size: label.optional(),
  material: label.optional(),
  pattern: label.optional(),
});
const fact = z.strictObject({
  offerId: id,
  publicSellerId: id,
  publicSellerName: label,
  storeCountry: z.enum(COUNTRIES),
  productId: id,
  skuId: id,
  packQuantity: z.int().min(1).max(10000),
  packSource: z.enum(["single", "manufacturer", "seller"]),
  variant: characteristics.optional(),
  groupTitle: label.optional(),
  title: label,
  description: z
    .string()
    .trim()
    .min(1)
    .max(1500)
    .refine((v) => !hasContact(v) && !/[<>]/.test(v)),
  brand: label,
  assignment,
  page: z.strictObject({
    market,
    url: z.url(),
    skuId: id,
    offerId: id,
    title: label,
    sellerName: label,
    priceCents: money,
    deliveryCents: money,
    available: z.boolean(),
    noIndex: z.boolean(),
    imageUrl: z.url(),
  }),
  image: z.strictObject({
    url: z.url(),
    skuId: id,
    rights: z.literal("reviewed"),
    variantAccurate: z.literal(true),
  }),
  publicContentReviewed: z.literal(true),
  sellerReviewed: z.literal(true),
  safetyReviewed: z.literal(true),
});
export type DiscoveryEvidence = z.infer<typeof fact>;
const site = z.strictObject({ storeOrigin: z.url(), imageOrigin: z.url() });
type Registry = z.infer<typeof site>;
export const gateReasons = [
  "TEST_CATALOGUE",
  "REVIEW_REQUIRED",
  "UNPUBLISHED",
  "DESTINATION",
  "NO_STOCK",
  "RESTRICTED",
  "NOT_LAUNCH_VIEW",
  "IDENTITY_MISMATCH",
  "PRICE_OR_STOCK_CHANGED",
  "URL_OR_MEDIA",
  "PAGE_NO_INDEX",
  "IDENTIFIER_UNVERIFIED",
  "VARIANT_INCOMPLETE",
  "IDENTITY_COLLISION",
  "CHANNEL_NOT_CONNECTED",
  "OPENAI_EU_NOT_CONFIRMED",
] as const;
export type Hold = (typeof gateReasons)[number];
const decimal = (cents: number) =>
  String(Math.floor(cents / 100)) + "." + String(cents % 100).padStart(2, "0");
function publicOrigin(input: string) {
  const u = new URL(input);
  return (
    u.protocol === "https:" &&
    u.origin === input &&
    !u.port &&
    /^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(u.hostname) &&
    !/(?:^|\.)(?:localhost|local|internal|onion|lan)$/.test(u.hostname)
  );
}
function landing(origin: Registry, row: DiscoveryEvidence, offer: DemoOffer, view: View) {
  const img = new URL(row.image.url);
  return (
    publicOrigin(origin.storeOrigin) &&
    publicOrigin(origin.imageOrigin) &&
    row.page.url === origin.storeOrigin + exactProductPath(offer, view.country, view.language) &&
    row.page.imageUrl === row.image.url &&
    row.image.skuId === row.skuId &&
    img.origin === origin.imageOrigin &&
    !img.username &&
    !img.password &&
    !img.search &&
    !img.hash &&
    img.href === row.image.url &&
    /^\/[a-zA-Z0-9_/-]+\.(?:png|jpe?g|webp)$/i.test(img.pathname) &&
    !/^\/demo\//.test(img.pathname)
  );
}

/** Keep the assigned digit string. Padding is for internal comparison only.
 * Restricted-distribution and coupon ranges are never re-labelled as public GTINs. */
export function publicBarcode(input: unknown) {
  if (typeof input !== "string" || !gtinKey(input)) return null;
  const prefix = input.length === 12 ? "0" + input : input.length === 14 ? input.slice(1) : input;
  return /^(?:02|04|2|05|98|99)/.test(prefix) ? null : input;
}

function drafts(row: DiscoveryEvidence, market: View) {
  const { country } = market;
  const price = decimal(row.page.priceCents),
    delivery = decimal(row.page.deliveryCents);
  const shipping = delivery + " EUR";
  const variant = row.variant;
  // Channel snapshots are separate per language and destination. Bind IDs
  // to the supplying seller and SKU, never to the price or a query timestamp.
  const item = row.publicSellerId + "." + row.skuId;
  const group = row.publicSellerId + "." + row.productId;
  const identifiers =
    row.assignment.status === "assigned"
      ? { gtin: row.assignment.gtin }
      : row.assignment.mpn
        ? { mpn: row.assignment.mpn }
        : {};
  const availability = row.page.available ? "in_stock" : "out_of_stock";
  const google = {
    id: row.offerId,
    external_seller_id: row.publicSellerId,
    title: row.title,
    description: row.description,
    brand: row.brand,
    link: row.page.url,
    image_link: row.image.url,
    price: price + " EUR",
    availability,
    ...identifiers,
    ...(variant && {
      item_group_id: group,
      item_group_title: row.groupTitle,
      variant_option: Object.entries(variant).map(([name, value]) => ({ name, value })),
      ...variant,
    }),
    ...(row.packSource === "seller" && { multipack: row.packQuantity }),
    shipping: [{ country, service: "standard", price: shipping }],
  };
  const chatgpt = {
    item_id: item,
    offer_id: row.offerId,
    brand: row.brand,
    title: row.title,
    description: row.description,
    url: row.page.url,
    image_url: row.image.url,
    availability,
    price: price + " EUR",
    seller_name: row.publicSellerName,
    marketplace_seller: "BORVAT",
    target_countries: [country],
    store_country: row.storeCountry,
    ...(variant && { listing_has_variations: true, group_id: group, variant_dict: variant }),
    ...identifiers,
    is_eligible_search: false,
    is_eligible_checkout: false,
    is_ads_eligible: false,
  };
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: row.title,
    description: row.description,
    sku: row.skuId,
    image: [row.image.url],
    brand: { "@type": "Brand", name: row.brand },
    ...identifiers,
    ...(variant && {
      ...variant,
      isVariantOf: {
        "@type": "ProductGroup",
        productGroupID: group,
        name: row.groupTitle,
        variesBy: Object.keys(variant)
          .sort()
          .map((key) => "https://schema.org/" + key),
      },
    }),
    offers: {
      "@type": "Offer",
      url: row.page.url,
      priceCurrency: "EUR",
      price,
      availability: "https://schema.org/" + (row.page.available ? "InStock" : "OutOfStock"),
      seller: { "@type": "Organization", name: row.publicSellerName },
      shippingDetails: {
        "@type": "OfferShippingDetails",
        shippingDestination: { "@type": "DefinedRegion", addressCountry: country },
        shippingRate: { "@type": "MonetaryAmount", currency: "EUR", value: delivery },
      },
    },
  };
  return { google, chatgpt, structuredData };
}

type Catalogue = Pick<
  DemoSnapshot,
  "mode" | "products" | "offers" | "productSheets" | "connectionError"
>;
type Draft = ReturnType<typeof drafts>;
type Row = {
  offerId: string;
  skuId: string;
  productId: string;
  sellerId: string;
  title: string;
  holds: Hold[];
  preview: Draft | null;
};
const supported = (view: View) =>
  launchViews.some((o) => o.country === view.country && o.language === view.language);
const channelHolds: Hold[] = ["TEST_CATALOGUE", "CHANNEL_NOT_CONNECTED", "OPENAI_EU_NOT_CONFIRMED"];
export function listingTitle(title: string, offer: DemoOffer, language: MarketLanguage) {
  return [
    title,
    offer.variant === "Voorbeeldvariant" ? null : catalogText(offer.variant, language),
    offer.packQuantity > 1 ? "× " + offer.packQuantity : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
function sameIdentity(row: DiscoveryEvidence, offer: DemoOffer, view: View) {
  return (
    row.offerId === offer.id &&
    row.productId === offer.productId &&
    row.skuId === offer.skuId &&
    row.publicSellerId === offer.sellerId &&
    row.packQuantity === offer.packQuantity &&
    (row.packQuantity === 1) === (row.packSource === "single") &&
    row.page.offerId === offer.id &&
    row.page.skuId === offer.skuId &&
    row.page.sellerName === row.publicSellerName &&
    row.page.title === row.title &&
    row.page.market.country === view.country &&
    row.page.market.language === view.language
  );
}

export function reviewDiscovery(
  catalog: Catalogue,
  view: View,
  evidence: ReadonlyMap<string, unknown> = new Map(),
  registry?: Registry,
) {
  const products = new Map(catalog.products.map((p) => [p.id, p]));
  const origins = site.safeParse(registry);
  const rows: Row[] = catalog.offers.map((offer) => {
    const product = products.get(offer.productId);
    const holds: Hold[] = [...channelHolds];
    const row: Row = {
      offerId: offer.id,
      skuId: offer.skuId,
      productId: offer.productId,
      sellerId: offer.sellerId,
      title: product
        ? listingTitle(catalogText(product.title, view.language), offer, view.language)
        : "",
      holds,
      preview: null,
    };
    if (!supported(view)) holds.push("NOT_LAUNCH_VIEW");
    if (!product || offer.state !== "published") holds.push("UNPUBLISHED");
    else if (!soldIn(offer, view.country)) holds.push("DESTINATION");
    const sheet = catalog.productSheets?.[offer.productId];
    if (
      catalog.productSheets &&
      (!sheet || sheet.productId !== offer.productId || sheet.restricted !== false)
    )
      holds.push("RESTRICTED");
    if (
      catalog.connectionError ||
      !Number.isSafeInteger(offer.availabilityExample) ||
      offer.availabilityExample < 1
    )
      holds.push("NO_STOCK");
    const record = fact.safeParse(evidence.get(offer.id));
    if (!record.success) {
      holds.push("REVIEW_REQUIRED");
      return row;
    }
    const fields = record.data;
    const estimate = onePack(offer, view.country, null);
    if (
      !sameIdentity(fields, offer, view) ||
      !product ||
      fields.publicSellerName !== catalogText(offer.sellerName, view.language) ||
      fields.title !== row.title ||
      fields.description !== catalogText(productDetails(offer.productId).description, view.language)
    )
      holds.push("IDENTITY_MISMATCH");
    if (
      fields.page.priceCents !== offer.priceCents ||
      !estimate ||
      fields.page.deliveryCents !== estimate.shippingCents ||
      !fields.page.available ||
      fields.page.priceCents <= 0
    )
      holds.push("PRICE_OR_STOCK_CHANGED");
    if (fields.page.noIndex) holds.push("PAGE_NO_INDEX");
    if (!origins.success || !landing(origins.data, fields, offer, view)) holds.push("URL_OR_MEDIA");
    if (
      fields.assignment.status === "assigned" &&
      (fields.assignment.verifiedForSku !== offer.skuId || !publicBarcode(fields.assignment.gtin))
    )
      holds.push("IDENTIFIER_UNVERIFIED");
    if (
      (offer.variant !== "Voorbeeldvariant" &&
        (!fields.variant ||
          !Object.values(fields.variant).includes(catalogText(offer.variant, view.language)))) ||
      (fields.variant &&
        (!Object.keys(fields.variant).length ||
          !fields.groupTitle ||
          fields.skuId === fields.productId ||
          (fields.publicSellerId + "." + fields.productId).length > 50)) ||
      (!fields.variant && fields.groupTitle)
    )
      holds.push("VARIANT_INCOMPLETE");
    if (holds.every((h) => channelHolds.includes(h))) row.preview = drafts(fields, view);
    return row;
  });
  const conflicts = new Set<Row>();
  const slots = new Map<string, Row>();
  const owners = new Map<string, { key: string; rows: Row[] }>();
  for (const row of rows) {
    const unique = (key: string) => {
      const previous = slots.get(key);
      if (previous) {
        conflicts.add(row);
        conflicts.add(previous);
      } else slots.set(key, row);
    };
    unique("offer:" + row.offerId);
    if (!row.preview) continue;
    const product = row.preview.chatgpt;
    unique("item:" + product.item_id);
    const bind = (identity: string, key: string) => {
      const prior = owners.get(identity);
      if (prior) {
        if (prior.key !== key) {
          for (const other of prior.rows) conflicts.add(other);
          conflicts.add(row);
          prior.key = "";
        }
        prior.rows.push(row);
      } else owners.set(identity, { key, rows: [row] });
    };
    if (product.gtin) bind("gtin:" + gtinKey(product.gtin), row.skuId);
    bind("sku:" + row.skuId, JSON.stringify([row.productId, product.gtin ?? null, product.brand]));
    if (product.group_id && product.variant_dict) {
      const values = Object.entries(product.variant_dict).sort(([a], [b]) =>
        a.localeCompare(b, "en"),
      );
      bind(
        "group:" + product.group_id,
        JSON.stringify([row.preview.google.item_group_title, values.map(([key]) => key)]),
      );
      unique("variant:" + product.group_id + ":" + JSON.stringify(values));
    }
  }
  for (const row of conflicts) {
    row.holds.push("IDENTITY_COLLISION");
    row.preview = null;
  }
  return {
    view,
    reviewOnly: true as const,
    submissionEnabled: false as const,
    rows,
    counts: { total: rows.length, previews: rows.filter((r) => r.preview).length, exported: 0 },
  };
}
