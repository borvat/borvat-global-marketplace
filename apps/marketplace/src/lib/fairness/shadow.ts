/**
 * BORVAT fairness — Netherlands shadow monitoring only.
 *
 * This module calculates and records what the approved fairness rules
 * would decide. It is deliberately not wired into catalog, search,
 * buy-box visibility, penalties, closure, or funds handling: every
 * effect flag is false. Activation is a separate Sam/legal gate.
 *
 * Owner identity is carried only for audit attribution. It is never a
 * scoring input, so swapping the owner account between otherwise
 * identical offers cannot change scores or order.
 */
export const FAIRNESS_RULE_VERSION = "fairness-nl-shadow-2026-12-18-v2";
export const FAIRNESS_SHADOW_COUNTRY = "NL";
export const FAIRNESS_MODE = "shadow_monitoring" as const;

export const BUY_BOX_WEIGHTS = Object.freeze({
  deliveredPrice: 40,
  provenShipping: 25,
  stock: 15,
  returns: 10,
  storeRating: 10,
} as const);

export const FAIRNESS_EFFECTS = Object.freeze({
  changesVisibility: false,
  appliesPenalty: false,
  closesStore: false,
  freezesFunds: false,
} as const);

export type TrustLevel = "new" | "active" | "bronze" | "silver_trusted" | "gold";
export type VipSubscription = "standard" | "vip" | "vip_plus";
export type DelayResponsibility = "seller" | "carrier" | "borvat_warehouse" | "unproven";

export interface ShadowOffer {
  offerId: string;
  /** Audit attribution only. Never read by scoring or tie-breaking. */
  ownerAccountId: string;
  sellerId: string;
  published: boolean;
  availableQuantity: number;
  /** Total delivered price in cents for the buyer country, incl. shipping/tax. */
  deliveredPriceCents: number;
  /** Proven delivery days for the buyer country; null = «غير مثبت». */
  provenDeliveryDays: number | null;
  /** Seller-caused return rate 0..1 from server events; null = «غير مثبت». */
  sellerReturnRate: number | null;
  deliveredOrders: number;
  /** Sampled store rating 1..5; shown/proven only at >=20 sampled ratings. */
  sampledStoreRating: number | null;
  sampledRatingCount: number;
  /** VIP is a tools subscription. It grants no trust and no ranking weight. */
  vipSubscription: VipSubscription;
  sponsored?: boolean;
}

export interface ShadowOfferScore {
  offerId: string;
  ownerAccountId: string;
  eligible: boolean;
  eligibilityReasons: string[];
  /** Weighted score normalized over proven components only. */
  total: number;
  components: Record<keyof typeof BUY_BOX_WEIGHTS, number | null>;
  unproven: Array<keyof typeof BUY_BOX_WEIGHTS>;
  /**
   * Ranking-only caps applied to unproven components so «غير مثبت»
   * never becomes an advantage over a documented competitor. The
   * component itself stays null/unproven in the audit.
   */
  comparisonCaps: Partial<Record<keyof typeof BUY_BOX_WEIGHTS, number>>;
  tieGroup: string | null;
  rotationKey: string;
}

export interface ShadowDecisionAudit {
  ruleVersion: string;
  country: typeof FAIRNESS_SHADOW_COUNTRY;
  mode: typeof FAIRNESS_MODE;
  rotationSeed: string;
  weights: typeof BUY_BOX_WEIGHTS;
  effects: typeof FAIRNESS_EFFECTS;
  rankedOfferIds: string[];
  scores: ShadowOfferScore[];
  decisiveInputs: Array<{
    offerId: string;
    published: boolean;
    availableQuantity: number;
    deliveredPriceCents: number;
    provenDeliveryDays: number | null;
    sellerReturnRate: number | null;
    deliveredOrders: number;
    sampledStoreRating: number | null;
    sampledRatingCount: number;
  }>;
}

const round2 = (value: number) => Math.round(value * 100) / 100;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
const rate = (n: number | null) => n === null || (Number.isFinite(n) && n >= 0 && n <= 1);
const identifier = (s: string) =>
  typeof s === "string" && s.length > 0 && s.length <= 160 && s === s.trim() && !/[\r\n]/.test(s);
const compare = (a: string, b: string) => (a === b ? 0 : a < b ? -1 : 1);

