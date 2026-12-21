import type { CatalogueClient } from "./seller-fields";
import { hasContact } from "../../../../../packages/markets/private-contact.mjs";

type Country = "NL" | "BE" | "DE" | "FR";
export type PublicStore = {
  slug: string;
  name: string;
  intro: string | null;
  about: string | null;
  returns: string | null;
  categories: string[];
  countries: Country[];
};
export type StoreRead =
  | { state: "found"; profile: PublicStore }
  | { state: "unavailable" }
  | { state: "absent" };

// Match the original profile constraint, including the one-character case.
// Normalise ASCII case only. A longer slug never inherits a shorter profile.
export function storeSlug(raw: unknown) {
  return typeof raw === "string" && /^[A-Za-z0-9](?:[A-Za-z0-9-]{1,62}[A-Za-z0-9])?$/.test(raw)
    ? raw.toLowerCase()
    : null;
}

function name(raw: unknown) {
  if (typeof raw !== "string" || raw.length > 120 || /[\p{Cf}\p{Cc}]/u.test(raw)) return null;
  const label = raw.normalize("NFKC").trim().replace(/\s+/g, " ");
  if (
    label.length < 2 ||
    label.length > 120 ||
    !/\p{L}/u.test(label) ||
    !/^[\p{L}\p{M}0-9 &'’+.,-]+$/u.test(label) ||
    /borvat|[.][a-z]{2,}/iu.test(label) ||
    hasContact(label)
  )
    return null;
  return label;
}
function copy(raw: unknown, limit: number) {
  if (typeof raw !== "string" || raw.length > limit) return null;
  const value = raw.replace(/\r\n/g, "\n").trim();
  const compact = value.replace(/\n/g, " ");
  if (!value || /[<>\p{Cf}\p{Cc}]/u.test(compact)) return null;
  for (let offset = 0; offset < compact.length; offset += 1500)
    if (hasContact(compact.slice(offset, offset + 2000))) return null;
  return value;
}
function codes(raw: unknown, pattern: RegExp, limit: number): string[] | null {
  if (
    !Array.isArray(raw) ||
    raw.length > limit ||
    new Set(raw).size !== raw.length ||
    !raw.every((x) => typeof x === "string" && pattern.test(x))
  )
    return null;
  return raw;
}

// This is a shop-level publication decision. It does not identify a seller
// account or establish stock, badge eligibility, delivery speed or warranty.
// Never serialise the RPC response wholesale in the browser or SSR payload.
export async function readStore(
  db: Pick<CatalogueClient, "rpc"> | null,
  input: unknown,
): Promise<StoreRead> {
  const slug = storeSlug(input);
  if (!slug) return { state: "absent" };
  const unavailable = { state: "unavailable" } as const;
  if (!db) return unavailable;
  try {
    const { data, error, status } = await db
      .rpc("public_get_store_profile", { p_slug: slug }, { get: true })
      .retry(false)
      .abortSignal(AbortSignal.timeout(6000));
    if (error || status !== 200) return unavailable;
    if (data === null) return { state: "absent" };
    if (
      !data ||
      typeof data !== "object" ||
      Array.isArray(data) ||
      data.public_slug !== slug ||
      data.verified_seller !== true ||
      data.contact_channel !== "borvat_support"
    )
      return unavailable;
    const label = name(data.display_name);
    const categories = codes(data.categories, /^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])?$/, 1000);
    const countries = codes(data.shipping_countries, /^[A-Z]{2}$/, 676);
    if (!label || !categories || !countries) return unavailable;
    return {
      state: "found",
      profile: {
        slug,
        name: label,
        intro: copy(data.short_description, 280),
        about: copy(data.full_description, 8000),
        returns: copy(data.return_policy_summary, 2000),
        categories: categories.filter((c) => !hasContact(c)),
        countries: countries.filter((c): c is Country => ["NL", "BE", "DE", "FR"].includes(c)),
      },
    };
  } catch {
    return unavailable;
  }
}
