/** Synthetic test returns per seller. For illustration only, no tax, legal or production tariff decision. */
import { shippingCents } from "./delivery.mjs";
import { deliveryPrice, isRate, sameRate } from "./delivery-rates.mjs";
export const CREDIT_RULE = "borvat-demo-credit-eur-v1";
const positive = (n) => Number.isSafeInteger(n) && n > 0;

/** Validate the posted charge, including the original service. Never consult a
 * seller's current tariff to calculate the refundable standard portion. */
export function deliveryBreakdown(subtotal, invoice) {
  if (
    !positive(subtotal) ||
    !positive(invoice?.totalCents) ||
    invoice.currency !== "EUR" ||
    !Number.isSafeInteger(invoice.shippingCents) ||
    invoice.shippingCents < 0 ||
    invoice.totalCents !== subtotal + invoice.shippingCents
  )
    return null;
  const { shippingCents: amount, shippingBasis: basis } = invoice;
  let basic;
  if (basis !== undefined) {
    if (
      !basis ||
      !isRate(basis.rate) ||
      Object.keys(basis).length !== 2 ||
      !["standaard", "express"].includes(basis.method)
    )
      return null;
    try {
      if (deliveryPrice(basis.method, subtotal, basis.rate) !== amount)
        return null;
      basic = deliveryPrice("standaard", subtotal, basis.rate);
    } catch {
      return null;
    }
  } else {
    const standard = shippingCents("standaard", subtotal);
    if (![0, standard, shippingCents("express", subtotal)].includes(amount))
      return null;
    basic = Math.min(standard, amount);
  }
  return amount < basic ? null : { basic, upgrade: amount - basic };
}
export function matchesInvoiceBasis(order, invoice) {
  const basis = invoice?.shippingBasis;
  if (order.deliveryRate === undefined) return basis === undefined;
  return (
    !!basis &&
    sameRate(order.deliveryRate, basis.rate) &&
    basis.method === order.shippingMethod
  );
}
/** Extra credits require an explicit receiver capability. A first credit retains
 * its original contract and idempotency binding, including on an older order. */
export const RETURN_SERIES = "borvat-demo-returns-eur-v2";
const ref = (value) => typeof value === "string" && value.trim().length > 0;
const exact = (credit, wanted) =>
  !!wanted &&
  ref(credit?.reference) &&
  Object.keys(wanted).every((k) => wanted[k] === credit[k]);

// Remainder cents are assigned to the first physical units of each pack. The
// difference of two prefixes charges each unit once regardless of grouping.
function amountThrough(line, units) {
  const { packQuantity: pack, unitPriceCents: price } = line;
  const part = units % pack;
  return (
    Math.floor(units / pack) * price +
    part * Math.floor(price / pack) +
    Math.min(part, price % pack)
  );
}

export function creditSequence(lines, invoice, earlier = []) {
  if (
    !ref(invoice?.reference) ||
    !Array.isArray(lines) ||
    !lines.length ||
    !Array.isArray(earlier)
  )
    return null;
  const bySku = new Map(),
    units = new Map(),
    amounts = new Map();
  let subtotal = 0,
    purchased = 0;
  for (const line of lines) {
    if (
      !line ||
      line.sellerId !== lines[0].sellerId ||
      line.company !== lines[0].company ||
      !ref(line.skuId) ||
      bySku.has(line.skuId) ||
      !positive(line.quantity) ||
      !positive(line.packQuantity) ||
      !positive(line.unitPriceCents)
    )
      return null;
    bySku.set(line.skuId, line);
    subtotal += line.quantity * line.unitPriceCents;
    purchased += line.quantity * line.packQuantity;
  }
  const split = deliveryBreakdown(subtotal, invoice);
  if (!split || !positive(purchased) || earlier.length > purchased) return null;
  const credits = new Set(),
    returns = new Set();
  let quantity = 0,
    itemsCents = 0,
    shippingCents = 0,
    previous;
  function expected(received) {
    if (
      !ref(received?.reference) ||
      returns.has(received.reference) ||
      !positive(received.quantity) ||
      received.disposition !== "quarantine"
    )
      return null;
    const line = bySku.get(received.lineId);
    if (!line) return null;
    const prior = units.get(line.skuId) ?? 0,
      next = prior + received.quantity;
    if (!positive(next) || next > line.quantity * line.packQuantity)
      return null;
    const value = amountThrough(line, next) - amountThrough(line, prior);
    // Refund basic delivery once, on the request that completes the entire shop.
    const delivery =
      quantity + received.quantity === purchased ? split.basic : 0;
    if (
      !positive(value) ||
      value + delivery + itemsCents + shippingCents > invoice.totalCents
    )
      return null;
    return {
      rule: previous ? RETURN_SERIES : CREDIT_RULE,
      ...(previous && {
        round: credits.size + 1,
        previousCreditReference: previous,
      }),
      invoiceReference: invoice.reference,
      returnReference: received.reference,
      lineId: received.lineId,
      quantity: received.quantity,
      currency: "EUR",
      itemsCents: value,
      shippingCents: delivery,
      totalCents: value + delivery,
    };
  }
  for (const item of earlier) {
    const wanted = expected(item?.return),
      credit = item?.credit;
    if (
      !exact(credit, wanted) ||
      credits.has(credit.reference) ||
      credit.reference === invoice.reference
    )
      return null;
    units.set(wanted.lineId, (units.get(wanted.lineId) ?? 0) + wanted.quantity);
    amounts.set(
      wanted.lineId,
      (amounts.get(wanted.lineId) ?? 0) + wanted.itemsCents,
    );
    credits.add(credit.reference);
    returns.add(wanted.returnReference);
    quantity += wanted.quantity;
    itemsCents += wanted.itemsCents;
    shippingCents += wanted.shippingCents;
    previous = credit.reference;
  }
  return {
    itemsCents,
    shippingCents,
    quantity,
    purchased,
    units,
    amounts,
    expected,
  };
}

export function testCredit(lines, invoice, received, earlier = []) {
  return creditSequence(lines, invoice, earlier)?.expected(received) ?? null;
}
export function matchesCredit(credit, lines, invoice, returned, earlier = []) {
  return (
    exact(credit, testCredit(lines, invoice, returned, earlier)) &&
    credit.reference !== invoice.reference &&
    !earlier.some((entry) => entry.credit.reference === credit.reference)
  );
}
