import { rankScore, type ProductReel, type ReelMetrics } from "./domain";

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
