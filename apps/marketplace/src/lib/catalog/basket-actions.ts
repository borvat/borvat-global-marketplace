import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  cartAction,
  cartView,
  nextQuantity,
  type ProductQuote,
  type CartEntry,
} from "./buyer-cart";
type Db = SupabaseClient<Database>;
async function assertBuyer(db: Db, userId: string) {
  const { data, error } = await db.auth.getUser();
  if (error || !userId || data.user?.id !== userId) throw Error("buyer_changed");
}
const quote = async (db: Db, id: string) => {
  const { data, error } = await db
    .from("products")
    .select("id,seller_id,stock,price_cents,is_active,is_draft")
    .eq("id", id)
    .eq("is_active", true)
    .eq("is_draft", false)
    .maybeSingle();
  if (error) throw Error("unavailable");
  return data;
};
/** The legacy basket is keyed by user and product only. Never pass a
 * product-only write off as a purchase of a named commercial offer. */
export async function addItem(db: Db, userId: string, shown: ProductQuote, qty: number) {
  await assertBuyer(db, userId);
  const [fresh, { data: line, error }] = await Promise.all([
    quote(db, shown.id),
    db
      .from("cart_items")
      .select("id,quantity")
      .eq("user_id", userId)
      .eq("product_id", shown.id)
      .maybeSingle(),
  ]);
  if (error) throw Error("unavailable");
  const quantity = nextQuantity(shown, fresh, line?.quantity ?? 0, qty);
  // The account can switch while the quote and previous quantity are
  // loading. Recheck before writing, in addition to the user filter and RLS.
  await assertBuyer(db, userId);
  const response = line
    ? await db
        .from("cart_items")
        .update({ quantity })
        .eq("user_id", userId)
        .eq("product_id", shown.id)
        .eq("id", line.id)
        .eq("quantity", line.quantity)
        .select("id,quantity")
        .single()
    : await db
        .from("cart_items")
        .insert({ user_id: userId, product_id: shown.id, quantity })
        .select("id,quantity")
        .single();
  if (response.error || response.data?.quantity !== quantity) throw Error("basket_changed");
}
export async function readCart(db: Db, userId: string) {
  if (!userId) throw Error("buyer_changed");
  const { data, error } = await db
    .from("cart_items")
    .select(
      "id,quantity,products(id,title,price_cents,image_url,seller_id,stock,is_active,is_draft)",
    )
    .eq("user_id", userId)
    .order("created_at");
  if (error || !data) throw Error("unavailable");
  return { rows: data, summary: cartView(data) };
}
export async function changeItem(db: Db, userId: string, line: CartEntry, quantity: number) {
  const action = cartAction(line, quantity);
  await assertBuyer(db, userId);
  if (action === "increase" && line.products) {
    nextQuantity(
      line.products,
      await quote(db, line.products.id),
      line.quantity,
      quantity - line.quantity,
    );
    await assertBuyer(db, userId);
  }
  const query =
    action === "remove"
      ? db.from("cart_items").delete()
      : db.from("cart_items").update({ quantity });
  const { data, error } = await query
    .eq("user_id", userId)
    .eq("id", line.id)
    .eq("quantity", line.quantity)
    .select("id")
    .single();
  if (error || data?.id !== line.id) throw Error("basket_changed");
}
export async function setWishlist(db: Db, userId: string, id: string, want: boolean) {
  await assertBuyer(db, userId);
  const request = want
    ? db.from("wishlist_items").insert({ user_id: userId, product_id: id })
    : db.from("wishlist_items").delete().eq("user_id", userId).eq("product_id", id);
  const { data, error } = await request.select("product_id").single();
  if (error || data?.product_id !== id) throw Error("wishlist_changed");
}
