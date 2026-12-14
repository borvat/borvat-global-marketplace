/** Read-only commercial illustration for the disposable lab.
 * No general ledger, balances, payout instructions, or approved terms.
 */
import { matchesCredit, matchesInvoiceBasis } from "../markets/test-credit.mjs";
import { fail } from "./commerce-errors.mjs";

const validRate = (p) =>
  typeof p?.version === "string" &&
  /^LAB-[A-Z0-9-]{1,48}$/.test(p.version) &&
  Number.isSafeInteger(p.itemsBps) &&
  p.itemsBps >= 0 &&
  p.itemsBps <= 10000;

// Kept in the private quote and accepted order body only. A deployment without
// this local exercise has no implicit fee and no retrospective calculations.
export function feeTerms(lines, testFees) {
  const terms = [];
  const seen = new Set();
  for (const l of lines) {
    if (seen.has(l.sellerId)) continue;
    seen.add(l.sellerId);
    const plan = testFees?.get(l.sellerId);
    if (!plan) continue;
    if (plan.company !== l.company || !validRate(plan))
      fail("INVALID_TEST_TERMS", 409);
    terms.push({
      sellerId: l.sellerId,
      company: l.company,
      version: plan.version,
      itemsBps: plan.itemsBps,
    });
  }
  return terms;
}

const rounded = (n, d) => Number((n + d / 2n) / d);

// Round once on merchandise only. Largest fractional remainders get the
// remaining cents, with an immutable offer ID as tie-breaker, independent of order.
export function feeShares(lines, itemsBps) {
  if (
    !Number.isSafeInteger(itemsBps) ||
    itemsBps < 0 ||
    itemsBps > 10000 ||
    !lines.length
  )
    fail("INVALID_TEST_TERMS", 409);
  const seen = new Set();
  let total = 0n;
  const entries = lines.map((l) => {
    const amount = l.quantity * l.unitPriceCents;
    if (
      !Number.isSafeInteger(amount) ||
      amount <= 0 ||
      !l.offerId ||
      seen.has(l.offerId)
    )
      fail("INVALID_TEST_TERMS", 409);
    seen.add(l.offerId);
    const exact = BigInt(amount) * BigInt(itemsBps);
    total += exact;
    return {
      offerId: l.offerId,
      skuId: l.skuId,
      amountCents: amount,
      feeCents: Number(exact / 10000n),
      remainder: Number(exact % 10000n),
    };
  });
  const fee = rounded(total, 10000n);
  if (!Number.isSafeInteger(fee)) fail("INVALID_TEST_TERMS", 409);
  const left = fee - entries.reduce((s, l) => s + l.feeCents, 0);
  entries.sort(
    (a, b) => b.remainder - a.remainder || (a.offerId < b.offerId ? -1 : 1),
  );
  return entries.map(({ offerId, skuId, amountCents, feeCents }, i) => ({
    offerId,
    skuId,
    amountCents,
    feeCents: feeCents + Number(i < left),
  }));
}

const cashMatches = (payment, doc) =>
  Boolean(
    payment?.reference &&
    doc?.reference &&
    payment.currency === "EUR" &&
    payment.document === doc.reference &&
    payment.totalCents === doc.totalCents,
  );

// Only operator-scoped portions are passed in. Every figure is derived from
// frozen seller lines and their own submitted test documents on each read.
export function sellerStatement(body, part, payment, provider) {
  const plan = body.illustrativeTerms?.find(
    (x) => x.sellerId === part.sellerId && x.company === part.company,
  );
  if (!plan) return {};
  const { invoice, receipt, credit, providerRefund, refund } = part.references;
  const { version, itemsBps } = plan;
  const pending = (state) => ({ illustration: { version, itemsBps, state } });
  if (
    payment?.pendingReview ||
    !validRate(plan) ||
    body.currency !== "EUR" ||
    body.tax !== "synthetic-native-zero-v1"
  )
    return pending("review");
  if (!invoice)
    return pending(
      ["cancelled", "rejected", "reservation_rejected"].includes(part.state)
        ? "cancelled"
        : "invoice",
    );
  const lines = body.lines.filter(
    (l) => l.sellerId === part.sellerId && l.company === part.company,
  );
  const shares = feeShares(lines, itemsBps);
  const items = shares.reduce((s, l) => s + l.amountCents, 0);
  const fee = shares.reduce((s, l) => s + l.feeCents, 0);
  const delivery = body.lines.length === lines.length ? body.shippingCents : 0;
  if (
    !invoice.reference ||
    !matchesInvoiceBasis(body, invoice) ||
    invoice.currency !== "EUR" ||
    invoice.totalCents !== items + delivery ||
    invoice.shippingCents !== delivery ||
    !["succeeded", "refunded"].includes(payment.status) ||
    (payment.status === "refunded" &&
      (!providerRefund || credit?.totalCents !== invoice.totalCents)) ||
    (receipt && !cashMatches(receipt, invoice)) ||
    (refund && !cashMatches(refund, credit)) ||
    (providerRefund &&
      (!credit ||
        !providerRefund.reference ||
        providerRefund.creditReference !== credit.reference ||
        providerRefund.currency !== "EUR" ||
        providerRefund.totalCents !== credit.totalCents))
  )
    return pending("review");
  let reversal = 0;
  if (credit) {
    if (!matchesCredit(credit, lines, invoice, part.references.return))
      return pending("review");
    const line = shares.find((x) => x.skuId === credit.lineId);
    if (!line || credit.itemsCents > line.amountCents) return pending("review");
    // There is one credited return per seller in this lab. Reverse only
    // that line's share, using the actual merchandise cents on the credit.
    reversal = rounded(
      BigInt(line.feeCents) * BigInt(credit.itemsCents),
      BigInt(line.amountCents),
    );
    line.reversedCents = reversal;
  }
  const status = () => {
    if (!receipt) return "receipt";
    if (provider !== "simulated") return "payment";
    if (part.references.return && !credit) return "credit";
    if (part.returnNotice && !part.references.return) return "return";
    if (credit && !providerRefund) return "provider";
    if (credit && !refund) return "refund";
    return "matched";
  };
  const creditTotal = credit?.totalCents ?? 0;
  const retainedFee = fee - reversal;
  return {
    illustration: {
      version,
      itemsBps,
      state: status(),
      currency: "EUR",
      itemsCents: items,
      shippingCents: delivery,
      invoice: invoice.reference,
      invoiceCents: invoice.totalCents,
      credit: credit?.reference ?? null,
      creditCents: creditTotal,
      creditShippingCents: credit?.shippingCents ?? 0,
      grossFeeCents: fee,
      reversedFeeCents: reversal,
      netFeeCents: retainedFee,
      residualCents: invoice.totalCents - creditTotal - retainedFee,
      shares,
    },
  };
}
