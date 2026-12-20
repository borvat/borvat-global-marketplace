import type { ToolContext } from "@lovable.dev/mcp-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { guid } from "zod";
import { hasContact } from "../../../../../packages/markets/private-contact.mjs";
import { published } from "../catalog/buyer-cart";
import { filled, whole } from "../catalog/evidence";
import { publicSellerName } from "../catalog/public-product-claims";
import { err, ok, supabaseForUser } from "./supabase";
import { logAudit, requireRole } from "./context";

type Reader = Pick<SupabaseClient<Database>, "from">;
type Name =
  | "get_product"
  | "compare_products"
  | "get_shop_information"
  | "search_products"
  | "get_recommendations";
type Result = { count: number; text: string; content: Record<string, unknown> };
const identity = guid();
function validId(x: unknown): x is string {
  return identity.safeParse(x).success;
}
function text(value: unknown) {
  if (!filled(value)) return null;
  const normalized = value.trim().replace(/[\n\r\t ]+/g, " ");
  return hasContact(normalized) || /[<>\p{Cf}]/u.test(normalized) ? null : normalized;
}
const productColumns = "id,title,price_cents,stock,seller_id,description,is_active,is_draft";
function active(db: Reader) {
  return db.from("products").select(productColumns).eq("is_active", true).eq("is_draft", false);
}
type Listing = Pick<
  Database["public"]["Tables"]["products"]["Row"],
  "id" | "title" | "price_cents" | "stock" | "seller_id" | "description" | "is_active" | "is_draft"
>;
function card(row: Listing) {
  const title = text(row.title);
  if (!published(row) || !validId(row.id) || !validId(row.seller_id) || !title) return null;
  return {
    id: row.id,
    title,
    description: text(row.description),
    seller_id: row.seller_id,
    stock: row.stock,
    price_cents: row.price_cents,
    currency: "EUR",
    product_path: `/product/${row.id}`,
    // A legacy product is not an exact pack/market/offer quote.
    delivered_price_cents: null,
    can_checkout: false,
  };
}
async function project(db: Reader, rows: Listing[]) {
  const seen = new Set<string>();
  const valid = rows.flatMap((row) => {
    if (seen.has(row.id)) throw Error("ambiguous_selection");
    seen.add(row.id);
    const value = card(row);
    return value ? [value] : [];
  });
  const sellers = [...new Set(valid.map((p) => p.seller_id))];
  if (!sellers.length) return [];
  const { data, error } = await db.from("profiles").select("id,seller_shop_name").in("id", sellers);
  const profiles = error ? [] : (data ?? []);
  return valid.map((p) => {
    const matching = profiles.filter((x) => x.id === p.seller_id);
    const seller_name =
      matching.length === 1 ? publicSellerName(text(matching[0].seller_shop_name)) : null;
    return { ...p, seller_name };
  });
}
export async function selection(db: Reader, ids: string[]) {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 5 || !ids.every(validId)) return [];
  const keys = ids.map((k) => k.toLowerCase());
  if (new Set(keys).size !== keys.length) return [];
  const query = active(db);
  const { data, error } = await (
    keys.length === 1 ? query.eq("id", keys[0]) : query.in("id", keys)
  ).limit(keys.length);
  if (error || !data) throw Error("unavailable");
  if (data.length !== keys.length || data.some((p) => !keys.includes(p.id))) return [];
  const products = await project(db, data);
  return products.length === keys.length
    ? products.sort((a, b) => keys.indexOf(a.id) - keys.indexOf(b.id))
    : [];
}

export async function search(db: Reader, query: string, limit = 20) {
  if (!filled(query) || query.length > 100 || !whole(limit, 1) || limit > 50)
    throw Error("search_invalid");
  // PostgREST treats * as an alias for %. Do not turn user input into a wildcard.
  const literal = query.trim().replace(/[\\_%]/gu, "\\$&");
  if (query.includes("*") || /\p{Cc}/u.test(query)) throw Error("search_invalid");
  const { data, error } = await active(db)
    .ilike("title", `%${literal}%`)
    .order("created_at", { ascending: false })
    .order("id")
    .limit(limit);
  if (error || !data) throw Error("unavailable");
  return project(db, data.slice(0, limit));
}

