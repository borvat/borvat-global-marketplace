import type { DemoOffer, DemoProduct } from "./demo-adapter";
import { listProducts, type ProductListing, type ProductQuery } from "./product-listing";
import { offerSpecs } from "./demo-product-details";
import { onePack } from "./one-pack";
import type { BuyerCountry } from "../../../../../packages/markets/index.mjs";

// Identity only. Re-read today's price and stock from the destination catalogue.
export type ComparisonPick = Pick<
  DemoOffer,
  "productId" | "id" | "sellerId" | "skuId" | "packQuantity"
>;
export function pickOffer({
  productId,
  id,
  sellerId,
  skuId,
  packQuantity,
}: DemoOffer): ComparisonPick {
  return { productId, id, sellerId, skuId, packQuantity };
}

export function selectedProducts(
  catalog: { products: DemoProduct[]; offers: DemoOffer[] },
  query: ProductQuery,
  picks: readonly ComparisonPick[],
): ProductListing[] {
  if (!picks.length || picks.length > 3) return [];
  const includeIds = new Set(
    picks
      .filter((p) => !query.includeIds || query.includeIds.has(p.productId))
      .map((p) => p.productId),
  );
  // Keep exact choices across searches, categories and pagination. Active
  // price, location, shop, gift, stock and saved-item constraints still apply.
  const choices = listProducts(catalog, { ...query, includeIds, query: "", category: "Alles" });
  const rows: ProductListing[] = [];
  for (const pick of picks) {
    const item = choices.find((row) => row.product.id === pick.productId);
    if (!item || rows.some((row) => row.product.id === pick.productId)) continue;
    const offer = item.offers.find(
      (o) =>
        o.id === pick.id &&
        o.skuId === pick.skuId &&
        o.sellerId === pick.sellerId &&
        o.packQuantity === pick.packQuantity,
    );
    if (offer) rows.push({ ...item, offer, delivered: query.delivered?.get(offer.id) });
  }
  return rows;
}

export function comparisonColumn(
  item: ProductListing,
  country: BuyerCountry,
  at: number | null,
  index: number,
) {
  const { product, offer } = item;
  return {
    index,
    product,
    offer,
    offers: item.offers,
    estimate: onePack(offer, country, at),
    specs: new Map(offerSpecs(product.id, offer.skuId)),
  };
}
export type ComparisonColumn = ReturnType<typeof comparisonColumn>;
export const pairs = [
  [0, 1],
  [0, 2],
  [1, 2],
] as const;
export function visibleColumns<T>(items: T[], narrow: boolean, pair: number) {
  if (!narrow || items.length !== 3) return items;
  const [a, b] = pairs[pair] ?? pairs[0];
  return [items[a], items[b]];
}
export const sameValues = (values: readonly (string | number | null)[]) => new Set(values).size < 2;
