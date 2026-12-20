/** The authenticated, default-profile application. No service credentials.
 * The caller supplies the existing user-scoped client and verified identity.
 * An explicit column list also limits outputs if the source schema grows.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "../integrations/supabase/types";
import { carrierName, publicTracking, trackingCode } from "./carrier-tracking";

type Reader = Pick<SupabaseClient<Database>, "from">;
const rejected =
  "Controleer de vervoerder en de verzendcode. Voeg geen link of contactgegevens toe.";
// Receipt is determined independently, and cancellation needs a separate resolution.
const statuses = ["processing", "shipped"] as const;
const updateShape = z.strictObject({
  itemId: z.uuid(),
  status: z.enum(statuses),
  tracking: z
    .strictObject({
      carrier: z.string().max(50),
      code: z.string().max(64),
    })
    .optional(),
});
export type StatusInput = z.input<typeof updateShape>;

export function statusUpdate(input: StatusInput) {
  const valid = updateShape.safeParse(input);
  if (!valid.success) throw new Error(rejected);
  const { itemId, status, tracking } = valid.data;
  if (!tracking) {
    if (status === "shipped") throw new Error(rejected);
    return { itemId, status };
  }
  const carrier = carrierName(tracking.carrier);
  const code = trackingCode(tracking.code);
  if (status !== "shipped" || !carrier || !code || !/[0-9]/.test(code)) throw new Error(rejected);
  return { itemId, status, tracking: { carrier, code } };
}

export function statusFields(data: ReturnType<typeof statusUpdate>) {
  return {
    status: data.status,
    ...(data.tracking && {
      tracking_carrier: data.tracking.carrier,
      tracking_code: data.tracking.code,
      // Never retain an old free-form destination with a corrected parcel.
      tracking_url: null,
    }),
  };
}

type Row = Database["public"]["Tables"]["order_items"]["Row"];
type Line = Pick<
  Row,
  "id" | "title" | "quantity" | "price_cents" | "status" | "tracking_carrier" | "tracking_code"
>;
const fields = "id,title,quantity,price_cents,status,tracking_carrier,tracking_code" as const;
const sellerFields = `order_id,updated_at,${fields}` as const;
const buyerFields = `id,created_at,total_cents,order_items(${fields})` as const;
function projected(row: Line) {
  const parcel = publicTracking(row.tracking_carrier, row.tracking_code);
  return {
    id: row.id,
    title: row.title,
    quantity: row.quantity,
    price_cents: row.price_cents,
    status: row.status,
    tracking_code: parcel.code,
    tracking_carrier: parcel.carrier,
    tracking_url: parcel.link,
  };
}

const sellerItem = (row: Line & Pick<Row, "order_id" | "updated_at">) => ({
  ...projected(row),
  order_id: row.order_id,
  updated_at: row.updated_at,
});

function requireUser(id: string) {
  if (typeof id !== "string" || !id.trim()) throw new Error("Niet ingelogd");
}

export async function readOwnOrders(client: Reader, userId: string) {
  requireUser(userId);
  const { data, error } = await client
    .from("orders")
    .select(buyerFields)
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error || !data) return null;
  return data.map((row) => ({
    id: row.id,
    created_at: row.created_at,
    total_cents: row.total_cents,
    order_items: row.order_items.map(projected),
  }));
}

export async function readShopItems(client: Reader, userId: string, status?: string) {
  requireUser(userId);
  let query = client
    .from("order_items")
    .select(sellerFields)
    .eq("seller_id", userId)
    .order("updated_at", { ascending: false });
  if (status) query = query.eq("status", status);
  const { data, error } = await query;
  return error || !data ? null : data.map(sellerItem);
}

export async function changeShopItem(client: Reader, userId: string, input: StatusInput) {
  requireUser(userId);
  const data = statusUpdate(input);
  const { data: row, error } = await client
    .from("order_items")
    .update(statusFields(data))
    .eq("id", data.itemId)
    .eq("seller_id", userId)
    .eq("status", data.status === "shipped" ? "processing" : "new")
    .select(sellerFields)
    .single();
  return error || !row ? null : sellerItem(row);
}
