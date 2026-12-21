import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { publicTracking } from "./carrier-tracking";
import { hasContact } from "../../../../packages/markets/private-contact.mjs";
import type { Database } from "@/integrations/supabase/types";

export type RecentBuyerOrder = Pick<
  Database["public"]["Tables"]["orders"]["Row"],
  "id" | "created_at" | "status" | "total_cents"
>;

// Accept only a browser RLS client; callers must supply the verified auth user's ID.
type OrderReader = {
  from: (table: "orders") => {
    select: (columns: "id,created_at,status,total_cents") => {
      eq: (
        column: "user_id",
        value: string,
      ) => {
        order: (
          column: "created_at",
          options: { ascending: false },
        ) => {
          limit: (
            count: number,
          ) => PromiseLike<{ data: RecentBuyerOrder[] | null; error: { message: string } | null }>;
        };
      };
    };
  };
};

// A narrow query function avoids recursively comparing every generated Supabase relationship
// when adapting the real typed client. The original structural reader remains supported.
type ReadOrders = (
  userId: string,
  limit: number,
) => PromiseLike<{
  data: RecentBuyerOrder[] | null;
  error: { message: string } | null;
}>;

export function readRecentBuyerOrders(client: OrderReader | ReadOrders, userId: string) {
  if (!userId.trim()) throw new Error("Een aangemeld account is vereist.");
  if (typeof client === "function") return client(userId, 3);
  return client
    .from("orders")
    .select("id,created_at,status,total_cents")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(3);
}

export function buyerOrderStatus(status: string): {
  label: string;
  tone: "neutral" | "success" | "danger";
} {
  switch (status) {
    case "pending":
      return { label: "In afwachting", tone: "neutral" };
    case "new":
      return { label: "Ontvangen", tone: "neutral" };
    case "paid":
      return { label: "Betaald", tone: "neutral" };
    case "processing":
      return { label: "In verwerking", tone: "neutral" };
    case "shipped":
      return { label: "Verzonden", tone: "neutral" };
    case "delivered":
      return { label: "Geleverd", tone: "success" };
    case "cancelled":
      return { label: "Geannuleerd", tone: "danger" };
    default:
      return { label: "Status onbekend", tone: "neutral" };
  }
}

export const buyerPageSize = 20;
export const historyFields = {
  page: z.int().min(1).max(1000000).optional(),
  order_id: z.guid().optional(),
};
const filters = z.strictObject(historyFields);
const event = z.iso.datetime({ offset: true }).nullable();
const itemStatus = z
  .enum(["new", "processing", "shipped", "delivered", "cancelled", "unknown"])
  .catch("unknown");
const purchased = z.object({
  id: z.guid(),
  order_id: z.guid(),
  title: z.string().trim().min(1).max(512),
  price_cents: z.int().nonnegative(),
  quantity: z.int().positive(),
  status: itemStatus,
  tracking_code: z.string().nullable(),
  tracking_carrier: z.string().nullable(),
  processing_at: event,
  shipped_at: event,
  delivered_at: event,
  cancelled_at: event,
});
const history = z.object({
  id: z.guid(),
  user_id: z.string().min(1),
  total_cents: z.int().nonnegative(),
  created_at: z.iso.datetime({ offset: true }),
  status: z
    .enum(["pending", "paid", "new", "processing", "shipped", "delivered", "cancelled", "unknown"])
    .catch("unknown"),
  order_items: z.array(purchased),
});
export async function readBuyerPage(
  db: Pick<SupabaseClient<Database>, "from">,
  owner: string,
  options: z.input<typeof filters>,
) {
  const { page = 1, order_id } = filters.parse(options);
  if (!owner.trim() || (order_id && page !== 1)) throw Error("invalid");
  const start = (page - 1) * buyerPageSize;
  let request = db
    .from("orders")
    .select(
      "id,user_id,total_cents,status,created_at,order_items(id,order_id,title,quantity,price_cents,status,tracking_carrier,tracking_code,processing_at,shipped_at,delivered_at,cancelled_at)",
      { count: "exact" },
    )
    .eq("user_id", owner);
  if (order_id) request = request.eq("id", order_id);
  const { data, count, error } = await request
    .order("created_at", { ascending: false })
    .order("id")
    .range(start, start + buyerPageSize - 1);
  if (
    error ||
    !data ||
    count === null ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    (order_id && count > 1) ||
    data.length !== Math.min(buyerPageSize, Math.max(0, count - start))
  )
    throw Error("unavailable");
  const seen = new Set<string>(),
    lines = new Set<string>();
  const orders = z
    .array(history)
    .parse(data)
    .map((row) => {
      if (row.user_id !== owner || (order_id && row.id !== order_id) || seen.has(row.id))
        throw Error("unavailable");
      seen.add(row.id);
      const order_items = row.order_items.map(({ order_id: parent, ...item }) => {
        if (
          parent !== row.id ||
          lines.has(item.id) ||
          !Number.isSafeInteger(item.price_cents * item.quantity)
        )
          throw Error("unavailable");
        lines.add(item.id);
        const parcel = publicTracking(item.tracking_carrier, item.tracking_code);
        return {
          ...item,
          title: hasContact(item.title) ? null : item.title,
          tracking_carrier: parcel.carrier,
          tracking_code: parcel.code,
          tracking_url: parcel.link,
        };
      });
      return {
        id: row.id,
        status: row.status,
        created_at: row.created_at,
        total_cents: row.total_cents,
        order_items,
      };
    });
  return { orders, total: count, page, has_more: start + orders.length < count };
}
export type BuyerHistoryRow = Awaited<ReturnType<typeof readBuyerPage>>["orders"][number];

type BrowserReader = Pick<SupabaseClient<Database>, "from">;
const recent = history.omit({ order_items: true });
export async function accountOrders(db: BrowserReader, owner: string): Promise<RecentBuyerOrder[]> {
  const { data, error } = await readRecentBuyerOrders(async (userId, limit) => {
    const response = await db
      .from("orders")
      .select("id,created_at,status,total_cents,user_id", { count: "exact" })
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .order("id")
      .limit(limit);
    if (
      response.error ||
      !response.data ||
      response.count === null ||
      !Number.isSafeInteger(response.count) ||
      response.count < 0 ||
      response.data.length !== Math.min(limit, response.count)
    )
      throw Error("unavailable");
    const seen = new Set<string>();
    const orders = response.data.map((row) => {
      const parsed = recent.safeParse(row);
      if (!parsed.success || parsed.data.user_id !== owner || seen.has(parsed.data.id))
        throw Error("unavailable");
      const { id, total_cents, status, created_at } = parsed.data;
      seen.add(id);
      return { id, total_cents, status, created_at };
    });
    return { data: orders, error: null };
  }, owner);
  if (error || !data) throw Error("unavailable");
  return data;
}

export async function accountName(db: BrowserReader, owner: string): Promise<string | null> {
  if (!owner.trim()) throw Error("invalid");
  const { data, error } = await db
    .from("profiles")
    .select("full_name,id")
    .eq("id", owner)
    .maybeSingle();
  if (error || (data && data.id !== owner)) throw Error("unavailable");
  const name = data?.full_name;
  if (name === null || name === undefined) return null;
  if (typeof name !== "string" || name.length > 256 || /[\p{Cf}\p{Cc}]/u.test(name))
    throw Error("unavailable");
  return name.trim() || null;
}
