import type { ApprovedOfferSnapshot, ReelVariant } from "./domain";
import { hasContact } from "../../../../../packages/markets/private-contact.mjs";
import { filled, whole } from "../catalog/evidence";

export const REELS_PRIVATE_BUCKET = "borvat-reels-private";
export const REEL_UPLOAD_LIMITS = {
  maxBytes: 100 * 1024 * 1024,
  minDurationSeconds: 5,
  maxDurationSeconds: 60,
  minWidth: 360,
  minHeight: 640,
  maxWidth: 2160,
  maxHeight: 3840,
  intentTtlSeconds: 15 * 60,
  contentTypes: ["video/mp4", "video/quicktime", "video/webm"] as const,
} as const;

export type ReelMediaState =
  | "awaiting_upload"
  | "quarantined"
  | "processing"
  | "ready_for_review"
  | "rejected";
export type ReelMediaJobType = "transcode" | "poster" | "final_moderation" | "vip_render";
export type ReelMediaJobStatus = "queued" | "running" | "retry" | "succeeded" | "failed" | "dead";

export interface UploadFileDescriptor {
  fileName: string;
  contentType: string;
  sizeBytes: number;
  checksumSha256: string;
  durationSeconds: number;
  width: number;
  height: number;
}

export interface UploadIntentRequest extends UploadFileDescriptor {
  actorSellerId: string;
  commerceSellerId: string;
  productId: string;
  offerId: string;
  skuId: string;
  variantName: string;
  packQuantity: number;
  priceCentsSnapshot: number;
  title: string;
  caption: string;
  rightsConsent: boolean;
  idempotencyKey: string;
}

const checksumPattern = /^[a-f0-9]{64}$/i;
const externalContactPattern =
  /(whatsapp|telegram|signal|instagram\.com|facebook\.com|tiktok\.com|https?:\/\/|www\.|\+?\d[\d\s()-]{7,}\d|[\w.+-]+@[\w-]+\.[\w.-]+)/i;

export function validateUploadFile(file: UploadFileDescriptor): void {
  if (
    !REEL_UPLOAD_LIMITS.contentTypes.includes(
      file.contentType as (typeof REEL_UPLOAD_LIMITS.contentTypes)[number],
    )
  ) {
    throw new Error("reel_upload_content_type_forbidden");
  }
  if (!Number.isInteger(file.sizeBytes) || file.sizeBytes <= 0) {
    throw new Error("reel_upload_size_invalid");
  }
  if (file.sizeBytes > REEL_UPLOAD_LIMITS.maxBytes) {
    throw new Error("reel_upload_too_large");
  }
  if (!filled(file.checksumSha256) || !checksumPattern.test(file.checksumSha256)) {
    throw new Error("reel_upload_checksum_invalid");
  }
  if (
    !Number.isFinite(file.durationSeconds) ||
    file.durationSeconds < REEL_UPLOAD_LIMITS.minDurationSeconds ||
    file.durationSeconds > REEL_UPLOAD_LIMITS.maxDurationSeconds
  ) {
    throw new Error("reel_upload_duration_out_of_range");
  }
  if (
    !whole(file.width) ||
    !whole(file.height) ||
    file.width < REEL_UPLOAD_LIMITS.minWidth ||
    file.height < REEL_UPLOAD_LIMITS.minHeight ||
    file.width > REEL_UPLOAD_LIMITS.maxWidth ||
    file.height > REEL_UPLOAD_LIMITS.maxHeight ||
    file.height <= file.width
  ) {
    throw new Error("reel_upload_dimensions_invalid");
  }
}

export function assertUploadIntentAllowed(
  request: UploadIntentRequest,
  offer: ApprovedOfferSnapshot,
  provisionedCommerceSellerIds: string[],
): void {
  validateUploadFile(request);
  if (!request.actorSellerId || request.actorSellerId !== offer.sellerId) {
    throw new Error("seller_cannot_link_another_sellers_product");
  }
  if (!provisionedCommerceSellerIds.includes(request.commerceSellerId)) {
    throw new Error("reel_commerce_identity_not_provisioned");
  }
  if (
    request.commerceSellerId !== offer.commerceSellerId ||
    request.productId !== offer.id ||
    request.offerId !== offer.offerId ||
    request.skuId !== offer.skuId ||
    request.variantName !== offer.variantName ||
    request.packQuantity !== offer.packQuantity
  ) {
    throw new Error("reel_offer_mismatch");
  }
  if (offer.offerState !== "published" || !offer.isActive) {
    throw new Error("offer_not_published");
  }
  if (offer.stock <= 0) throw new Error("out_of_stock");
  if (request.priceCentsSnapshot !== offer.priceCents) {
    throw new Error("price_changed");
  }
  if (request.rightsConsent !== true) throw new Error("rights_consent_missing");
  if (!filled(request.title) || !filled(request.caption)) {
    throw new Error("copy_missing");
  }
  if (
    hasContact(request.title) ||
    hasContact(request.caption) ||
    externalContactPattern.test(`${request.title} ${request.caption}`)
  ) {
    throw new Error("external_contact_forbidden");
  }
  if (!filled(request.idempotencyKey)) {
    throw new Error("reel_upload_idempotency_key_missing");
  }
}

