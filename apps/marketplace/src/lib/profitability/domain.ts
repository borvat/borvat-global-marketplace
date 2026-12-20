import { evidenceTime, filled, whole } from "../catalog/evidence";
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
  sellerId: string;
  commerceSellerId: string;
  /** Costs without matching revenue in this period, shop and offer. */
  unassignedCount: number;
  productId: string;
  reelId: string | null;
  period: string; // YYYY-MM (UTC month of occurredAt)
  currency: string;
  revenueCents: number | null;
  /** Margin basis after any included VAT, only with matched tax evidence. */
  netRevenueCents: number | null;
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

const types = new Set<string>(["revenue", ...REQUIRED_COST_CATEGORIES]);
const treatments = new Set<string>([
  "included_in_revenue",
  "excluded_from_revenue",
  "reverse_charge",
  "exempt",
  "unknown",
]);

export function assertEntry(entry: ProfitabilityLedgerEntry) {
  if (!whole(entry.amountCents)) throw Error("profitability_invalid_amount");
  if (entry.confirmedZero === true && entry.amountCents !== 0)
    throw Error("profitability_confirmed_zero_nonzero");
  if (
    typeof entry.confirmedZero !== "boolean" ||
    ![
      entry.id,
      entry.sellerId,
      entry.commerceSellerId,
      entry.productId,
      entry.source,
      entry.externalRef,
    ].every(filled) ||
    ![entry.offerId, entry.reelId, entry.orderId].every((v) => v === null || filled(v)) ||
    !types.has(entry.entryType) ||
    !treatments.has(entry.vatTreatment) ||
    !filled(entry.currency) ||
    !/^[A-Z]{3}$/.test(entry.currency) ||
    !Number.isFinite(evidenceTime(entry.occurredAt))
  )
    throw Error("profitability_invalid_entry");
}
function add(sum: number, value: number) {
  const result = sum + value;
  if (!Number.isSafeInteger(result)) throw Error("profitability_total_out_of_range");
  return result;
}
const proven = (e: ProfitabilityLedgerEntry) => e.amountCents !== 0 || e.confirmedZero === true;
const reference = (e: ProfitabilityLedgerEntry) => JSON.stringify([e.orderId, e.offerId]);
const periodOf = (e: ProfitabilityLedgerEntry) => new Date(e.occurredAt).toISOString().slice(0, 7);

/** Match costs on order AND offer within an isolated shop. The same order
 * may contain two packs of the same product. Do not count one pack's cost
 * as proof for the other. The ledger contract uses UTC occurrence months,
 * independently of Amsterdam receipt weeks and the payout calculator. */
