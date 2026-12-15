/** Generated demo images only. See public/demo/ATTRIBUTION.md. */
import { collectionKeys, type CollectionKey } from "../../../lib/commercial/catalog-locale";

// The portable review build embeds the same images in a single document.
declare const __BORVAT_INLINE__: Readonly<Record<string, string>>;
function asset(path: string) {
  return import.meta.env?.MODE === "portable" ? __BORVAT_INLINE__[path] : path;
}
export const giftImage = asset("/demo/signature/gifts.webp");

export const studioImages = {
  weekend: asset("/demo/signature/weekend.webp"),
  kitchen: asset("/demo/signature/kitchen.webp"),
  sports: asset("/demo/signature/sports.webp"),
  play: asset("/demo/signature/play.webp"),
};
const studio = [
  "p01-tafel",
  "p02-bank",
  "p11-kast",
  "p05-vloerlamp",
  "p07-vloerkleed",
  "p04-pot",
  "p03-tuinset",
  "p13-parasol",
  "p14-vuurkorf",
  "p06-tafellamp",
  "p09-servies",
  "p12-mand",
  "p08-plaid",
  "p10-braadpan",
];

export const categoryProducts: Record<CollectionKey, string> = {
  Elektronica: "prd_016",
  Speelgoed: "prd_021",
  Wonen: "prd_002",
  Beauty: "prd_019",
  Sport: "prd_023",
  Tuin: "prd_007",
  Koken: "prd_014",
  Huishouden: "prd_028",
  Reizen: "prd_027",
  Verlichting: "prd_004",
  Textiel: "prd_013",
  Opbergen: "prd_012",
};
export const DEMO_CATEGORIES = collectionKeys.map((key) => ({ key, id: categoryProducts[key] }));
export { giftIds } from "../../../lib/commercial/gift-selection";
export function demoMedia(id: string, sku?: string) {
  if (!/^prd_0\d\d$/.test(id)) return null;
  const n = Number(id.slice(4)) - 1;
  const variantCell =
    n === 1 ? (sku?.endsWith("-zandbeige") ? 1 : 0) : n === 2 ? 3 : n === 5 ? 2 : null;
  if (variantCell !== null)
    return {
      src: asset("/demo/signature/variants.webp"),
      sheet: 2,
      x: variantCell % 2,
      y: Math.floor(variantCell / 2),
    };
  if (studio[n]) return { src: asset("/demo/v6/" + studio[n] + ".jpg"), sheet: 1, x: 0, y: 0 };
  if (n < 14 || n > 29) return null;
  return {
    src: asset("/demo/signature/assortment.webp"),
    sheet: 4,
    x: (n - 14) % 4,
    y: Math.floor((n - 14) / 4),
  };
}
export function inspiration(id: string) {
  const scenes: Record<string, string> = {
    prd_002: "c1-wonen",
    prd_004: "c3-verlichting",
    prd_005: "m03",
    prd_007: "c2-tuin",
    prd_010: "m02",
    prd_011: "m11",
    prd_012: "m07",
    prd_013: "m09",
    prd_014: "c5-koken",
  };
  return scenes[id] ? asset("/demo/v6/" + scenes[id] + ".jpg") : null;
}

/** A recalled or withdrawn article must also disappear from navigation artwork. */
export function visibleDepartments(
  rows: readonly {
    product: { id: string; category: string };
    offer: { availabilityExample: number };
  }[],
) {
  return Object.entries(categoryProducts).flatMap(([category, preferred]) => {
    const products = rows.filter((row) => row.product.category === category);
    if (!products.length) return [];
    const available = products.filter((row) => row.offer.availabilityExample > 0);
    const primary =
      available.find((row) => row.product.id === preferred) ?? available[0] ?? products[0];
    return [[category, primary.product.id] as const];
  });
}
