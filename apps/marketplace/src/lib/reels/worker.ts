import type { ApprovedOfferSnapshot, ReelVariant } from "./domain";
import type { GeneratedReelDraft } from "./generation";
import {
  buildProcessedObjectPath,
  claimMediaJob,
  completeMediaJob,
  failMediaJob,
  finalMediaModerationReasons,
  mediaJobIdempotencyKey,
  nextReelStatusAfterMedia,
  REELS_PRIVATE_BUCKET,
  type FinalMediaModerationInput,
  type MediaJobRecord,
  type ReelMediaJobType,
} from "./media";

export interface PrivateStorageAdapter {
  createSignedUpload(input: {
    bucket: string;
    objectPath: string;
    expiresInSeconds: number;
  }): Promise<{ signedUrl: string; token: string; path: string }>;
  headObject(input: { bucket: string; objectPath: string }): Promise<{
    sizeBytes: number;
    contentType: string;
    checksumSha256: string;
  } | null>;
}

export interface TranscoderAdapter {
  transcode(input: {
    sourceBucket: string;
    sourcePath: string;
    outputBucket: string;
    outputPath: string;
  }): Promise<{
    durationSeconds: number;
    width: number;
    height: number;
    sizeBytes: number;
    checksumSha256: string;
  }>;
  extractPoster(input: {
    sourceBucket: string;
    sourcePath: string;
    outputBucket: string;
    outputPath: string;
    atSeconds: number;
  }): Promise<{ objectPath: string; checksumSha256: string }>;
}

export interface CaptionVoiceMusicAdapters {
  captions(input: { script: string; language: string }): Promise<{
    objectPath: string;
    transcript: string;
    rights: "owned" | "licensed" | "none";
  }>;
  voice(input: { script: string; language: string }): Promise<{
    objectPath: string;
    rights: "owned" | "licensed" | "none";
  }>;
  music(input: { mood: string; durationSeconds: number }): Promise<{
    objectPath: string | null;
    rights: "owned" | "licensed" | "none";
  }>;
}

export interface VipRenderAdapter {
  render(input: {
    draft: GeneratedReelDraft;
    offer: ApprovedOfferSnapshot;
    outputBucket: string;
    outputPath: string;
    posterPath: string;
    captionsPath: string;
  }): Promise<{
    objectPath: string;
    posterPath: string;
    captionsPath: string;
    transcript: string;
    durationSeconds: number;
    width: number;
    height: number;
    sizeBytes: number;
    checksumSha256: string;
    musicRights: "owned" | "licensed" | "none";
    voiceRights: "owned" | "licensed" | "none";
  }>;
}

export class DisabledReelMediaAdapter {
  constructor(private readonly capability: string) {}
  async unavailable(): Promise<never> {
    throw new Error(`reel_media_adapter_disabled:${this.capability}`);
  }
}

export function disabledCaptionVoiceMusicAdapters(): CaptionVoiceMusicAdapters {
  const disabled = async (capability: string): Promise<never> => {
    throw new Error(`reel_media_adapter_disabled:${capability}`);
  };
  return {
    captions: () => disabled("captions"),
    voice: () => disabled("voice"),
    music: () => disabled("music"),
  };
}

export function buildSellerMediaJobs(input: {
  reelId: string;
  uploadIntentId: string;
  sellerId: string;
  sourcePath: string;
  sourceChecksum: string;
  now?: string;
}): Array<Omit<MediaJobRecord, "id">> {
  const now = input.now ?? new Date().toISOString();
  return (["transcode", "poster", "final_moderation"] as ReelMediaJobType[]).map((type) => ({
    reelId: input.reelId,
    uploadIntentId: input.uploadIntentId,
    sellerId: input.sellerId,
    type,
    variant: null,
    status: "queued",
    attempts: 0,
    maxAttempts: 5,
    availableAt: now,
    lockedAt: null,
    lockedBy: null,
    idempotencyKey: mediaJobIdempotencyKey({
      reelId: input.reelId,
      type,
      sourceChecksum: input.sourceChecksum,
    }),
    input: {
      sourceBucket: REELS_PRIVATE_BUCKET,
      sourcePath: input.sourcePath,
      outputPath: buildProcessedObjectPath({
        sellerId: input.sellerId,
        reelId: input.reelId,
        kind: type === "poster" ? "poster" : "video",
      }),
    },
    output: null,
    lastError: null,
  }));
}

export function buildVipRenderJobs(input: {
  batchId: string;
  drafts: GeneratedReelDraft[];
  reelIdsByVariant: Record<ReelVariant, string>;
  now?: string;
}): Array<Omit<MediaJobRecord, "id">> {
  if (input.drafts.length !== 3) throw new Error("vip_generation_requires_three_variants");
  const variants = input.drafts.map((draft) => draft.variant);
  if (
    new Set(variants).size !== 3 ||
    !variants.includes("introduction") ||
    !variants.includes("real_use") ||
    !variants.includes("pre_purchase_question")
  ) {
    throw new Error("vip_generation_variants_invalid");
  }
  const now = input.now ?? new Date().toISOString();
  return input.drafts.map((draft) => {
    const reelId = input.reelIdsByVariant[draft.variant];
    return {
      reelId,
      uploadIntentId: null,
      sellerId: draft.sellerId,
      type: "vip_render" as const,
      variant: draft.variant,
      status: "queued" as const,
      attempts: 0,
      maxAttempts: 5,
      availableAt: now,
      lockedAt: null,
      lockedBy: null,
      idempotencyKey: mediaJobIdempotencyKey({
        reelId,
        type: "vip_render",
        variant: draft.variant,
        sourceChecksum: input.batchId,
      }),
      input: {
        batchId: input.batchId,
        draft,
        outputBucket: REELS_PRIVATE_BUCKET,
        outputPath: buildProcessedObjectPath({
          sellerId: draft.sellerId,
          reelId,
          kind: "video",
          variant: draft.variant,
        }),
        posterPath: buildProcessedObjectPath({
          sellerId: draft.sellerId,
          reelId,
          kind: "poster",
          variant: draft.variant,
        }),
        captionsPath: buildProcessedObjectPath({
          sellerId: draft.sellerId,
          reelId,
          kind: "captions",
          variant: draft.variant,
        }),
        captions: { enabled: false, reason: "adapter_credentials_required" },
        voice: { enabled: false, reason: "adapter_credentials_required" },
        music: { enabled: false, reason: "licensed_music_adapter_required" },
      },
      output: null,
      lastError: null,
    };
  });
}