function assertComparable(offers: ShadowOffer[], seed: string) {
  const seen = new Set<string>();
  if (!identifier(seed) || !Array.isArray(offers)) throw new Error("invalid_shadow_input");
  for (const item of offers) {
    if (
      !item ||
      ![item.offerId, item.ownerAccountId, item.sellerId].every(identifier) ||
      seen.has(item.offerId) ||
      typeof item.published !== "boolean" ||
      ![
        item.availableQuantity,
        item.deliveredPriceCents,
        item.deliveredOrders,
        item.sampledRatingCount,
      ].every(count) ||
      !rate(item.sellerReturnRate) ||
      (item.provenDeliveryDays !== null &&
        (!Number.isSafeInteger(item.provenDeliveryDays) || item.provenDeliveryDays < 1)) ||
      (item.sampledStoreRating !== null &&
        (!Number.isFinite(item.sampledStoreRating) ||
          item.sampledStoreRating < 1 ||
          item.sampledStoreRating > 5))
    )
      throw new Error("invalid_shadow_offer");
    seen.add(item.offerId);
  }
}

/** Deterministic announced rotation key: seed + offer only, never owner. */
export function rotationKey(rotationSeed: string, offerId: string): string {
  let hash = 2166136261;
  const input = `${rotationSeed}:${offerId}`;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function storeRatingProven(offer: ShadowOffer): boolean {
  return (
    offer.sampledStoreRating !== null &&
    offer.sampledStoreRating >= 1 &&
    offer.sampledStoreRating <= 5 &&
    Number.isInteger(offer.sampledRatingCount) &&
    offer.sampledRatingCount >= 20
  );
}

function eligibility(offer: ShadowOffer): string[] {
  const reasons: string[] = [];
  if (!offer.published) reasons.push("offer_not_published");
  if (!(offer.availableQuantity > 0)) reasons.push("out_of_stock");
  if (!(offer.deliveredPriceCents > 0)) reasons.push("delivered_price_unproven");
  return reasons;
}

/**
 * Shadow buy-box ranking for NL. Eligibility is decided before ranking;
 * ineligible offers never enter. Unproven components are excluded from
 * both numerator and denominator («غير مثبت» is not zero), so a small
 * seller is not punished for a small sample — with one guard: unproven
 * shipping is capped, for ranking only, at the worst documented
 * shipping score among eligible competitors, and at equal totals the
 * offer with fewer unproven components ranks first. Unknown shipping
 * therefore never beats documented shipping on identical offers, while
 * the component itself stays null/unproven in the audit. Sponsored/
 * VIP/owner identity carry no weight.
 */
export function rankShadowOffers(offers: ShadowOffer[], rotationSeed: string): ShadowDecisionAudit {
  assertComparable(offers, rotationSeed);
  const eligible = offers.filter((offer) => eligibility(offer).length === 0);
  const minPrice = eligible.reduce((n, offer) => Math.min(n, offer.deliveredPriceCents), Infinity);
  const maxPrice = eligible.reduce((n, offer) => Math.max(n, offer.deliveredPriceCents), 0);
  const documentedShippingScores = eligible
    .filter((offer) => offer.provenDeliveryDays !== null && offer.provenDeliveryDays > 0)
    .map(
      (offer) =>
        BUY_BOX_WEIGHTS.provenShipping *
        clamp01(1 - ((offer.provenDeliveryDays as number) - 1) / 6),
    );
  const unknownShippingCap = documentedShippingScores.length
    ? documentedShippingScores.reduce((a, b) => Math.min(a, b))
    : null;

  const scores: ShadowOfferScore[] = offers.map((offer) => {
    const reasons = eligibility(offer);
    const components: ShadowOfferScore["components"] = {
      deliveredPrice: null,
      provenShipping: null,
      stock: null,
      returns: null,
      storeRating: null,
    };
    const unproven: ShadowOfferScore["unproven"] = [];

    if (reasons.length === 0) {
      components.deliveredPrice =
        maxPrice === minPrice
          ? BUY_BOX_WEIGHTS.deliveredPrice
          : BUY_BOX_WEIGHTS.deliveredPrice *
            (1 - (offer.deliveredPriceCents - minPrice) / (maxPrice - minPrice));
      components.stock =
        BUY_BOX_WEIGHTS.stock * clamp01(Math.log1p(offer.availableQuantity) / Math.log1p(100));

      if (offer.provenDeliveryDays !== null && offer.provenDeliveryDays > 0) {
        components.provenShipping =
          BUY_BOX_WEIGHTS.provenShipping * clamp01(1 - (offer.provenDeliveryDays - 1) / 6);
      } else unproven.push("provenShipping");

      if (
        offer.sellerReturnRate !== null &&
        offer.sellerReturnRate >= 0 &&
        offer.sellerReturnRate <= 1 &&
        offer.deliveredOrders >= 10
      ) {
        components.returns = BUY_BOX_WEIGHTS.returns * (1 - offer.sellerReturnRate);
      } else unproven.push("returns");

      if (storeRatingProven(offer)) {
        components.storeRating =
          BUY_BOX_WEIGHTS.storeRating * ((offer.sampledStoreRating ?? 0) / 5);
      } else unproven.push("storeRating");
    }

    const comparisonCaps: ShadowOfferScore["comparisonCaps"] = {};
    let earned = 0;
    let provenWeight = 0;
    for (const key of Object.keys(BUY_BOX_WEIGHTS) as Array<keyof typeof BUY_BOX_WEIGHTS>) {
      const value = components[key];
      if (value !== null) {
        earned += value;
        provenWeight += BUY_BOX_WEIGHTS[key];
        components[key] = round2(value);
      } else if (key === "provenShipping" && reasons.length === 0 && unknownShippingCap !== null) {
        // Ranking-only cap: unknown shipping earns no more than the
        // worst documented shipping in this comparison. The audit
        // component remains null and listed as unproven.
        comparisonCaps.provenShipping = round2(unknownShippingCap);
        earned += unknownShippingCap;
        provenWeight += BUY_BOX_WEIGHTS.provenShipping;
      }
    }
    return {
      offerId: offer.offerId,
      ownerAccountId: offer.ownerAccountId,
      eligible: reasons.length === 0,
      eligibilityReasons: reasons,
      total: provenWeight ? round2((earned / provenWeight) * 100) : 0,
      components,
      unproven,
      comparisonCaps,
      tieGroup: null,
      rotationKey: rotationKey(rotationSeed, offer.offerId),
    };
  });

  const ranked = scores
    .filter((score) => score.eligible)
    .sort(
      (a, b) =>
        b.total - a.total ||
        // At equal totals, documented evidence beats «غير مثبت»
        // before rotation is consulted.
        a.unproven.length - b.unproven.length ||
        compare(a.rotationKey, b.rotationKey) ||
        compare(a.offerId, b.offerId),
    );
  // Mark exact ties: rotation, announced in advance, decides — never owner.
  for (let i = 1; i < ranked.length; i += 1) {
    const a = ranked[i - 1],
      b = ranked[i];
    if (a.total === b.total && a.unproven.length === b.unproven.length) {
      a.tieGroup = b.tieGroup = `tie:${a.total}`;
    }
  }

  return {
    ruleVersion: FAIRNESS_RULE_VERSION,
    country: FAIRNESS_SHADOW_COUNTRY,
    mode: FAIRNESS_MODE,
    rotationSeed,
    weights: BUY_BOX_WEIGHTS,
    effects: FAIRNESS_EFFECTS,
    rankedOfferIds: ranked.map((score) => score.offerId),
    scores,
    decisiveInputs: offers.map((offer) => ({
      offerId: offer.offerId,
      published: offer.published,
      availableQuantity: offer.availableQuantity,
      deliveredPriceCents: offer.deliveredPriceCents,
      provenDeliveryDays: offer.provenDeliveryDays,
      sellerReturnRate: offer.sellerReturnRate,
      deliveredOrders: offer.deliveredOrders,
      sampledStoreRating: offer.sampledStoreRating,
      sampledRatingCount: offer.sampledRatingCount,
    })),
  };
}

export interface BatteryMetrics {
  deliveredOrders: number;
  onTimeRate: number | null;
  cancellationRate: number | null;
  sellerReturnRate: number | null;
  /** Median first response within one business day. */
  respondsWithinBusinessDay: boolean | null;
  documentsCurrent: boolean;
  trustBadgeActive: boolean;
  vipSubscription: VipSubscription;
}

export interface BatteryDecision {
  level: TrustLevel;
  bars: 1 | 2 | 3 | 4 | 5;
  /** Gold star belongs to the earned gold level only, never to VIP. */
  goldStar: boolean;
  unproven: string[];
  reasons: string[];
}

/**
 * Visible trust battery for one buyer country. BORVAT's own store is
 * scored by this same function and does not start gold. VIP tools
 * subscription is accepted in the input shape and ignored.
 */
export function decideBattery(metrics: BatteryMetrics): BatteryDecision {
  if (
    !count(metrics.deliveredOrders) ||
    ![metrics.onTimeRate, metrics.cancellationRate, metrics.sellerReturnRate].every(rate) ||
    typeof metrics.documentsCurrent !== "boolean" ||
    typeof metrics.trustBadgeActive !== "boolean" ||
    (metrics.respondsWithinBusinessDay !== null &&
      typeof metrics.respondsWithinBusinessDay !== "boolean")
  )
    throw new Error("invalid_shadow_metrics");
  const unproven: string[] = [];
  if (metrics.onTimeRate === null) unproven.push("on_time_rate");
  if (metrics.cancellationRate === null) unproven.push("cancellation_rate");
  if (metrics.sellerReturnRate === null) unproven.push("seller_return_rate");
  if (metrics.respondsWithinBusinessDay === null) unproven.push("response_time");

  const proven =
    metrics.deliveredOrders >= 10 &&
    metrics.onTimeRate !== null &&
    metrics.cancellationRate !== null &&
    metrics.sellerReturnRate !== null &&
    metrics.respondsWithinBusinessDay !== null;
  if (!proven || !metrics.documentsCurrent) {
    return {
      level: metrics.deliveredOrders >= 10 ? "active" : "new",
      bars: metrics.deliveredOrders >= 10 ? 2 : 1,
      goldStar: false,
      unproven,
      reasons: [!metrics.documentsCurrent ? "documents_not_current" : "metrics_unproven"],
    };
  }

  const strong =
    (metrics.onTimeRate ?? 0) >= 0.95 &&
    (metrics.cancellationRate ?? 1) < 0.02 &&
    (metrics.sellerReturnRate ?? 1) < 0.05 &&
    metrics.respondsWithinBusinessDay === true;
  if (strong && metrics.trustBadgeActive) {
    return { level: "gold", bars: 5, goldStar: true, unproven, reasons: ["gold_earned"] };
  }
  if (metrics.trustBadgeActive) {
    return {
      level: "silver_trusted",
      bars: 4,
      goldStar: false,
      unproven,
      reasons: ["badge_active"],
    };
  }
  const near =
    (metrics.onTimeRate ?? 0) >= 0.9 &&
    (metrics.cancellationRate ?? 1) < 0.05 &&
    (metrics.sellerReturnRate ?? 1) < 0.1;
  return near
    ? { level: "bronze", bars: 3, goldStar: false, unproven, reasons: ["near_trusted"] }
    : { level: "active", bars: 2, goldStar: false, unproven, reasons: ["active"] };
}

export type WeekKind =
  | "decline"
  | "correction"
  | "documented_grace"
  | "no_orders"
  | "small_sample"
  | "excellent";

export interface DeclineCounterState {
  /** Internal consecutive-decline counter 0..5, separate from visible bars. */
  counter: number;
  /** Shadow only: a candidate flag for human/legal review, never an action. */
  closureReviewCandidate: boolean;
  effects: typeof FAIRNESS_EFFECTS;
}

/**
 * Weekly decline counter, independent of the visible battery. A new
 * seller at one bar is not closed after one bad week. Documented grace
 * and correction break the sequence (counter back to 0, so
 * decline, decline, grace, decline = 1). No-order and small-sample
 * weeks neither advance nor reset the counter and carry no penalty.
 */
export function advanceDeclineCounter(
  previousCounter: number,
  week: WeekKind,
): DeclineCounterState {
  const prev = Math.min(5, Math.max(0, Math.trunc(previousCounter) || 0));
  let counter = prev;
  if (week === "decline") counter = Math.min(5, prev + 1);
  else if (week === "correction" || week === "documented_grace" || week === "excellent") {
    counter = 0;
  }
  return { counter, closureReviewCandidate: counter >= 5, effects: FAIRNESS_EFFECTS };
}

export function attributeDelay(input: {
  sellerHandedOverOnTime: boolean | null;
  carrierDelayed: boolean | null;
  warehouseDelayed: boolean | null;
}): DelayResponsibility {
  if (input.warehouseDelayed) return "borvat_warehouse";
  if (input.sellerHandedOverOnTime === false) return "seller";
  if (input.carrierDelayed) return "carrier";
  return "unproven";
}
