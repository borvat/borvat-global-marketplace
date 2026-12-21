/** Read-only decomposition of the same validated test settlement in both
 * seller desks. No owner changes, money movements or release predictions. */
export function isHeld(status) {
  return ["open", "transit", "dispute", "received", "review"].includes(status);
}

const cents = (n) => Number.isSafeInteger(n) && n >= 0;

// Use the result of settlement or readDesk. Hold the same transfers,
// credits and reversed commission fixed. Subtract the projection without
// active holds from the observed offsets. This marginal effect cannot say
// which ticket funded which week or predict when a hold will be lifted.
export function explainHolds(s) {
  if (
    s.blocked !== false ||
    s.simulation !== true ||
    s.currency !== "EUR" ||
    s.schema !== "borvat.test-settlement.v1" ||
    s.timeZone !== "Europe/Amsterdam" ||
    s.basis !== "customer-delivery" ||
    ![
      s.paidCents,
      s.creditedCents,
      s.restoredCents,
      s.upcomingCents,
      s.laterCents,
      s.shortfallCents,
      s.heldCents,
    ].every(cents) ||
    s.restoredCents > s.creditedCents
  )
    return null;
  let prior = s.paidCents + (s.creditedCents - s.restoredCents);
  const held = s.claims.reduce(
    (sum, c) => sum + (isHeld(c.status) ? c.amountCents : 0),
    0,
  );
  if (!cents(prior + held) || !cents(prior) || held !== s.heldCents)
    return null;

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
    // Never rewrite the receipt's due date or project a second payment
    // for an exhausted week. An overdue remainder rolls into the next estimate.
    const forecastDay =
      w.remainingCents === 0 ? null : eligible ? s.next : w.due;
    weeks.push({ ...w, eligible, heldCents, priorCents, forecastDay });
  }
  const uncoveredCents = s.shortfallCents - prior;
  if (
    !cents(uncoveredCents) ||
    nextCents + laterCents + uncoveredCents !== held ||
    next !== s.upcomingCents ||
    later !== s.laterCents
  )
    return null;
  return {
    nextCents,
    laterCents,
    uncoveredCents,
    uncoveredPriorCents: prior,
    weeks,
  };
}

// One row per confirmed receipt week. Per-week order counts are distinct
// within a week only. The optional final row carries each uncovered cent once.
// Identifiers are strict, single-field, alphanumeric-leading ids.
export function weeklyCSV(s) {
  const view = explainHolds(s);
  if (!view || (!view.weeks.length && !s.shortfallCents)) return null;
  const id = (v) =>
    typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(v);
  const day = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  if (
    !id(s.seller) ||
    !id(s.company) ||
    !day(s.next) ||
    !cents(s.asOf) ||
    s.asOf > 253339228800000 ||
    !view.weeks.every(
      (w) =>
        [w.from, w.through, w.due].every(day) &&
        [w.count, w.parcels, w.grossCents, w.feeCents].every(cents),
    )
  )
    return null;
  const scope = [s.seller, s.company, new Date(s.asOf).toISOString()];
  const rows = [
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
      "remaining_forecast_day",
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
      w.forecastDay ?? "",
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
      "",
    ]);
  return rows.map((r) => r.join(",")).join("\r\n") + "\r\n";
}
