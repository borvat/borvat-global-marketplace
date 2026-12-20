// Account-scoped base order lines. Never infer a warehouse, settlement,
// customer receipt or booked revenue from these legacy status records.
import { z } from "zod";
import type { CatalogueClient } from "./catalog/seller-fields";
import { publicTracking, trackingCode } from "./carrier-tracking";
import { statusUpdate, statusFields } from "./order-privacy";
import { hasContact } from "../../../../packages/markets/private-contact.mjs";

export const states = ["new", "processing", "shipped", "delivered", "cancelled"] as const;
const instant = z.iso.datetime({ offset: true });
// Compare PostgreSQL timestamps including microseconds and UTC offsets.
function version(value: string) {
  const rest =
    value
      .match(/\.(\d+)/)?.[1]
      ?.padEnd(6, "0")
      .slice(3, 6) ?? "0";
  return BigInt(Date.parse(value)) * 1000n + BigInt(rest);
}
const status = z.enum(states);
const line = z.object({
  id: z.uuid(),
  order_id: z.uuid(),
  seller_id: z.string().min(1),
  title: z.string().trim().min(1).max(512),
  quantity: z.int().min(1),
  price_cents: z.int().min(0),
  status,
  updated_at: instant,
  tracking_code: z.string().nullable(),
  tracking_carrier: z.string().nullable(),
});
const select =
  "id,order_id,seller_id,title,quantity,price_cents,status,updated_at,tracking_carrier,tracking_code";
function scoped(value: unknown, owner: string) {
  const row = line.parse(value);
  if (
    row.seller_id !== owner ||
    hasContact(row.title) ||
    /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(row.title) ||
    !Number.isSafeInteger(row.price_cents * row.quantity)
  )
    throw Error("unavailable");
  const parcel = publicTracking(row.tracking_carrier, row.tracking_code);
  return {
    id: row.id,
    order_id: row.order_id,
    title: row.title,
    quantity: row.quantity,
    price_cents: row.price_cents,
    status: row.status,
    updated_at: row.updated_at,
    tracking_code: parcel.code,
    tracking_carrier: parcel.carrier,
    tracking_url: parcel.link,
  };
}
export type SellerLine = ReturnType<typeof scoped>;

export async function sellerRole(db: CatalogueClient, owner: string) {
  if (!owner?.trim()) throw Error("unavailable");
  const { data, error } = await db
    .from("user_roles")
    .select("user_id,role")
    .eq("user_id", owner)
    .in("role", ["seller", "admin"])
    .limit(2);
  if (
    error ||
    !data?.length ||
    !data.every((r) => r.user_id === owner && ["seller", "admin"].includes(r.role))
  )
    throw Error("seller_required");
}
type Count = PromiseLike<{ count: number | null; error: unknown }>;
async function exact(request: Count) {
  try {
    const { error, count } = await request;
    return !error && count !== null && Number.isSafeInteger(count) && count >= 0 ? count : null;
  } catch {
    return null;
  }
}
export async function sellerSummary(db: CatalogueClient, owner: string) {
  await sellerRole(db, owner);
  const options = { count: "exact", head: true } as const;
  const byStatus = (state: "new" | "processing") =>
    exact(db.from("order_items").select("id", options).eq("seller_id", owner).eq("status", state));
  const [incoming, preparing, unavailable, pending] = await Promise.all([
    byStatus("new"),
    byStatus("processing"),
    exact(
      db
        .from("products")
        .select("id", options)
        .eq("seller_id", owner)
        .eq("is_active", true)
        .eq("is_draft", false)
        .eq("stock", 0),
    ),
    exact(
      db
        .from("product_suggestions")
        .select("id", options)
        .eq("seller_id", owner)
        .eq("status", "pending"),
    ),
  ]);
  return { incoming, preparing, unavailable, pending };
}
export const queueFields = {
  page: z.int().min(1).max(1_000_000).optional(),
  status: status.optional(),
  item_id: z.uuid().optional(),
  order_number: z.union([z.string().regex(/^[0-9a-f]{8}$/i), z.uuid()]).optional(),
  tracking_code: z.string().min(4).max(48).optional(),
};
const filters = z
  .strictObject(queueFields)
  .refine(
    (q) =>
      [q.order_number, q.tracking_code, q.item_id].filter((v) => v !== undefined).length <= 1 &&
      (!q.tracking_code || trackingCode(q.tracking_code) === q.tracking_code),
  );
