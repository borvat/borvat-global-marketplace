import type { Tables } from "@/integrations/supabase/types";
import type { CatalogueClient } from "./seller-fields";
import { hasContact } from "../../../../../packages/markets/private-contact.mjs";
import { published } from "./buyer-cart";
import { filled, whole } from "./evidence";
import { publicSellerName } from "./public-product-claims";

type Reader = Pick<CatalogueClient, "from">;
type Listing = Pick<
  Tables<"products">,
  | "id"
  | "title"
  | "seller_id"
  | "price_cents"
  | "category_id"
  | "image_url"
  | "brand"
  | "stock"
  | "is_active"
  | "is_draft"
>;
export type Category = Pick<Tables<"categories">, "id" | "name" | "slug">;
const fields =
  "id,title,price_cents,image_url,seller_id,stock,is_active,is_draft,category_id,brand";
const key = (value: unknown): value is string =>
  filled(value) && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value);
export const budgets = [25, 50, 100, 250, 500] as const;
export type Order = "recent" | "low" | "high";
export type BrowseSearch = {
  q?: string;
  cat?: string;
  order?: Order;
  max?: number;
  stock?: 1;
  page?: number;
  invalid?: true;
};
const size = 24;
function stop(): never {
  throw Error("catalogue_unavailable");
}
function number(raw: unknown) {
  return typeof raw === "string" && /^[1-9]\d*$/.test(raw) ? Number(raw) : raw;
}
export function criteria(raw: Record<string, unknown>): BrowseSearch {
  const q = typeof raw.q === "string" ? raw.q.trim() : "";
  const page = number(raw.page ?? 1),
    budget = number(raw.max);
  const available = number(raw.stock);
  if (
    raw.invalid ||
    (raw.q != null &&
      (typeof raw.q !== "string" || raw.q.length > 100 || /[*\p{Cc}\p{Cf}]/u.test(raw.q))) ||
    (raw.cat != null && !key(raw.cat)) ||
    (raw.order != null &&
      !(raw.order === "recent" || raw.order === "low" || raw.order === "high")) ||
    !whole(page, 1) ||
    page > Math.floor(2147483647 / size) ||
    (available != null && available !== 1) ||
    (budget != null && !budgets.some((v) => v === budget))
  )
    return { invalid: true };
  return {
    ...(q ? { q } : {}),
    ...(key(raw.cat) ? { cat: raw.cat } : {}),
    ...(raw.order === "low" || raw.order === "high" ? { order: raw.order } : {}),
    ...(typeof budget === "number" ? { max: budget } : {}),
    ...(available === 1 ? { stock: 1 } : {}),
    ...(page > 1 ? { page } : {}),
  };
}
const visible = (s: unknown, limit: number) =>
  filled(s) && s.length <= limit && !/[\p{Cc}\p{Cf}]/u.test(s) && !hasContact(s) ? s.trim() : null;

export async function loadCategories(db: Reader) {
  const categories: Category[] = [];
  const ids = new Set<string>(),
    slugs = new Set<string>();
  let expected: number | undefined;
  do {
    const at = categories.length;
    const { data, error, count } = await db
      .from("categories")
      .select("id,slug,name", { count: "exact" })
      .order("sort_order")
      .order("id")
      .range(at, at + 99);
    if (
      error ||
      !data ||
      !whole(count) ||
      count > 10000 ||
      (expected !== undefined && count !== expected) ||
      at + data.length > count ||
      (!data.length && at < count)
    )
      stop();
    expected = count;
    for (const c of data) {
      if (!key(c.id) || !key(c.slug) || !filled(c.name) || ids.has(c.id) || slugs.has(c.slug))
        stop();
      ids.add(c.id);
      slugs.add(c.slug);
      categories.push({ id: c.id, slug: c.slug, name: c.name });
    }
  } while (categories.length < expected);
  return categories;
}

function publicFields(r: Listing) {
  if (
    !published(r) ||
    !key(r.id) ||
    !key(r.seller_id) ||
    !filled(r.title) ||
    r.title.length > 500 ||
    (r.category_id !== null && !key(r.category_id))
  )
    stop();
  return {
    id: r.id,
    title: r.title,
    seller_id: r.seller_id,
    price_cents: r.price_cents,
    category_id: r.category_id,
    stock: r.stock,
    image_url: typeof r.image_url === "string" ? r.image_url : null,
    brand: visible(r.brand, 120),
  };
}

async function project(db: Reader, rows: Listing[]) {
  const items = rows.map(publicFields);
  const sellers = [...new Set(items.map((item) => item.seller_id))];
  const names = new Map<string, string | null>();
  // Public display names are optional. A failed or ambiguous lookup is not
  // permission to display a full name or pick a different seller.
  if (sellers.length)
    try {
      const { data, error } = await db
        .from("profiles")
        .select("id,seller_shop_name")
        .in("id", sellers);
      if (!error && data)
        for (const p of data) {
          names.set(
            p.id,
            names.has(p.id) ? null : publicSellerName(visible(p.seller_shop_name, 120)),
          );
        }
    } catch {
      names.clear();
    }
  return items.map((item) => ({ ...item, seller_name: names.get(item.seller_id) ?? null }));
}
export type BrowseItem = Awaited<ReturnType<typeof project>>[number];

