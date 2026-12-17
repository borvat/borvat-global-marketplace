import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  assertUploadIntentAllowed,
  buildQuarantineObjectPath,
  claimMediaJob,
  completeMediaJob,
  failMediaJob,
  finalMediaModerationReasons,
  REELS_PRIVATE_BUCKET,
  selectNextMediaJob,
  type MediaJobRecord,
  type UploadIntentRequest,
} from "../src/lib/reels/media";
import { buildVipGenerationPlan } from "../src/lib/reels/generation";
import {
  buildSellerMediaJobs,
  buildVipRenderJobs,
  disabledCaptionVoiceMusicAdapters,
  processMediaJob,
} from "../src/lib/reels/worker";

const checksum = "a".repeat(64);
const offer = {
  id: "product-1",
  sellerId: "seller-a",
  title: "Organizer",
  priceCents: 1495,
  stock: 5,
  isActive: true,
  imageUrl: "https://example.invalid/p.jpg",
  highlights: ["Nine compartments"],
  approvedClaims: ["Nine compartments"],
  offerId: "offer-1",
  skuId: "sku-1",
  variantName: "Grey",
  packQuantity: 2,
  commerceSellerId: "commerce-a",
  offerState: "published" as const,
};
const request: UploadIntentRequest = {
  actorSellerId: "seller-a",
  commerceSellerId: "commerce-a",
  productId: "product-1",
  offerId: "offer-1",
  skuId: "sku-1",
  variantName: "Grey",
  packQuantity: 2,
  priceCentsSnapshot: 1495,
  title: "Organizer",
  caption: "Nine compartments",
  rightsConsent: true,
  idempotencyKey: "upload-1",
  fileName: "reel.mp4",
  contentType: "video/mp4",
  sizeBytes: 1024,
  checksumSha256: checksum,
  durationSeconds: 20,
  width: 1080,
  height: 1920,
};
const job: MediaJobRecord = {
  id: "job-1",
  reelId: "reel-1",
  uploadIntentId: "intent-1",
  sellerId: "seller-a",
  type: "transcode",
  variant: null,
  status: "queued",
  attempts: 0,
  maxAttempts: 2,
  availableAt: "2026-12-17T00:00:00.000Z",
  lockedAt: null,
  lockedBy: null,
  idempotencyKey: "reel-1:transcode:seller:abc",
  input: {},
  output: null,
  lastError: null,
};

test("upload authorization and limits fail closed", () => {
  assert.doesNotThrow(() => assertUploadIntentAllowed(request, offer, ["commerce-a"]));
  assert.throws(
    () =>
      assertUploadIntentAllowed({ ...request, actorSellerId: "seller-b" }, offer, ["commerce-a"]),
    /another_sellers/,
  );
  assert.throws(() => assertUploadIntentAllowed(request, offer, []), /not_provisioned/);
  assert.throws(
    () =>
      assertUploadIntentAllowed({ ...request, contentType: "text/html" }, offer, ["commerce-a"]),
    /content_type/,
  );
  assert.throws(
    () =>
      assertUploadIntentAllowed({ ...request, sizeBytes: 101 * 1024 * 1024 }, offer, [
        "commerce-a",
      ]),
    /too_large/,
  );
  assert.throws(
    () => assertUploadIntentAllowed({ ...request, durationSeconds: 61 }, offer, ["commerce-a"]),
    /duration/,
  );
  assert.throws(
    () =>
      assertUploadIntentAllowed({ ...request, width: 1920, height: 1080 }, offer, ["commerce-a"]),
    /dimensions/,
  );
  assert.equal(
    buildQuarantineObjectPath({
      sellerId: "seller-a",
      intentId: "intent-1",
      contentType: "video/mp4",
    }),
    "seller-a/quarantine/intent-1/source.mp4",
  );
});

