import { createHash } from "node:crypto";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { ApprovedOfferSnapshot } from "./domain";
import { buildVipGenerationPlan } from "./generation";
import {
  aggregateReelMetrics,
  approvedOfferFromTrustedRecord,
  type TrustedApprovedOfferRecord,
} from "./vip";
import {
  assertUploadIntentAllowed,
  REELS_PRIVATE_BUCKET,
  REEL_UPLOAD_LIMITS,
  type UploadIntentRequest,
} from "./media";

// Reels tables are not in generated Supabase types until the approved staging
// migration is applied and types are regenerated there. Do not generate types
// from the incomplete historical rebuild.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type UntypedClient = any;

async function adminClient(): Promise<UntypedClient> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as UntypedClient;
}

export interface SignedReelUpload {
  intentId: string;
  bucket: string;
  objectPath: string;
  signedUrl: string;
  token: string;
  expiresAt: string;
  maxBytes: number;
}

export const requestReelUploadIntent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { request: UploadIntentRequest; offer: ApprovedOfferSnapshot }) => data)
  .handler(async ({ data, context }): Promise<SignedReelUpload> => {
    const { supabase, userId } = context;
    const db = supabase as UntypedClient;
    if (data.request.actorSellerId !== userId || data.offer.sellerId !== userId) {
      throw new Error("seller_cannot_link_another_sellers_product");
    }
    const { data: identities, error: identityError } = await db
      .from("seller_commerce_identities")
      .select("commerce_seller_id")
      .eq("seller_id", userId)
      .eq("active", true);
    if (identityError) throw identityError;
    assertUploadIntentAllowed(
      data.request,
      data.offer,
      (identities ?? []).map((row: Record<string, unknown>) => String(row.commerce_seller_id)),
    );

    const { data: intent, error } = await db.rpc("create_reel_upload_intent", {
      p_commerce_seller_id: data.request.commerceSellerId,
      p_product_id: data.request.productId,
      p_offer_id: data.request.offerId,
      p_sku_id: data.request.skuId,
      p_variant_name: data.request.variantName,
      p_pack_quantity: data.request.packQuantity,
      p_price_cents_snapshot: data.request.priceCentsSnapshot,
      p_title: data.request.title,
      p_caption: data.request.caption,
      p_rights_consent: data.request.rightsConsent,
      p_file_name: data.request.fileName,
      p_content_type: data.request.contentType,
      p_size_bytes: data.request.sizeBytes,
      p_checksum_sha256: data.request.checksumSha256,
      p_duration_seconds: data.request.durationSeconds,
      p_width: data.request.width,
      p_height: data.request.height,
      p_idempotency_key: data.request.idempotencyKey,
    });
    if (error) throw error;

    const admin = await adminClient();
    const { data: signed, error: signedError } = await admin.storage
      .from(REELS_PRIVATE_BUCKET)
      .createSignedUploadUrl(intent.object_path, { upsert: false });
    if (signedError) throw signedError;

    const tokenHash = createHash("sha256").update(signed.token).digest("hex");
    const { error: updateError } = await admin
      .from("reel_upload_intents")
      .update({ signed_token_hash: tokenHash })
      .eq("id", intent.id)
      .eq("seller_id", userId);
    if (updateError) throw updateError;

    return {
      intentId: String(intent.id),
      bucket: REELS_PRIVATE_BUCKET,
      objectPath: String(intent.object_path),
      signedUrl: String(signed.signedUrl),
      token: String(signed.token),
      expiresAt: String(intent.expires_at),
      maxBytes: REEL_UPLOAD_LIMITS.maxBytes,
    };
  });

export const completeReelUploadIntent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { intentId: string; checksumSha256: string; sizeBytes: number }) => data)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const db = supabase as UntypedClient;
    const { data: intent, error: intentError } = await db
      .from("reel_upload_intents")
      .select("*")
      .eq("id", data.intentId)
      .eq("seller_id", userId)
      .single();
    if (intentError) throw intentError;

    // Verify the private object exists before creating the quarantined reel.
    // Checksum verification itself is a worker step against downloaded bytes;
    // storage metadata alone is not treated as checksum proof.
    const admin = await adminClient();
    const objectPath = String(intent.object_path);
    const slash = objectPath.lastIndexOf("/");
    const { data: objects, error: listError } = await admin.storage
      .from(REELS_PRIVATE_BUCKET)
      .list(objectPath.slice(0, slash), { search: objectPath.slice(slash + 1), limit: 1 });
    if (listError) throw listError;
    const object = objects?.[0];
    if (!object) throw new Error("reel_upload_object_missing");
    const storedSize = Number(object.metadata?.size ?? 0);
    if (storedSize !== data.sizeBytes) throw new Error("reel_upload_size_mismatch");

    const { data: reel, error } = await db.rpc("complete_reel_upload_intent", {
      p_intent_id: data.intentId,
      p_checksum_sha256: data.checksumSha256,
      p_size_bytes: data.sizeBytes,
    });
    if (error) throw error;
    return reel;
  });