export function literalTitle(raw: string) {
  if (!filled(raw) || raw.length > 100 || /[*\p{Cc}\p{Cf}]/u.test(raw)) stop();
  return `%${raw.trim().replace(/[\\_%]/gu, "\\$&")}%`;
}

export async function browsePage(db: Reader, raw: BrowseSearch, limit: 12 | 24 = 24) {
  const f = criteria(raw);
  if (f.invalid || (limit !== 12 && limit !== 24) || (limit === 12 && f.page)) stop();
  const from = ((f.page ?? 1) - 1) * limit;
  let query = db
    .from("products")
    .select(fields, { count: "exact" })
    .eq("is_active", true)
    .eq("is_draft", false);
  if (f.q) query = query.ilike("title", literalTitle(f.q));
  if (f.cat) query = query.eq("category_id", f.cat);
  if (f.stock) query = query.gte("stock", 1);
  if (f.max) query = query.lte("price_cents", f.max * 100);
  query =
    f.order === "low" || f.order === "high"
      ? query.order("price_cents", { ascending: f.order === "low" })
      : query.order("created_at", { ascending: false });
  const { data, error, count } = await query.order("id").range(from, from + limit - 1);
  if (
    error ||
    !data ||
    !whole(count) ||
    data.length !== Math.min(limit, Math.max(0, count - from)) ||
    new Set(data.map((p) => p.id)).size !== data.length ||
    data.some(
      (p) =>
        (f.cat && p.category_id !== f.cat) ||
        (f.max && p.price_cents > f.max * 100) ||
        (f.stock && p.stock < 1),
    )
  )
    stop();
  return { total: count, pages: Math.ceil(count / limit), items: await project(db, data) };
}

export type Choice = Pick<Listing, "id" | "seller_id" | "title" | "stock" | "price_cents">;
const soundChoice = (c: Choice) =>
  key(c.id) && key(c.seller_id) && filled(c.title) && whole(c.stock) && whole(c.price_cents);
function valid(list: Choice[]) {
  return (
    list.length <= 3 &&
    list.every(soundChoice) &&
    new Set(list.map((c) => c.id)).size === list.length
  );
}
export function selectForCompare(list: Choice[], item: Choice) {
  if (!valid(list) || !soundChoice(item)) stop();
  if (list.some((c) => c.id === item.id)) return list.filter((c) => c.id !== item.id);
  if (list.length === 3) stop();
  const { id, title, seller_id, stock, price_cents } = item;
  return [...list, { id, title, seller_id, stock, price_cents }];
}

// Whitelist common, short catalogue features. Do not copy arbitrary
// structured fields, free-form descriptions, claims or internal links.
const featureNames = [
  "Materiaal",
  "Kleur",
  "Maat",
  "Breedte",
  "Hoogte",
  "Lengte",
  "Gewicht",
  "Inhoud",
  "Vermogen",
  "Formaat",
  "Afmetingen",
  "Capaciteit",
  "Serie",
];
function features(raw: unknown) {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const entries = Object.entries(raw);
  if (entries.length > 100) return out;
  for (const name of featureNames) {
    const matches = entries.filter(([k]) => k.trim().toLowerCase() === name.toLowerCase());
    if (matches.length !== 1) continue;
    const value = matches[0][1];
    const text = visible(
      typeof value === "number" && Number.isFinite(value) ? String(value) : value,
      80,
    );
    if (text) out[name] = text;
  }
  return out;
}

export async function comparison(db: Reader, chosen: Choice[]) {
  if (!valid(chosen) || chosen.length < 2) stop();
  const ids = chosen.map((row) => row.id);
  const { data, error } = await db
    .from("products")
    .select(`${fields},specs`)
    .eq("is_active", true)
    .eq("is_draft", false)
    .in("id", ids)
    .limit(ids.length);
  if (
    error ||
    !data ||
    new Set(data.map((p) => p.id)).size !== data.length ||
    data.some((p) => !ids.includes(p.id))
  )
    stop();
  const present = data.filter(
    (p) =>
      published(p) &&
      chosen.some((c) => c.id === p.id && c.seller_id === p.seller_id && p.title === c.title),
  );
  const projected = await project(db, present);
  return chosen.map((before) => {
    const current = projected.find((c) => c.id === before.id);
    const item = current
      ? { ...current, traits: features(present.find((p) => p.id === current.id)?.specs) }
      : null;
    return {
      before,
      item,
      priceChanged: !!item && item.price_cents !== before.price_cents,
      availabilityChanged: !!item && item.stock > 0 !== before.stock > 0,
    };
  });
}
export type Compared = Awaited<ReturnType<typeof comparison>>;
export function featureRows(result: Compared, differences: boolean) {
  return featureNames.flatMap((name) => {
    const values = result.map((r) => r.item?.traits[name] ?? null);
    const known = values.filter((_, i) => !!result[i].item);
    return known.some(Boolean) && (!differences || new Set(known).size > 1)
      ? [{ name, values }]
      : [];
  });
}
