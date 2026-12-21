/** Return work belongs to one shop. Keep submitted evidence with the order.
 * A new notice cannot itself move stock or create another financial document.
 */
import {
  creditSequence,
  matchesInvoiceBasis,
  RETURN_SERIES,
} from "../markets/test-credit.mjs";
import { fail } from "./commerce-errors.mjs";

export const changed = () => fail("RETURN_ROUND_CHANGED", 409);
export const roundOf = (part) => (part.priorReturns?.length ?? 0) + 1;
export const isSeriesAction = (action) =>
  ["return", "inspect", "credit", "refund"].includes(action);
// An installed test mandate can never fall through to the older warehouse
// contract, even if a worker reopens the lab without the invoice reader.
// Check before every dependent operation and again before applying a reply.
export function assignedIssuer(store, order, seller, company, refs, state) {
  const profile = store.testInvoicing;
  if (profile?.scope === "isolated-invoice-route-v1") {
    const source = profile.intent(order, seller, company);
    profile.applied(source, refs, state);
    return source;
  }
  if (
    profile ||
    refs.invoice?.testIssuer ||
    refs.credit?.testIssuer ||
    store.db
      .prepare(
        "SELECT 1 FROM sqlite_schema WHERE type='table' AND name IN ('test_invoice_bindings','test_invoice_choices') LIMIT 1",
      )
      .get()
  )
    fail("INVOICE_ROUTE_REQUIRED", 409);
  return null;
}
export function readReferences(raw) {
  const { priorReturns, ...references } = raw;
  if (
    priorReturns !== undefined &&
    (!Array.isArray(priorReturns) || !priorReturns.length)
  )
    fail("RETURN_HISTORY_INVALID", 409);
  return priorReturns
    ? { references, priorReturns, returnRound: priorReturns.length + 1 }
    : { references };
}
export const storedReferences = (part) => ({
  ...part.references,
  ...(part.priorReturns && { priorReturns: part.priorReturns }),
});

export function paymentMatches(proof, credit) {
  return !!(
    credit?.reference &&
    proof?.reference &&
    proof.creditReference === credit.reference &&
    proof.currency === "EUR" &&
    proof.totalCents === credit.totalCents &&
    Number.isSafeInteger(proof.totalCents) &&
    proof.totalCents > 0
  );
}

export function cashMatches(cash, doc) {
  if (!doc?.reference || !Number.isSafeInteger(doc.totalCents) || !cash)
    return false;
  if (cash.payment_entry && cash.provider === "SIMULATOR-NO-PROVIDER")
    return (
      cash.invoice === doc.reference && cash.amount_minor === doc.totalCents
    );
  return !!(
    cash.reference &&
    cash.currency === "EUR" &&
    cash.document === doc.reference &&
    cash.totalCents === doc.totalCents
  );
}

/** Recheck the chain against the original invoice and distinguish a provider
 * receipt from the separate accounting entry that closes each round. */
export function confirmedHistory(lines, invoice, prior, provider) {
  const totals = creditSequence(lines, invoice, prior);
  if (!totals) return null;
  const paid = new Set(),
    booked = new Set();
  for (const entry of prior) {
    if (!cashMatches(entry.refund, entry.credit)) return null;
    const ref = entry.refund.payment_entry ?? entry.refund.reference;
    if (booked.has(ref)) return null;
    booked.add(ref);
    if (provider) {
      if (
        provider !== "simulated" ||
        !paymentMatches(entry.providerRefund, entry.credit) ||
        paid.has(entry.providerRefund.reference)
      )
        return null;
      paid.add(entry.providerRefund.reference);
    } else if (entry.providerRefund) return null;
    if (
      entry.notice &&
      (entry.notice.units !== entry.return.quantity ||
        !lines.some(
          (line) =>
            line.offerId === entry.notice.offerId &&
            line.skuId === entry.return.lineId &&
            line.sellerId === entry.notice.sellerId,
        ))
    )
      return null;
  }
  return totals;
}

/** Small verified projection for receipts and the order screen. Distinguish
 * simulator confirmation from native books when no test provider is bound. */
