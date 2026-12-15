import { giftFilters, giftParams } from "./gift-selection";
import { collectionKeys } from "./catalog-locale";
import type { DemoSnapshot, ProductSort } from "./demo-adapter";
import { buyerCatalog, rehearsalCatalog } from "./catalog-rehearsal";

import { marketFromParams } from "../../../../../packages/markets/index.mjs";
export type { BuyerCountry } from "../../../../../packages/markets/index.mjs";
export type Catalog = ReturnType<typeof buyerCatalog>;
// Read-only projection seam. The demo adapter remains the sole local command store.
export type CatalogReader = (snapshot: DemoSnapshot, signal: AbortSignal) => Promise<Catalog>;
export function projectCatalog(snapshot: DemoSnapshot): Catalog {
  // A file import can describe an offer, never approve prices for delivery.
  // Join rates from the same publication snapshot by store identity, outside catalog.v1.
  const rates = new Map(
    snapshot.offers.flatMap((o) => (o.rates ? [[o.sellerId, o.rates] as const] : [])),
  );
  return buyerCatalog(rehearsalCatalog(snapshot), rates);
}
export const readDemoCatalog: CatalogReader = async (snapshot, signal) => {
  signal.throwIfAborted();
  const catalog = projectCatalog(snapshot);
  signal.throwIfAborted();
  return catalog;
};
export function buyerLocation(href: string) {
  const url = new URL(href, "http://127.0.0.1");
  const category =
    collectionKeys.find((key) => key === url.searchParams.get("category")) ?? "Alles";
  let productId: string | null = null;
  let orderId: string | null = null;
  try {
    if (url.pathname.startsWith("/product/")) productId = decodeURIComponent(url.pathname.slice(9));
    if (url.pathname.startsWith("/bestelling/"))
      orderId = decodeURIComponent(url.pathname.slice(12));
  } catch {
    /* Malformed paths render the unknown-product state. */
  }
  const euros = (key: string) => {
    const raw = url.searchParams.get(key);
    return raw && /^\d{1,7}$/.test(raw) ? Number(raw) : null;
  };
  const sort = url.searchParams.get("sort");
  const assistant =
    url.pathname === "/discover" &&
    url.searchParams.getAll("view").length === 1 &&
    url.searchParams.get("view") === "assistant";
  const withDelivery =
    (url.pathname === "/discover" || !!productId) &&
    (!url.searchParams.has("view") || url.searchParams.get("view") === "saved") &&
    url.searchParams.getAll("price").length === 1 &&
    url.searchParams.get("price") === "delivered";
  return {
    path: url.pathname,
    productId,
    assistant,
    assistantOffer:
      assistant && url.searchParams.has("pick")
        ? url.searchParams.getAll("pick").length === 1 &&
          /^[A-Za-z0-9_-]{1,80}$/.test(url.searchParams.get("pick")!)
          ? url.searchParams.get("pick")
          : ""
        : null,
    withDelivery,
    ...marketFromParams(url.searchParams),
    query: (url.searchParams.get("q") ?? "").trim().slice(0, 200),
    studio: url.searchParams.get("view") === "studio",
    questions: url.pathname === "/requests" && url.searchParams.get("view") === "questions",
    scene:
      url.searchParams.get("view") === "studio"
        ? url.searchParams.getAll("scene").length > 1
          ? ""
          : url.searchParams.get("scene")
        : null,
    lists: url.pathname === "/discover" && url.searchParams.get("view") === "lists",
    saved: url.searchParams.get("view") === "saved",
    gifts: url.searchParams.get("view") === "gifts",
    gift: url.searchParams.get("view") === "gifts" ? giftFilters(url.searchParams) : null,
    layout: url.searchParams.get("layout") === "list" ? "list" : "grid",
    page: Math.max(1, euros("page") ?? 1),
    merchant: url.searchParams.get("merchant"),
    checkoutSeller: url.pathname === "/afrekenen" ? url.searchParams.get("seller") : null,
    category,
    sort: (sort === "price" || sort === "price-desc" ? sort : "title") as ProductSort,
    minPrice: euros("min"),
    maxPrice: euros("max"),
    inStock: url.searchParams.get("stock") === "1",
    orderId,
    simulateCatalogError: url.searchParams.get("testfout") === "catalogus",
    offerId: url.searchParams.get("offer"),
    skuId: url.searchParams.get("sku"),
  };
}
export function buyerHref(
  path: string,
  current: string,
  changes: Record<string, string | null> = {},
) {
  const url = new URL(current, "http://127.0.0.1");
  url.pathname = path;
  url.hash = "";
  if (path !== "/afrekenen") url.searchParams.delete("seller");
  if (path !== "/requests" && url.searchParams.get("view") === "questions")
    url.searchParams.delete("view");
  if (path !== "/discover" && !path.startsWith("/product/")) {
    for (const key of [
      "view",
      "category",
      "q",
      "sort",
      "min",
      "max",
      "price",
      "stock",
      "testfout",
      "merchant",
      "layout",
      ...giftParams,
      "page",
    ])
      url.searchParams.delete(key);
  }
  if (!path.startsWith("/product/")) {
    url.searchParams.delete("offer");
    url.searchParams.delete("sku");
  }
  if (
    Object.keys(changes).some((key) =>
      [
        "q",
        ...giftParams,
        "view",
        "category",
        "min",
        "max",
        "price",
        "stock",
        "merchant",
        "sort",
        "country",
        "lang",
      ].includes(key),
    )
  )
    url.searchParams.delete("page");
  for (const [key, value] of Object.entries(changes)) {
    if (!value) url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  if (
    (url.searchParams.has("view") && url.searchParams.get("view") !== "saved") ||
    (path !== "/discover" && !path.startsWith("/product/")) ||
    url.searchParams.getAll("price").length !== 1 ||
    url.searchParams.get("price") !== "delivered"
  )
    url.searchParams.delete("price");
  if (url.searchParams.get("view") !== "studio") url.searchParams.delete("scene");
  if (path !== "/discover" || url.searchParams.get("view") !== "assistant")
    url.searchParams.delete("pick");
  if (url.searchParams.get("view") !== "gifts")
    for (const key of giftParams) url.searchParams.delete(key);
  return url.pathname + url.search;
}
