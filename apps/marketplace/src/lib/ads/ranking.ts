/**
 * Transparent BORVAT internal ads ranking.
 *
 * Budget is deliberately capped at 10 of 100 points. Proven quality,
 * delivered sales and low returns carry the other 90. Metrics below the
 * evidence thresholds score zero and stay «غير مثبت»; a seller claim or a
 * larger budget can never substitute for server-owned aggregates.
 * Launch/spend is disabled: every placement is labelled sponsored and
 * canServe stays false until Sam approves a separate launch gate.
 */
export const AD_RANKING_WEIGHTS = {
  quality: 40,
  sales: 25,
  returns: 25,
  budget: 10,
} as const;

export const AD_LAUNCH_ENABLED = false;
export const AD_DAILY_BUDGET_CAP_CENTS = 50_000;

export type AdCampaignStatus =
  | "draft"
  | "pending_review"
  | "approved_paused"
  | "paused"
  | "rejected";

export interface AdCandidate {
  campaignId: string;
  offerId: string;
  status: AdCampaignStatus;
  offerState: string;
  availableQuantity: number;
  /** Display cap only. No spend, charge or launch is implemented. */
  dailyBudgetCents: number;
  metrics?: {
    ratingAverage?: number | null;
    reviewCount?: number | null;
    deliveredOrders?: number | null;
    returnedOrders?: number | null;
    source?: string | null;
  } | null;
}

export interface AdScore {
  campaignId: string;
  offerId: string;
  sponsored: true;
  label: "Sponsored · ممول";
  total: number;
  components: { quality: number; sales: number; returns: number; budget: number };
  unproven: Array<"quality" | "sales" | "returns">;
  eligible: boolean;
  canServe: false;
  reasons: string[];
}

const round2 = (value: number) => Math.round(value * 100) / 100;
const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

export function scoreAdCandidate(candidate: AdCandidate): AdScore {
  const metrics = candidate.metrics;
  const serverMetrics = metrics?.source === "server_aggregate";
  const unproven: AdScore["unproven"] = [];

  const qualityProven =
    serverMetrics &&
    finite(metrics?.ratingAverage) &&
    metrics.ratingAverage >= 1 &&
    metrics.ratingAverage <= 5 &&
    Number.isInteger(metrics.reviewCount) &&
    (metrics.reviewCount ?? 0) >= 5;
  if (!qualityProven) unproven.push("quality");
  const quality = qualityProven
    ? AD_RANKING_WEIGHTS.quality * ((metrics.ratingAverage ?? 0) / 5)
    : 0;

  const delivered = metrics?.deliveredOrders;
  const salesProven = serverMetrics && Number.isInteger(delivered) && (delivered ?? 0) >= 10;
  if (!salesProven) unproven.push("sales");
  const sales = salesProven
    ? AD_RANKING_WEIGHTS.sales * Math.min(1, Math.log1p(delivered ?? 0) / Math.log1p(1000))
    : 0;

  const returned = metrics?.returnedOrders;
  const returnsProven =
    salesProven &&
    Number.isInteger(returned) &&
    (returned ?? -1) >= 0 &&
    (returned ?? 0) <= (delivered ?? 0);
  if (!returnsProven) unproven.push("returns");
  const returns = returnsProven
    ? AD_RANKING_WEIGHTS.returns * (1 - (returned ?? 0) / (delivered ?? 1))
    : 0;

  const budgetCents = Math.min(
    AD_DAILY_BUDGET_CAP_CENTS,
    Math.max(0, finite(candidate.dailyBudgetCents) ? candidate.dailyBudgetCents : 0),
  );
  const budget =
    AD_RANKING_WEIGHTS.budget * (Math.log1p(budgetCents) / Math.log1p(AD_DAILY_BUDGET_CAP_CENTS));

  const reasons: string[] = [];
  if (candidate.status !== "approved_paused") reasons.push("campaign_not_approved");
  if (candidate.offerState !== "published") reasons.push("offer_not_published");
  if (!(candidate.availableQuantity > 0)) reasons.push("out_of_stock");
  if (!AD_LAUNCH_ENABLED) reasons.push("launch_disabled");
  const eligible =
    candidate.status === "approved_paused" &&
    candidate.offerState === "published" &&
    candidate.availableQuantity > 0;

  const components = {
    quality: round2(quality),
    sales: round2(sales),
    returns: round2(returns),
    budget: round2(budget),
  };
  return {
    campaignId: candidate.campaignId,
    offerId: candidate.offerId,
    sponsored: true,
    label: "Sponsored · ممول",
    total: round2(components.quality + components.sales + components.returns + components.budget),
    components,
    unproven,
    eligible,
    canServe: false,
    reasons,
  };
}

export function rankAdCandidates(candidates: AdCandidate[]): AdScore[] {
  return candidates
    .map(scoreAdCandidate)
    .sort(
      (a, b) =>
        Number(b.eligible) - Number(a.eligible) ||
        b.total - a.total ||
        b.components.quality - a.components.quality ||
        a.campaignId.localeCompare(b.campaignId),
    );
}