export function returnView(receiver, part, body, provider, operator) {
  const prior = part.priorReturns ?? [];
  const capable = receiver?.returnSeries === RETURN_SERIES;
  if (!capable && !prior.length) return {};
  const view = {
    ...(capable && { sequentialReturns: true }),
    ...(prior.length &&
      operator &&
      receiver?.returnInspection === "test-quarantine-v1" && {
        canInspectEarlier: true,
      }),
  };
  const { invoice, receipt, credit, providerRefund, refund } = part.references;
  if (!prior.length && !credit && !refund && !providerRefund) return view;
  const lines = body.lines.filter(
    (l) => l.sellerId === part.sellerId && l.company === part.company,
  );
  const review = { returnReview: true };
  if (
    !matchesInvoiceBasis(body, invoice) ||
    !cashMatches(receipt, invoice) ||
    !confirmedHistory(lines, invoice, prior, provider) ||
    (credit && !creditSequence(lines, invoice, [...prior, part.references])) ||
    (providerRefund &&
      (provider !== "simulated" ||
        !paymentMatches(providerRefund, credit) ||
        prior.some(
          (e) => e.providerRefund?.reference === providerRefund.reference,
        ))) ||
    (refund &&
      ((provider && !providerRefund) ||
        !cashMatches(refund, credit) ||
        prior.some(
          (e) =>
            (e.refund.payment_entry ?? e.refund.reference) ===
            (refund.payment_entry ?? refund.reference),
        ))) ||
    (part.state === "refund_recorded" && !refund)
  )
    return review;
  const settled = provider ? providerRefund : refund;
  return {
    ...view,
    settledReturns: [...prior, ...(settled ? [part.references] : [])].map(
      ({ credit }, i) => ({
        round: i + 1,
        skuId: credit.lineId,
        units: credit.quantity,
        source: provider ? "simulator" : "accounting",
        amountCents: credit.totalCents,
        itemsCents: credit.itemsCents,
        shippingCents: credit.shippingCents,
      }),
    ),
  };
}

function completed(part) {
  const {
    return: received,
    credit,
    refund,
    providerRefund,
    inspect,
  } = part.references;
  return [
    ...(part.priorReturns ?? []),
    {
      return: received,
      credit,
      refund,
      ...(providerRefund && { providerRefund }),
      ...(inspect && { inspect }),
      ...(part.returnNotice && { notice: part.returnNotice }),
    },
  ];
}
const initial = [
  "reserved",
  "picked",
  "packed",
  "partially_shipped",
  "shipped",
  "invoiced",
  "receipted",
];
export function buyerOptions({
  receiver,
  part,
  body,
  payment,
  provider,
  cancelled,
  pendingReview,
}) {
  if (cancelled || payment.status !== "succeeded") return {};
  if (!part.returnNotice && initial.includes(part.state))
    return { canRequestReturn: true };
  if (
    part.state !== "refund_recorded" ||
    receiver?.returnSeries !== RETURN_SERIES ||
    pendingReview
  )
    return {};
  const lines = body.lines.filter(
    (l) => l.sellerId === part.sellerId && l.company === part.company,
  );
  const { invoice, receipt } = part.references;
  if (!matchesInvoiceBasis(body, invoice) || !cashMatches(receipt, invoice))
    return {};
  const history = completed(part),
    totals = confirmedHistory(lines, invoice, history, provider);
  if (!totals || totals.quantity === totals.purchased) return {};
  const remaining = lines.flatMap((line) => {
    const units =
      line.quantity * line.packQuantity - (totals.units.get(line.skuId) ?? 0);
    return units > 0 ? [{ offerId: line.offerId, units }] : [];
  });
  return {
    canRequestReturn: true,
    nextReturnRound: history.length + 1,
    remaining,
  };
}

/** Inside one order-store transaction. Repeating an earlier request can only
 * read it back. A missing version is always the original request, never "next". */
