import type { Database } from "@/integrations/supabase/types";
import { evidenceTime, filled } from "../catalog/evidence";
import { REELS_PRIVATE_BUCKET, buildQuarantineObjectPath, type UploadIntentRequest } from "./media";
import type { ApprovedOfferSnapshot } from "./domain";
import { matchSelection, selectionFromRecord } from "./availability";

type Intent = Database["public"]["Tables"]["reel_upload_intents"]["Row"];
/** An idempotency key may recover an existing upload only if the immutable
 * request, its seller, and the prepared quarantine path all match. */
export function assertIssued(
  intent: Intent,
  offer: ApprovedOfferSnapshot,
  request: UploadIntentRequest,
  now = Date.now(),
) {
  const key = selectionFromRecord(intent);
  const path = buildQuarantineObjectPath({
    sellerId: offer.sellerId,
    intentId: intent.id,
    contentType: request.contentType,
  });
  if (
    !key ||
    !matchSelection(key, offer) ||
    intent.status !== "issued" ||
    !(evidenceTime(intent.expires_at) > now) ||
    intent.object_path !== path ||
    intent.bucket !== REELS_PRIVATE_BUCKET ||
    intent.reel_id !== null ||
    intent.rights_consent !== true ||
    intent.size_bytes !== request.sizeBytes ||
    intent.checksum_sha256 !== request.checksumSha256.toLowerCase() ||
    intent.content_type !== request.contentType ||
    intent.file_name !== request.fileName ||
    intent.idempotency_key !== request.idempotencyKey ||
    intent.duration_seconds !== request.durationSeconds ||
    intent.width !== request.width ||
    intent.height !== request.height ||
    intent.title !== request.title ||
    intent.caption !== request.caption
  )
    throw Error("reel_upload_intent_conflict");
}
export function completionFacts(
  intent: Pick<
    Intent,
    | "id"
    | "seller_id"
    | "commerce_seller_id"
    | "product_id"
    | "offer_id"
    | "sku_id"
    | "variant_name"
    | "pack_quantity"
    | "price_cents_snapshot"
    | "rights_consent"
    | "bucket"
    | "size_bytes"
    | "checksum_sha256"
    | "object_path"
    | "content_type"
    | "reel_id"
    | "status"
    | "expires_at"
  >,
  userId: string,
  request: { intentId: string; checksumSha256: string; sizeBytes: number },
  now = Date.now(),
) {
  const key = selectionFromRecord(intent);
  if (
    !key ||
    intent.seller_id !== userId ||
    intent.id !== request.intentId ||
    intent.rights_consent !== true ||
    intent.bucket !== REELS_PRIVATE_BUCKET ||
    intent.size_bytes !== request.sizeBytes ||
    !filled(request.checksumSha256) ||
    intent.checksum_sha256 !== request.checksumSha256.toLowerCase() ||
    intent.object_path !==
      buildQuarantineObjectPath({
        sellerId: userId,
        intentId: intent.id,
        contentType: intent.content_type,
      }) ||
    (intent.reel_id === null &&
      (intent.status !== "issued" || !(evidenceTime(intent.expires_at) > now)))
  ) {
    throw Error("reel_upload_intent_conflict");
  }
  return key;
}
