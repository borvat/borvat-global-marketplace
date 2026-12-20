import assert from "node:assert/strict";
import test from "node:test";
import { clipPage, readEntitlement, verifiedOffer } from "../src/lib/reels/approved";
import { selection } from "../src/lib/reels/availability";
import { assertUploadIntentAllowed, type UploadIntentRequest } from "../src/lib/reels/media";
import { assertIssued, completionFacts } from "../src/lib/reels/upload-proof";
import { buildVipGenerationPlan } from "../src/lib/reels/generation";
import { sample, supabase } from "../../../scripts/commerce-integration/route-fixture/sample.mjs";
const buyer = "seller-a";
const { tables } = sample;
const initial = structuredClone(tables);
test.beforeEach(() => {
  sample.account(buyer);
  sample.log.length = 0;
  sample.failReads = "";
  Object.assign(tables, structuredClone(initial));
});
test("registry viewer filters by both owner and active shop before listing available approvals", async () => {
  const page = await clipPage(supabase, buyer, 0);
  assert.deepEqual(
    page.offers.map((r) => r.offerId),
    ["o1", "o2"],
  );
  assert.ok(page.vip);
  assert.equal(page.offers[0].stock, 2);
  for (const call of sample.log.filter((c) => c.name !== "offer_inventory_public")) {
    assert.ok(call.tests.some(([op, k, v]) => op === "eq" && k === "seller_id" && v === buyer));
    assert.ok(!call.fields.includes("*"));
  }
  assert.deepEqual((await clipPage(supabase, "another", 0)).offers, []);
  assert.equal((await clipPage(supabase, "seller-b", 0)).vip, false);
  await assert.rejects(clipPage(supabase, buyer, -1));
  sample.failReads = "offer_inventory_public";
  await assert.rejects(clipPage(supabase, buyer, 0), /inventory_unavailable/);
});
test("offer recheck on server ignores page copy and rejects changed identity, approval, SKU, price or stock", async () => {
  const [offer] = (await clipPage(supabase, buyer, 0)).offers;
  const key = selection(offer);
  const confirmed = await verifiedOffer(supabase, buyer, {
    ...key,
    title: "ignored",
  } as typeof key);
  assert.equal(confirmed.title, "Beker");
  await assert.rejects(verifiedOffer(supabase, "seller-b", key), /seller_required/);
  await assert.rejects(verifiedOffer(supabase, buyer, { ...key, packQuantity: 1 }), /mismatch/);
  for (const [table, change] of [
    ["seller_commerce_identities", { active: false }],
    ["reel_approved_offers", { approved_until: "2020-12-01T00:00:00Z" }],
    ["reel_approved_offers", { sku_id: "other" }],
    ["offer_inventory_public", { variant_name: "another" }],
    ["offer_inventory_public", { price_cents: 1296 }],
    ["offer_inventory_public", { available_quantity: 0 }],
  ] as const) {
    Object.assign(tables[table][0], change);
    await assert.rejects(verifiedOffer(supabase, buyer, key));
    Object.assign(tables, structuredClone(initial));
  }
});
test("generation permission is tied to the correct account, active window and three remaining variants", async () => {
  const [offer] = (await clipPage(supabase, buyer, 0)).offers;
  const entry = tables.seller_reel_entitlements[0];
  const entitlement = await readEntitlement(supabase, buyer);
  assert.ok(entitlement);
  assert.throws(
    () =>
      buildVipGenerationPlan({
        actorSellerId: buyer,
        product: offer,
        entitlement: { ...entitlement, sellerId: "seller-b" },
      }),
    /vip_entitlement_required/,
  );
  for (const change of [
    { active: "true" },
    { tier: "other" },
    { generations_used_this_month: 1 },
    { current_period_end: "2020-01-01T00:00:00Z" },
    { current_period_start: "invalid" },
    { current_period_start: "2031-01-01T00:00:00Z" },
  ]) {
    Object.assign(entry, initial.seller_reel_entitlements[0], change);
    assert.equal(await readEntitlement(supabase, buyer), null);
  }
});
test("issue and completion check quarantine path, account, file and immutable submission before accepting a retry", async () => {
  const [offer] = (await clipPage(supabase, buyer, 0)).offers;
  const key = selection(offer);
  const request: UploadIntentRequest = {
    ...key,
    actorSellerId: buyer,
    title: "Beker",
    caption: "Glas",
    rightsConsent: true,
    fileName: "sample.mp4",
    contentType: "video/mp4",
    width: 360,
    height: 640,
    durationSeconds: 12,
    sizeBytes: 128,
    checksumSha256: "a".repeat(64),
    idempotencyKey: "upload-1",
  };
  const intent = {
    ...tables.reel_approved_offers[0],
    id: "i",
    title: "Beker",
    caption: "Glas",
    rights_consent: true,
    file_name: "sample.mp4",
    size_bytes: 128,
    content_type: "video/mp4",
    price_cents_snapshot: 1295,
    object_path: "seller-a/quarantine/i/source.mp4",
    duration_seconds: 12,
    width: 360,
    height: 640,
    idempotency_key: "upload-1",
    reel_id: null,
    checksum_sha256: "a".repeat(64),
    bucket: "borvat-reels-private",
    status: "issued",
    expires_at: "2035-01-01T00:00:00Z",
  };
  const facts = { intentId: "i", sizeBytes: 128, checksumSha256: request.checksumSha256 };
  assert.doesNotThrow(() => assertIssued(intent, offer, request));
  assert.equal(completionFacts(intent, buyer, facts).packQuantity, 2);
  for (const bad of [
    { object_path: "seller-b/quarantine/i/source.mp4" },
    { checksum_sha256: "b".repeat(64) },
    { size_bytes: 32 },
    { status: "expired" },
    { expires_at: "bad" },
    { rights_consent: false },
    { bucket: "public" },
  ]) {
    assert.throws(() => assertIssued({ ...intent, ...bad }, offer, request));
    assert.throws(() => completionFacts({ ...intent, ...bad }, buyer, facts));
  }
  assert.throws(() => completionFacts(intent, "seller-b", facts));
  assert.throws(() =>
    assertIssued({ ...intent, caption: "Edited after approval" }, offer, request),
  );
  for (const values of [
    { durationSeconds: NaN },
    { width: 360.1 },
    { rightsConsent: "true" },
    { caption: "name (at) example dot nl" },
  ]) {
    assert.throws(() =>
      assertUploadIntentAllowed({ ...request, ...values } as UploadIntentRequest, offer, [
        "shop-a",
      ]),
    );
  }
});
