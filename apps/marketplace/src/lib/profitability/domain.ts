export const UNPROVEN_LABEL = "غير مثبت" as const;

export type ProfitabilityEntryType =
  | "revenue"
  | "cogs"
  | "commission"
  | "shipping"
  | "returns_refunds"
  | "ad_spend"
  | "vat";

export type CostCategory = Exclude<ProfitabilityEntryType, "revenue">;

/** How VAT relates to the recorded revenue. Never inferred. */
export type VatTreatment =
  | "included_in_revenue"
  | "excluded_from_revenue"
  | "reverse_charge"
  | "exempt"
  | "unknown";

export interface ProfitabilityLedgerEntry {
  id: string;
  sellerId: string;
  commerceSellerId: string;
  productId: string;
  offerId: string | null;
  reelId: string | null;
  /** Order this entry belongs to. Costs must match every revenue order. */
  orderId: string | null;
  entryType: ProfitabilityEntryType;
  /** Non-negative magnitude in cents; direction is derived from entryType. */
  amountCents: number;
  currency: string;
  vatTreatment: VatTreatment;
  /** Explicit zero confirmation (e.g. no returns) vs. simply no record. */
  confirmedZero: boolean;
  source: string;
  externalRef: string;
  occurredAt: string;
}

export const REQUIRED_COST_CATEGORIES: CostCategory[] = [
  "cogs",
  "commission",
  "shipping",
  "returns_refunds",
  "ad_spend",
  "vat",
];

export interface ProfitabilitySummary {
  key: string;
  productId: string;
  reelId: string | null;
  period: string; // YYYY-MM (UTC month of occurredAt)
  currency: string;
  revenueCents: number | null;
  costsCents: Record<CostCategory, number | null>;
  vatTreatments: VatTreatment[];
  /** Categories with no ledger record at all: غير مثبت, never assumed zero. */
  missingCategories: Array<CostCategory | "revenue" | "vat_treatment">;
  /** Distinct orders with revenue in this group. */
  orderCount: number;
  /** Orders with every required cost category matched to that order. */
  fullyMatchedOrderCount: number;
  /** Per-category revenue orders still lacking a matched cost entry. */
  unmatchedOrderIds: Record<CostCategory, string[]>;
  complete: boolean;
  /** Null unless every required input is proven. */
  netProfitCents: number | null;
  /** Net profit / net-of-VAT revenue; null unless complete and revenue > 0. */
  marginRatio: number | null;
  /** Revenue minus only the proven costs; for display, labelled incomplete. */
  knownSubtotalCents: number | null;
}

function assertEntry(entry: ProfitabilityLedgerEntry): void {
  if (!Number.isSafeInteger(entry.amountCents) || entry.amountCents < 0) {
    throw new Error("profitability_invalid_amount");
  }
  if (entry.confirmedZero && entry.amountCents !== 0) {
    throw new Error("profitability_confirmed_zero_nonzero");
  }
  if (!entry.sellerId || !entry.productId || !entry.currency) {
    throw new Error("profitability_invalid_entry");
  }
}

/**
 * VAT is a profit cost only when revenue was recorded VAT-inclusive.
 * When revenue is VAT-exclusive, or reverse-charge/exempt, the VAT entry
 * must be an explicit zero; a non-zero VAT amount there is contradictory
 * and makes the summary incomplete rather than silently double-counted.
 */
function vatCostCents(
  vatCents: number | null,
  treatments: VatTreatment[],
): { cost: number | null; treatmentKnown: boolean } {
  const known = treatments.filter((t) => t !== "unknown");
  if (known.length === 0 || new Set(known).size > 1) {
    return { cost: null, treatmentKnown: false };
  }
  const treatment = known[0];
  if (vatCents === null) return { cost: null, treatmentKnown: true };
  if (treatment === "included_in_revenue") return { cost: vatCents, treatmentKnown: true };
  if (vatCents !== 0) return { cost: null, treatmentKnown: false };
  return { cost: 0, treatmentKnown: true };
}

