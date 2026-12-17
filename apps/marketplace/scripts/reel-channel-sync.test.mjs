import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assertDryRun, dryRunPayload, CREDENTIAL_ENV } from "./reel-channel-sync-worker.mjs";

const reel = {
  id: "r1",
  seller_id: "s1",
  status: "published",
  title: "Kettle",
  media_object_path: "s1/processed/r1/reel.mp4",
};
const job = (channel) => ({
  reel_id: "r1",
  seller_id: "s1",
  channel,
  tracking_code: `reel_r1_${channel}`,
  product_url: `https://borvat.example/product/p1?utm_source=${channel}`,
  caption: "Caption\nhttps://borvat.example/product/p1",
});

test("dry-run payloads for all channels never publish", () => {
  for (const channel of ["facebook", "instagram", "youtube", "tiktok"]) {
    const payload = dryRunPayload(job(channel), reel);
    assert.equal(payload.dryRun, true);
    assert.equal(payload.publish, false);
    assert.equal(payload.channel, channel);
    assert.deepEqual(payload.credentialEnv, CREDENTIAL_ENV[channel]);
    assert.match(payload.productUrl, new RegExp(`utm_source=${channel}`));
  }
  assert.equal(dryRunPayload(job("youtube"), reel).channelFields.privacyStatus, "private");
  assert.equal(dryRunPayload(job("tiktok"), reel).channelFields.privacy_level, "SELF_ONLY");
});

test("publish mode fails closed and seller mismatch is rejected", () => {
  assert.equal(assertDryRun(undefined), "dry-run");
  assert.throws(() => assertDryRun("publish"), /reel_sync_publish_not_enabled/);
  assert.throws(
    () => dryRunPayload(job("facebook"), { ...reel, seller_id: "s2" }),
    /seller_mismatch/,
  );
  assert.throws(
    () => dryRunPayload(job("facebook"), { ...reel, status: "pending_review" }),
    /only_published/,
  );
});

test("migration is approved-only, idempotent, retryable and service-only", () => {
  const sql = readFileSync(
    new URL("../supabase/migrations/20261217190000_borvat_reel_channel_sync.sql", import.meta.url),
    "utf8",
  );
  assert.match(sql, /reel_not_approved_for_channel_sync/);
  assert.match(sql, /on conflict \(idempotency_key\) do nothing/);
  assert.match(sql, /for update skip locked/);
  assert.match(sql, /status = 'dry_run'/);
  assert.match(sql, /attempts >= max_attempts then 'dead' else 'retry'/);
  assert.match(sql, /revoke execute on function public\.claim_reel_sync_job/);
  assert.doesNotMatch(sql, /access_token|refresh_token|client_secret/i);
});
