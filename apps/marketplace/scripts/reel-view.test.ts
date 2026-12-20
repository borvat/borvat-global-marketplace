import { test } from "node:test";
import assert from "node:assert/strict";
import { sample, supabase } from "../../../scripts/commerce-integration/route-fixture/sample.mjs";
import { mediaRequest, signPublicClips } from "../src/lib/reels/published-media";
import { assertVipChoice } from "../src/lib/reels/generation";
import { vipIdempotencyKey } from "../src/lib/reels/vip";

const first = "a1425df4-4d7f-4e1b-943f-c020ab9c5e74";
const second = "b2dc8430-284c-4da6-8adc-4c1823c7254a";
const now = Date.parse("2026-12-20T12:00:00Z");
const before = new Date(now - 60000).toISOString();
const clips = [first, second].map((id) => ({ id, updatedAt: before }));
const data = { clips, rankForProduct: "p0" };
const initial = structuredClone(sample.tables);
const signs = [];
const db = {
  ...supabase,
  storage: {
    from(bucket) {
      assert.equal(bucket, "borvat-reels-private");
      return {
        async createSignedUrl(path, expires) {
          signs.push({ path, expires });
          return { data: { signedUrl: "test-" + signs.length }, error: null };
        },
      };
    },
  },
};
const t = sample.tables;
test.beforeEach(() => {
  signs.length = 0;
  Object.assign(t, structuredClone(initial));
  t.product_reels = clips.map(({ id }) => ({
    ...initial.product_reels[0],
    id,
    updated_at: before,
    media_state: "ready_for_review",
    media_bucket: "borvat-reels-private",
    media_object_path: `seller-a/processed/${id}/reel.mp4`,
    poster_object_path: `seller-a/processed/${id}/poster.jpg`,
    offer_state: "published",
    stock_quantity: 3,
    current_price_cents: 1295,
    offer_state_checked_at: before,
  }));
  t.reel_approved_offers[0].approved_until = new Date(now + 42100).toISOString();
  t.reel_events = [
    { reel_id: first, event_type: "view" },
    { reel_id: second, event_type: "product_click" },
  ];
  t.reel_order_attributions = [{ reel_id: second, order_id: "private" }];
  sample.log.length = 0;
  sample.failReads = "";
});
const serve = () => signPublicClips(db, mediaRequest(data), () => now);
test("bound, dated public requests reject missing, repeated and excessive selectors", () => {
  assert.deepEqual(mediaRequest(data), data);
  for (const input of [
    {},
    { clips: "invalid" },
    { clips: [{}] },
    { clips: [{ ...clips[0], id: "not-an-id" }] },
    { clips: [{ id: first, updatedAt: "2026-12-20" }] },
    { clips: [clips[0], clips[0]] },
    { clips: Array(31).fill(clips[0]) },
    { ...data, extra: "value" },
  ]) {
    assert.throws(() => mediaRequest(input));
  }
});
test("private metrics only affect ordering of eligible clips for one product", async () => {
  const answer = await serve();
  assert.equal(answer[second].rank, 0);
  assert.equal(answer[first].rank, 1);
  assert.deepEqual(Object.keys(answer[first]).sort(), [
    "lifetimeMs",
    "mediaUrl",
    "posterUrl",
    "rank",
    "validUntil",
  ]);
  assert.equal(answer[first].validUntil, now + 42000);
  assert.equal(answer[first].lifetimeMs, 42000);
  assert.equal(signs.length, 4);
  assert.ok(signs.every((s) => s.expires === 42));
  assert.doesNotMatch(
    JSON.stringify(answer),
    /private|order|click|seller|session|views|attribution/i,
  );
  assert.ok(sample.log.every((r) => !r.fields.includes("*")));
  sample.log.length = 0;
  await signPublicClips(db, { clips }, () => now);
  assert.ok(
    sample.log.every((r) => r.name !== "reel_events" && r.name !== "reel_order_attributions"),
  );
});
test("absent or incomplete metrics preserve the original order and never misrank a partial sample", async () => {
  sample.failReads = "reel_events";
  assert.equal((await serve())[first].rank, 0);
  sample.failReads = "";
  t.reel_events = Array(1001).fill({ reel_id: second, event_type: "product_click" });
  assert.equal((await serve())[first].rank, 0);
});
test("no URL or event query for withdrawn, expired, changed, ambiguous or unavailable approvals", async () => {
  for (const [table, change] of [
    ["reel_approved_offers", { approved_until: before }],
    ["reel_approved_offers", { approved_until: new Date(now + 990).toISOString() }],
    ["reel_approved_offers", { offer_state: "review" }],
    ["reel_approved_offers", { seller_id: "seller-b" }],
    ["reel_approved_offers", { price_cents: 1400 }],
    ["reel_approved_offers", { pack_quantity: 1 }],
    ["seller_commerce_identities", { active: false }],
    ["offer_inventory_public", { available_quantity: 0 }],
  ]) {
    const row = t[table][0];
    t[table][0] = { ...row, ...change };
    assert.deepEqual(await serve(), {});
    t[table][0] = row;
  }
  t.reel_approved_offers.push({ ...t.reel_approved_offers[0] });
  assert.deepEqual(await serve(), {});
  t.reel_approved_offers.pop();
  sample.failReads = "offer_inventory_public";
  assert.deepEqual(await serve(), {});
  assert.equal(signs.length, 0);
  assert.ok(
    sample.log.every((r) => r.name !== "reel_events" && r.name !== "reel_order_attributions"),
  );
});
test("a stale card, unsafe caption or unrelated shop cannot acquire a fresh token", async () => {
  for (const change of [
    { rights_consent: false },
    { updated_at: new Date(now).toISOString() },
    { commerce_seller_id: "shop-b" },
    { caption: "test@example.invalid" },
    { caption: "" },
    { media_object_path: "seller-b/processed/clip/reel.mp4" },
  ]) {
    const row = t.product_reels[0];
    t.product_reels[0] = { ...row, ...change };
    assert.deepEqual(Object.keys(await serve()), [second]);
    t.product_reels[0] = row;
  }
  assert.deepEqual(await signPublicClips(db, { ...data, rankForProduct: "other" }, () => now), {});
  assert.ok(signs.every((s) => s.path.includes(second)));
});
test("explicit VIP approval is limited to this seller, offer and three Arabic concepts", () => {
  const key = vipIdempotencyKey("seller-a", "o1");
  const choice = { language: "ar", count: 3, rightsConsent: true };
  const verify = (c = choice, k = key) => assertVipChoice(c, k, "seller-a", "o1");
  assert.doesNotThrow(() => verify());
  for (const c of [
    null,
    {},
    { ...choice, count: 2 },
    { ...choice, language: "fr" },
    { ...choice, rightsConsent: false },
  ])
    assert.throws(() => verify(c));
  assert.throws(() => verify(choice, vipIdempotencyKey("seller-b", "o1")));
});
