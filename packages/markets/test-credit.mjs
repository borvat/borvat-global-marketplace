/** One synthetic return per seller. For illustration only, no tax, legal or production tariff decision. */
import { shippingCents } from "./delivery.mjs";
export const CREDIT_RULE = "borvat-demo-credit-eur-v1";
const positive = (n) => Number.isSafeInteger(n) && n > 0;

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
  if (
    !positive(subtotal) ||
    !positive(fullQuantity) ||
    units > fullQuantity ||
    !positive(invoice.totalCents) ||
    ![
      0,
      shippingCents("standaard", subtotal),
      shippingCents("express", subtotal),
    ].includes(invoice.shippingCents) ||
    invoice.totalCents !== subtotal + invoice.shippingCents
  )
    return null;
  // Each pack splits its remainder cents across the earliest physical units.
  const part = units % packQuantity;
  const itemsCents =
    Math.floor(units / packQuantity) * unitPriceCents +
    part * Math.floor(unitPriceCents / packQuantity) +
    Math.min(part, unitPriceCents % packQuantity);
  // Only a full return carries standard delivery in this rehearsal. Express upgrades stay separate.
  const delivery =
    lines.length === 1 && units === fullQuantity
      ? Math.min(invoice.shippingCents, shippingCents("standaard", subtotal))
      : 0;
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
