/**
 * Read-only EUR settlement projection, scoped to one seller and legal company.
 * The caller supplies verified order facts and separately observed disbursements.
 * No scheduler, accounting writes, new wallet balance or payout instruction.
 */
export const SETTLEMENT_ZONE = "Europe/Amsterdam";
export const NO_RETURN_DAYS = 20;
const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: SETTLEMENT_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
const day = 86_400_000;
function check(condition) {
  if (!condition) throw new RangeError("INVALID_SETTLEMENT_EVIDENCE");
}
function stamp(ms) {
  check(Number.isSafeInteger(ms) && ms >= 0 && ms < Date.UTC(9998, 0, 1));
  return ms;
}
// Place wall-clock components on a UTC axis just for calendar arithmetic.
function localClock(ms) {
  const values = {};
  for (const { type, value } of formatter.formatToParts(stamp(ms)))
    if (type !== "literal") values[type] = Number(value);
  return Date.UTC(
    values.year,
    values.month - 1,
    values.day,
    values.hour,
    values.minute,
    values.second,
    ms % 1000,
  );
}
const key = (clock) => new Date(clock).toISOString().slice(0, 10);
const weekday = (clock) => new Date(clock).getUTCDay();
export function shopDay(ms) {
  return key(localClock(ms));
}
export function deliveryWeek(receivedAt) {
  const local = localClock(receivedAt);
  const sunday = local + ((7 - weekday(local)) % 7) * day;
  return {
    from: key(sunday - 6 * day),
    through: key(sunday),
    due: key(sunday + 10 * day),
  };
}
export function nextWednesday(ms) {
  const local = localClock(ms);
  return key(local + ((3 - weekday(local) + 7) % 7) * day);
}
// Calendar days preserve the local ticket opening hour. If the hour repeats,
// choose its later occurrence. During a spring gap, advance by the gap.
export function holdDeadline(openedAt) {
  const target = localClock(openedAt) + NO_RETURN_DAYS * day;
  const before = target - day,
    after = target + day;
  const candidates = [before, after].map((t) => target - (localClock(t) - t));
  // Both offsets are possible around a transition, even if the target
  // itself is unambiguous. Prefer the actual local hour when it exists.
  const exact = candidates.filter((t) => localClock(t) === target);
  return Math.max(...(exact.length ? exact : candidates));
}
const money = (value) => {
  check(Number.isSafeInteger(value) && value >= 0);
  return value;
};
function unique(seen, value) {
  check(
    typeof value === "string" &&
      value.trim().length > 0 &&
      value.length <= 160 &&
      !seen.has(value),
  );
  seen.add(value);
}
const chronologically = (a, b) => a.due.localeCompare(b.due);
export function settlement({ seller, company, asOf, sales, transfers = [] }) {
  stamp(asOf);
  check(
    typeof seller === "string" &&
      seller.trim() &&
      typeof company === "string" &&
      company.trim(),
  );
  check(Array.isArray(sales) && Array.isArray(transfers));
  const next = nextWednesday(asOf);
  const weeks = new Map(),
    claims = [],
    payouts = [],
    rows = [];
  const parcels = new Set(),
    orders = new Set(),
    tickets = new Set(),
    receipts = new Set();
  const belongs = (item) =>
    item?.seller === seller &&
    item.company === company &&
    item.currency === "EUR";
  let accrued = 0,
    fees = 0,
    gross = 0,
    paid = 0,
    held = 0,
    released = 0,
    credited = 0,
    restored = 0;
  let pending = 0,
    review = 0,
    awaiting = 0,
    awaitingCents = 0;
  for (const sale of sales) {
    check(belongs(sale) && stamp(sale.createdAt) <= asOf);
    unique(orders, sale.order);
    const { createdAt, order } = sale;
    check(["matched", "pending", "review"].includes(sale.state));
    let state = sale.state;
    check(Array.isArray(sale.parts) && sale.parts.length > 0);
    const firstReview = sale.parts.reduce(
      (at, p) =>
        p.reviewStarted === undefined
          ? at
          : Math.min(at, stamp(p.reviewStarted)),
      Infinity,
    );
    const receiptReview = firstReview !== Infinity;
    const start = claims.length;
    const value = money(sale.grossCents),
      fee = money(sale.feeCents);
    check(value > 0 && fee <= value);
    let reserved = 0,
      returned = 0,
      reversed = 0;
    check(Array.isArray(sale.claims));
    for (const ticket of sale.claims) {
      unique(tickets, ticket.id);
      const { id, openedAt, amountCents } = ticket;
      // Retain already matched earnings, credits and transfer observations
      // while a correction is reviewed. Never reactivate an expired hold.
      const deadline = openedAt === null ? null : holdDeadline(openedAt);
      const status =
        deadline !== null && firstReview < deadline && ticket.status === "open"
          ? "review"
          : ticket.status;
      check(money(amountCents) > 0);
      if (openedAt === null) check(["received", "credited"].includes(status));
      else check(stamp(openedAt) >= createdAt && openedAt <= asOf);
      check(
        [
          "open",
          "transit",
          "received",
          "dispute",
          "review",
          "credited",
        ].includes(status),
      );
      const inactive = status === "open" && asOf >= deadline;
      if (status === "credited") {
        check(state === "matched");
        unique(receipts, ticket.credit);
        returned = money(returned + amountCents);
        reversed = money(reversed + money(ticket.feeRestoredCents));
      } else {
        check(
          ticket.credit === undefined && ticket.feeRestoredCents === undefined,
        );
        if (inactive) released = money(released + amountCents);
        else reserved = money(reserved + amountCents);
      }
      claims.push({
        id,
        order,
        openedAt,
        amountCents,
        deadline,
        status: inactive ? "released" : status,
        ...(status === "credited" && {
          feeRestoredCents: ticket.feeRestoredCents,
        }),
      });
    }
    check(
      returned + reserved <= value && reversed <= fee && reversed <= returned,
    );
    // A refund cannot reverse earnings that were never accrued. If there are
    // mixed or partial returns without complete handover evidence, don't guess
    // which customer's parcel was refunded. Resolve the attribution first.
    if (returned && sale.parts.some((p) => p.receivedAt === null)) {
      const cancelledBeforeReceipt =
        returned === value &&
        reversed === fee &&
        sale.parts.every((p) => p.receivedAt === null);
      state = cancelledBeforeReceipt ? "unreceivedRefund" : "review";
      for (let i = start; i < claims.length; i++) {
        const c = claims[i];
        if (c.status !== "credited") continue;
        c.status = cancelledBeforeReceipt
          ? "unreceivedRefund"
          : "unlinkedRefund";
        delete c.feeRestoredCents;
      }
    }
    const included = state === "matched";
    if (state === "pending") pending++;
    if (state === "review" || receiptReview) review++;
    held = money(held + reserved);
    if (included) {
      credited = money(credited + returned);
      restored = money(restored + reversed);
    }
    let allGross = 0,
      allFees = 0;
    for (const part of sale.parts) {
      unique(parcels, part.parcel);
      const { parcel, receivedAt, grossCents, feeCents } = part;
      check(money(grossCents) > 0 && money(feeCents) <= grossCents);
      allGross = money(allGross + grossCents);
      allFees = money(allFees + feeCents);
      if (part.reportedAt !== undefined)
        check(
          receivedAt !== null &&
            stamp(part.reportedAt) >= receivedAt &&
            part.reportedAt <= asOf,
        );
      const method = part.method;
      if (method !== undefined)
        check(
          method === "ready"
            ? receivedAt === null
            : ["home", "collection"].includes(method) && receivedAt !== null,
        );
      if (part.reviewStarted !== undefined)
        check(
          part.reviewStarted >= (part.reportedAt ?? receivedAt) &&
            part.reviewStarted <= asOf &&
            ["home", "collection"].includes(method),
        );
      if (part.correctedFrom !== undefined)
        check(
          ["home", "collection"].includes(method) &&
            stamp(part.correctedFrom) >= createdAt &&
            part.correctedFrom <= asOf,
        );
      if (part.awaitingEvidence !== undefined)
        check(part.awaitingEvidence === true && !method && receivedAt === null);
      const delivery = {
        ...(method && { method }),
        ...(part.reviewStarted !== undefined && { receiptReview: true }),
        ...(part.awaitingEvidence && { awaitingEvidence: true }),
        ...(part.correctedFrom !== undefined && {
          correctedFrom: part.correctedFrom,
        }),
        ...(part.reportedAt !== undefined && { reportedAt: part.reportedAt }),
        order,
        parcel,
        grossCents,
        feeCents,
        receivedAt,
        state,
      };
      if (receivedAt === null) {
        if (state !== "unreceivedRefund") {
          awaiting++;
          awaitingCents = money(awaitingCents + (grossCents - feeCents));
        }
        rows.push({ ...delivery, due: null });
        continue;
      }
      check(stamp(receivedAt) >= createdAt && receivedAt <= asOf);
      const week = deliveryWeek(receivedAt);
      rows.push({ ...delivery, due: week.due });
      if (!included) continue;
      const bucket = weeks.get(week.due) ?? {
        ...week,
        orderIds: new Set(),
        parcels: 0,
        grossCents: 0,
        feeCents: 0,
      };
      bucket.orderIds.add(order);
      bucket.parcels++;
      bucket.grossCents = money(bucket.grossCents + grossCents);
      bucket.feeCents = money(bucket.feeCents + feeCents);
      weeks.set(week.due, bucket);
      gross = money(gross + grossCents);
      fees = money(fees + feeCents);
      accrued = money(accrued + (grossCents - feeCents));
    }
    check(allGross === value && allFees === fee);
  }
  for (const payment of transfers) {
    check(
      belongs(payment) &&
        stamp(payment.at) <= asOf &&
        money(payment.amountCents) > 0,
    );
    unique(receipts, payment.reference);
    paid = money(paid + payment.amountCents);
    payouts.push({
      at: payment.at,
      reference: payment.reference,
      amountCents: payment.amountCents,
    });
  }
  // Oldest unsettled earnings fund new tickets, even on previously paid orders.
  // A matched credit replaces its hold. A release only removes the hold.
  // Never create a positive posting for a released or expired ticket.
  let debits = money(money(paid + held) + (credited - restored));
  const buckets = Array.from(weeks.values(), ({ orderIds, ...week }) => ({
    ...week,
    count: orderIds.size,
  })).sort(chronologically);
  let upcoming = 0,
    later = 0;
  for (const bucket of buckets) {
    const net = bucket.grossCents - bucket.feeCents;
    const applied = Math.min(net, debits);
    bucket.remainingCents = net - applied;
    bucket.offsetCents = applied;
    debits -= applied;
    if (bucket.due <= next) upcoming += bucket.remainingCents;
    else later += bucket.remainingCents;
  }
  check(
    accrued - paid - held - credited + restored === upcoming + later - debits,
  );
  const blocked =
    review > 0 || claims.some((claim) => claim.status === "review");
  return {
    schema: "borvat.test-settlement.v1",
    seller,
    company,
    currency: "EUR",
    simulation: true,
    asOf,
    date: shopDay(asOf),
    timeZone: SETTLEMENT_ZONE,
    next,
    pending,
    review,
    blocked,
    basis: "customer-delivery",
    awaiting,
    awaitingCents,
    deliveries: rows.sort(
      (a, b) =>
        (b.receivedAt ?? 0) - (a.receivedAt ?? 0) ||
        a.parcel.localeCompare(b.parcel),
    ),
    weeks: buckets,
    claims: claims.sort(
      (a, b) => b.openedAt - a.openedAt || a.id.localeCompare(b.id),
    ),
    transfers: payouts.sort(
      (a, b) => b.at - a.at || a.reference.localeCompare(b.reference),
    ),
    grossCents: gross,
    feeCents: fees,
    accruedCents: accrued,
    paidCents: paid,
    creditedCents: credited,
    restoredCents: restored,
    heldCents: held,
    expiredCents: released,
    shortfallCents: debits,
    upcomingCents: blocked ? null : upcoming,
    laterCents: blocked ? null : later,
  };
}
