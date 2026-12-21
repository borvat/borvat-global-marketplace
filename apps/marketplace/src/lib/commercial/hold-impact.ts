import { isHeld, type SettlementSummary } from "./merchant-desk";

const cents = (n: number) => Number.isSafeInteger(n) && n >= 0;

// Input is the validated readDesk projection. Hold the exact same transfers,
// credits and reversed commission fixed. Subtract the projection without
// active holds from the observed offsets. This marginal effect cannot say
// which ticket funded which week or predict when a hold will be lifted.
export function explainHolds(s: SettlementSummary) {
  if (s.blocked || s.upcomingCents === null || s.laterCents === null) return null;
  let prior = s.paidCents + (s.creditedCents - s.restoredCents);
  const held = s.claims.reduce((sum, c) => sum + (isHeld(c.status) ? c.amountCents : 0), 0);
  if (!cents(prior + held) || !cents(prior) || held !== s.heldCents) return null;

  let nextCents = 0,
    laterCents = 0,
    next = 0,
    later = 0;
  let previous = "";
  const weeks = [];
  for (const w of s.weeks) {
    const net = w.grossCents - w.feeCents;
    const priorCents = Math.min(net, prior);
    prior -= priorCents;
    const heldCents = w.offsetCents - priorCents;
    if (
      !cents(priorCents) ||
      !cents(heldCents) ||
      !cents(w.remainingCents) ||
      w.remainingCents !== net - w.offsetCents ||
      w.due <= previous
    )
      return null;
    previous = w.due;
    const eligible = w.due <= s.next;
    if (eligible) {
      nextCents += heldCents;
      next += w.remainingCents;
    } else {
      laterCents += heldCents;
      later += w.remainingCents;
    }
    weeks.push({ ...w, eligible, heldCents, priorCents });
  }
  const uncoveredCents = s.shortfallCents - prior;
  if (
    !cents(uncoveredCents) ||
    nextCents + laterCents + uncoveredCents !== held ||
    next !== s.upcomingCents ||
    later !== s.laterCents
  )
    return null;
  return { nextCents, laterCents, uncoveredCents, uncoveredPriorCents: prior, weeks };
}

export type HoldImpact = ReturnType<typeof explainHolds>;

// One row per confirmed receipt week. Per-week order counts are distinct
// within a week only. The optional final row carries each uncovered cent once.
// Identifiers are strict, single-field, alphanumeric-leading readDesk ids.
export function weeklyCSV(s: SettlementSummary) {
  const view = explainHolds(s);
  if (!view || (!view.weeks.length && !s.shortfallCents)) return null;
  const scope = [s.seller, s.company, new Date(s.asOf).toISOString()];
  const rows: (string | number)[][] = [
    [
      "BORVAT_TEST_WEEK_EUR",
      "shop",
      "company",
      "as_of_utc",
      "receipt_from_amsterdam",
      "receipt_through_amsterdam",
      "due_day",
      "window",
      "orders_in_week",
      "parcels",
      "gross_cents",
      "commission_cents",
      "prior_net_cents",
      "held_cents",
      "remaining_cents",
      "uncovered_prior_cents",
      "uncovered_hold_cents",
    ],
  ];
  for (const w of view.weeks)
    rows.push([
      "week",
      ...scope,
      w.from,
      w.through,
      w.due,
      w.eligible ? "next" : "later",
      w.count,
      w.parcels,
      w.grossCents,
      w.feeCents,
      w.priorCents,
      w.heldCents,
      w.remainingCents,
      0,
      0,
    ]);
  if (s.shortfallCents)
    rows.push([
      "shortfall",
      ...scope,
      "",
      "",
      "",
      "",
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      view.uncoveredPriorCents,
      view.uncoveredCents,
    ]);
  return rows.map((r) => r.join(",")).join("\r\n") + "\r\n";
}
