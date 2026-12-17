import { supabase } from "@/integrations/supabase/client";
import { assertVisitorEventType, type ApprovedOfferSnapshot, type ProductReel } from "./domain";
import {
  completeReelUploadIntent,
  getPublishedReelMediaUrls,
  getPublishedReelRankingMetrics,
  queueVipReelGeneration,
  requestReelUploadIntent,
} from "./media.functions";
import { REELS_PRIVATE_BUCKET, type UploadIntentRequest } from "./media";
import { vipIdempotencyKey, rankVipVariants } from "./vip";
import type { ReelMetrics } from "./domain";
import { reelPromotionDecision } from "@/lib/inventory/domain";
import { fetchInventorySnapshots } from "@/lib/inventory/repository";

// Types are derived from the 12 Reels migrations (not drifted staging).
const db = supabase;

function mapReel(row: Record<string, unknown>): ProductReel {
  return {
    id: String(row.id),
    sellerId: String(row.seller_id),
    commerceSellerId: String(row.commerce_seller_id),
    productId: String(row.product_id),
    offerId: String(row.offer_id),
    skuId: String(row.sku_id),
    variantName: String(row.variant_name),
    packQuantity: Number(row.pack_quantity),
    source: row.source as ProductReel["source"],
    variant: (row.variant as ProductReel["variant"]) ?? null,
    status: row.status as ProductReel["status"],
    title: String(row.title),
    caption: String(row.caption),
    mediaUrl: (row.media_url as string | null) ?? null,
    posterUrl: (row.poster_url as string | null) ?? null,
    durationSeconds: (row.duration_seconds as number | null) ?? null,
    width: (row.width as number | null) ?? null,
    height: (row.height as number | null) ?? null,
    priceCentsSnapshot: Number(row.price_cents_snapshot),
    rightsConsent: Boolean(row.rights_consent),
    moderationReasons: (row.moderation_reasons as string[] | null) ?? [],
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

/** Hide reels whose server inventory snapshot pauses promotion. */
async function withPromotingInventory(reels: ProductReel[]): Promise<ProductReel[]> {
  if (reels.length === 0) return reels;
  const resolution = await fetchInventorySnapshots(reels.map((reel) => reel.offerId));
  if (resolution.status !== "loaded") return reels;
  const byOffer = new Map(resolution.snapshots.map((snapshot) => [snapshot.offerId, snapshot]));
  return reels.filter((reel) => {
    const snapshot = byOffer.get(reel.offerId);
    // Loaded absence means the linked offer is no longer published/public.
    if (!snapshot) return false;
    return reelPromotionDecision({ reelPriceCentsSnapshot: reel.priceCentsSnapshot, snapshot })
      .promoting;
  });
}

async function withSignedMedia(reels: ProductReel[]): Promise<ProductReel[]> {
  if (reels.length === 0) return reels;
  const urls = await getPublishedReelMediaUrls({
    data: { reelIds: reels.map((reel) => reel.id) },
  });
  return reels.map((reel) => ({
    ...reel,
    mediaUrl: urls[reel.id]?.mediaUrl ?? null,
    posterUrl: urls[reel.id]?.posterUrl ?? reel.posterUrl,
  }));
}

export async function listOwnCommerceSellerIds(): Promise<string[]> {
  const { data, error } = await db
    .from("seller_commerce_identities")
    .select("commerce_seller_id")
    .eq("active", true);
  if (error) throw error;
  return (data ?? []).map((row: Record<string, unknown>) => String(row.commerce_seller_id));
}

export async function listPublishedReels(limit = 30): Promise<ProductReel[]> {
  const { data, error } = await db
    .from("product_reels")
    .select("*")
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return withSignedMedia(await withPromotingInventory((data ?? []).map(mapReel)));
}

const PUBLIC_REEL_COLUMNS =
  "id,seller_id,commerce_seller_id,product_id,offer_id,sku_id,variant_name,pack_quantity,source,variant,status,title,caption,media_url,poster_url,duration_seconds,width,height,price_cents_snapshot,rights_consent,moderation_reasons,created_at,updated_at";

export async function listPublishedReelsForSeller(sellerId: string): Promise<ProductReel[]> {
  const { data, error } = await db
    .from("product_reels")
    .select(PUBLIC_REEL_COLUMNS)
    .eq("seller_id", sellerId)
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(12);
  if (error) throw error;
  return withSignedMedia(await withPromotingInventory((data ?? []).map(mapReel)));
}

export async function listPublishedReelsForProduct(productId: string): Promise<ProductReel[]> {
  const { data, error } = await db
    .from("product_reels")
    .select("*")
    .eq("product_id", productId)
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(12);
  if (error) throw error;
  return withSignedMedia(await withPromotingInventory((data ?? []).map(mapReel)));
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
      video.onloadedmetadata = () =>
        resolve({
          durationSeconds: video.duration,
          width: video.videoWidth,
          height: video.videoHeight,
        });
      video.onerror = () => reject(new Error("reel_upload_metadata_invalid"));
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
}): Promise<ProductReel> {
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
  const signed = await requestReelUploadIntent({
    data: { request, offer: input.product },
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
  return mapReel(reel as Record<string, unknown>);
}

export async function queueVipGeneration(input: {
  commerceSellerId: string;
  offerId: string;
  sellerId: string;
  idempotencyKey?: string;
}) {
  return queueVipReelGeneration({
    data: {
      commerceSellerId: input.commerceSellerId,
      offerId: input.offerId,
      idempotencyKey: input.idempotencyKey ?? vipIdempotencyKey(input.sellerId, input.offerId),
    },
  });
}

export async function listRankedPublishedReelsForProduct(productId: string) {
  const reels = await listPublishedReelsForProduct(productId);
  if (!reels.length) return reels;
  const aggregate = await getPublishedReelRankingMetrics({
    data: { reelIds: reels.map((reel) => reel.id) },
  });
  const metrics = new Map<string, ReelMetrics>(Object.entries(aggregate));
  return rankVipVariants(reels, metrics);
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
