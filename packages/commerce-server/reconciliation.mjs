/** Reconcile EUR simulator statements by original identity, then verifiably
 * match an independent bank extract. There is no money movement in this port. */
import { salesPeriod } from "./seller-report.mjs";
import { fail } from "./commerce-errors.mjs";
const invalid = () => fail("INVALID_TEST_STATEMENT", 409);
const payment = /^sim_[a-f0-9]{32}$/;
const refund = /^rf_[a-f0-9]{32}$/;
const order = /^BVT-TEST-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const document = /^LAB-[A-Z0-9-]{1,48}$/;
const amount = (n) => Number.isSafeInteger(n) && n > 0;
const matched = (re, v) => typeof v === "string" && re.test(v);
const cents = (v) => {
  if (!Number.isSafeInteger(v)) invalid();
  return v;
};
function index(items, period) {
  if (!Array.isArray(items) || items.length > 500) invalid();
  const byRef = new Map();
  let captured = 0,
    refunded = 0,
    fees = 0;
  for (const x of items) {
    if (
      !x ||
      !matched(order, x.orderId) ||
      !matched(payment, x.payment) ||
      !amount(x.amountCents) ||
      !Number.isSafeInteger(x.feeCents) ||
      x.feeCents < 0 ||
      x.currency !== "EUR" ||
      !Number.isSafeInteger(x.at) ||
      x.at < period.start ||
      x.at >= period.end ||
      byRef.has(x.reference)
    )
      invalid();
    if (x.kind === "capture" && x.reference === x.payment)
      captured = cents(captured + x.amountCents);
    else if (x.kind === "refund" && matched(refund, x.reference))
      refunded = cents(refunded + x.amountCents);
    else invalid();
    fees = cents(fees + x.feeCents);
    byRef.set(x.reference, x);
  }
  return {
    byRef,
    totals: {
      captured,
      refunded,
      fees,
      net: cents(captured - refunded - fees),
    },
  };
}
const signed = (x) => (x ? x.amountCents * (x.kind === "refund" ? -1 : 1) : 0);

export function reconcileDay(day, movements, statement, bank) {
  const period = salesPeriod(day, day);
  const transfer = statement?.transfer;
  if (
    !transfer ||
    !matched(document, transfer.batch) ||
    transfer.day !== day ||
    transfer.currency !== "EUR" ||
    !amount(transfer.amountCents) ||
    !Array.isArray(bank) ||
    bank.length > 100
  )
    invalid();
  const ledger = index(movements, period),
    psp = index(statement.movements, period);
  const refs = [
    ...new Set([...ledger.byRef.keys(), ...psp.byRef.keys()]),
  ].sort();
  const lines = refs.map((reference) => {
    const a = ledger.byRef.get(reference),
      b = psp.byRef.get(reference);
    const issue = !a
      ? "missing-shop"
      : !b
        ? "missing-provider"
        : a.orderId !== b.orderId ||
            a.payment !== b.payment ||
            a.kind !== b.kind
          ? "identity"
          : a.amountCents !== b.amountCents
            ? "amount"
            : a.feeCents !== b.feeCents
              ? "fee"
              : null;
    const row = a ?? b;
    return {
      orderId: row.orderId,
      kind: row.kind,
      at: new Date(row.at).toISOString(),
      receipt: reference.slice(-10),
      issue,
      shop: signed(a),
      provider: signed(b),
      shopFee: a?.feeCents ?? 0,
      providerFee: b?.feeCents ?? 0,
      difference: cents(signed(b) - signed(a)),
      feeDifference: cents((b?.feeCents ?? 0) - (a?.feeCents ?? 0)),
    };
  });
  const identifiers = new Set();
  let received = 0;
  const receipts = bank.map((row) => {
    if (
      !row ||
      !matched(document, row.id) ||
      identifiers.has(row.id) ||
      row.batch !== transfer.batch ||
      !amount(row.amountCents) ||
      row.currency !== "EUR" ||
      row.day !== day
    )
      invalid();
    identifiers.add(row.id);
    received = cents(received + row.amountCents);
    return { id: row.id, amountCents: row.amountCents };
  });
  const mismatches = lines.filter((x) => x.issue).length;
  const providerDifference = cents(psp.totals.net - ledger.totals.net);
  const transferDifference = cents(transfer.amountCents - psp.totals.net);
  const bankDifference = cents(received - transfer.amountCents);
  const providerMatched =
    lines.length > 0 &&
    !mismatches &&
    !providerDifference &&
    !transferDifference;
  return {
    day,
    timeZone: "Europe/Amsterdam",
    hours: (period.end - period.start) / 3600000,
    currency: "EUR",
    lines,
    shop: ledger.totals,
    provider: psp.totals,
    providerDifference,
    transferDifference,
    transfer: { batch: transfer.batch, amountCents: transfer.amountCents },
    receipts,
    received,
    bankDifference,
    mismatches,
    providerMatched,
    bankMatched: bankDifference === 0,
    matched: providerMatched && bankDifference === 0,
  };
}