function extensionFor(contentType: string): string {
  if (contentType === "video/quicktime") return "mov";
  if (contentType === "video/webm") return "webm";
  return "mp4";
}

export function buildQuarantineObjectPath(input: {
  sellerId: string;
  intentId: string;
  contentType: string;
}): string {
  if (!input.sellerId || !input.intentId) throw new Error("reel_upload_path_invalid");
  return `${input.sellerId}/quarantine/${input.intentId}/source.${extensionFor(input.contentType)}`;
}

export function buildProcessedObjectPath(input: {
  sellerId: string;
  reelId: string;
  kind: "video" | "poster" | "captions";
  variant?: ReelVariant | null;
}): string {
  const suffix =
    input.kind === "video" ? "reel.mp4" : input.kind === "poster" ? "poster.jpg" : "captions.vtt";
  const variant = input.variant ? `${input.variant}/` : "";
  return `${input.sellerId}/processed/${input.reelId}/${variant}${suffix}`;
}

export interface MediaJobRecord {
  id: string;
  reelId: string | null;
  uploadIntentId: string | null;
  sellerId: string;
  type: ReelMediaJobType;
  variant: ReelVariant | null;
  status: ReelMediaJobStatus;
  attempts: number;
  maxAttempts: number;
  availableAt: string;
  lockedAt: string | null;
  lockedBy: string | null;
  idempotencyKey: string;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  lastError: string | null;
}

export function mediaJobIdempotencyKey(input: {
  reelId?: string | null;
  uploadIntentId?: string | null;
  type: ReelMediaJobType;
  variant?: ReelVariant | null;
  sourceChecksum?: string | null;
}): string {
  const owner = input.reelId ?? input.uploadIntentId;
  if (!owner) throw new Error("reel_media_job_owner_missing");
  return [owner, input.type, input.variant ?? "seller", input.sourceChecksum ?? "v1"].join(":");
}

export type ReelMediaQueueLane = "vip_render" | "seller_upload";

export function mediaJobLane(type: ReelMediaJobType): ReelMediaQueueLane {
  return type === "vip_render" ? "vip_render" : "seller_upload";
}

export function selectNextMediaJob(
  jobs: MediaJobRecord[],
  lane: ReelMediaQueueLane,
  now = new Date(),
): MediaJobRecord | null {
  return (
    jobs
      .filter(
        (job) =>
          mediaJobLane(job.type) === lane &&
          job.attempts < job.maxAttempts &&
          (((job.status === "queued" || job.status === "retry") &&
            new Date(job.availableAt).getTime() <= now.getTime()) ||
            (job.status === "running" &&
              job.lockedAt !== null &&
              now.getTime() - new Date(job.lockedAt).getTime() >= 15 * 60 * 1000)),
      )
      .sort(
        (a, b) =>
          new Date(a.availableAt).getTime() - new Date(b.availableAt).getTime() ||
          a.id.localeCompare(b.id),
      )[0] ?? null
  );
}

export function claimMediaJob(
  job: MediaJobRecord,
  workerId: string,
  now = new Date(),
  staleAfterSeconds = 15 * 60,
): MediaJobRecord {
  if (job.status === "succeeded" || job.status === "dead") return job;
  const available = new Date(job.availableAt).getTime() <= now.getTime();
  const stale =
    job.status === "running" &&
    job.lockedAt !== null &&
    now.getTime() - new Date(job.lockedAt).getTime() >= staleAfterSeconds * 1000;
  if ((!available && !stale) || (job.status === "running" && !stale)) {
    throw new Error("reel_media_job_not_claimable");
  }
  if (job.attempts >= job.maxAttempts) {
    return { ...job, status: "dead", lockedAt: null, lockedBy: null };
  }
  return {
    ...job,
    status: "running",
    attempts: job.attempts + 1,
    lockedAt: now.toISOString(),
    lockedBy: workerId,
  };
}