function summarizeGroup(
  key: string,
  list: ProfitabilityLedgerEntry[],
  byReel: boolean,
): ProfitabilitySummary {
  const first = list[0];
  const revenueRows = list.filter((e) => e.entryType === "revenue");
  const sales = new Map<string, { order: string; total: number }>();
  const orders = new Set<string>();
  let gross = 0;
  let hasRevenue = revenueRows.length > 0;
  for (const e of revenueRows) {
    if (!e.orderId || !proven(e)) {
      hasRevenue = false;
      continue;
    }
    const ref = reference(e);
    gross = add(gross, e.amountCents);
    sales.set(ref, { order: e.orderId, total: add(sales.get(ref)?.total ?? 0, e.amountCents) });
    orders.add(e.orderId);
  }
  const revenueCents = hasRevenue ? gross : null;
  const unmatched = new Set<string>();
  const unmatchedOrderIds = {} as Record<CostCategory, string[]>;
  const costsCents = {} as Record<CostCategory, number | null>;
  const missing: ProfitabilitySummary["missingCategories"] = [];
  if (revenueCents === null) missing.push("revenue");
  const vatTreatments = [...new Set(list.map((e) => e.vatTreatment))].sort();
  const vatKnown = vatTreatments.length === 1 && vatTreatments[0] !== "unknown";
  let unassignedCount = 0;
  let provenCosts = 0;
  for (const category of REQUIRED_COST_CATEGORIES) {
    const amounts = new Map<string, number>();
    const uncertain = new Set<string>();
    let unattached = false;
    for (const e of list) {
      if (e.entryType !== category) continue;
      const ref = reference(e);
      if (!sales.has(ref)) {
        unassignedCount++;
        unattached = true;
        continue;
      }
      if (!proven(e)) {
        uncertain.add(ref);
        continue;
      }
      amounts.set(ref, add(amounts.get(ref) ?? 0, e.amountCents));
    }
    let total = 0;
    const pending = new Set<string>();
    for (const [ref, sale] of sales) {
      const amount = amounts.get(ref);
      const vatInvalid =
        category === "vat" &&
        (!vatKnown ||
          (vatTreatments[0] === "included_in_revenue" ? (amount ?? 0) > sale.total : amount !== 0));
      if (amount === undefined || uncertain.has(ref) || vatInvalid) {
        pending.add(sale.order);
        unmatched.add(sale.order);
      } else total = add(total, amount);
    }
    unmatchedOrderIds[category] = [...pending].sort();
    if (!sales.size || pending.size || unattached) {
      missing.push(category);
      costsCents[category] = null;
    } else {
      costsCents[category] = total;
      provenCosts = add(provenCosts, total);
    }
  }
  if (!vatKnown) missing.push("vat_treatment");
  const complete = missing.length === 0 && revenueCents !== null && unassignedCount === 0;
  const knownSubtotalCents = revenueCents === null ? null : revenueCents - provenCosts;
  const netProfitCents = complete ? knownSubtotalCents : null;
  const netRevenueCents =
    revenueCents === null || costsCents.vat === null ? null : revenueCents - costsCents.vat;
  return {
    key,
    sellerId: first.sellerId,
    commerceSellerId: first.commerceSellerId,
    unassignedCount,
    productId: first.productId,
    reelId: byReel ? first.reelId : null,
    period: periodOf(first),
    currency: first.currency,
    revenueCents,
    netRevenueCents,
    costsCents,
    vatTreatments,
    missingCategories: missing,
    orderCount: orders.size,
    fullyMatchedOrderCount: orders.size - unmatched.size,
    unmatchedOrderIds,
    complete,
    knownSubtotalCents,
    netProfitCents,
    marginRatio:
      netProfitCents !== null && netRevenueCents !== null && netRevenueCents > 0
        ? netProfitCents / netRevenueCents
        : null,
  };
}
export function summarizeProfitability(
  entries: ProfitabilityLedgerEntry[],
  groupBy: "product" | "reel" = "product",
): ProfitabilitySummary[] {
  const groups = new Map<string, ProfitabilityLedgerEntry[]>();
  const ids = new Set<string>(),
    events = new Set<string>();
  const byReel = groupBy === "reel";
  for (const e of entries) {
    assertEntry(e);
    // Match both actual uniqueness constraints. Duplicate pages or an
    // inconsistent feed must not turn a single posting into two.
    const event = JSON.stringify([e.sellerId, e.source, e.externalRef, e.entryType]);
    if (ids.has(e.id) || events.has(event)) throw Error("profitability_repeated_posting");
    ids.add(e.id);
    events.add(event);
    const key = JSON.stringify([
      e.sellerId,
      e.commerceSellerId,
      e.currency,
      periodOf(e),
      e.productId,
      byReel ? e.reelId : null,
    ]);
    const rows = groups.get(key) ?? [];
    rows.push(e);
    groups.set(key, rows);
  }
  const summaries = Array.from(groups, ([key, list]) => summarizeGroup(key, list, byReel));
  return summaries.sort(
    (a, b) =>
      b.period.localeCompare(a.period) ||
      a.productId.localeCompare(b.productId) ||
      (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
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
