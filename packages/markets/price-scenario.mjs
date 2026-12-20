/**
 * Per sellable pack in EUR. The caller supplies every cost net of any
 * recoverable tax, including the expected cost of returns. No tariff lookup,
 * exchange rate, invoice calculation, sales history or ledger posting.
 *
 * Conservative illustration: round net sales down, commission up, and the
 * displayed margin down. Calculate the target from net sales, never payout.
 */
const S = 10000n;
const LIMIT = 99999999;
const costs = [
  "purchaseCents",
  "shippingCents",
  "storageCents",
  "returnsCents",
  "otherCents",
];
const ceil = (a, b) => (a + b - 1n) / b; // nonnegative numerators only
const floor = (a, b) => (a < 0n ? -ceil(-a, b) : a / b);
function whole(n, limit = LIMIT) {
  if (!Number.isSafeInteger(n) || n < 0 || n > limit)
    throw new RangeError("Invalid scenario amount or rate");
  return BigInt(n);
}

export function priceScenario(input, priceCents) {
  if (!input || !["net", "gross"].includes(input.feeBase) || !priceCents)
    throw new RangeError(
      "Supply the commission base and a positive pack price",
    );
  const rate = whole(input.feeBps, 5000);
  const target = whole(input.targetBps, 9000);
  const scale = S + whole(input.vatBps, 3000);
  const grossBase = input.feeBase === "gross";
  const fixed = costs.reduce((sum, key) => sum + whole(input[key]), 0n);
  function at(gross) {
    const net = (gross * S) / scale;
    const fee = ceil((grossBase ? gross : net) * rate, S);
    const profit = net - fee - fixed;
    return {
      priceCents: Number(gross),
      netCents: Number(net),
      vatCents: Number(gross - net),
      feeCents: Number(fee),
      costCents: Number(fixed),
      profitCents: Number(profit),
      marginBps: net === 0n ? null : Number(floor(profit * S, net)),
      meets: net > 0n && profit * S >= target * net,
    };
  }
  const current = at(whole(priceCents));
  const result = (minimum, reason) =>
    Object.freeze({
      current: Object.freeze(current),
      minimum: minimum && Object.freeze(minimum),
      reason,
    });
  if (!fixed) return result(null, "noCostBasis");
  const step = S * (S - target) - rate * (grossBase ? scale : S);
  if (step <= 0n) return result(null, "unreachable");

  // For a fixed net n the cheapest gross is ceil(n*scale/S).
  // Desired: rate * base <= S * (n - fixed - ceil(n*target/S)).
  // Ignoring both roundings gives a lower bound. Adding S to n reduces
  // the exact shortfall by 'step' for every remainder, even on gross fees.
  // Check at most one period. The rounded predicate is NOT monotonic.
  const start = ceil(fixed * S * S, step);
  let best = (BigInt(LIMIT) * S) / scale + 1n;
  const end = best;
  for (let n = start; n < start + S && n < best; n++) {
    const base = grossBase ? ceil(n * scale, S) : n;
    const gap = rate * base - S * (n - fixed - ceil(n * target, S));
    if (gap <= 0n) {
      best = n;
      break;
    }
    const match = n + ceil(gap, step) * S;
    if (match < best) best = match;
  }
  if (best === end) return result(null, "outOfRange");
  const minimum = at(ceil(best * scale, S));
  if (!minimum.meets) throw new Error("Unconfirmed price scenario");
  return result(minimum, null);
}