export function recordNotice(store, token, orderId, offerId, units, round) {
  const actor = store.require(token, "guest");
  store.tx(() => {
    const order = store.order(token, orderId);
    const line = order.lines.find((l) => l.offerId === offerId);
    if (
      !line ||
      !Number.isSafeInteger(units) ||
      units < 1 ||
      units > line.quantity * line.packQuantity
    )
      fail("INVALID_RETURN_QUANTITY");
    const seller = line.sellerId,
      part = order.portions.find((p) => p.sellerId === seller);
    const current = roundOf(part);
    if (!Number.isSafeInteger(round) || round < 1 || round > current + 1)
      changed();
    const previous =
      round === current
        ? part.returnNotice
        : part.priorReturns?.[round - 1]?.notice;
    if (previous) {
      if (previous.offerId === offerId && previous.units === units) return;
      fail("RETURN_NOTICE_CONFLICT", 409);
    }
    if (round !== (part.nextReturnRound ?? 1) || round < current) changed();
    if (!part.canRequestReturn) fail("INVALID_TRANSITION", 409);
    if (round === 1) {
      const started = store.db
        .prepare(
          `SELECT 1 FROM channel_commands WHERE company=? AND source='borvat-test' AND operation='return'
     AND json_extract(envelope, '$.payload.orderId')=? AND json_extract(envelope, '$.payload.sellerId')=?`,
        )
        .get(part.company, orderId, seller);
      if (started) fail("INVALID_TRANSITION", 409);
    } else {
      const limit =
        part.remaining?.find((x) => x.offerId === offerId)?.units ?? 0;
      if (units > limit) fail("INVALID_RETURN_QUANTITY");
      // Carry all original non-return references forward unmodified.
      const retained = baseReferences(part.references);
      const update = store.db
        .prepare(
          `UPDATE portions SET refs=?,state='return_requested'
       WHERE order_id=? AND seller=? AND state='refund_recorded'`,
        )
        .run(
          JSON.stringify({ ...retained, priorReturns: completed(part) }),
          orderId,
          seller,
        );
      if (update.changes !== 1) changed();
    }
    store.db
      .prepare(
        `INSERT INTO return_notices(order_id,seller,offer_id,units,requested_at) VALUES(?,?,?,?,?)
      ON CONFLICT(order_id,seller) DO UPDATE SET offer_id=excluded.offer_id,units=excluded.units,
        requested_at=excluded.requested_at,seen_at=NULL,seen_by=NULL`,
      )
      .run(orderId, seller, offerId, units, store.now());
    store.audit(actor.role, "return-notice", orderId, {
      seller,
      offerId,
      units,
      ...(round > 1 && { round }),
    });
  });
  return store.order(token, orderId);
}

function baseReferences(references) {
  return Object.fromEntries(
    Object.entries(references).filter(
      ([k]) => !isSeriesAction(k) && k !== "providerRefund",
    ),
  );
}

/** Earlier inspections stay addressable even when a new notice arrives.
 * Send only the selected round and a predecessor link, never buyer notices,
 * private earlier payment receipts or a growing command history to WMS. */
export function actionScope(raw, action, round, receiver, key) {
  const part = readReferences(raw);
  if (!isSeriesAction(action)) {
    if (round !== 1) changed();
    return { refs: part.references, extra: {} };
  }
  const current = roundOf(part);
  if (
    !Number.isSafeInteger(round) ||
    round < 1 ||
    round > current ||
    (round !== current && action !== "inspect") ||
    (round > 1 && receiver.returnSeries !== RETURN_SERIES)
  )
    changed();
  if (receiver.returnSeries === RETURN_SERIES && key !== action)
    fail("INVALID_ACTION_PAYLOAD");
  const prior = part.priorReturns ?? [];
  const earlier = round < current;
  const refs = earlier
    ? { ...baseReferences(part.references), return: prior[round - 1].return }
    : part.references;
  return {
    refs,
    earlier,
    prior: prior.slice(0, round - 1),
    extra:
      round > 1
        ? {
            returnRound: round,
            previousCreditReference: prior[round - 2].credit.reference,
          }
        : {},
  };
}

// Each return round consumes a distinct prefix of physical SKU units. A
// withdrawal and a parcel notice can concern the same units. Only reserve
// the union. An explicit warehouse arrival always outranks a timer.
export function firstNotices(part, offerId, prior, units, notice) {
  // A buyer can withdraw first and register a parcel afterwards. Overlapping
  // units keep their original clock. Only additional units start a new one.
  const chunks = [];
  let position = 0,
    left = units;
  const allocate = (count, at) => {
    if (!count) return;
    const previous = chunks.at(-1);
    if (previous?.at === at) previous.units += count;
    else chunks.push({ units: count, at });
    left -= count;
  };
  for (const entry of part.withdrawals?.entries ?? []) {
    const n = entry.items.find((i) => i.offerId === offerId)?.units ?? 0;
    const overlap = Math.max(
      0,
      Math.min(prior + units, position + n) - Math.max(prior, position),
    );
    allocate(overlap, Math.min(notice, Date.parse(entry.receivedAt)));
    position += n;
    if (!left) break;
  }
  allocate(left, notice);
  return chunks;
}
