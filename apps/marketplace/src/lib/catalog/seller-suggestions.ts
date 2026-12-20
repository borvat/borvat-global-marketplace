import { z } from "zod";
import { priceScenario } from "../../../../../packages/markets/price-scenario.mjs";
import { assertSellerAccount, type CatalogueClient, validCopy } from "./seller-fields";
import { evidenceTime } from "./evidence";

const id = z.string().trim().min(1);
const record = z.object({
  seller_id: id,
  id,
  product_id: id.nullable(),
  status: z.literal("pending"),
  suggestion_type: z.enum(["title", "description", "price"]),
  created_at: z.string(),
  reasoning: z.string().nullish(),
  current_value: z.unknown(),
  suggested_value: z.unknown(),
  product_updated_at_at_suggestion: z.string().nullable(),
  products: z
    .object({
      id,
      seller_id: id,
      updated_at: z.string(),
      title: z.string(),
      description: z.string().nullable(),
      price_cents: z.number().int(),
    })
    .nullable(),
});
const cents = z.number().int().min(0).max(99999999);
const pricing = z
  .object({
    price_cents: cents,
    model: z.literal("pack-eur-v1"),
    scenario: z
      .object({
        purchaseCents: cents,
        shippingCents: cents,
        storageCents: cents,
        returnsCents: cents,
        otherCents: cents,
        feeBase: z.enum(["gross", "net"]),
        feeBps: cents.max(5000),
        targetBps: cents.max(9000),
        vatBps: cents.max(3000),
      })
      .strict(),
  })
  .strict();
const suggestion = z.object({ price_cents: cents, price_floor_cents: cents }).strict();
const text = z.object({ value: z.string().nullable() }).strict();

export function reviewDraft(seller: string, value: unknown) {
  const parsed = record.safeParse(value);
  if (!parsed.success) return null;
  const row = parsed.data;
  const p = row.products;
  if (row.seller_id !== seller || (p && (p.seller_id !== seller || p.id !== row.product_id)))
    return null;
  if (!Number.isFinite(evidenceTime(row.created_at))) return null;
  const card = {
    id: row.id,
    seller,
    created: row.created_at,
    productId: row.product_id,
    title: p?.title || null,
    version: row.product_updated_at_at_suggestion,
    note: validCopy(row.reasoning, "note") ? row.reasoning : null,
  };
  const stale = { ...card, kind: "outdated" as const };
  // Keep the full database precision (including microseconds). An exact
  // version is required even if the two displayed values happen to agree.
  if (
    !p ||
    !p.title.trim() ||
    !Number.isFinite(evidenceTime(card.version)) ||
    p.updated_at !== card.version
  )
    return stale;
  const kind = row.suggestion_type;
  if (kind === "price") {
    const prev = pricing.safeParse(row.current_value);
    const proposed = suggestion.safeParse(row.suggested_value);
    if (
      !prev.success ||
      !proposed.success ||
      !p.price_cents ||
      prev.data.price_cents !== p.price_cents
    )
      return stale;
    const { scenario } = prev.data;
    const { current, minimum } = priceScenario(scenario, p.price_cents);
    if (
      !minimum ||
      current.meets ||
      minimum.priceCents !== proposed.data.price_cents ||
      minimum.priceCents !== proposed.data.price_floor_cents
    )
      return stale;
    return { ...card, kind, scenario, before: current, after: minimum } as const;
  }
  const prev = text.safeParse(row.current_value);
  const proposed = text.safeParse(row.suggested_value);
  if (
    !prev.success ||
    !proposed.success ||
    prev.data.value !== p[kind] ||
    !validCopy(proposed.data.value, kind) ||
    prev.data.value === proposed.data.value
  )
    return stale;
  return { ...card, kind, before: prev.data.value, after: proposed.data.value } as const;
}
export type SellerDraft = NonNullable<ReturnType<typeof reviewDraft>>;
export const suggestionPage = 12;
function pending(db: CatalogueClient, seller: string) {
  return db
    .from("product_suggestions")
    .select(
      "id,seller_id,status,product_id,created_at,suggestion_type,current_value,suggested_value,reasoning,product_updated_at_at_suggestion,products(id,seller_id,title,description,price_cents,updated_at)",
      { count: "exact" },
    )
    .eq("seller_id", seller)
    .eq("status", "pending");
}
export async function sellerDrafts(db: CatalogueClient, seller: string, page: number) {
  await assertSellerAccount(db, seller);
  const start = page * suggestionPage;
  const { data, error, count } = await pending(db, seller)
    .order("created_at", { ascending: false })
    .order("id")
    .range(start, start + suggestionPage - 1);
  if (error || !data || count === null) throw new Error("suggestions_unavailable");
  const rows = data.map((r) => reviewDraft(seller, r));
  if (rows.some((r) => !r)) throw new Error("unverified_suggestion");
  return { rows: rows.filter((r): r is SellerDraft => !!r), more: start + suggestionPage < count };
}
export async function decideDraft(
  db: CatalogueClient,
  seller: string,
  shown: SellerDraft,
  accept: boolean,
  feedback: string,
) {
  if (
    shown.seller !== seller ||
    (accept && shown.kind === "outdated") ||
    (feedback && !validCopy(feedback, "note"))
  )
    throw new Error("invalid_decision");
  await assertSellerAccount(db, seller);
  const row = await pending(db, seller).eq("id", shown.id).maybeSingle();
  const fresh = row.error ? null : reviewDraft(seller, row.data);
  if (!fresh || JSON.stringify(shown) !== JSON.stringify(fresh))
    throw new Error("proposal_changed");
  await assertSellerAccount(db, seller);
  // Only this existing RPC may apply a decision. It locks the pending
  // suggestion and product and verifies ownership and version again.
  const { data, error } = await db.rpc("decide_product_suggestion", {
    _suggestion_id: shown.id,
    _accept: accept,
    ...(feedback ? { _feedback: feedback } : {}),
  });
  const result = z
    .object({
      ok: z.literal(true),
      accepted: z.boolean(),
      applied: z.record(z.string(), z.unknown()),
    })
    .safeParse(data);
  if (error || !result.success || result.data.accepted !== accept)
    throw new Error("unconfirmed_decision");
  if (accept && shown.kind !== "outdated") {
    const applied = result.data.applied;
    if (
      shown.kind === "price"
        ? applied.price_cents !== shown.after.priceCents
        : applied[shown.kind] !== shown.after
    )
      throw new Error("unconfirmed_change");
  }
  await assertSellerAccount(db, seller);
}