export function completeMediaJob(
  job: MediaJobRecord,
  output: Record<string, unknown>,
): MediaJobRecord {
  if (job.status === "succeeded") return job;
  if (job.status !== "running") throw new Error("reel_media_job_not_running");
  return { ...job, status: "succeeded", output, lastError: null, lockedAt: null, lockedBy: null };
}

export function failMediaJob(job: MediaJobRecord, error: string, now = new Date()): MediaJobRecord {
  if (job.status === "succeeded" || job.status === "dead") return job;
  if (job.attempts >= job.maxAttempts) {
    return { ...job, status: "dead", lastError: error, lockedAt: null, lockedBy: null };
  }
  const backoffSeconds = Math.min(3600, 30 * 2 ** Math.max(0, job.attempts - 1));
  return {
    ...job,
    status: "retry",
    availableAt: new Date(now.getTime() + backoffSeconds * 1000).toISOString(),
    lastError: error,
    lockedAt: null,
    lockedBy: null,
  };
}

export interface FinalMediaModerationInput {
  title: string;
  caption: string;
  transcript?: string | null;
  rightsConsent: boolean;
  musicRights: "owned" | "licensed" | "none" | "unknown";
  voiceRights: "owned" | "licensed" | "none" | "unknown";
  claimedBenefits?: string[];
  media: UploadFileDescriptor & {
    bucket: string;
    objectPath: string;
    checksumVerified: boolean;
    malwareScan: "passed" | "failed" | "unknown";
  };
  reelOffer: {
    productId: string;
    offerId: string;
    skuId: string;
    priceCentsSnapshot: number;
  };
}

export function finalMediaModerationReasons(
  input: FinalMediaModerationInput,
  offer: ApprovedOfferSnapshot,
): string[] {
  const reasons: string[] = [];
  try {
    validateUploadFile(input.media);
  } catch (error) {
    reasons.push(error instanceof Error ? error.message : "reel_media_invalid");
  }
  if (input.media.bucket !== REELS_PRIVATE_BUCKET) reasons.push("media_bucket_not_private");
  if (!input.media.objectPath.startsWith(`${offer.sellerId}/`)) {
    reasons.push("media_seller_path_mismatch");
  }
  if (!input.media.checksumVerified) reasons.push("media_checksum_unverified");
  if (input.media.malwareScan !== "passed") reasons.push("media_scan_not_passed");
  if (!input.rightsConsent) reasons.push("rights_consent_missing");
  if (input.musicRights === "unknown") reasons.push("music_rights_unknown");
  if (input.voiceRights === "unknown") reasons.push("voice_rights_unknown");
  if (!input.title.trim() || !input.caption.trim()) reasons.push("copy_missing");
  if (externalContactPattern.test(`${input.title} ${input.caption} ${input.transcript ?? ""}`)) {
    reasons.push("external_contact_forbidden");
  }
  if (
    input.reelOffer.productId !== offer.id ||
    input.reelOffer.offerId !== offer.offerId ||
    input.reelOffer.skuId !== offer.skuId
  ) {
    reasons.push("reel_offer_mismatch");
  }
  if (offer.offerState !== "published" || !offer.isActive) reasons.push("offer_not_published");
  if (offer.stock <= 0) reasons.push("out_of_stock");
  if (input.reelOffer.priceCentsSnapshot !== offer.priceCents) reasons.push("price_changed");
  const approved = new Set((offer.approvedClaims ?? []).map((claim) => claim.trim().toLowerCase()));
  for (const claim of input.claimedBenefits ?? []) {
    if (!approved.has(claim.trim().toLowerCase())) {
      reasons.push(`unapproved_claim:${claim}`);
    }
  }
  return [...new Set(reasons)];
}

export function nextReelStatusAfterMedia(input: {
  source: "seller_upload" | "vip_generated";
  jobType: ReelMediaJobType;
  moderationReasons?: string[];
}): "quarantined" | "rendering" | "pending_review" | "rejected" {
  if (input.jobType === "vip_render") return "rendering";
  if (input.jobType === "transcode" || input.jobType === "poster") return "quarantined";
  return (input.moderationReasons ?? []).length === 0 ? "pending_review" : "rejected";
}
