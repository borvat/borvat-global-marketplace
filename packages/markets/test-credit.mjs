/** One synthetic return per seller. For illustration only, no tax, legal or production tariff decision. */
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
export function testCredit(lines, invoice, received) {
  if (
    !invoice?.reference ||
    !received?.reference ||
    !received.lineId ||
    invoice.currency !== "EUR" ||
    !positive(received.quantity) ||
    received.disposition !== "quarantine" ||
    !lines?.length ||
    !lines.every(
      (l) =>
        l.sellerId === lines[0].sellerId &&
        l.company === lines[0].company &&
        positive(l.quantity) &&
        positive(l.packQuantity) &&
        positive(l.unitPriceCents),
    )
  )
    return null;
  const matches = lines.filter((l) => l.skuId === received.lineId);
  if (matches.length !== 1) return null;
  const { quantity, packQuantity, unitPriceCents } = matches[0];
  const units = received.quantity;
  const fullQuantity = packQuantity * quantity;
  const subtotal = lines.reduce(
    (sum, l) => sum + l.quantity * l.unitPriceCents,
    0,
  );
  const split = deliveryBreakdown(subtotal, invoice);
  if (!split || !positive(fullQuantity) || units > fullQuantity) return null;
  // Each pack splits its remainder cents across the earliest physical units.
  const part = units % packQuantity;
  const itemsCents =
    Math.floor(units / packQuantity) * unitPriceCents +
    part * Math.floor(unitPriceCents / packQuantity) +
    Math.min(part, unitPriceCents % packQuantity);
  // Only a full return carries standard delivery in this rehearsal. Express upgrades stay separate.
  const delivery =
    lines.length === 1 && units === fullQuantity ? split.basic : 0;
  if (!positive(itemsCents) || itemsCents + delivery > invoice.totalCents)
    return null;
  return {
    rule: CREDIT_RULE,
    invoiceReference: invoice.reference,
    returnReference: received.reference,
    lineId: received.lineId,
    quantity: units,
    currency: "EUR",
    itemsCents,
    shippingCents: delivery,
    totalCents: itemsCents + delivery,
  };
}

export function matchesCredit(credit, lines, invoice, returned) {
  const wanted = testCredit(lines, invoice, returned);
  return Boolean(
    wanted &&
    typeof credit?.reference === "string" &&
    credit.reference &&
    Object.keys(wanted).every((k) => wanted[k] === credit[k]),
  );
}
