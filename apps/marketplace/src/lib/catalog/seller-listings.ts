import type { Tables } from "@/integrations/supabase/types";
import { z } from "zod";
import { assertSellerAccount, type CatalogueClient, validCopy } from "./seller-fields";
import { filled, evidenceTime, whole } from "./evidence";
import { managedPath } from "./seller-photos";

// The original products table represents one seller's base catalogue.
// A product id alone never identifies an offer, pack or warehouse.
const listFields = "id,seller_id,title,price_cents,stock,is_active,is_draft,image_url,updated_at";
const editFields =
  "id,seller_id,title,price_cents,stock,is_active,is_draft,image_url,updated_at,description,category_id";
export type Item = Pick<
  Tables<"products">,
  | "id"
  | "seller_id"
  | "title"
  | "price_cents"
  | "stock"
  | "is_active"
  | "is_draft"
  | "image_url"
  | "updated_at"
>;
export type Listing = Item & Pick<Tables<"products">, "description" | "category_id">;
type Terms = Pick<
  Listing,
  "title" | "description" | "price_cents" | "stock" | "is_active" | "is_draft" | "category_id"
>;
export function listingForm(p: Listing | null) {
  return {
    title: p?.title ?? "",
    description: p?.description ?? "",
    category: p?.category_id ?? "",
    price: p ? (p.price_cents / 100).toFixed(2).replace(".", ",") : "",
    stock: String(p?.stock ?? 0),
    live: !!p && p.is_active && !p.is_draft,
  };
}
export type ListingForm = ReturnType<typeof listingForm>;
function termsValid(v: Terms) {
  if (!validCopy(v.title, "title")) throw Error("title");
  if (v.description !== null && !validCopy(v.description, "description"))
    throw Error("description");
  if (!whole(v.price_cents, 1) || v.price_cents > 99999999) throw Error("price");
  if (!whole(v.stock) || v.stock > 999999) throw Error("stock");
  if (v.category_id !== null && !z.string().uuid().safeParse(v.category_id).success)
    throw Error("category");
  if (typeof v.is_active !== "boolean" || v.is_draft !== !v.is_active) throw Error("state");
}
export function readListingForm(form: ListingForm): Terms {
  const price = form.price.trim(),
    stock = form.stock.trim();
  if (!/^(?:0|[1-9]\d{0,5})(?:[,.]\d{1,2})?$/.test(price)) throw Error("price");
  if (!/^(?:0|[1-9]\d{0,5})$/.test(stock)) throw Error("stock");
  const [whole, fraction = ""] = price.split(/[,.]/);
  const fields = {
    title: form.title.trim(),
    description: form.description.trim() || null,
    category_id: form.category || null,
    price_cents: Number(whole) * 100 + Number(fraction.padEnd(2, "0")),
    stock: Number(stock),
    is_active: form.live,
    is_draft: !form.live,
  };
  termsValid(fields);
  return fields;
}
function owned(row: Item, seller: string) {
  return (
    filled(seller) &&
    row.seller_id === seller &&
    filled(row.id) &&
    filled(row.title) &&
    Number.isFinite(evidenceTime(row.updated_at)) &&
    whole(row.stock) &&
    whole(row.price_cents) &&
    typeof row.is_active === "boolean" &&
    typeof row.is_draft === "boolean" &&
    (row.image_url === null || typeof row.image_url === "string")
  );
}
export const pageSize = 24;
export type View = "all" | "live" | "drafts" | "paused" | "empty";
export async function listingPage(
  db: CatalogueClient,
  seller: string,
  page: number,
  view: View = "all",
  title = "",
) {
  if (!whole(page) || title.length > 100 || /[\p{Cc}*]/u.test(title)) throw Error("invalid_page");
  await assertSellerAccount(db, seller);
  const start = page * pageSize;
  let q = db.from("products").select(listFields, { count: "exact" }).eq("seller_id", seller);
  if (title.trim()) q = q.ilike("title", "%" + title.trim().replace(/[\\_%]/gu, "\\$&") + "%");
  if (view !== "all") q = q.eq("is_draft", view === "drafts");
  if (view === "empty") q = q.eq("is_active", true).eq("stock", 0);
  if (view === "live" || view === "paused") q = q.eq("is_active", view === "live");
  const { data, error, count } = await q
    .order("created_at", { ascending: false })
    .order("id")
    .range(start, start + pageSize - 1);
  if (
    error ||
    !data ||
    count === null ||
    data.length !== Math.min(pageSize, Math.max(0, count - start)) ||
    new Set(data.map((r) => r.id)).size !== data.length ||
    data.some(
      (r) =>
        !owned(r, seller) || (view === "empty" && (!r.is_active || r.is_draft || r.stock !== 0)),
    )
  )
    throw Error("list_unavailable");
  return { rows: data, total: count, more: start + data.length < count };
}
export async function readListing(db: CatalogueClient, seller: string, id: string) {
  if (!seller || !id) throw Error("unavailable");
  const { data, error } = await db
    .from("products")
    .select(editFields)
    .eq("seller_id", seller)
    .eq("id", id)
    .maybeSingle();
  if (error || !data || !owned(data, seller) || data.id !== id) throw Error("unavailable");
  return data;
}
export async function mayPublish(db: CatalogueClient, seller: string) {
  try {
    const { data, error } = await db.rpc("seller_is_approved_for_publication", {
      p_seller_id: seller,
    });
    return !error && data === true;
  } catch {
    return false;
  }
}
const sameFields = (row: Listing, original: Listing) =>
  (Object.keys(original) as (keyof Listing)[]).every((key) => row[key] === original[key]);