test("media jobs are idempotent, retry with backoff, then dead", () => {
  const jobs = buildSellerMediaJobs({
    reelId: "reel-1",
    uploadIntentId: "intent-1",
    sellerId: "seller-a",
    sourcePath: "seller-a/quarantine/intent-1/source.mp4",
    sourceChecksum: checksum,
    now: "2026-12-17T00:00:00.000Z",
  });
  assert.deepEqual(
    jobs.map((j) => j.type),
    ["transcode", "poster", "final_moderation"],
  );
  assert.equal(new Set(jobs.map((j) => j.idempotencyKey)).size, 3);
  const claimed = claimMediaJob(job, "worker-1", new Date("2026-12-17T00:00:00.000Z"));
  const completed = completeMediaJob(claimed, { ok: true });
  assert.equal(completeMediaJob(completed, { ok: false }), completed);
  const retry = failMediaJob(claimed, "temporary", new Date("2026-12-17T00:00:00.000Z"));
  assert.equal(retry.status, "retry");
  assert.equal(retry.availableAt, "2026-12-17T00:00:30.000Z");
  const claimed2 = claimMediaJob(retry, "worker-1", new Date("2026-12-17T00:00:30.000Z"));
  assert.equal(failMediaJob(claimed2, "again").status, "dead");
});

test("final moderation checks rights, scan, offer, price and claims", () => {
  const reasons = finalMediaModerationReasons(
    {
      title: "WhatsApp me",
      caption: "Best",
      rightsConsent: false,
      musicRights: "unknown",
      voiceRights: "owned",
      claimedBenefits: ["Best"],
      media: {
        fileName: "reel.mp4",
        contentType: "video/mp4",
        sizeBytes: 1024,
        checksumSha256: checksum,
        durationSeconds: 20,
        width: 1080,
        height: 1920,
        bucket: "public",
        objectPath: "seller-b/reel.mp4",
        checksumVerified: false,
        malwareScan: "unknown",
      },
      reelOffer: {
        productId: "product-1",
        offerId: "offer-1",
        skuId: "sku-1",
        priceCentsSnapshot: 1295,
      },
    },
    offer,
  );
  for (const expected of [
    "media_bucket_not_private",
    "media_seller_path_mismatch",
    "media_checksum_unverified",
    "media_scan_not_passed",
    "rights_consent_missing",
    "music_rights_unknown",
    "external_contact_forbidden",
    "price_changed",
    "unapproved_claim:Best",
  ])
    assert.ok(reasons.includes(expected), expected);
});

test("VIP jobs require three variants and disabled adapters fail closed", async () => {
  const drafts = (["introduction", "real_use", "pre_purchase_question"] as const).map(
    (variant) => ({
      sellerId: "seller-a",
      commerceSellerId: "commerce-a",
      productId: "product-1",
      offerId: "offer-1",
      skuId: "sku-1",
      variantName: "Grey",
      packQuantity: 2,
      source: "vip_generated" as const,
      variant,
      status: "queued_generation" as const,
      title: "Organizer",
      caption: "Nine compartments. شوف المنتج على بورفات.",
      script: "Nine compartments. شوف المنتج على بورفات.",
      posterUrl: null,
      priceCentsSnapshot: 1495,
      rightsConsent: true as const,
      generationInput: {
        approvedTitle: "Organizer",
        approvedHighlights: ["Nine compartments"],
        approvedClaims: ["Nine compartments"],
        closing: "شوف المنتج على بورفات" as const,
      },
    }),
  );
  const jobs = buildVipRenderJobs({
    batchId: "batch-1",
    drafts,
    reelIdsByVariant: { introduction: "r1", real_use: "r2", pre_purchase_question: "r3" },
    now: "2026-12-17T00:00:00.000Z",
  });
  assert.equal(jobs.length, 3);
  assert.ok(
    jobs.every(
      (j) => j.type === "vip_render" && (j.input.music as { enabled: boolean }).enabled === false,
    ),
  );
  await assert.rejects(
    () => disabledCaptionVoiceMusicAdapters().music({ mood: "calm", durationSeconds: 20 }),
    /adapter_disabled:music/,
  );
  const result = await processMediaJob({
    job: { ...jobs[0], id: "job-vip" },
    workerId: "w",
    offer,
    now: new Date("2026-12-17T00:00:00.000Z"),
  });
  assert.equal(result.job.status, "retry");
  assert.equal(result.reelStatus, "quarantined");
  assert.match(result.moderationReasons[0], /vip_renderer/);
});

