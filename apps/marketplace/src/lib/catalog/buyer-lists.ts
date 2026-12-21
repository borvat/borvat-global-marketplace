import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { catalogueKey as key, visible } from "./browse";
import { whole } from "./evidence";
import { cartView, published, type CatalogProduct } from "./buyer-cart";

type Reader = Pick<SupabaseClient<Database>, "from">;
type Page<T> = { data: T[] | null; error: unknown; count: number | null };
function unavailable(): never {
  throw Error("unavailable");
}
type Line = { id: string; quantity: number; user_id: string; product_id: string };
type DisplayProduct = CatalogProduct & { title: string; image_url: string | null };

// A total needs the whole basket, even when the server imposes a smaller
// page size. These independent browser reads are not a stock reservation
// or a price lock. Never certify a truncated or changing set of lines.
async function basketLines<T extends Line>(
  userId: string,
  read: (start: number, end: number) => PromiseLike<Page<T>>,
) {
  if (!key(userId)) unavailable();
  const result: T[] = [];
  const items = new Set<string>(),
    lines = new Set<string>();
  const width = 250;
  let expected: number | undefined;
  let units = 0;
  do {
    const { data, error, count } = await read(result.length, result.length + width - 1);
    if (
      error ||
      !Array.isArray(data) ||
      !whole(count) ||
      count > 10000 ||
      (expected !== undefined && count !== expected) ||
      data.length > width ||
      result.length + data.length > count ||
      (!data.length && count !== 0)
    )
      unavailable();
    expected = count;
    for (const row of data) {
      if (
        !row ||
        row.user_id !== userId ||
        !key(row.id) ||
        lines.has(row.id) ||
        !key(row.product_id) ||
        items.has(row.product_id) ||
        !whole(row.quantity, 1)
      )
        unavailable();
      lines.add(row.id);
      items.add(row.product_id);
      units += row.quantity;
      if (!whole(units, 1)) unavailable();
      result.push(row);
    }
  } while (result.length < expected);
  return { result, units };
}

function shown(id: string, p: DisplayProduct | null) {
  if (p === null) return null;
  if (!p || id !== p.id) unavailable();
  const title = visible(p.title, 500);
  if (!published(p) || !title || !key(p.seller_id)) return null;
  return {
    id,
    title,
    price_cents: p.price_cents,
    seller_id: p.seller_id,
    stock: p.stock,
    image_url: typeof p.image_url === "string" && p.image_url.length <= 2048 ? p.image_url : null,
    is_draft: false,
    is_active: true,
  };
}

export async function readCart(db: Reader, userId: string) {
  const { result } = await basketLines(userId, (from, to) =>
    db
      .from("cart_items")
      .select(
        "id,quantity,products(id,title,price_cents,image_url,seller_id,stock,is_active,is_draft),product_id,user_id",
        { count: "exact" },
      )
      .eq("user_id", userId)
      .order("created_at")
      .order("id")
      .range(from, to),
  );
  const rows = result.map((row) => ({
    id: row.id,
    quantity: row.quantity,
    products: shown(row.product_id, row.products),
  }));
  return { rows, summary: cartView(rows) };
}

export async function cartUnits(db: Reader, userId: string) {
  const { units } = await basketLines(userId, (from, to) =>
    db
      .from("cart_items")
      .select("id,quantity,user_id,product_id", { count: "exact" })
      .eq("user_id", userId)
      .order("created_at")
      .order("id")
      .range(from, to),
  );
  return units;
}

export const savedSize = 24;
export async function savedPage(db: Reader, userId: string, page: number) {
  if (!key(userId) || !whole(page) || page > 1000000) unavailable();
  const start = page * savedSize;
  const { data, count, error } = await db
    .from("wishlist_items")
    .select(
      "product_id,products(id,title,price_cents,image_url,seller_id,stock,is_active,is_draft),user_id",
      { count: "exact" },
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .order("product_id")
    .range(start, start + savedSize - 1);
  if (
    error ||
    !data ||
    !whole(count) ||
    data.length !== Math.min(savedSize, Math.max(0, count - start))
  )
    unavailable();
  const seen = new Set<string>(),
    unavailableItems: string[] = [];
  const items = data.flatMap((row) => {
    if (!row || row.user_id !== userId || !key(row.product_id) || seen.has(row.product_id))
      unavailable();
    seen.add(row.product_id);
    const item = shown(row.product_id, row.products);
    if (item) return [item];
    unavailableItems.push(row.product_id);
    return [];
  });
  return { items, unavailable: unavailableItems, total: count };
}

export async function savedAmong(db: Reader, userId: string, ids: string[]) {
  const requested = new Set(ids);
  if (
    !key(userId) ||
    !ids.length ||
    ids.length > 40 ||
    requested.size !== ids.length ||
    !ids.every(key)
  )
    unavailable();
  const { data, error, count } = await db
    .from("wishlist_items")
    .select("product_id,user_id", { count: "exact" })
    .eq("user_id", userId)
    .in("product_id", ids);
  if (error || !data || !whole(count) || count !== data.length || count > ids.length) unavailable();
  const saved = new Set<string>();
  for (const row of data) {
    if (
      !row ||
      row.user_id !== userId ||
      !requested.has(row.product_id) ||
      saved.has(row.product_id)
    )
      unavailable();
    saved.add(row.product_id);
  }
  return saved;
}
export async function savedCount(db: Reader, userId: string) {
  if (!key(userId)) unavailable();
  const { error, count } = await db
    .from("wishlist_items")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  if (error || !whole(count)) unavailable();
  return count;
}
