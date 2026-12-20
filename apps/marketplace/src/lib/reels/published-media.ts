import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { hasContact } from "../../../../../packages/markets/private-contact.mjs";
import { evidenceTime, filled, whole } from "../catalog/evidence";
import { fetchInventorySnapshots } from "../inventory/repository";
import { permittedFiles } from "./availability";
import { rankScore } from "./domain";
import { REELS_PRIVATE_BUCKET } from "./media";
import { aggregateReelMetrics } from "./vip";

const input = z.strictObject({
  clips: z
    .array(z.strictObject({ id: z.guid(), updatedAt: z.iso.datetime({ offset: true }) }))
    .max(30),
  rankForProduct: z.string().min(1).max(200).optional(),
});
type PublicRequest = z.infer<typeof input>;
type Db = SupabaseClient<Database>;
type Output = Record<
  string,
  {
    mediaUrl: string;
    posterUrl: string | null;
    validUntil: number;
    lifetimeMs: number;
    rank: number;
  }
>;
export function mediaRequest(data: PublicRequest): PublicRequest {
  const parsed = input.parse(data);
  if (new Set(parsed.clips.map((c) => c.id.toLowerCase())).size !== parsed.clips.length)
    throw Error("repeated_clip");
  return parsed;
}

// Never publish event, order, attribution or conversion counts. Discard
// incomplete aggregates (including PostgREST row limits) rather than ranking
// on whichever partial sample happened to arrive.
async function rankForDisplay(db: Db, ids: string[]) {
  if (ids.length < 2) return ids;
  try {
    const [events, orders] = await Promise.all([
      db
        .from("reel_events")
        .select("reel_id,event_type", { count: "exact" })
        .in("reel_id", ids)
        .limit(1000),
      db
        .from("reel_order_attributions")
        .select("reel_id", { count: "exact" })
        .in("reel_id", ids)
        .limit(1000),
    ]);
    if (
      !events.data ||
      !orders.data ||
      events.error ||
      orders.error ||
      events.data.length !== events.count ||
      orders.data.length !== orders.count
    )
      return ids;
    const metrics = aggregateReelMetrics(ids, events.data, orders.data);
    return [...ids].sort((a, b) => rankScore(metrics[b]) - rankScore(metrics[a]));
  } catch {
    return ids;
  }
}

/** Server-only operation. The service client does not inherit visitor RLS.
 * Re-establish publication, consent, valid offer approval, owner/shop link,
 * public stock, asset path and card revision before signing reviewed output. */
export async function signPublicClips(
  db: Db,
  request: PublicRequest,
  clock = Date.now,
): Promise<Output> {
  const { clips, rankForProduct } = request;
  if (!clips.length) return {};
  const revisions = new Map(clips.map((c) => [c.id, c.updatedAt]));
  const { data: rows, error } = await db
    .from("product_reels")
    .select(
      "id,updated_at,seller_id,commerce_seller_id,product_id,offer_id,sku_id,variant_name,pack_quantity,status,source,variant,title,caption,price_cents_snapshot,rights_consent,moderation_reasons,media_state,offer_state,offer_state_checked_at,current_price_cents,stock_quantity,media_bucket,media_object_path,poster_object_path",
    )
    .in("id", [...revisions.keys()])
    .eq("status", "published")
    .eq("offer_state", "published")
    .eq("rights_consent", true);
  if (error || !rows) throw Error("reel_verification_unavailable");
  const selected = rows.filter(
    (r) =>
      revisions.get(r.id) === r.updated_at &&
      (!rankForProduct || r.product_id === rankForProduct) &&
      [r.title, r.caption, r.variant_name].every((t) => filled(t) && !hasContact(t)),
  );
  if (!selected.length) return {};
  const sellers = [...new Set(selected.map((r) => r.seller_id))];
  const shops = [...new Set(selected.map((r) => r.commerce_seller_id))];
  const offers = [...new Set(selected.map((r) => r.offer_id))];
  const [stock, identities, approvals] = await Promise.all([
    fetchInventorySnapshots(offers, db),
    db
      .from("seller_commerce_identities")
      .select("seller_id,commerce_seller_id,active")
      .in("seller_id", sellers)
      .in("commerce_seller_id", shops)
      .eq("active", true),
    db
      .from("reel_approved_offers")
      .select(
        "seller_id,commerce_seller_id,offer_id,product_id,sku_id,variant_name,pack_quantity,price_cents,offer_state,stock_quantity,approved_at,approved_until",
      )
      .in("seller_id", sellers)
      .in("commerce_seller_id", shops)
      .in("offer_id", offers),
  ]);
  if (approvals.error || !approvals.data || identities.error || !identities.data)
    throw Error("reel_verification_unavailable");
  const verified = new Map<string, { video: string; poster: string | null; end: number }>();
  const now = clock();
  for (const r of selected) {
    const files = permittedFiles(r, stock, new Date(now));
    if (
      !files ||
      !identities.data.some(
        (x) =>
          x.active === true &&
          x.seller_id === r.seller_id &&
          x.commerce_seller_id === r.commerce_seller_id,
      )
    )
      continue;
    const matches = approvals.data.filter((x) => x.offer_id === r.offer_id);
    if (matches.length !== 1) continue;
    const [offer] = matches;
    if (
      offer.seller_id !== r.seller_id ||
      offer.commerce_seller_id !== r.commerce_seller_id ||
      offer.product_id !== r.product_id ||
      offer.sku_id !== r.sku_id ||
      offer.variant_name !== r.variant_name ||
      offer.pack_quantity !== r.pack_quantity ||
      offer.price_cents !== r.price_cents_snapshot ||
      offer.offer_state !== "published" ||
      !whole(offer.stock_quantity, 1) ||
      !(evidenceTime(offer.approved_at) <= now)
    )
      continue;
    const end = offer.approved_until === null ? Infinity : evidenceTime(offer.approved_until);
    if (end >= now + 1000) verified.set(r.id, { ...files, end });
  }
  const ids = clips.map((c) => c.id).filter((k) => verified.has(k));
  const order = rankForProduct ? await rankForDisplay(db, ids) : ids;
  const output: Output = {};
  // Bound concurrent requests to the storage service even for a long feed.
  for (let start = 0; start < order.length; start += 4) {
    await Promise.all(
      order.slice(start, start + 4).map(async (id, i) => {
        const files = verified.get(id)!;
        const issued = clock();
        const seconds = Math.min(3600, Math.floor((files.end - issued) / 1000));
        if (seconds < 1) return;
        const bucket = db.storage.from(REELS_PRIVATE_BUCKET);
        const [video, poster] = await Promise.all([
          bucket.createSignedUrl(files.video, seconds),
          files.poster ? bucket.createSignedUrl(files.poster, seconds) : null,
        ]);
        const validUntil = issued + 1000 * seconds;
        if (video.error || !video.data?.signedUrl || clock() >= validUntil) return;
        output[id] = {
          mediaUrl: video.data.signedUrl,
          posterUrl: poster?.data?.signedUrl ?? null,
          rank: start + i,
          validUntil,
          lifetimeMs: seconds * 1000,
        };
      }),
    );
  }
  return output;
}
