/** Indicative test tariff, charged once per confirmed order, never a carrier quote. */
export const SHIPPING_POLICY = "borvat-eur-test-v1";
export const SHIPPING_METHODS = Object.freeze({
  standaard: Object.freeze({
    id: "standaard",
    priceCents: 495,
    freeFromCents: 5000,
    deliveryDays: "2–3 werkdagen",
  }),
  express: Object.freeze({
    id: "express",
    priceCents: 795,
    freeFromCents: null,
    deliveryDays: "1 werkdag",
  }),
});
export const isCheckoutPolicy = (policy) =>
  policy === "separate" || policy === "combined";
export function shippingCents(method, subtotalCents) {
  if (
    !Object.hasOwn(SHIPPING_METHODS, method) ||
    !Number.isSafeInteger(subtotalCents) ||
    subtotalCents < 0
  )
    throw new Error("INVALID_TEST_TARIFF");
  if (subtotalCents === 0) return 0;
  const rule = SHIPPING_METHODS[method];
  return rule.freeFromCents !== null && subtotalCents >= rule.freeFromCents
    ? 0
    : rule.priceCents;
}