export const queueVipReelGeneration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (data: { commerceSellerId: string; offerId: string; idempotencyKey: string }) => data,
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const db = supabase as UntypedClient;
    // Page-supplied copy/claims are never accepted. The only generation
    // input is the server-owned approved-offer registry row for this seller.
    const { data: record, error: recordError } = await db
      .from("reel_approved_offers")
      .select("*")
      .eq("seller_id", userId)
      .eq("commerce_seller_id", data.commerceSellerId)
      .eq("offer_id", data.offerId)
      .maybeSingle();
    if (recordError) throw recordError;
    if (!record) throw new Error("approved_offer_record_missing");
    const offer = approvedOfferFromTrustedRecord(record as TrustedApprovedOfferRecord, userId);
    const { data: entitlement, error: entitlementError } = await db
      .from("seller_reel_entitlements")
      .select("*")
      .eq("seller_id", userId)
      .maybeSingle();
    if (entitlementError) throw entitlementError;

    const drafts = buildVipGenerationPlan({
      actorSellerId: userId,
      product: offer,
      entitlement: entitlement
        ? {
            sellerId: userId,
            tier: entitlement.tier,
            monthlyGenerationLimit: Number(entitlement.monthly_generation_limit),
            generationsUsedThisMonth: Number(entitlement.generations_used_this_month),
            active: Boolean(entitlement.active),
          }
        : null,
    });

    const { data: batch, error } = await db.rpc("enqueue_vip_reel_generation", {
      p_commerce_seller_id: offer.commerceSellerId,
      p_product_id: offer.id,
      p_offer_id: offer.offerId,
      p_sku_id: offer.skuId,
      p_variant_name: offer.variantName,
      p_pack_quantity: offer.packQuantity,
      p_price_cents_snapshot: offer.priceCents,
      p_drafts: drafts,
      p_idempotency_key: data.idempotencyKey,
    });
    if (error) throw error;
    return batch;
  });

/**
 * Visitor-safe ranking aggregates. Private event/order rows are read only
 * on the server and reduced to counts for published reels; no session,
 * order, buyer or seller-private detail is returned.
 */
export const getPublishedReelRankingMetrics = createServerFn({ method: "POST" })
  .inputValidator((data: { reelIds: string[] }) => ({
    reelIds: [...new Set(data.reelIds)].slice(0, 30),
  }))
  .handler(async ({ data }) => {
    if (data.reelIds.length === 0) return {};
    const admin = await adminClient();
    const { data: published, error: publishedError } = await admin
      .from("product_reels")
      .select("id")
      .in("id", data.reelIds)
      .eq("status", "published")
      .eq("offer_state", "published")
      .gt("stock_quantity", 0)
      .not("offer_state_checked_at", "is", null);
    if (publishedError) throw publishedError;
    const ids = (published ?? []).map((row: Record<string, unknown>) => String(row.id));
    if (ids.length === 0) return {};
    const [{ data: events, error: eventsError }, { data: orders, error: ordersError }] =
      await Promise.all([
        admin.from("reel_events").select("reel_id,event_type").in("reel_id", ids),
        admin.from("reel_order_attributions").select("reel_id").in("reel_id", ids),
      ]);
    if (eventsError) throw eventsError;
    if (ordersError) throw ordersError;
    return aggregateReelMetrics(ids, events ?? [], orders ?? []);
  });

export const getPublishedReelMediaUrls = createServerFn({ method: "POST" })
  .inputValidator((data: { reelIds: string[] }) => ({
    reelIds: [...new Set(data.reelIds)].slice(0, 30),
  }))
  .handler(
    async ({ data }): Promise<Record<string, { mediaUrl: string; posterUrl: string | null }>> => {
      if (data.reelIds.length === 0) return {};
      const admin = await adminClient();
      const { data: rows, error } = await admin
        .from("product_reels")
        .select("id,media_bucket,media_object_path,poster_object_path,poster_url")
        .in("id", data.reelIds)
        .eq("status", "published")
        .eq("offer_state", "published")
        .gt("stock_quantity", 0)
        .not("offer_state_checked_at", "is", null);
      if (error) throw error;

      const result: Record<string, { mediaUrl: string; posterUrl: string | null }> = {};
      for (const row of rows ?? []) {
        if (row.media_bucket !== REELS_PRIVATE_BUCKET || !row.media_object_path) continue;
        const { data: signed, error: signedError } = await admin.storage
          .from(REELS_PRIVATE_BUCKET)
          .createSignedUrl(row.media_object_path, 3600);
        if (signedError || !signed?.signedUrl) continue;
        let posterUrl = (row.poster_url as string | null) ?? null;
        if (row.poster_object_path) {
          const { data: poster } = await admin.storage
            .from(REELS_PRIVATE_BUCKET)
            .createSignedUrl(row.poster_object_path, 3600);
          posterUrl = poster?.signedUrl ?? posterUrl;
        }
        result[String(row.id)] = { mediaUrl: signed.signedUrl, posterUrl };
      }
      return result;
    },
  );
