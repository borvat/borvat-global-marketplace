export type ProvenMetric<T> =
  | { status: "proven"; value: T; sampleSize: number; source: string }
  | { status: "unproven"; label: "غير مثبت"; reason: string };

export interface SellerTrustInputs {
  rating?: {
    average: number;
    reviewCount: number;
    source: "verified_purchase" | "product_seed" | "unknown";
  } | null;
  shipping?: {
    medianDays: number;
    deliveredOrders: number;
    source: "server_delivery_events" | "seller_claim" | "unknown";
  } | null;
  returns?: {
    returnRatePercent: number;
    deliveredOrders: number;
    source: "server_return_events" | "seller_claim" | "unknown";
  } | null;
  followers?: {
    count: number;
    source: "server_followers" | "client_estimate" | "unknown";
  } | null;
}

export interface SellerTrustSummary {
  rating: ProvenMetric<{ average: number; reviewCount: number }>;
  shipping: ProvenMetric<{ medianDays: number }>;
  returns: ProvenMetric<{ returnRatePercent: number }>;
  followers: ProvenMetric<{ count: number }>;
}

const unproven = (reason: string): ProvenMetric<never> => ({
  status: "unproven",
  label: "غير مثبت",
  reason,
});

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Public seller metrics are displayable only from server-owned aggregates
 * with enough delivered/reviewed orders. Product seed ratings, seller claims
 * and client estimates deliberately remain «غير مثبت».
 */
export function buildSellerTrustSummary(input: SellerTrustInputs): SellerTrustSummary {
  const rating =
    input.rating?.source === "verified_purchase" &&
    finite(input.rating.average) &&
    input.rating.average >= 1 &&
    input.rating.average <= 5 &&
    Number.isInteger(input.rating.reviewCount) &&
    input.rating.reviewCount >= 5
      ? {
          status: "proven" as const,
          value: { average: input.rating.average, reviewCount: input.rating.reviewCount },
          sampleSize: input.rating.reviewCount,
          source: input.rating.source,
        }
      : unproven("No verified-purchase rating aggregate with at least 5 reviews.");

  const shipping =
    input.shipping?.source === "server_delivery_events" &&
    finite(input.shipping.medianDays) &&
    input.shipping.medianDays >= 0 &&
    Number.isInteger(input.shipping.deliveredOrders) &&
    input.shipping.deliveredOrders >= 10
      ? {
          status: "proven" as const,
          value: { medianDays: input.shipping.medianDays },
          sampleSize: input.shipping.deliveredOrders,
          source: input.shipping.source,
        }
      : unproven("No server delivery aggregate with at least 10 delivered orders.");

  const returns =
    input.returns?.source === "server_return_events" &&
    finite(input.returns.returnRatePercent) &&
    input.returns.returnRatePercent >= 0 &&
    input.returns.returnRatePercent <= 100 &&
    Number.isInteger(input.returns.deliveredOrders) &&
    input.returns.deliveredOrders >= 10
      ? {
          status: "proven" as const,
          value: { returnRatePercent: input.returns.returnRatePercent },
          sampleSize: input.returns.deliveredOrders,
          source: input.returns.source,
        }
      : unproven("No server returns aggregate with at least 10 delivered orders.");

  const followers =
    input.followers?.source === "server_followers" &&
    Number.isInteger(input.followers.count) &&
    input.followers.count >= 0
      ? {
          status: "proven" as const,
          value: { count: input.followers.count },
          sampleSize: input.followers.count,
          source: input.followers.source,
        }
      : unproven("No server-owned follower count is available.");

  return { rating, shipping, returns, followers };
}
