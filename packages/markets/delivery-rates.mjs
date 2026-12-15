/** Bounded rate cards for the four-country rehearsal.
 * Amounts are integer EUR cents per seller order. No carrier, contract or VAT
 * decision is implied. Never edit a published tariff in place: add an ID.
 */
import { isCountry } from "./index.mjs";
import { SHIPPING_METHODS, shippingCents } from "./delivery.mjs";

export const RATE_CONTRACT = "borvat-test-seller-rates-v1";
export const BASE_PROFILE = "base";
const method = (priceCents, freeFromCents, minDays, maxDays) =>
  Object.freeze({ priceCents, freeFromCents, minDays, maxDays });
const profile = (cutoffHour, standaard, express) =>
  Object.freeze({ cutoffHour, standaard, express });
const { standaard, express } = SHIPPING_METHODS;
export const DELIVERY_PROFILES = Object.freeze({
  base: profile(
    16,
    method(standaard.priceCents, standaard.freeFromCents, 2, 3),
    method(express.priceCents, null, 1, 1),
  ),
  light: profile(17, method(295, 3500, 2, 4), method(695, null, 1, 2)),
  regional: profile(15, method(645, 7500, 3, 5), method(995, null, 1, 2)),
  large: profile(12, method(1295, null, 4, 7), null),
  included: profile(16, method(0, null, 2, 3), method(495, null, 1, 1)),
});
export const PROFILE_IDS = Object.freeze(Object.keys(DELIVERY_PROFILES));
export const isProfile = (id) =>
  typeof id === "string" && Object.hasOwn(DELIVERY_PROFILES, id);
const record = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const version = (n) => Number.isSafeInteger(n) && n >= 0;
export function isRate(value) {
  return (
    record(value) &&
    Object.keys(value).length === 2 &&
    isProfile(value.id) &&
    version(value.revision) &&
    value.revision > 0
  );
}

export function sameRate(a, b) {
  if (a === undefined || b === undefined) return a === b;
  return isRate(a) && isRate(b) && a.id === b.id && a.revision === b.revision;
}

export function deliveryProfile(rate) {
  if (rate === undefined) return DELIVERY_PROFILES.base;
  if (!isRate(rate)) throw Error("INVALID_DELIVERY_RATE");
  return DELIVERY_PROFILES[rate.id];
}
export function deliveryMethod(service, rate) {
  const card = deliveryProfile(rate);
  if (service === "standaard") return card.standaard;
  if (service === "express" && card.express) return card.express;
  throw Error("DELIVERY_METHOD_UNAVAILABLE");
}
export function deliveryPrice(service, subtotal, rate) {
  if (rate === undefined) return shippingCents(service, subtotal);
  const rule = deliveryMethod(service, rate);
  if (!version(subtotal)) throw Error("INVALID_TEST_TARIFF");
  return subtotal === 0 ||
    (rule.freeFromCents !== null && subtotal >= rule.freeFromCents)
    ? 0
    : rule.priceCents;
}

/** One active rate per shop/country. An explicit return to base keeps a new revision. */
export function deliveryState(sellerId, country) {
  if (typeof sellerId !== "string" || !sellerId || !isCountry(country))
    throw Error("INVALID_DELIVERY_SCOPE");
  return { sellerId, country, version: 0 };
}

export function changeDelivery(state, input, role) {
  if (
    !record(input) ||
    !["seller", "admin"].includes(role) ||
    input.sellerId !== state.sellerId ||
    input.country !== state.country
  )
    throw Error("INVALID_DELIVERY_SCOPE");
  if (
    !version(input.version) ||
    input.version !== state.version ||
    !Number.isSafeInteger(state.version + 1)
  )
    throw Error("DELIVERY_REVIEW_CHANGED");
  const next = state.version + 1;
  const { action, profileId } = input;
  if (
    Object.keys(input).some(
      (k) =>
        !["action", "sellerId", "country", "profileId", "version"].includes(k),
    )
  )
    throw Error("INVALID_DELIVERY_REVIEW");
  if (
    action === "propose" &&
    role === "seller" &&
    !state.pending &&
    isProfile(profileId) &&
    profileId !== (state.active?.id ?? BASE_PROFILE)
  ) {
    return { ...state, version: next, pending: profileId, lastAction: action };
  }
  if (
    state.pending &&
    state.pending === profileId &&
    ((role === "admin" && ["approve", "decline"].includes(action)) ||
      (role === "seller" && action === "withdraw"))
  ) {
    const { pending, ...old } = state;
    return {
      ...old,
      version: next,
      lastAction: action,
      ...(action === "approve"
        ? { active: { id: pending, revision: next } }
        : {}),
    };
  }
  throw Error("INVALID_DELIVERY_REVIEW");
}

/** Decode the public rate list once for a grouped catalogue. Strictly exclude
 * pending/declined changes and reject duplicate or dangling seller bindings. */
export function indexDeliveryRates(entries, sellerIds, policy) {
  if (!Array.isArray(entries) || (policy !== "separate" && entries.length > 0))
    throw Error("INVALID_DELIVERY_SCOPE");
  const bySeller = new Map();
  for (const entry of entries) {
    if (
      !record(entry) ||
      Object.keys(entry).length !== 3 ||
      !sellerIds.has(entry.sellerId) ||
      !isCountry(entry.country) ||
      !isRate(entry.rate)
    )
      throw Error("INVALID_DELIVERY_SCOPE");
    const countries = bySeller.get(entry.sellerId) ?? {};
    if (Object.hasOwn(countries, entry.country))
      throw Error("INVALID_DELIVERY_SCOPE");
    countries[entry.country] = Object.freeze({ ...entry.rate });
    bySeller.set(entry.sellerId, countries);
  }
  for (const rates of bySeller.values()) Object.freeze(rates);
  return bySeller;
}
