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
