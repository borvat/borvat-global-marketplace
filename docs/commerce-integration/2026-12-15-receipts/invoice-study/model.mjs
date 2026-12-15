import {
  invoiceScale,
  previewInvoiceTiers,
} from "../../../../packages/markets/invoice-tiers.mjs";
// An optional pricing exercise. Pure arithmetic only. One legal seller and
// one Amsterdam calendar week per observation. Never import into checkout.
export const initial = Object.freeze({
  originals: 120,
  other: 12,
  unit: 100,
  fixed: 100,
});
function natural(value, limit) {
  if (!Number.isSafeInteger(value) || value < 0 || value > limit)
    throw new RangeError("outside model");
}
export function decimal(value, places) {
  natural(places, 4);
  const x = value
    .trim()
    .replace(/[٠-٩]/gu, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/gu, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٫,]/u, ".");
  if (!/^[0-9]{1,10}(?:\.[0-9]{1,4})?$/.test(x))
    throw new RangeError("decimal");
  const [whole, fraction = ""] = x.split(".");
  if (fraction.length > places) throw new RangeError("precision");
  return Number(whole + fraction.padEnd(places, "0"));
}
export function estimate({ originals, other, unit, fixed }) {
  // Currency in EUR cents except the per-document cost (1/100 of a cent).
  // Bound all inputs before multiplying and round the aggregated cost once.
  natural(originals, 1_000_000);
  natural(other, 1_000_000);
  natural(unit, 50000);
  natural(fixed, 10_000_000);
  const {
    rows,
    feeCents: fee,
    nextCents: next,
  } = previewInvoiceTiers(originals);
  const counts = rows.map((x) => x.count),
    fees = rows.map((x) => x.amountCents);
  // An explicitly separate comparison. Never feed this back into a fee.
  const finalRate = rows.findLast((x) => x.count > 0)?.rateCents ?? 0;
  const repriced = (originals - counts[0]) * finalRate;
  const all = originals + other;
  const cost = fixed + Math.floor((all * unit + 50) / 100);
  // Conservative cost ceiling at 4 decimals, without counting rounding gains.
  const unitLimit =
    all && fee >= fixed ? Math.floor(((fee - fixed) * 100) / all) : null;
  return {
    counts,
    fees,
    fee,
    next,
    cost,
    contribution: fee - cost,
    repriced,
    grossSavings: originals * invoiceScale[1].rateCents - fee,
    // At a constant ratio of other documents to originals, how much
    // additional volume is left to cover fixed costs at the last rate?
    atRisk:
      originals > 0 &&
      all * unit >= originals * invoiceScale.at(-1).rateCents * 100,
    unitLimit,
  };
}
export function fourWeeks(weeks, assumptions) {
  if (!Array.isArray(weeks) || weeks.length !== 4)
    throw new RangeError("weeks");
  return Array.from(
    weeks,
    (originals) => estimate({ ...assumptions, originals }).fee,
  );
}
