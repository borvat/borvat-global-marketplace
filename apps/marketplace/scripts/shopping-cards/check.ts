// An embedded view treats host messages as untrusted. Resolve the product,
// variant and display text against a fixed private copy of the demo manifest.
import { languages, type Language } from "./labels";
import type { selection } from "./selection";
import { offerReference } from "../../src/lib/commercial/offer-reference";
export type Card = ReturnType<typeof selection> & {
  source: "offline-example" | "team-lab";
  shopBase: string;
};
export type Item = Card["offers"][number];
type Canonical = {
  key: string;
  productId: string;
  skuId: string;
  packQuantity: number;
  image: number;
  sheet: number;
  x: number;
  y: number;
  labels: Record<Language, { title: string; variant: string | null; seller: string }>;
};
declare const __BORVAT_CARD_INDEX__: Record<string, Canonical>;
declare const __BORVAT_CARD_PICTURES__: string[];
const index = __BORVAT_CARD_INDEX__;
export function photo(item: Item) {
  const { image, sheet, x, y } = index[item.offerId];
  return { src: __BORVAT_CARD_PICTURES__[image], sheet, x, y };
}
function requireValid(value: unknown): asserts value {
  if (!value) throw Error("INVALID_CARD");
}
function day(s: string) {
  return (
    typeof s === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    new Date(s + "T12:00:00Z").toISOString().slice(0, 10) === s
  );
}
const cents = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= 200000000;
export function check(value: unknown): Card {
  const c = value as Card;
  requireValid(
    c?.mode === "synthetic-read-only" &&
      c.currency === "EUR" &&
      c.estimatesOnly === true &&
      c.verifyInShop === true &&
      c.pricing === "one-pack-standard-delivery" &&
      ((c.source === "team-lab" && c.shopBase === "http://127.0.0.1:4175") ||
        (c.source === "offline-example" && c.shopBase === "BORVAT-Kompas.html#")) &&
      ["NL", "BE", "DE", "FR"].includes(c.country) &&
      languages.includes(c.language) &&
      typeof c.observedAt === "string" &&
      new Date(c.observedAt).toISOString() === c.observedAt &&
      (c.maxDeliveredCents === null ||
        (cents(c.maxDeliveredCents) && c.maxDeliveredCents <= 99999999)) &&
      (c.arriveBy === null || day(c.arriveBy)) &&
      Array.isArray(c.offers) &&
      c.offers.length <= 4 &&
      Number.isInteger(c.omitted) &&
      c.omitted >= 0 &&
      c.omitted + c.offers.length >= 1 &&
      c.omitted + c.offers.length <= 4,
  );
  const seen = new Set<string>();
  for (const o of c.offers) {
    requireValid(
      typeof o?.offerId === "string" && !seen.has(o.offerId) && Object.hasOwn(index, o.offerId),
    );
    seen.add(o.offerId);
    const known = index[o.offerId],
      localized = known.labels[c.language];
    const query = new URLSearchParams({
      country: c.country,
      lang: c.language,
      sku: known.skuId,
      offer: o.offerId,
      price: "delivered",
    });
    requireValid(
      o.productId === known.productId &&
        o.shopCode === offerReference(known.key, c.country, c.language, o) &&
        o.skuId === known.skuId &&
        o.packQuantity === known.packQuantity &&
        o.title === localized.title &&
        o.seller === localized.seller &&
        o.variant === localized.variant &&
        o.productPath === "/product/" + encodeURIComponent(known.productId) + "?" + query &&
        cents(o.packCents) &&
        o.packCents > 0 &&
        cents(o.deliveryCents) &&
        cents(o.deliveredCents) &&
        o.deliveredCents === o.packCents + o.deliveryCents &&
        (c.maxDeliveredCents === null || o.deliveredCents <= c.maxDeliveredCents) &&
        o.estimatedArrival &&
        day(o.estimatedArrival.from) &&
        day(o.estimatedArrival.to) &&
        o.estimatedArrival.from <= o.estimatedArrival.to &&
        (!c.arriveBy || o.estimatedArrival.to <= c.arriveBy),
    );
  }
  requireValid(
    c.samePack ===
      (c.offers.length >= 2 &&
        c.offers.every(
          (o) =>
            o.skuId === c.offers[0].skuId &&
            o.productId === c.offers[0].productId &&
            o.packQuantity === c.offers[0].packQuantity,
        )),
  );
  return c;
}
export function fitsRefresh(old: Card, next: Card) {
  let position = -1;
  return (
    old.source === next.source &&
    old.observedAt !== null &&
    next.observedAt !== null &&
    next.observedAt >= old.observedAt &&
    old.language === next.language &&
    old.country === next.country &&
    old.maxDeliveredCents === next.maxDeliveredCents &&
    old.arriveBy === next.arriveBy &&
    old.offers.length === next.offers.length + next.omitted &&
    next.offers.every((o) => {
      const i = old.offers.findIndex((x) => x.offerId === o.offerId);
      if (i <= position) return false;
      position = i;
      return true;
    })
  );
}