export type OrderLookup = Pick<z.input<typeof filters>, "order_number" | "tracking_code">;
export function orderLookup(key: keyof OrderLookup, raw: string): OrderLookup | null {
  const value = raw.trim();
  if (!value) return {};
  const parsed = filters.safeParse({ [key]: value });
  return parsed.success ? parsed.data : null;
}
export async function sellerQueue(
  db: CatalogueClient,
  owner: string,
  filter: z.input<typeof filters>,
) {
  const { page = 1, status, item_id, order_number, tracking_code } = filters.parse(filter);
  const number = order_number?.toLowerCase();
  await sellerRole(db, owner);
  const size = 20,
    start = (page - 1) * size;
  let q = db.from("order_items").select(select, { count: "exact" }).eq("seller_id", owner);
  if (status) q = q.eq("status", status);
  if (item_id) q = q.eq("id", item_id);
  if (number?.length === 8)
    q = q
      .gte("order_id", number + "-0000-0000-0000-000000000000")
      .lte("order_id", number + "-ffff-ffff-ffff-ffffffffffff");
  else if (number) q = q.eq("order_id", number);
  if (tracking_code) q = q.eq("tracking_code", tracking_code);
  const { data, count, error } = await q
    .order("updated_at", { ascending: false })
    .order("id")
    .range(start, start + size - 1);
  if (
    error ||
    !data ||
    count === null ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    (item_id && count > 1) ||
    data.length !== Math.min(size, Math.max(0, count - start))
  )
    throw Error("incomplete");
  const lines = data.map((r) => scoped(r, owner));
  if (
    new Set(lines.map((r) => r.id)).size !== lines.length ||
    lines.some(
      (r) =>
        (status && r.status !== status) ||
        (item_id && r.id !== item_id) ||
        (number && !r.order_id.toLowerCase().startsWith(number)) ||
        (tracking_code && r.tracking_code !== tracking_code),
    )
  )
    throw Error("incomplete");
  return { page, total: count, more: start + lines.length < count, lines };
}
const change = z.strictObject({
  itemId: z.uuid(),
  expectedUpdatedAt: instant,
  status: z.enum(["processing", "shipped"]),
  tracking: z.strictObject({ carrier: z.string().max(50), code: z.string().max(64) }).optional(),
});
export type Transition = z.input<typeof change>;
export function readTransition(input: unknown) {
  const { expectedUpdatedAt, ...request } = change.parse(input);
  const update = statusUpdate(request);
  return { ...update, expectedUpdatedAt };
}

export async function sellerTransition(db: CatalogueClient, owner: string, input: Transition) {
  const move = readTransition(input);
  await sellerRole(db, owner);
  const before = move.status === "processing" ? "new" : "processing";
  const fields = statusFields(move);
  // A late action from an old tab never overwrites a newer state or parcel.
  const result = await db
    .from("order_items")
    .update(fields)
    .eq("id", move.itemId)
    .eq("seller_id", owner)
    .eq("status", before)
    .eq("updated_at", move.expectedUpdatedAt)
    .select(select)
    .maybeSingle();
  const changed = !result.error && !!result.data;
  // After a lost reply only confirm an exact matching, later state.
  const receipt = changed
    ? result
    : await db
        .from("order_items")
        .select(select)
        .eq("id", move.itemId)
        .eq("seller_id", owner)
        .maybeSingle();
  if (receipt.error || !receipt.data) throw Error("unconfirmed");
  const row = scoped(receipt.data, owner);
  if (
    row.id !== move.itemId ||
    row.status !== move.status ||
    version(row.updated_at) <= version(move.expectedUpdatedAt) ||
    (move.tracking &&
      (row.tracking_code !== move.tracking.code || row.tracking_carrier !== move.tracking.carrier))
  )
    throw Error("changed");
  return { id: row.id, status: row.status, changed, updated_at: row.updated_at };
}
