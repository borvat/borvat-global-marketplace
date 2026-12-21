import { marketQuery } from "./store-market";
import type { CatalogueClient } from "./seller-fields";
import { validCopy } from "./seller-fields";
import { cataloguePhotos } from "./product-photos";
import {
  catalogueKey,
  features,
  listingFields,
  literalTitle,
  publicFields,
  visible,
  type BrowseItem,
  type Category,
} from "./browse";
import { withPublicSellerNames } from "./public-seller-names";
import { whole } from "./evidence";

type Reader = Pick<CatalogueClient, "from" | "rpc">;
export type PublicProduct = BrowseItem & {
  categories: Category | null;
  description: string | null;
  gallery: string[];
  highlights: string[];
  specs: Record<string, string>;
};
function unavailable(): never {
  throw Error("product_unavailable");
}

export function productUrl(current: string, id: string, display: object = {}) {
  if (!catalogueKey(id)) return null;
  try {
    const url = new URL(current);
    if (url.username || url.password || !["https:", "http:"].includes(url.protocol)) return null;
    const result = new URL("/product/" + id, url.origin);
    for (const [name, value] of Object.entries(marketQuery(display)))
      result.searchParams.set(name, value);
    return result.href;
  } catch {
    return null;
  }
}

async function category(db: Reader, id: string | null): Promise<Category | null> {
  if (!id) return null;
  try {
    const { data, error } = await db
      .from("categories")
      .select("id,slug,name")
      .eq("id", id)
      .maybeSingle();
    if (error || !data || data.id !== id || !catalogueKey(data.slug)) return null;
    const name = visible(data.name, 150);
    return name ? { id, slug: data.slug, name } : null;
  } catch {
    return null;
  }
}

function highlights(raw: unknown) {
  const values = new Set<string>();
  if (Array.isArray(raw))
    for (const item of raw.slice(0, 40)) {
      const label = visible(item, 240);
      if (label && !/[<>]/.test(label)) values.add(label);
      if (values.size === 10) break;
    }
  return [...values];
}
export async function publicProduct(db: Reader, id: string): Promise<PublicProduct | null> {
  if (!catalogueKey(id)) return null;
  const { data, error } = await db
    .from("products")
    .select(`${listingFields},description,gallery,highlights,specs`)
    .eq("id", id)
    .eq("is_active", true)
    .eq("is_draft", false)
    .maybeSingle();
  if (error) unavailable();
  if (data === null) return null;
  if (data?.id !== id || !visible(data.title, 500)) unavailable();
  const base = publicFields(data);
  const [[item], categories] = await Promise.all([
    withPublicSellerNames(db, [base]),
    category(db, base.category_id),
  ]);
  const description = typeof data.description === "string" ? data.description.trim() : null;
  return {
    ...item,
    categories,
    description:
      validCopy(description, "description") && !/[<>]/u.test(description) ? description : null,
    gallery: cataloguePhotos(
      null,
      Array.isArray(data.gallery) ? data.gallery.slice(0, 50) : [],
    ).filter((photo) => photo !== item.image_url),
    highlights: highlights(data.highlights),
    specs: features(data.specs),
  };
}

// An explicit word filter keeps broad departments useful. No inference
// about product type, search history or commercial priority is made.
export function titleWords(title: string) {
  const clean = visible(title, 500);
  if (!clean) return [];
  const words = new Map<string, string>();
  for (const word of clean.match(/[\p{L}\d]+/gu) ?? []) {
    const key = word.toLowerCase();
    if (word.length > 32 || !/^\p{L}{4,}$/u.test(word) || words.has(key)) continue;
    words.set(key, word);
    if (words.size === 6) break;
  }
  return [...words.values()];
}

export type AlternativeMode = "near" | "budget" | "another";
const maximum = 6;

/** Split around the reference price. The seventh item in either direction
 * cannot be in the first six globally. Equal prices occur on just one side.
 * Displayed item prices exclude unconfirmed delivery. Never claim product
 * equivalence, a pack match or a quote for a selected video offer. */
export async function alternatives(db: Reader, base: BrowseItem, mode: AlternativeMode, word = "") {
  if (!base.category_id) return [];
  if (
    !catalogueKey(base.id) ||
    !catalogueKey(base.seller_id) ||
    !catalogueKey(base.category_id) ||
    !whole(base.price_cents) ||
    (word !== "" && !titleWords(base.title).includes(word)) ||
    !["near", "another", "budget"].includes(mode)
  )
    unavailable();
  const price = base.price_cents;
  const categoryId = base.category_id;
  async function side(ascending: boolean) {
    let query = db
      .from("products")
      .select(listingFields)
      .eq("category_id", categoryId)
      .neq("id", base.id)
      .eq("is_active", true)
      .eq("is_draft", false)
      .gte("stock", 1);
    if (mode === "another") query = query.neq("seller_id", base.seller_id);
    if (word) query = query.ilike("title", literalTitle(word));
    const bound = mode === "budget" ? price : ascending ? price : price - 1;
    if (bound < 0) return [];
    query = ascending ? query.gte("price_cents", bound) : query.lte("price_cents", bound);
    const { data, error } = await query
      .order("price_cents", { ascending })
      .order("id")
      .limit(maximum);
    if (error || !Array.isArray(data) || data.length > maximum) unavailable();
    return data.map((r) => {
      const item = publicFields(r);
      if (
        item.id === base.id ||
        item.category_id !== categoryId ||
        item.stock < 1 ||
        (ascending ? item.price_cents < bound : item.price_cents > bound) ||
        (mode === "another" && item.seller_id === base.seller_id) ||
        (word !== "" && !item.title.toLowerCase().includes(word.toLowerCase())) ||
        !visible(item.title, 500)
      )
        unavailable();
      return item;
    });
  }
  const both = (
    await Promise.all(mode === "budget" ? [side(false)] : [side(false), side(true)])
  ).flat();
  if (new Set(both.map((p) => p.id)).size !== both.length) unavailable();
  const distance = (v: number) => Math.abs(v - price);
  both.sort(
    (a, b) =>
      distance(a.price_cents) - distance(b.price_cents) ||
      a.price_cents - b.price_cents ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  return withPublicSellerNames(db, both.slice(0, maximum));
}
