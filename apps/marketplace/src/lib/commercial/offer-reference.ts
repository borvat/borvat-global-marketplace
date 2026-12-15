// Public, non-binding references for a fixed demonstration catalogue. The
// checksums catch transcription errors. No amount, stock, price guarantee,
// visitor, address, URL or entitlement is ever accepted from a code.
import type { BuyerCountry, MarketLanguage } from "../../../../../packages/markets/index.mjs";
import type { DemoOffer } from "./demo-adapter";
type Offer = Pick<
  DemoOffer,
  "id" | "productId" | "skuId" | "sellerId" | "packQuantity" | "variant"
>;
type Terms = {
  packCents: number;
  deliveryCents: number;
  estimatedArrival: { from: string; to: string } | null;
};
const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
// CRC-32C, rendered with seven base32 characters. For addressing and change
// hints only. Resolve against every *reviewed* identity and reject collisions.
function digest(parts: readonly (string | number)[]) {
  let bits = -1;
  for (const byte of new TextEncoder().encode(JSON.stringify(parts))) {
    bits ^= byte;
    for (let i = 0; i < 8; i++) bits = (bits >>> 1) ^ (bits & 1 ? 0x82f63b78 : 0);
  }
  let n = ~bits >>> 0;
  let result = "";
  for (let i = 0; i < 7; i++) {
    result = alphabet[n & 31] + result;
    n >>>= 5;
  }
  return result;
}
export function publicOfferKey(o: Offer) {
  return digest([o.id, o.productId, o.skuId, o.sellerId, o.variant, o.packQuantity]);
}
function checkDigits(body: string) {
  let check = 0;
  for (const ch of body) if (ch !== "-") check = (check * 36 + Number.parseInt(ch, 36)) % 97;
  return String(check).padStart(2, "0");
}
export function offerReference(
  key: string,
  country: BuyerCountry,
  language: MarketLanguage,
  terms: Terms,
) {
  if (!terms.estimatedArrival) return null;
  const stamp = digest([
    key,
    country,
    language,
    terms.packCents,
    terms.deliveryCents,
    terms.estimatedArrival.from,
    terms.estimatedArrival.to,
  ]);
  const body = ["BV1", country + language.toUpperCase(), key, stamp].join("-");
  return body + "-" + checkDigits(body);
}
export const referencePattern =
  /^BV1-(NL|BE|DE|FR)(NL|DE|FR|EN|AR)-([0-3][0-9A-HJKMNP-TV-Z]{6})-[0-3][0-9A-HJKMNP-TV-Z]{6}-[0-9]{2}$/;
export function isReferenceQuery(value: string) {
  return /^bv\d+-/i.test(value.trim());
}
export function readReference(
  input: string,
  reviewed: readonly (Offer & Pick<DemoOffer, "state">)[],
) {
  const clean = input.trim();
  if (!/^[A-Za-z0-9-]{27}$/.test(clean)) return null;
  const code = clean.toUpperCase();
  const match = referencePattern.exec(code);
  if (!match || checkDigits(code.slice(0, -3)) !== code.slice(-2)) return null;
  const matches = reviewed.filter((o) => o.state === "published" && publicOfferKey(o) === match[3]);
  if (matches.length !== 1) return null;
  return {
    code,
    country: match[1] as BuyerCountry,
    language: match[2].toLowerCase() as MarketLanguage,
    offerId: matches[0].id,
  };
}
