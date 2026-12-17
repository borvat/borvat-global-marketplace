import {
  rankScore,
  type ApprovedOfferSnapshot,
  type ProductReel,
  type ReelMetrics,
} from "./domain";

export const VIP_VARIANTS = ["introduction", "real_use", "pre_purchase_question"] as const;

export function vipIdempotencyKey(sellerId: string, offerId: string, attempt = 1) {
  return `vip:${sellerId}:${offerId}:attempt:${attempt}`;
}

export function rankVipVariants(reels: ProductReel[], metrics: Map<string, ReelMetrics>) {
  return [...reels].sort(
    (a, b) => rankScore(metrics.get(b.id) ?? empty()) - rankScore(metrics.get(a.id) ?? empty()),
  );
}
function empty(): ReelMetrics {
  return { views: 0, completes: 0, productClicks: 0, addToCarts: 0, purchases: 0, returns: 0 };
}

export interface TrustedApprovedOfferRecord {
  seller_id: string;
  commerce_seller_id: string;
  product_id: string;
  offer_id: string;
  sku_id: string;
  variant_name: string;
  pack_quantity: number;
  title: string;
  description: string | null;
  image_url: string | null;
  price_cents: number;
  stock_quantity: number;
  offer_state: "published" | "draft" | "review";
  highlights: string[] | null;
  approved_claims: string[] | null;
  pre_purchase_answer: string | null;
  approved_at: string;
  approved_until: string | null;
}

/** Build generation input only from the server-owned approved-offer registry. */
export function approvedOfferFromTrustedRecord(
  row: TrustedApprovedOfferRecord,
  sellerId: string,
  now = new Date(),
): ApprovedOfferSnapshot {
  if (row.seller_id !== sellerId) throw new Error("seller_cannot_link_another_sellers_product");
  if (!row.approved_at || (row.approved_until && new Date(row.approved_until) <= now)) {
    throw new Error("approved_offer_record_expired");
  }
  return {
    id: row.product_id,
    sellerId: row.seller_id,
    commerceSellerId: row.commerce_seller_id,
    offerId: row.offer_id,
    skuId: row.sku_id,
    variantName: row.variant_name,
    packQuantity: Number(row.pack_quantity),
    offerState: row.offer_state,
    title: row.title,
    description: row.description,
    imageUrl: row.image_url,
    priceCents: Number(row.price_cents),
    stock: Number(row.stock_quantity),
    isActive: row.offer_state === "published",
    highlights: [...(row.highlights ?? [])],
    approvedClaims: [...(row.approved_claims ?? [])],
    prePurchaseAnswer: row.pre_purchase_answer,
  };
}

/** Aggregate private event/order rows into counts only; no order details leave the server. */
export function aggregateReelMetrics(
  reelIds: string[],
  events: Array<{ reel_id: unknown; event_type: unknown }>,
  orders: Array<{ reel_id: unknown }>,
): Record<string, ReelMetrics> {
  const metrics: Record<string, ReelMetrics> = {};
  for (const id of reelIds) metrics[id] = empty();
  for (const event of events) {
    const metric = metrics[String(event.reel_id)];
    if (!metric) continue;
    if (event.event_type === "view") metric.views++;
    if (event.event_type === "complete") metric.completes++;
    if (event.event_type === "product_click") metric.productClicks++;
    if (event.event_type === "add_to_cart") metric.addToCarts++;
  }
  for (const order of orders) {
    const metric = metrics[String(order.reel_id)];
    if (metric) metric.purchases++;
  }
  return metrics;
}
