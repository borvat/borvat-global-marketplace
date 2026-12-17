import { supabase } from "@/integrations/supabase/client";
import {
  assertCanLinkProduct,
  assertVisitorEventType,
  moderateReel,
  sellerUploadStatus,
  type ApprovedOfferSnapshot,
  type ProductReel,
} from "./domain";

// Generated Supabase types do not include the new Reels tables until the
// migration is applied and types are regenerated.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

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
  return (data ?? []).map(mapReel);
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
  return (data ?? []).map(mapReel);
}

export async function createSellerUploadReel(input: {
  actorSellerId: string;
  product: ApprovedOfferSnapshot;
  title: string;
  caption: string;
  mediaUrl: string;
  posterUrl?: string | null;
  durationSeconds?: number | null;
  width?: number | null;
  height?: number | null;
  rightsConsent: boolean;
  claimedBenefits?: string[];
}): Promise<ProductReel> {
  assertCanLinkProduct(input.actorSellerId, input.product);
  if (input.product.offerState !== "published") throw new Error("offer_not_published");
  // Client-side checks are advisory only. Upload always enters pending_review;
  // publication is a server/service-role or authorized-admin decision.
  moderateReel(
    {
      title: input.title,
      caption: input.caption,
      mediaUrl: input.mediaUrl,
      durationSeconds: input.durationSeconds ?? null,
      width: input.width ?? null,
      height: input.height ?? null,
      rightsConsent: input.rightsConsent,
      claimedBenefits: input.claimedBenefits,
    },
    input.product,
  );
  const { data, error } = await db
    .from("product_reels")
    .insert({
      seller_id: input.actorSellerId,
      commerce_seller_id: input.product.commerceSellerId,
      product_id: input.product.id,
      offer_id: input.product.offerId,
      sku_id: input.product.skuId,
      variant_name: input.product.variantName,
      pack_quantity: input.product.packQuantity,
      source: "seller_upload",
      status: sellerUploadStatus(),
      title: input.title,
      caption: input.caption,
      media_url: input.mediaUrl,
      poster_url: input.posterUrl ?? input.product.imageUrl ?? null,
      duration_seconds: input.durationSeconds ?? null,
      width: input.width ?? null,
      height: input.height ?? null,
      price_cents_snapshot: input.product.priceCents,
      rights_consent: input.rightsConsent,
      moderation_reasons: [],
    })
    .select("*")
    .single();
  if (error) throw error;
  return mapReel(data);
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
