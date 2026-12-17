#!/usr/bin/env node
// BORVAT reel channel-sync worker — DRY-RUN ONLY.
// Claims reel_sync_jobs through service-role RPCs, builds the exact
// Facebook/Instagram/YouTube/TikTok payload, and completes the job as
// dry_run. It never calls a channel API and never publishes. Any mode
// other than dry-run fails closed before claiming work.
// Server-only env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
// SUPABASE_PUBLISHABLE_KEY. Channel credential env names are placeholders
// for a future approved publish step; values are never read here.
const CHANNEL_FIELDS = {
  facebook: (job) => ({ description: job.caption, published: "false" }),
  instagram: (job) => ({ media_type: "REELS", caption: job.caption, share_to_feed: "false" }),
  youtube: (job, reel) => ({
    title: reel.title,
    description: job.caption,
    privacyStatus: "private",
  }),
  tiktok: (job) => ({ caption: job.caption, privacy_level: "SELF_ONLY" }),
};
export const CREDENTIAL_ENV = {
  facebook: ["BORVAT_FACEBOOK_PAGE_ID", "BORVAT_FACEBOOK_PAGE_ACCESS_TOKEN"],
  instagram: ["BORVAT_INSTAGRAM_ACCOUNT_ID", "BORVAT_INSTAGRAM_ACCESS_TOKEN"],
  youtube: ["BORVAT_YOUTUBE_CHANNEL_ID", "BORVAT_YOUTUBE_OAUTH_REFRESH_TOKEN"],
  tiktok: ["BORVAT_TIKTOK_ACCOUNT_ID", "BORVAT_TIKTOK_ACCESS_TOKEN"],
};
export function assertDryRun(mode) {
  const value = (mode ?? "dry-run").trim().toLowerCase();
  if (value !== "dry-run") throw new Error(`reel_sync_publish_not_enabled:${value}`);
  return value;
}
export function dryRunPayload(job, reel) {
  if (!CHANNEL_FIELDS[job.channel]) throw new Error(`reel_sync_channel_invalid:${job.channel}`);
  if (reel.status !== "published") throw new Error("only_published_reels_can_sync");
  if (job.seller_id !== reel.seller_id || job.reel_id !== reel.id) {
    throw new Error("reel_sync_seller_mismatch");
  }
  return {
    channel: job.channel,
    dryRun: true,
    publish: false,
    sellerId: job.seller_id,
    reelId: job.reel_id,
    trackingCode: job.tracking_code,
    productUrl: job.product_url,
    caption: job.caption,
    mediaObjectPath: reel.media_object_path ?? null,
    credentialEnv: CREDENTIAL_ENV[job.channel],
    credentialConfigured: CREDENTIAL_ENV[job.channel].map((name) => Boolean(process.env[name])),
    channelFields: CHANNEL_FIELDS[job.channel](job, reel),
  };
}
function env(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`reel_sync_env_missing:${name}`);
  return value;
}
async function api(path, body) {
  const base = env("SUPABASE_URL").replace(/\/$/, "");
  const response = await fetch(`${base}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      apikey: env("SUPABASE_PUBLISHABLE_KEY"),
      Authorization: `Bearer ${env("SUPABASE_SERVICE_ROLE_KEY")}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${path} HTTP ${response.status}: ${text.slice(0, 500)}`);
  return text ? JSON.parse(text) : null;
}
export async function runOnce(workerId = "borvat-reel-channel-sync") {
  assertDryRun(process.env.BORVAT_REEL_SYNC_MODE);
  const job = await api("/rest/v1/rpc/claim_reel_sync_job", { p_worker_id: workerId });
  if (!job?.id) return { claimed: false };
  if (job.status === "skipped") return { claimed: true, jobId: job.id, status: "skipped" };
  try {
    const reels = await api(
      `/rest/v1/product_reels?id=eq.${job.reel_id}&select=id,seller_id,status,title,media_object_path`,
    );
    const reel = reels?.[0];
    if (!reel) throw new Error("reel_not_found");
    const payload = dryRunPayload(job, reel);
    const done = await api("/rest/v1/rpc/complete_reel_sync_dry_run", {
      p_job_id: job.id,
      p_worker_id: workerId,
      p_payload: payload,
    });
    return { claimed: true, jobId: job.id, channel: job.channel, status: done.status, payload };
  } catch (error) {
    const failed = await api("/rest/v1/rpc/fail_reel_sync_job", {
      p_job_id: job.id,
      p_worker_id: workerId,
      p_error: String(error.message ?? error),
    });
    return {
      claimed: true,
      jobId: job.id,
      channel: job.channel,
      status: failed.status,
      error: String(error.message ?? error),
    };
  }
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const max = Number(process.env.BORVAT_REEL_SYNC_MAX_JOBS ?? 20);
  const results = [];
  for (let i = 0; i < max; i += 1) {
    const result = await runOnce(process.env.BORVAT_REEL_SYNC_WORKER_ID ?? undefined);
    results.push(result);
    if (!result.claimed) break;
  }
  console.log(JSON.stringify(results, null, 2));
}