export function summarizeProfitability(
  entries: ProfitabilityLedgerEntry[],
  groupBy: "product" | "reel" = "product",
): ProfitabilitySummary[] {
  const groups = new Map<string, ProfitabilityLedgerEntry[]>();
  for (const entry of entries) {
    assertEntry(entry);
    const period = entry.occurredAt.slice(0, 7);
    const reelKey = groupBy === "reel" ? (entry.reelId ?? "no-reel") : "all-reels";
    const key = [entry.sellerId, entry.currency, period, entry.productId, reelKey].join("|");
    const list = groups.get(key) ?? [];
    list.push(entry);
    groups.set(key, list);
  }

  const summaries: ProfitabilitySummary[] = [];
  for (const [key, list] of groups) {
    const first = list[0];
    const sum = (type: ProfitabilityEntryType): number | null => {
      const rows = list.filter((e) => e.entryType === type);
      if (rows.length === 0) return null;
      return rows.reduce((total, e) => total + e.amountCents, 0);
    };
    const revenueRows = list.filter((e) => e.entryType === "revenue");
    const revenueCents = sum("revenue");
    // Completeness is per order, not per category: one shipping entry for
    // one of ten orders does not prove shipping for the other nine.
    const revenueOrderIds = [
      ...new Set(revenueRows.map((e) => e.orderId).filter((id): id is string => Boolean(id))),
    ];
    const revenueWithoutOrder = revenueRows.some((e) => !e.orderId);
    const unmatchedOrderIds = Object.fromEntries(
      REQUIRED_COST_CATEGORIES.map((category) => {
        const covered = new Set(
          list.filter((e) => e.entryType === category && e.orderId).map((e) => e.orderId as string),
        );
        return [category, revenueOrderIds.filter((orderId) => !covered.has(orderId))];
      }),
    ) as Record<CostCategory, string[]>;
    const fullyMatchedOrderCount = revenueOrderIds.filter((orderId) =>
      REQUIRED_COST_CATEGORIES.every((category) => !unmatchedOrderIds[category].includes(orderId)),
    ).length;
    const rawCosts = Object.fromEntries(
      REQUIRED_COST_CATEGORIES.map((c) => {
        // Only costs matched to a revenue order in this group count. A
        // category is proven only when it covers every revenue order;
        // partial coverage stays غير مثبت (null), never a partial sum
        // presented as the group total.
        if (revenueOrderIds.length === 0 || unmatchedOrderIds[c].length > 0) return [c, null];
        const rows = list.filter(
          (e) => e.entryType === c && e.orderId && revenueOrderIds.includes(e.orderId),
        );
        return [c, rows.reduce((total, e) => total + e.amountCents, 0)];
      }),
    ) as Record<CostCategory, number | null>;
    const vatTreatments = [...new Set(list.map((e) => e.vatTreatment))];
    const vat = vatCostCents(rawCosts.vat, vatTreatments);
    const costsCents: Record<CostCategory, number | null> = { ...rawCosts, vat: vat.cost };

    const missing: ProfitabilitySummary["missingCategories"] = [];
    if (revenueCents === null || revenueWithoutOrder || revenueOrderIds.length === 0) {
      missing.push("revenue");
    }
    for (const category of REQUIRED_COST_CATEGORIES) {
      if (costsCents[category] === null) missing.push(category);
    }
    if (!vat.treatmentKnown && !missing.includes("vat")) missing.push("vat_treatment");

    const complete = missing.length === 0 && revenueCents !== null;
    const provenCosts = REQUIRED_COST_CATEGORIES.reduce(
      (total, c) => total + (costsCents[c] ?? 0),
      0,
    );
    const knownSubtotalCents = revenueCents === null ? null : revenueCents - provenCosts;
    const netProfitCents = complete ? knownSubtotalCents : null;
    const netRevenueCents = revenueCents === null ? null : revenueCents - (costsCents.vat ?? 0);
    const marginRatio =
      complete && netProfitCents !== null && netRevenueCents !== null && netRevenueCents > 0
        ? netProfitCents / netRevenueCents
        : null;

    summaries.push({
      key,
      productId: first.productId,
      reelId: groupBy === "reel" ? first.reelId : null,
      period: first.occurredAt.slice(0, 7),
      currency: first.currency,
      revenueCents,
      costsCents,
      vatTreatments,
      missingCategories: missing,
      orderCount: revenueOrderIds.length,
      fullyMatchedOrderCount,
      unmatchedOrderIds,
      complete,
      netProfitCents,
      marginRatio,
      knownSubtotalCents,
    });
  }
  return summaries.sort(
    (a, b) => b.period.localeCompare(a.period) || a.productId.localeCompare(b.productId),
  );
}

export function canSellerViewProfitability(
  actorSellerId: string,
  entry: Pick<ProfitabilityLedgerEntry, "sellerId">,
): boolean {
  return actorSellerId.length > 0 && actorSellerId === entry.sellerId;
}

/** Seller may only provide COGS for their own ledger; all other inputs are server-owned. */
export function canSellerProvideEntry(
  actorSellerId: string,
  entry: Pick<ProfitabilityLedgerEntry, "sellerId" | "entryType">,
): boolean {
  return canSellerViewProfitability(actorSellerId, entry) && entry.entryType === "cogs";
}
