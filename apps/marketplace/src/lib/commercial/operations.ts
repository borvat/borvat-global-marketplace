import type { DemoOffer, DemoSnapshot } from "./demo-adapter";
import { catalogText, type MarketLanguage } from "./catalog-locale";
import { normalizeSearch } from "./product-listing";
import { caseForRole } from "../../../../../packages/markets/support.mjs";

/**
 * A local view over synthetic data, never an authorization decision.
 * The display model has no address, contact, payment, basket or idempotency fields.
 */
export function operations(data: DemoSnapshot, sellerId: string | null) {
  const included = (line: { sellerId: string }) => sellerId === null || line.sellerId === sellerId;
  const products = new Map(data.products.map((p) => [p.id, p]));
  const offers = data.offers.filter(included).flatMap((offer) => {
    const product = products.get(offer.productId);
    return product ? [{ ...offer, title: product.title, category: product.category }] : [];
  });
  const events = (data.history ?? []).filter(included).slice().reverse();
  const orders = data.orders
    .slice()
    .reverse()
    .flatMap((order) => {
      const lines = order.lines
        .filter(included)
        .map((line) => ({ ...line, prepared: order.preparedSellerIds.includes(line.sellerId) }));
      if (!lines.length) return [];
      const cases = (data.cases ?? [])
        .filter((c) => c.orderId === order.id && included(c))
        .map((c) => caseForRole(c, sellerId ? "seller" : "admin"))
        .filter((c) => c !== null);
      const needsReply = cases.some((c) =>
        sellerId
          ? c.state === "waitingSeller"
          : ["waitingPlatform", "review", "appealed"].includes(c.state) ||
            (c.state === "waitingSeller" && !!c.dueAt && Date.parse(c.dueAt) <= Date.now()),
      );
      const notices = (order.returnNotices ?? []).filter(included);
      const prepared = lines.every((l) => l.prepared);
      return [
        {
          id: order.id,
          createdAt: order.createdAt,
          lines,
          cents: lines.reduce((sum, line) => sum + line.quantity * line.unitPriceCents, 0),
          cancelledAt: order.cancelledAt,
          notices,
          cases,
          prepared,
          needsAttention:
            needsReply || (!order.cancelledAt && (!prepared || notices.some((n) => !n.seenAt))),
          units: lines.reduce((sum, line) => sum + line.quantity * line.packQuantity, 0),
        },
      ];
    });
  const activeOrders = orders.filter((order) => !order.cancelledAt);
  const totals = {
    listed: offers.filter((o) => o.state === "published").length,
    skus: new Set(offers.map((o) => o.skuId)).size,
    review: offers.filter((o) => o.state === "review").length,
    soldOut: offers.filter((o) => o.availabilityExample === 0).length,
    open: orders.filter((o) => o.needsAttention).length,
    units: activeOrders.reduce((sum, o) => sum + o.units, 0),
    cents: activeOrders.reduce((sum, o) => sum + o.cents, 0),
  };
  return { offers, events, orders, totals };
}

export type Activity = ReturnType<typeof operations>;
export type Listing = Activity["offers"][number];
export type OfferFilter = "all" | "soldOut" | DemoOffer["state"];

export function filterOffers(
  offers: Listing[],
  filter: OfferFilter,
  query: string,
  language: MarketLanguage,
) {
  const terms = normalizeSearch(query).split(" ").filter(Boolean);
  return offers.filter((o) => {
    if (filter === "soldOut" ? o.availabilityExample !== 0 : filter !== "all" && o.state !== filter)
      return false;
    const text = normalizeSearch(
      [
        o.id,
        o.skuId,
        o.productId,
        o.title,
        o.sellerName,
        o.variant,
        o.category,
        ...[o.title, o.category, o.variant, o.sellerName].map((s) => catalogText(s, language)),
      ].join(" "),
    );
    return terms.every((t) => text.includes(t));
  });
}
