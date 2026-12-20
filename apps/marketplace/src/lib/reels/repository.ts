import { clipDeadline, playbackTime, playable } from "./playback-window";
import { supabase } from "@/integrations/supabase/client";
import { assertVisitorEventType, type ApprovedOfferSnapshot, type ProductReel } from "./domain";
import {
  completeReelUploadIntent,
  getPublishedReelMediaUrls,
  queueVipReelGeneration,
  requestReelUploadIntent,
} from "./media.functions";
import {
  REELS_PRIVATE_BUCKET,
  REEL_UPLOAD_LIMITS,
  assertUploadIntentAllowed,
  type UploadIntentRequest,
} from "./media";
import { eligibleReel, selection, selectionFromRecord } from "./availability";
import { clipPage } from "./approved";
import { filled } from "../catalog/evidence";
import { vipIdempotencyKey } from "./vip";
import type { VipChoice } from "./generation";
import { fetchInventorySnapshots } from "@/lib/inventory/repository";

// Types are derived from the 12 Reels migrations (not drifted staging).
const db = supabase;

function mapReel(row: Record<string, unknown>): ProductReel {
  const identity = selectionFromRecord(row);
  if (!identity || !filled(row.id) || !filled(row.title) || !filled(row.caption))
    throw Error("reel_invalid");
  return {
    id: row.id,
    ...identity,
    source: row.source as ProductReel["source"],
    variant: (row.variant as ProductReel["variant"]) ?? null,
    status: row.status as ProductReel["status"],
    title: row.title,
    caption: row.caption,
    mediaUrl: null,
    posterUrl: null,
    durationSeconds: (row.duration_seconds as number | null) ?? null,
    width: (row.width as number | null) ?? null,
    height: (row.height as number | null) ?? null,
    rightsConsent: row.rights_consent === true,
    moderationReasons: Array.isArray(row.moderation_reasons)
      ? row.moderation_reasons
      : ["not_checked"],
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

/** Hide reels whose server inventory snapshot pauses promotion. */
async function withPromotingInventory(reels: ProductReel[]): Promise<ProductReel[]> {
  if (reels.length === 0) return reels;
  const resolution = await fetchInventorySnapshots(reels.map((reel) => reel.offerId));
  return reels.filter((reel) => eligibleReel(reel, resolution));
}
function publicReels(rows: Record<string, unknown>[]) {
  return rows.flatMap((row) => {
    try {
      return [mapReel(row)];
    } catch {
      return [];
    }
  });
}

async function withSignedMedia(
  reels: ProductReel[],
  rankForProduct?: string,
): Promise<ProductReel[]> {
  if (!reels.length) return [];
  const start = playbackTime();
  const urls = await getPublishedReelMediaUrls({
    data: { clips: reels.map(({ id, updatedAt }) => ({ id, updatedAt })), rankForProduct },
  });
  const now = playbackTime();
  return reels
    .flatMap((reel) => {
      const ref = urls[reel.id];
      if (!ref?.mediaUrl) return [];
      const limit = clipDeadline(ref, start);
      if (!limit || !playable(limit, now)) return [];
      return [{ ...reel, mediaUrl: ref.mediaUrl, posterUrl: ref.posterUrl, ...limit }];
    })
    .sort((a, b) => urls[a.id].rank - urls[b.id].rank);
}

export async function listOwnClipPage(sellerId: string, page: number) {
  const { data, error } = await db.auth.getUser();
  if (error || !data.user || data.user.id !== sellerId) throw Error("seller_required");
  return clipPage(db, sellerId, page);
}

export async function listPublishedReels(limit = 30): Promise<ProductReel[]> {
  const { data, error } = await db
    .from("product_reels")
    .select(PUBLIC_REEL_COLUMNS)
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(Number.isSafeInteger(limit) ? Math.max(1, Math.min(limit, 30)) : 30);
  if (error) throw error;
  return withSignedMedia(await withPromotingInventory(publicReels(data ?? [])));
}

const PUBLIC_REEL_COLUMNS =
  "id,seller_id,commerce_seller_id,product_id,offer_id,sku_id,variant_name,pack_quantity,source,variant,status,title,caption,duration_seconds,width,height,price_cents_snapshot,rights_consent,moderation_reasons,created_at,updated_at";

export async function listPublishedReelsForSeller(sellerId: string): Promise<ProductReel[]> {
  const { data, error } = await db
    .from("product_reels")
    .select(PUBLIC_REEL_COLUMNS)
    .eq("seller_id", sellerId)
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(12);
  if (error) throw error;
  return withSignedMedia(
    await withPromotingInventory(publicReels(data ?? []).filter((r) => r.sellerId === sellerId)),
  );
}

export async function listPublishedReelsForProduct(
  productId: string,
  linked?: { offer: string; reel?: string },
): Promise<ProductReel[]> {
  let query = db
    .from("product_reels")
    .select(PUBLIC_REEL_COLUMNS)
    .eq("product_id", productId)
    .eq("status", "published");
  if (linked) query = query.eq("offer_id", linked.offer);
  if (linked?.reel) query = query.eq("id", linked.reel);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(12);
  if (error) throw error;
  return withSignedMedia(
    await withPromotingInventory(publicReels(data ?? []).filter((r) => r.productId === productId)),
    linked ? undefined : productId,
  );
}

async function sha256Hex(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function probeVideo(file: File): Promise<{
  durationSeconds: number;
  width: number;
  height: number;
}> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const video = document.createElement("video");
      video.preload = "metadata";
      const failed = () => reject(Error("reel_upload_metadata_invalid"));
      const timer = window.setTimeout(failed, 15000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timer);
        resolve({
          durationSeconds: video.duration,
          width: video.videoWidth,
          height: video.videoHeight,
        });
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        failed();
      };
      video.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Secure seller upload: server issues an intent + signed private-bucket URL,
 * the file uploads directly to quarantine, then completion creates a
 * quarantined reel and media jobs. Arbitrary video URLs are not accepted.
 */
export async function uploadSellerReel(input: {
  actorSellerId: string;
  product: ApprovedOfferSnapshot;
  title: string;
  caption: string;
  file: File;
  rightsConsent: boolean;
  idempotencyKey?: string;
}): Promise<{ id: string; status: string }> {
  if (
    input.file.size < 1 ||
    input.file.size > REEL_UPLOAD_LIMITS.maxBytes ||
    !REEL_UPLOAD_LIMITS.contentTypes.some((m) => m === input.file.type)
  )
    throw Error("reel_upload_invalid_file");
  const [checksumSha256, probe] = await Promise.all([
    sha256Hex(input.file),
    probeVideo(input.file),
  ]);
  const request: UploadIntentRequest = {
    actorSellerId: input.actorSellerId,
    commerceSellerId: input.product.commerceSellerId,
    productId: input.product.id,
    offerId: input.product.offerId,
    skuId: input.product.skuId,
    variantName: input.product.variantName,
    packQuantity: input.product.packQuantity,
    priceCentsSnapshot: input.product.priceCents,
    title: input.title,
    caption: input.caption,
    rightsConsent: input.rightsConsent,
    idempotencyKey: input.idempotencyKey ?? crypto.randomUUID(),
    fileName: input.file.name,
    contentType: input.file.type,
    sizeBytes: input.file.size,
    checksumSha256,
    durationSeconds: probe.durationSeconds,
    width: probe.width,
    height: probe.height,
  };
  assertUploadIntentAllowed(request, input.product, [input.product.commerceSellerId]);
  const signed = await requestReelUploadIntent({
    data: { request },
  });
  const { error: uploadError } = await db.storage
    .from(REELS_PRIVATE_BUCKET)
    .uploadToSignedUrl(signed.objectPath, signed.token, input.file, {
      contentType: input.file.type,
      upsert: false,
    });
  if (uploadError) throw uploadError;
  const reel = await completeReelUploadIntent({
    data: {
      intentId: signed.intentId,
      checksumSha256,
      sizeBytes: input.file.size,
    },
  });
  return reel;
}

export async function queueVipGeneration(offer: ApprovedOfferSnapshot, choice: VipChoice) {
  return queueVipReelGeneration({
    data: {
      selection: selection(offer),
      choice,
      idempotencyKey: vipIdempotencyKey(offer.sellerId, offer.offerId),
    },
  });
}

export async function recordReelEvent(event: {
  reelId: string;
  productId: string;
  offerId: string;
  sellerId: string;
  type: string;
  channel: string;
  sessionId: string;
  idempotencyKey: string;
}): Promise<void> {
  assertVisitorEventType(event.type);
  const { error } = await db.from("reel_events").upsert(
    {
      reel_id: event.reelId,
      product_id: event.productId,
      offer_id: event.offerId,
      seller_id: event.sellerId,
      event_type: event.type,
      channel: event.channel,
      session_id: event.sessionId,
      idempotency_key: event.idempotencyKey,
    },
    { onConflict: "idempotency_key" },
  );
  if (error) throw error;
}