export interface ProcessMediaJobResult {
  job: MediaJobRecord;
  reelStatus: "quarantined" | "rendering" | "pending_review" | "rejected";
  moderationReasons: string[];
}

export async function processMediaJob(input: {
  job: MediaJobRecord;
  workerId: string;
  offer: ApprovedOfferSnapshot;
  moderation?: FinalMediaModerationInput;
  transcoder?: TranscoderAdapter;
  renderer?: VipRenderAdapter;
  now?: Date;
}): Promise<ProcessMediaJobResult> {
  const claimed = claimMediaJob(input.job, input.workerId, input.now);
  if (claimed.status === "succeeded") {
    return {
      job: claimed,
      reelStatus: nextReelStatusAfterMedia({
        source: claimed.type === "vip_render" ? "vip_generated" : "seller_upload",
        jobType: claimed.type,
        moderationReasons: [],
      }),
      moderationReasons: [],
    };
  }
  if (claimed.status === "dead") {
    return { job: claimed, reelStatus: "rejected", moderationReasons: ["media_job_dead"] };
  }
  try {
    let output: Record<string, unknown>;
    let moderationReasons: string[] = [];
    if (claimed.type === "transcode") {
      if (!input.transcoder) throw new Error("reel_media_adapter_disabled:transcoder");
      output = {
        ...(await input.transcoder.transcode({
          sourceBucket: String(claimed.input.sourceBucket),
          sourcePath: String(claimed.input.sourcePath),
          outputBucket: REELS_PRIVATE_BUCKET,
          outputPath: String(claimed.input.outputPath),
        })),
        bucket: REELS_PRIVATE_BUCKET,
        objectPath: String(claimed.input.outputPath),
      };
    } else if (claimed.type === "poster") {
      if (!input.transcoder) throw new Error("reel_media_adapter_disabled:poster");
      output = {
        ...(await input.transcoder.extractPoster({
          sourceBucket: String(claimed.input.sourceBucket),
          sourcePath: String(claimed.input.sourcePath),
          outputBucket: REELS_PRIVATE_BUCKET,
          outputPath: String(claimed.input.outputPath),
          atSeconds: 1,
        })),
        bucket: REELS_PRIVATE_BUCKET,
      };
    } else if (claimed.type === "vip_render") {
      if (!input.renderer) throw new Error("reel_media_adapter_disabled:vip_renderer");
      const draft = claimed.input.draft as GeneratedReelDraft;
      const rendered = await input.renderer.render({
        draft,
        offer: input.offer,
        outputBucket: REELS_PRIVATE_BUCKET,
        outputPath: String(claimed.input.outputPath),
        posterPath: String(claimed.input.posterPath),
        captionsPath: String(claimed.input.captionsPath),
      });
      moderationReasons = finalMediaModerationReasons(
        {
          title: draft.title,
          caption: draft.caption,
          transcript: rendered.transcript,
          rightsConsent: true,
          musicRights: rendered.musicRights,
          voiceRights: rendered.voiceRights,
          claimedBenefits: draft.generationInput.approvedClaims,
          media: {
            fileName: "reel.mp4",
            contentType: "video/mp4",
            sizeBytes: rendered.sizeBytes,
            checksumSha256: rendered.checksumSha256,
            durationSeconds: rendered.durationSeconds,
            width: rendered.width,
            height: rendered.height,
            bucket: REELS_PRIVATE_BUCKET,
            objectPath: rendered.objectPath,
            checksumVerified: true,
            malwareScan: "passed",
          },
          reelOffer: {
            productId: draft.productId,
            offerId: draft.offerId,
            skuId: draft.skuId,
            priceCentsSnapshot: draft.priceCentsSnapshot,
          },
        },
        input.offer,
      );
      output = { ...rendered, bucket: REELS_PRIVATE_BUCKET, moderationReasons };
      const completed = completeMediaJob(claimed, output);
      return {
        job: completed,
        reelStatus: moderationReasons.length === 0 ? "pending_review" : "rejected",
        moderationReasons,
      };
    } else {
      if (!input.moderation) throw new Error("final_media_moderation_input_missing");
      moderationReasons = finalMediaModerationReasons(input.moderation, input.offer);
      output = { moderationReasons, checkedAt: (input.now ?? new Date()).toISOString() };
    }
    const completed = completeMediaJob(claimed, output);
    return {
      job: completed,
      reelStatus: nextReelStatusAfterMedia({
        source: claimed.type === "vip_render" ? "vip_generated" : "seller_upload",
        jobType: claimed.type,
        moderationReasons,
      }),
      moderationReasons,
    };
  } catch (error) {
    const failed = failMediaJob(
      claimed,
      error instanceof Error ? error.message : "reel_media_job_failed",
      input.now,
    );
    return {
      job: failed,
      reelStatus: failed.status === "dead" ? "rejected" : "quarantined",
      moderationReasons: failed.lastError ? [failed.lastError] : [],
    };
  }
}