export async function publicShop(db: Reader, raw: string) {
  if (!validId(raw)) return null;
  const id = raw.toLowerCase();
  const totals = await db
    .from("products")
    .select("id", { count: "exact", head: true })
    .eq("seller_id", id)
    .eq("is_active", true)
    .eq("is_draft", false);
  if (totals.error || totals.count === null) throw Error("unavailable");
  if (!whole(totals.count, 1)) return null;
  const { data, error } = await db
    .from("profiles")
    .select("id,seller_shop_name")
    .eq("id", id)
    .maybeSingle();
  if (error) throw Error("unavailable");
  if (data?.id !== id) return null;
  return {
    id,
    name: publicSellerName(text(data.seller_shop_name)),
    active_products: totals.count,
    avg_rating: null,
  };
}

export async function recommend(db: Reader, owner: string, limit = 10) {
  if (!validId(owner) || !whole(limit, 1) || limit > 20) throw Error("buyer_required");
  const history = await db
    .from("orders")
    .select("order_items(product_id,status)")
    .eq("user_id", owner)
    .order("created_at", { ascending: false })
    .order("id")
    .limit(5);
  if (history.error || !history.data) throw Error("unavailable");
  const seen = new Set(
    history.data.flatMap((order) =>
      order.order_items
        .filter((i) => ["shipped", "delivered"].includes(i.status) && validId(i.product_id))
        .map((i) => i.product_id),
    ),
  );
  const categories = new Set<string>();
  if (seen.size) {
    const { data, error } = await db
      .from("products")
      .select("id,category_id")
      .in("id", [...seen].slice(0, 30))
      .eq("is_active", true)
      .eq("is_draft", false);
    if (error || !data) throw Error("unavailable");
    for (const p of data)
      if (seen.has(p.id) && validId(p.category_id)) categories.add(p.category_id);
  }
  let query = active(db).gt("stock", 0);
  if (categories.size) query = query.in("category_id", [...categories]);
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id")
    .limit(limit + Math.min(seen.size, 30));
  if (error || !data) throw Error("unavailable");
  const choices = data.filter((p) => !seen.has(p.id) && whole(p.stock, 1)).slice(0, limit);
  return {
    recommendations: await project(db, choices),
    based_on: categories.size ? "recent_categories" : "catalogue",
  };
}

export const priceWarning =
  "Artikelprijs in eurocent. Controleer verkoper, uitvoering, verpakking, voorraad en bezorgkosten op de productpagina.";
export async function catalogueRead(
  ctx: ToolContext,
  tool: Name,
  task: (db: Reader, actor: string) => Promise<Result | null>,
) {
  if (!ctx.isAuthenticated()) return err("Niet ingelogd");
  try {
    const actor = ctx.getUserId();
    if (!validId(actor) || !filled(ctx.getToken())) return err("Niet ingelogd");
    const role =
      tool === "get_recommendations"
        ? await requireRole(ctx, "buyer", "seller", "admin")
        : undefined;
    if (role === null) return err("Geen toegang tot deze aanbevelingen.");
    const result = await task(supabaseForUser(ctx), actor);
    if (!result)
      return err(
        "Deze selectie is niet beschikbaar. Controleer de producten en probeer het opnieuw.",
      );
    // Do not copy search text, identifiers, preferences or past orders to the audit.
    await logAudit(ctx, tool, "success", { role, output: { count: result.count } });
    return ok(result.text, result.content);
  } catch {
    await logAudit(ctx, tool, "error", { error: "CATALOGUE_UNAVAILABLE" });
    return err("Deze gegevens konden niet worden gecontroleerd. Probeer het later opnieuw.");
  }
}
