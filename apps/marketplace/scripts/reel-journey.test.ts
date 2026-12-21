import assert from "node:assert/strict";
import test from "node:test";
import { publicStock, stockForSelection } from "../src/lib/inventory/public-stock";
import {
  eligibleReel,
  eligibleOffer,
  matchSelection,
  permittedFiles,
  selectableOffers,
} from "../src/lib/reels/availability";
import { scriptPreview } from "../src/lib/reels/script-preview";
import { approvedOfferFromTrustedRecord } from "../src/lib/reels/vip";
import { shoppableReelState } from "../src/lib/reels/shoppable";

const now = new Date("2026-12-20T13:00:00Z");
const before = "2026-12-19T13:00:00+01:00",
  after = "2026-12-21T11:00:00.123456+01:00";
const item = {
  seller_id: "seller",
  commerce_seller_id: "shop",
  product_id: "product",
  offer_id: "offer",
  sku_id: "sku",
  variant_name: "Blue",
  pack_quantity: 3,
};
const row = {
  ...item,
  price_cents: 1295,
  available_quantity: 2,
  offer_state: "published" as const,
  is_low_stock: true,
};
const approval = {
  ...item,
  title: "Beker",
  description: "Unapproved sales pitch",
  image_url: null,
  price_cents: 1295,
  stock_quantity: 3,
  offer_state: "published" as const,
  highlights: ["Not a verified claim"],
  approved_claims: ["Glas"],
  pre_purchase_answer: null,
  approved_at: before,
  approved_until: after,
};
const product = approvedOfferFromTrustedRecord(approval, "seller", now);
const stock = {
  commerceSellerId: "shop",
  productId: "product",
  offerId: "offer",
  skuId: "sku",
  variantName: "Blue",
  packQuantity: 3,
  priceCents: 1295,
  availableQuantity: 2,
  isLowStock: true,
  offerState: "published" as const,
};
const loaded = { status: "loaded" as const, requestedOfferIds: ["offer"], snapshots: [stock] };
const reel = {
  ...stock,
  sellerId: "seller",
  priceCentsSnapshot: 1295,
  id: "reel",
  title: "Beker",
  caption: "Glas",
  status: "published" as const,
  rightsConsent: true,
  moderationReasons: [],
  source: "seller_upload" as const,
  variant: null,
  mediaUrl: null,
  posterUrl: null,
  width: 720,
  height: 1280,
  durationSeconds: 8,
  createdAt: before,
  updatedAt: before,
};
test("read only strictly typed public stock, with no private fields", () => {
  assert.deepEqual(publicStock(row), stock);
  for (const change of [
    { offer_state: "draft" },
    { offer_state: undefined },
    { pack_quantity: "3" },
    { variant_name: null },
    { price_cents: null },
    { available_quantity: 0.2 },
    { is_low_stock: "false" },
    { sku_id: " " },
  ])
    assert.equal(publicStock({ ...row, ...change }), null);
});
test("no video promotion on unconfirmed, ambiguous, stale or mismatched stock", () => {
  assert.deepEqual(stockForSelection(reel, loaded), stock);
  assert.ok(eligibleReel(reel, loaded));
  for (const resolution of [
    { ...loaded, status: "unavailable" as const },
    { ...loaded, status: "loading" as const },
    { ...loaded, requestedOfferIds: [] },
    { ...loaded, snapshots: [stock, stock] },
    { ...loaded, snapshots: [] },
  ]) {
    assert.equal(eligibleReel(reel, resolution), false);
  }
  for (const change of [
    { commerceSellerId: "other" },
    { offerId: "other" },
    { skuId: "other" },
    { productId: "other" },
    { variantName: "Red" },
    { packQuantity: 2 },
    { priceCents: 1300 },
    { availableQuantity: 0 },
  ]) {
    assert.equal(eligibleReel(reel, { ...loaded, snapshots: [{ ...stock, ...change }] }), false);
  }
  for (const change of [
    { status: "pending_review" as const },
    { moderationReasons: ["pending"] },
    { rightsConsent: false },
  ])
    assert.equal(eligibleReel({ ...reel, ...change }, loaded), false);
});
test("no implicit alias or replacement even in the isolated reel adapter", () => {
  const option = {
    id: "offer",
    productId: "product",
    sellerId: "shop",
    sellerName: "Store",
    skuId: "sku",
    variant: "Blue",
    packQuantity: 3,
    priceCents: 1295,
    availabilityExample: 2,
    state: "published" as const,
  };
  const check = (offers: (typeof option)[]) =>
    shoppableReelState({ reel, offers, selectedOfferId: "offer" });
  assert.ok(check([option]).visible);
  assert.ok(!check([option, option]).visible);
  for (const data of [
    { sellerId: "other" },
    { skuId: "other" },
    { variant: "Red" },
    { packQuantity: 1 },
  ]) {
    assert.ok(!check([{ ...option, ...data }]).visible);
  }
});
test("only the owner's active identity, current approval and exact inventory can back a clip", () => {
  const select = (a: (typeof approval)[], ids = ["shop"], who = "seller") =>
    selectableOffers(a, who, ids, loaded, now);
  assert.deepEqual(select([approval]), [{ ...product, stock: 2 }]);
  assert.deepEqual(select([approval], ["other"]), []);
  assert.deepEqual(select([approval], ["shop"], "other"), []);
  assert.deepEqual(select([approval, approval]), []);
  for (const change of [
    { approved_until: before },
    { stock_quantity: 0 },
    { offer_state: "draft" },
    { pack_quantity: 2 },
    { commerce_seller_id: "other" },
  ]) {
    assert.deepEqual(select([{ ...approval, ...change } as typeof approval]), []);
  }
  assert.ok(eligibleOffer(product, loaded));
  assert.ok(!eligibleOffer(product, { ...loaded, status: "unavailable" }));
  assert.ok(matchSelection(reel, product));
  for (const data of [
    { sellerId: "other" },
    { variantName: "Red" },
    { packQuantity: 1 },
    { priceCentsSnapshot: 1395 },
    { commerceSellerId: "other" },
  ]) {
    assert.ok(!matchSelection({ ...reel, ...data }, product));
  }
});
test("public URLs can only come from each published, reviewed private output", () => {
  const fileFacts = {
    ...item,
    id: "reel",
    source: "seller_upload",
    variant: null,
    status: "published",
    media_state: "ready_for_review",
    media_bucket: "borvat-reels-private",
    media_object_path: "seller/processed/reel/reel.mp4",
    poster_object_path: "seller/processed/reel/poster.jpg",
    rights_consent: true,
    moderation_reasons: [],
    offer_state: "published",
    stock_quantity: 2,
    current_price_cents: 1295,
    price_cents_snapshot: 1295,
    offer_state_checked_at: before,
  };
  assert.deepEqual(permittedFiles(fileFacts, loaded, now), {
    video: fileFacts.media_object_path,
    poster: fileFacts.poster_object_path,
  });
  for (const change of [
    { media_bucket: "other" },
    { seller_id: "other" },
    { status: "draft" },
    { rights_consent: false },
    { media_object_path: "seller/quarantine/reel/source.mp4" },
    { media_state: "processing" },
    { moderation_reasons: ["review"] },
    { current_price_cents: 1296 },
    { offer_state_checked_at: after },
    { pack_quantity: 2 },
  ]) {
    assert.equal(permittedFiles({ ...fileFacts, ...change }, loaded, now), null);
  }
  assert.equal(
    permittedFiles(
      { ...fileFacts, poster_object_path: "other/processed/reel/poster.jpg" },
      loaded,
      now,
    )?.poster,
    null,
  );
  const vip = {
    ...fileFacts,
    source: "vip_generated",
    variant: "real_use",
    media_object_path: "seller/processed/reel/real_use/reel.mp4",
    poster_object_path: null,
  };
  assert.equal(permittedFiles(vip, loaded, now)?.video, vip.media_object_path);
});
test("market-language scripts preserve approved wording and pack, without making unsupported claims", () => {
  const seen = new Set<string>();
  for (const lang of ["nl", "fr", "de", "en", "ar"] as const) {
    const lines = scriptPreview(product, lang);
    assert.equal(lines.length, 3);
    seen.add(lines[0].text);
    assert.deepEqual(
      lines.map((v) => v.key),
      ["introduction", "real_use", "pre_purchase_question"],
    );
    for (const line of lines) {
      assert.doesNotMatch(
        line.text,
        /sales pitch|verified claim|free delivery|best price|undefined|https:|@/i,
      );
      assert.match(line.text, /Beker/);
      assert.match(line.text, /Blue/);
      assert.match(line.text, /3/);
    }
  }
  assert.equal(seen.size, 5);
  assert.throws(() => scriptPreview({ ...product, offerState: "draft" }, "nl"));
  assert.throws(() => scriptPreview({ ...product, title: "store@example.invalid" }, "nl"));
  assert.throws(() =>
    scriptPreview({ ...product, approvedClaims: ["https://example.invalid"] }, "fr"),
  );
  assert.throws(() => scriptPreview(product, "bad" as never));
});
