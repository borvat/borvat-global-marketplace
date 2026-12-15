/** Synthetic guest checkout only. No mail gateway, environment secret, copied
 * key or staff decryption path. The current buyer's 256-bit random session
 * secret is never written to SQLite. There is intentionally no recovery for
 * this disposable profile once the original buyer session is lost.
 */
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import { fail } from "./commerce-errors.mjs";
import { hasContact } from "../markets/private-contact.mjs";
const scheme = "guest-contact-v1";
const algorithm = "aes-256-gcm";

// Address and identity projections must never inherit new fields implicitly.
export function shippingFields(c) {
  const {
    firstName,
    lastName,
    street,
    houseNumber,
    addition,
    postalCode,
    city,
    country,
  } = c;
  return {
    firstName,
    lastName,
    street,
    houseNumber,
    addition,
    postalCode,
    city,
    country,
  };
}
// A historic Dutch street name can contain a date range. This exception is
// deliberately limited to the street field, not user-generated messages.
export function addressHasContact(c) {
  const street =
    typeof c.street === "string"
      ? c.street.replace(/\b(?:19|20)\d{2}[-–](?:19|20)\d{2}\b/gu, " ")
      : c.street;
  return [
    c.firstName,
    c.lastName,
    c.city,
    street,
    c.houseNumber,
    c.addition,
    c.postalCode,
    c.country,
  ].some(hasContact);
}
export function staffShippingFields(checkout) {
  // Old records may predate input validation. Withhold an unsafe address as
  // a whole rather than inviting shipment to a silently truncated address.
  return addressHasContact(checkout)
    ? { addressWithheld: true }
    : shippingFields(checkout);
}

export function checkoutTag(token, canonicalInput) {
  // Avoid leaving a public hash of low-entropy personal information.
  return (
    "v1." +
    createHmac("sha256", token)
      .update("borvat-guest-replay-v1\n")
      .update(canonicalInput)
      .digest("hex")
  );
}
function associated({ order, owner, quote }) {
  return Buffer.from(JSON.stringify([scheme, order, owner, quote]));
}
function key(token, salt, context) {
  return Buffer.from(hkdfSync("sha256", Buffer.from(token), salt, context, 32));
}
function unpack(s, bytes) {
  if (typeof s !== "string" || !s || s.length > 1024) throw Error();
  const data = Buffer.from(s, "base64url");
  if (data.toString("base64url") !== s || (bytes && data.length !== bytes))
    throw Error();
  return data;
}

export function protectContact(token, identity, { email, phone }) {
  const iv = randomBytes(12);
  const salt = randomBytes(32);
  const context = associated(identity);
  const secret = key(token, salt, context);
  const plain = Buffer.from(JSON.stringify({ email, phone }));
  try {
    const cipher = createCipheriv(algorithm, secret, iv, { authTagLength: 16 });
    cipher.setAAD(context);
    const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
    return {
      scheme,
      salt: salt.toString("base64url"),
      iv: iv.toString("base64url"),
      gcmTag: cipher.getAuthTag().toString("base64url"),
      ciphertext: ciphertext.toString("base64url"),
    };
  } finally {
    plain.fill(0);
    secret.fill(0);
  }
}

export function buyerFields(token, identity, body) {
  const fields = shippingFields(body.checkout);
  const c = body.buyerContact;
  // Continue to read the old synthetic receipt. Never copy a new envelope
  // into a seller response or opportunistically rewrite existing data.
  if (
    !Object.hasOwn(body, "buyerContact") &&
    typeof body.checkout.email === "string" &&
    typeof body.checkout.phone === "string"
  )
    return {
      ...fields,
      email: body.checkout.email,
      phone: body.checkout.phone,
    };
  let secret, plain;
  try {
    if (c?.scheme !== scheme) throw Error();
    const context = associated(identity);
    secret = key(token, unpack(c.salt, 32), context);
    const decipher = createDecipheriv(algorithm, secret, unpack(c.iv, 12), {
      authTagLength: 16,
    });
    decipher.setAAD(context);
    decipher.setAuthTag(unpack(c.gcmTag, 16));
    plain = decipher.update(unpack(c.ciphertext));
    decipher.final();
    const { email, phone } = JSON.parse(plain.toString("utf8"));
    if (typeof email !== "string" || typeof phone !== "string") throw Error();
    return { ...fields, email, phone };
  } catch {
    fail("CONTACT_UNAVAILABLE", 503);
  } finally {
    plain?.fill(0);
    secret?.fill(0);
  }
}
