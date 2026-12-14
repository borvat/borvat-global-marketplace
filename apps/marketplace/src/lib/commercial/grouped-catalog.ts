import {
  indexDeliveryRates,
  type DeliveryListing,
} from "../../../../../packages/markets/delivery-rates.mjs";
import type { ProductSheet } from "../../../../../packages/markets/demo-product.mjs";
import {
  isCheckoutPolicy,
  type CheckoutPolicy,
} from "../../../../../packages/markets/delivery.mjs";
import type { PublicFeedback } from "../../../../../packages/markets/reviews.mjs";
import type { DemoSnapshot } from "./demo-adapter";
import type { BuyerCountry } from "./buyer-discovery";

export type GroupedCatalog = {
  format: "grouped-v1";
  checkoutPolicy: CheckoutPolicy;
  collections?: boolean;
  deliveryRates?: DeliveryListing[];
  reviews: PublicFeedback;
  products: { id: string; title: string; category?: string; productInfo: ProductSheet }[];
  skus: { id: string; product: string; pack: number; variant: string }[];
  sellers: { id: string; name: string }[];
  offers: {
    id: string;
    sku: string;
    seller: string;
    price: number;
    available: number;
    countries?: BuyerCountry[];
  }[];
};
function invalid(): never {
  throw Error("SERVICE_UNAVAILABLE");
}
function index<T extends { id: string }>(values: T[]) {
  const entries = new Map<string, T>();
  for (const v of values) {
    if (!v.id || entries.has(v.id)) invalid();
    entries.set(v.id, v);
  }
  return entries;
}

/** Never silently join an offer to a different merchant, variant or safety sheet. */
export function readGroupedCatalog(
  data: GroupedCatalog,
): Pick<
  DemoSnapshot,
  "products" | "offers" | "checkoutPolicy" | "collections" | "publicFeedback" | "productSheets"
> {
  if (data.format !== "grouped-v1" || !isCheckoutPolicy(data.checkoutPolicy)) invalid();
  const products = index(data.products),
    skus = index(data.skus),
    sellers = index(data.sellers);
  const rates = (() => {
    try {
      return indexDeliveryRates(
        data.deliveryRates === undefined ? [] : data.deliveryRates,
        new Set(sellers.keys()),
        data.checkoutPolicy,
      );
    } catch {
      return invalid();
    }
  })();
  const seen = new Set<string>();
  for (const p of data.products) if (!p.title || p.productInfo?.productId !== p.id) invalid();
  return {
    checkoutPolicy: data.checkoutPolicy,
    publicFeedback: data.reviews,
    collections: data.collections === true,
    productSheets: Object.fromEntries(data.products.map((p) => [p.id, p.productInfo])),
    products: data.products.map((p) => ({
      id: p.id,
      title: p.title,
      category: p.category ?? "Wonen",
      image: null,
    })),
    offers: data.offers.map((o) => {
      const sku = skus.get(o.sku),
        seller = sellers.get(o.seller);
      if (
        !sku ||
        !seller ||
        !products.has(sku.product) ||
        !o.id ||
        seen.has(o.id) ||
        !Number.isSafeInteger(o.price) ||
        o.price < 1 ||
        !Number.isSafeInteger(o.available) ||
        o.available < 0 ||
        !Number.isSafeInteger(sku.pack) ||
        sku.pack < 1
      )
        invalid();
      seen.add(o.id);
      return {
        id: o.id,
        productId: sku.product,
        skuId: sku.id,
        sellerId: seller.id,
        sellerName: seller.name,
        ...(rates.has(seller.id) && { rates: rates.get(seller.id) }),
        priceCents: o.price,
        countries: o.countries,
        packQuantity: sku.pack,
        availabilityExample: o.available,
        variant: sku.variant,
        delivery: "Native test · geen vervoerder",
        state: "published",
      };
    }),
  };
}
