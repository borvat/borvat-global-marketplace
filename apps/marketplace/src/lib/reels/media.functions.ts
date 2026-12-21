import { createHash } from "node:crypto";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { SelectedOffer } from "./availability";
import { readEntitlement, verifiedOffer } from "./approved";
import { assertIssued, completionFacts } from "./upload-proof";
import { buildVipGenerationPlan, assertVipChoice, type VipChoice } from "./generation";
import { mediaRequest, signPublicClips } from "./published-media";
import {
  assertUploadIntentAllowed,
  REELS_PRIVATE_BUCKET,
  REEL_UPLOAD_LIMITS,
  type UploadIntentRequest,
} from "./media";

// Types are derived from the 12 Reels migrations (not drifted staging).
async function adminClient() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export interface SignedReelUpload {
  intentId: string;
  bucket: string;
  objectPath: string;
  token: string;
  expiresAt: string;
  maxBytes: number;
}

export const requestReelUploadIntent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { request: UploadIntentRequest }) => data)
  .handler(async ({ data, context }): Promise<SignedReelUpload> => {
    const { supabase, userId } = context;
    const db = supabase;
    const offer = await verifiedOffer(db, userId, {
      ...data.request,
      sellerId: data.request.actorSellerId,
    });
    assertUploadIntentAllowed(data.request, offer, [offer.commerceSellerId]);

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
    assertIssued(intent, offer, data.request);

    const admin = await adminClient();
    const { data: signed, error: signedError } = await admin.storage
      .from(REELS_PRIVATE_BUCKET)
      .createSignedUploadUrl(intent.object_path, { upsert: false });
    if (signedError) throw signedError;

    const tokenHash = createHash("sha256").update(signed.token).digest("hex");
    const { data: updated, error: updateError } = await admin
      .from("reel_upload_intents")
      .update({ signed_token_hash: tokenHash })
      .eq("id", intent.id)
      .eq("seller_id", userId)
      .eq("status", "issued")
      .is("reel_id", null)
      .gt("expires_at", new Date().toISOString())
      .select("id")
      .single();
    if (updateError || updated?.id !== intent.id) throw Error("reel_upload_unavailable");

    return {
      intentId: String(intent.id),
      bucket: REELS_PRIVATE_BUCKET,
      objectPath: String(intent.object_path),
      token: String(signed.token),
      expiresAt: String(intent.expires_at),
      maxBytes: REEL_UPLOAD_LIMITS.maxBytes,
    };
  });

export const completeReelUploadIntent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: { intentId: string; checksumSha256: string; sizeBytes: number }) => data)
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const db = supabase;
    const { data: intent, error: intentError } = await db
      .from("reel_upload_intents")
      .select(
        "id,seller_id,commerce_seller_id,product_id,offer_id,sku_id,variant_name,pack_quantity,price_cents_snapshot,rights_consent,bucket,size_bytes,checksum_sha256,object_path,content_type,reel_id,status,expires_at",
      )
      .eq("id", data.intentId)
      .eq("seller_id", userId)
      .single();
    if (intentError) throw intentError;
    const selection = completionFacts(intent, userId, data);
    if (intent.reel_id) {
      const existing = await db
        .from("product_reels")
        .select("id,status")
        .eq("id", intent.reel_id)
        .eq("seller_id", userId)
        .eq("upload_intent_id", intent.id)
        .single();
      if (existing.error) throw existing.error;
      return existing.data;
    }
    await verifiedOffer(db, userId, selection);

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
    if (!object || object.name !== objectPath.slice(slash + 1))
      throw new Error("reel_upload_object_missing");
    const storedSize = Number(object.metadata?.size ?? 0);
    if (storedSize !== data.sizeBytes) throw new Error("reel_upload_size_mismatch");

    const { data: reel, error } = await db.rpc("complete_reel_upload_intent", {
      p_intent_id: data.intentId,
      p_checksum_sha256: data.checksumSha256,
      p_size_bytes: data.sizeBytes,
    });
    if (error) throw error;
    if (!reel?.id || reel.seller_id !== userId || reel.upload_intent_id !== intent.id)
      throw Error("reel_upload_incomplete");
    return { id: reel.id, status: reel.status };
  });

export const queueVipReelGeneration = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    (data: { selection: SelectedOffer; choice: VipChoice; idempotencyKey: string }) => data,
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const db = supabase;
    assertVipChoice(data.choice, data.idempotencyKey, userId, data.selection.offerId);
    // Page-supplied copy/claims are never accepted. The only generation
    // input is the server-owned approved-offer registry row for this seller.
    const [offer, entitlement] = await Promise.all([
      verifiedOffer(db, userId, data.selection),
      readEntitlement(db, userId),
    ]);
    const drafts = buildVipGenerationPlan({ actorSellerId: userId, product: offer, entitlement });

    const { data: batch, error } = await db.rpc("enqueue_vip_reel_generation", {
      p_commerce_seller_id: offer.commerceSellerId,
      p_product_id: offer.id,
      p_offer_id: offer.offerId,
      p_sku_id: offer.skuId,
      p_variant_name: offer.variantName,
      p_pack_quantity: offer.packQuantity,
      p_price_cents_snapshot: offer.priceCents,
      p_drafts: drafts as unknown as import("@/integrations/supabase/types").Json,
      p_idempotency_key: data.idempotencyKey,
    });
    if (error) throw error;
    if (
      !batch?.id ||
      batch.seller_id !== userId ||
      batch.product_id !== offer.id ||
      batch.offer_id !== offer.offerId ||
      batch.sku_id !== offer.skuId ||
      batch.commerce_seller_id !== offer.commerceSellerId ||
      batch.idempotency_key !== data.idempotencyKey
    )
      throw Error("reel_batch_conflict");
    return { id: batch.id, status: batch.status };
  });

export const getPublishedReelMediaUrls = createServerFn({ method: "POST" })
  .validator(mediaRequest)
  .handler(async ({ data }) => {
    if (!data.clips.length) return {};
    return signPublicClips(await adminClient(), data);
  });
