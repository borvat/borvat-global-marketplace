/** Read-only commercial illustration for the disposable lab.
 * No general ledger, balances, payout instructions, or approved terms.
 */
import {
  confirmedHistory,
  cashMatches,
  paymentMatches,
} from "./return-series.mjs";
import {
  creditSequence,
  matchesInvoiceBasis,
} from "../markets/test-credit.mjs";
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
  const prior = part.priorReturns ?? [];
  const verified = confirmedHistory(lines, invoice, prior, provider);
  const sequence = credit
    ? creditSequence(lines, invoice, [...prior, part.references])
    : verified;
  if (
    !invoice.reference ||
    !matchesInvoiceBasis(body, invoice) ||
    invoice.currency !== "EUR" ||
    invoice.totalCents !== items + delivery ||
    invoice.shippingCents !== delivery ||
    !verified ||
    !sequence ||
    !["succeeded", "refunded"].includes(payment.status) ||
    (payment.status === "refunded" &&
      (!providerRefund ||
        sequence.itemsCents + sequence.shippingCents !== invoice.totalCents)) ||
    (receipt && !cashMatches(receipt, invoice)) ||
    (refund &&
      (!cashMatches(refund, credit) ||
        prior.some((item) => item.refund.reference === refund.reference))) ||
    (providerRefund &&
      (!paymentMatches(providerRefund, credit) ||
        prior.some(
          (item) => item.providerRefund?.reference === providerRefund.reference,
        )))
  )
    return pending("review");
  let reversal = 0;
  // Reverse a fee against the cumulative merchandise value on each line.
  // Never sum rounded increments or apply a commission to delivery.
  for (const line of shares) {
    const credited = sequence.amounts.get(line.skuId) ?? 0;
    if (!credited) continue;
    if (credited > line.amountCents) return pending("review");
    line.reversedCents = rounded(
      BigInt(line.feeCents) * BigInt(credited),
      BigInt(line.amountCents),
    );
    reversal += line.reversedCents;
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
  const creditTotal = sequence.itemsCents + sequence.shippingCents;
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
      creditShippingCents: sequence.shippingCents,
      ...(prior.length && {
        creditReferences: [
          ...prior.map((x) => x.credit.reference),
          ...(credit ? [credit.reference] : []),
        ],
      }),
      grossFeeCents: fee,
      reversedFeeCents: reversal,
      netFeeCents: retainedFee,
      residualCents: invoice.totalCents - creditTotal - retainedFee,
      shares,
    },
  };
}