test("VIP render success goes to pending_review, never published", async () => {
  const draft = {
    sellerId: "seller-a",
    commerceSellerId: "commerce-a",
    productId: "product-1",
    offerId: "offer-1",
    skuId: "sku-1",
    variantName: "Grey",
    packQuantity: 2,
    source: "vip_generated" as const,
    variant: "introduction" as const,
    status: "queued_generation" as const,
    title: "Organizer",
    caption: "Nine compartments. شوف المنتج على بورفات.",
    script: "Nine compartments. شوف المنتج على بورفات.",
    posterUrl: null,
    priceCentsSnapshot: 1495,
    rightsConsent: true as const,
    generationInput: {
      approvedTitle: "Organizer",
      approvedHighlights: ["Nine compartments"],
      approvedClaims: ["Nine compartments"],
      closing: "شوف المنتج على بورفات" as const,
    },
  };
  const [vipJob] = buildVipRenderJobs({
    batchId: "batch-2",
    drafts: [
      draft,
      { ...draft, variant: "real_use" },
      { ...draft, variant: "pre_purchase_question" },
    ],
    reelIdsByVariant: { introduction: "r1", real_use: "r2", pre_purchase_question: "r3" },
    now: "2026-12-17T00:00:00.000Z",
  });
  const result = await processMediaJob({
    job: { ...vipJob, id: "job-vip-2" },
    workerId: "w",
    offer,
    now: new Date("2026-12-17T00:00:00.000Z"),
    renderer: {
      render: async (input) => ({
        objectPath: input.outputPath,
        posterPath: input.posterPath,
        captionsPath: input.captionsPath,
        transcript: input.draft.script,
        durationSeconds: 20,
        width: 1080,
        height: 1920,
        sizeBytes: 2048,
        checksumSha256: checksum,
        musicRights: "none",
        voiceRights: "none",
      }),
    },
  });
  assert.equal(result.job.status, "succeeded");
  assert.equal(result.reelStatus, "pending_review");
  assert.equal(REELS_PRIVATE_BUCKET, "borvat-reels-private");
});

test("VIP entitlement/monthly limit and three approved variants", () => {
  const entitlement = {
    sellerId: "seller-a",
    tier: "vip" as const,
    monthlyGenerationLimit: 3,
    generationsUsedThisMonth: 0,
    active: true,
  };
  const drafts = buildVipGenerationPlan({ actorSellerId: "seller-a", product: offer, entitlement });
  assert.deepEqual(
    drafts.map((d) => d.variant),
    ["introduction", "real_use", "pre_purchase_question"],
  );
  assert.throws(
    () =>
      buildVipGenerationPlan({
        actorSellerId: "seller-a",
        product: offer,
        entitlement: { ...entitlement, generationsUsedThisMonth: 1 },
      }),
    /monthly_limit/,
  );
  assert.throws(
    () => buildVipGenerationPlan({ actorSellerId: "seller-b", product: offer, entitlement }),
    /another_sellers/,
  );
});

test("storage.objects RLS enablement is owner-safe and fail-closed", () => {
  const migration = readFileSync(
    new URL(
      "../supabase/migrations/20261217061000_borvat_reels_media_pipeline.sql",
      import.meta.url,
    ),
    "utf8",
  );

  // Supabase normally enables RLS on storage.objects before migrations and
  // owns the table as supabase_storage_admin. The migration must inspect the
  // current state and skip the ALTER when it would be a no-op for a
  // non-owner role, instead of failing with 42501.
  assert.match(migration, /select c\.relrowsecurity/);
  assert.match(migration, /if not coalesce\(v_storage_objects_rls, false\) then/);
  assert.doesNotMatch(migration, /^\s*alter table storage\.objects enable row level security;/im);

  // If RLS is off and the migration role cannot enable it, abort rather
  // than create ineffective policies on private storage objects.
  assert.match(migration, /when insufficient_privilege then/);
  assert.match(migration, /storage\.objects row level security must be enabled by its owner/);
});

test("ordinary upload at queue head does not block VIP lane claim", () => {
  const ordinary = { ...job, id: "ordinary-first", type: "transcode" as const };
  const vip = {
    ...job,
    id: "vip-second",
    type: "vip_render" as const,
    variant: "introduction" as const,
    availableAt: "2026-12-17T00:00:01.000Z",
  };
  const now = new Date("2026-12-17T00:00:02.000Z");
  assert.equal(selectNextMediaJob([ordinary, vip], "vip_render", now)?.id, "vip-second");
  assert.equal(selectNextMediaJob([ordinary, vip], "seller_upload", now)?.id, "ordinary-first");
  const migration = readFileSync(
    new URL(
      "../supabase/migrations/20261217170000_borvat_reels_media_queue_lanes.sql",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(migration, /p_lane = 'vip_render' and job_type = 'vip_render'/);
  assert.match(migration, /p_lane = 'seller_upload' and job_type in/);
  assert.match(migration, /for update skip locked/);
});
