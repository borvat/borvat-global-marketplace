import type { ProductReel, ReelChannel } from "./domain";

export interface ReelSyncJob {
  reelId: string;
  sellerId: string;
  productId: string;
  offerId: string;
  channel: ReelChannel;
  status: "queued" | "skipped" | "published" | "failed";
  trackingCode: string;
  productUrl: string;
  caption: string;
  idempotencyKey: string;
}

export interface ReelChannelAdapter {
  channel: ReelChannel;
  publish(
    job: ReelSyncJob,
    reel: ProductReel,
  ): Promise<{ externalId: string; externalUrl: string }>;
}

/** Safe default: adapters are injected only after account/permission approval. */
export class DisabledReelChannelAdapter implements ReelChannelAdapter {
  channel: ReelChannel;
  constructor(channel: ReelChannel) {
    this.channel = channel;
  }
  async publish(): Promise<never> {
    throw new Error(`reel_sync_disabled:${this.channel}`);
  }
}

export function buildSyncJobs(input: {
  reel: ProductReel;
  origin: string;
  channels?: ReelChannel[];
}): ReelSyncJob[] {
  if (input.reel.status !== "published") throw new Error("only_published_reels_can_sync");
  const channels = input.channels ?? ["facebook", "instagram", "youtube", "tiktok"];
  return channels.map((channel) => {
    const trackingCode = `reel_${input.reel.id}_${channel}`;
    const productUrl = `${input.origin.replace(/\/$/, "")}/product/${input.reel.productId}?offer=${encodeURIComponent(input.reel.offerId)}&utm_source=${channel}&utm_medium=reel&utm_campaign=${trackingCode}`;
    return {
      reelId: input.reel.id,
      sellerId: input.reel.sellerId,
      productId: input.reel.productId,
      offerId: input.reel.offerId,
      channel,
      status: "queued",
      trackingCode,
      productUrl,
      caption: `${input.reel.caption}\n${productUrl}`,
      idempotencyKey: `${input.reel.id}:${channel}:${input.reel.updatedAt}`,
    };
  });
}

export const REEL_SYNC_CREDENTIAL_ENV: Record<ReelChannel, string[]> = {
  facebook: ["BORVAT_FACEBOOK_PAGE_ID", "BORVAT_FACEBOOK_PAGE_ACCESS_TOKEN"],
  instagram: ["BORVAT_INSTAGRAM_ACCOUNT_ID", "BORVAT_INSTAGRAM_ACCESS_TOKEN"],
  youtube: ["BORVAT_YOUTUBE_CHANNEL_ID", "BORVAT_YOUTUBE_OAUTH_REFRESH_TOKEN"],
  tiktok: ["BORVAT_TIKTOK_ACCOUNT_ID", "BORVAT_TIKTOK_ACCESS_TOKEN"],
};

export type ReelSyncMode = "dry-run";

/** Fail closed: publishing is not implemented in this MVP. */
export function assertReelSyncMode(mode: string | undefined): ReelSyncMode {
  const value = (mode ?? "dry-run").trim().toLowerCase();
  if (value !== "dry-run") throw new Error(`reel_sync_publish_not_enabled:${value}`);
  return "dry-run";
}

export interface ReelSyncDryRunPayload {
  channel: ReelChannel;
  dryRun: true;
  publish: false;
  sellerId: string;
  reelId: string;
  trackingCode: string;
  productUrl: string;
  caption: string;
  mediaObjectPath: string | null;
  credentialEnv: string[];
  channelFields: Record<string, string>;
}

/** Build the exact channel payload without any network call or credential. */
export function buildDryRunPayload(input: {
  job: ReelSyncJob;
  reel: ProductReel & { mediaObjectPath?: string | null };
}): ReelSyncDryRunPayload {
  const { job, reel } = input;
  if (reel.status !== "published") throw new Error("only_published_reels_can_sync");
  if (job.sellerId !== reel.sellerId || job.reelId !== reel.id) {
    throw new Error("reel_sync_seller_mismatch");
  }
  const channelFields: Record<string, string> =
    job.channel === "facebook"
      ? { description: job.caption, published: "false" }
      : job.channel === "instagram"
        ? { media_type: "REELS", caption: job.caption, share_to_feed: "false" }
        : job.channel === "youtube"
          ? { title: reel.title, description: job.caption, privacyStatus: "private" }
          : { caption: job.caption, privacy_level: "SELF_ONLY" };
  return {
    channel: job.channel,
    dryRun: true,
    publish: false,
    sellerId: job.sellerId,
    reelId: job.reelId,
    trackingCode: job.trackingCode,
    productUrl: job.productUrl,
    caption: job.caption,
    mediaObjectPath: reel.mediaObjectPath ?? null,
    credentialEnv: REEL_SYNC_CREDENTIAL_ENV[job.channel],
    channelFields,
  };
}

export class DryRunReelChannelAdapter implements ReelChannelAdapter {
  channel: ReelChannel;
  constructor(channel: ReelChannel) {
    this.channel = channel;
  }
  async publish(): Promise<never> {
    throw new Error(`reel_sync_dry_run_only:${this.channel}`);
  }
  dryRun(job: ReelSyncJob, reel: ProductReel): ReelSyncDryRunPayload {
    if (job.channel !== this.channel) throw new Error("reel_sync_channel_mismatch");
    return buildDryRunPayload({ job, reel });
  }
}