function checkSaved(
  saved: Listing | null,
  seller: string,
  id: string,
  input: Terms,
  image: string | null,
) {
  if (
    !saved ||
    !owned(saved, seller) ||
    saved.id !== id ||
    saved.image_url !== image ||
    saved.title !== input.title ||
    saved.description !== input.description ||
    saved.category_id !== input.category_id ||
    saved.price_cents !== input.price_cents ||
    saved.stock !== input.stock ||
    saved.is_active === saved.is_draft ||
    (!input.is_active && saved.is_active)
  )
    throw Error("unconfirmed");
  return saved;
}
export async function saveListing(
  db: CatalogueClient,
  seller: string,
  id: string,
  original: Listing | null,
  changes: Terms,
  photo?: string | null,
) {
  termsValid(changes);
  const image = photo === undefined ? (original?.image_url ?? null) : photo;
  if (photo != null && !managedPath(photo, seller)) throw Error("invalid_photo");
  if (!filled(id) || (original && (!owned(original, seller) || original.id !== id)))
    throw Error("unavailable");
  await assertSellerAccount(db, seller);
  if (original && !sameFields(await readListing(db, seller, id), original)) throw Error("changed");
  if (changes.is_active && !(await mayPublish(db, seller))) throw Error("approval");
  // Never send client origin, ratings, previous prices or seller changes.
  const patch = {
    title: changes.title,
    description: changes.description,
    category_id: changes.category_id,
    stock: changes.stock,
    price_cents: changes.price_cents,
    image_url: image,
    is_active: changes.is_active,
    is_draft: changes.is_draft,
  };
  await assertSellerAccount(db, seller);
  if (!original) {
    // Reuse a single random id for this form. After a lost acknowledgement,
    // a matching owned record is proof and a duplicate insert is impossible.
    let saved: Listing | null = null;
    try {
      const result = await db
        .from("products")
        .insert({ ...patch, id, seller_id: seller })
        .select(editFields)
        .maybeSingle();
      if (!result.error) saved = result.data;
    } catch {
      /* verify after a transport failure */
    }
    if (!saved) {
      await assertSellerAccount(db, seller);
      saved = await readListing(db, seller, id).catch(() => null);
    }
    await assertSellerAccount(db, seller);
    return checkSaved(saved, seller, id, changes, image);
  }
  // Old installations do not all maintain updated_at automatically. Change
  // the token and also match the stock and price when committing an edit.
  const version = new Date(
    Math.max(Date.now(), evidenceTime(original.updated_at) + 1),
  ).toISOString();
  const { data, error } = await db
    .from("products")
    .update({ ...patch, updated_at: version })
    .eq("seller_id", seller)
    .eq("id", id)
    .eq("updated_at", original.updated_at)
    .eq("price_cents", original.price_cents)
    .eq("stock", original.stock)
    .eq("is_active", original.is_active)
    .eq("is_draft", original.is_draft)
    .select(editFields)
    .maybeSingle();
  if (error || !data || data.updated_at === original.updated_at) throw Error("changed");
  await assertSellerAccount(db, seller);
  return checkSaved(data, seller, id, changes, image);
}
export async function removeListing(db: CatalogueClient, seller: string, item: Item) {
  // Visible items must be taken offline and reviewed as a draft first.
  if (!owned(item, seller) || item.is_active || !item.is_draft) throw Error("not_a_draft");
  await assertSellerAccount(db, seller);
  const old = await readListing(db, seller, item.id);
  if (
    old.title !== item.title ||
    old.updated_at !== item.updated_at ||
    old.stock !== item.stock ||
    old.price_cents !== item.price_cents ||
    old.is_active ||
    !old.is_draft
  )
    throw Error("changed");
  await assertSellerAccount(db, seller);
  const { data, error } = await db
    .from("products")
    .delete()
    .eq("seller_id", seller)
    .eq("id", item.id)
    .eq("updated_at", item.updated_at)
    .eq("is_draft", true)
    .eq("is_active", false)
    .eq("stock", item.stock)
    .eq("price_cents", item.price_cents)
    .select("id,seller_id")
    .maybeSingle();
  if (error || !data || data.id !== item.id || data.seller_id !== seller)
    throw Error("unconfirmed");
  await assertSellerAccount(db, seller);
}
