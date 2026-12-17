import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  assertCanLinkProduct,
  assertOfferSellable,
  assertVisitorEventType,
  buildTrackingEvent,
  sellerUploadStatus,
  canManageReel,
  moderateReel,
  rankScore,
  visibilityDecision,
  type ApprovedOfferSnapshot,
} from "../src/lib/reels/domain";
import { buildVipGenerationPlan } from "../src/lib/reels/generation";
import {
  aggregateReelMetrics,
  approvedOfferFromTrustedRecord,
  rankVipVariants,
  vipIdempotencyKey,
} from "../src/lib/reels/vip";
import { buildSyncJobs, DisabledReelChannelAdapter } from "../src/lib/reels/sync";

const product: ApprovedOfferSnapshot = {
  id: "product-1",
  sellerId: "seller-a",
  title: "Wardrobe organizer",
  description: "Nine compartments",
  priceCents: 1495,
  stock: 10,
  isActive: true,
  imageUrl: "https://example.invalid/product.jpg",
  highlights: ["Nine compartments"],
  approvedClaims: ["Nine compartments"],
  prePurchaseAnswer: "Check the 36 cm width before ordering.",
  offerId: "demo-offer-1",
  skuId: "sku-1",
  variantName: "Grey",
  packQuantity: 2,
  commerceSellerId: "commerce-seller-a",
  offerState: "published",
};

test("seller isolation: only the owning seller can link or manage a reel", () => {
  assert.equal(canManageReel("seller-a", { sellerId: "seller-a" }), true);
  assert.equal(canManageReel("seller-b", { sellerId: "seller-a" }), false);
  assert.throws(() => assertCanLinkProduct("seller-b", product), /another_sellers_product/);
});

test("moderation blocks rights, external contact, non-vertical media and unapproved claims", () => {
  const reasons = moderateReel(
    {
      title: "Call me on WhatsApp",
      caption: "Best in the world",
      mediaUrl: "https://example.invalid/reel.mp4",
      durationSeconds: 20,
      width: 1920,
      height: 1080,
      rightsConsent: false,
      claimedBenefits: ["Best in the world"],
    },
    product,
  );
  assert.ok(reasons.includes("rights_consent_missing"));
  assert.ok(reasons.includes("external_contact_forbidden"));
  assert.ok(reasons.includes("media_not_vertical"));
  assert.ok(reasons.some((reason) => reason.startsWith("unapproved_claim:")));
});

test("visibility stops on stock, inactive product and price change", () => {
  const reel = { status: "published" as const, priceCentsSnapshot: 1495 };
  assert.deepEqual(visibilityDecision(reel, product), { visible: true, reason: null });
  assert.equal(visibilityDecision(reel, { ...product, stock: 0 }).reason, "out_of_stock");
  assert.equal(
    visibilityDecision(reel, { ...product, isActive: false }).reason,
    "product_inactive",
  );
  assert.equal(visibilityDecision(reel, { ...product, priceCents: 1595 }).reason, "price_changed");
});

test("VIP generation creates exactly three approved-data variants with BORVAT closing", () => {
  const drafts = buildVipGenerationPlan({
    actorSellerId: "seller-a",
    product,
    entitlement: {
      sellerId: "seller-a",
      tier: "vip",
      monthlyGenerationLimit: 30,
      generationsUsedThisMonth: 0,
      active: true,
    },
  });
  assert.equal(drafts.length, 3);
  assert.deepEqual(
    drafts.map((draft) => draft.variant),
    ["introduction", "real_use", "pre_purchase_question"],
  );
  assert.ok(drafts.every((draft) => draft.script.endsWith("شوف المنتج على بورفات.")));
});

test("VIP entitlement and monthly limit are enforced", () => {
  assert.throws(
    () => buildVipGenerationPlan({ actorSellerId: "seller-a", product, entitlement: null }),
    /vip_entitlement_required/,
  );
  assert.throws(
    () =>
      buildVipGenerationPlan({
        actorSellerId: "seller-a",
        product,
        entitlement: {
          sellerId: "seller-a",
          tier: "vip",
          monthlyGenerationLimit: 3,
          generationsUsedThisMonth: 1,
          active: true,
        },
      }),
    /vip_monthly_limit_reached/,
  );
});

test("tracking and ranking reward sales and penalize returns", () => {
  const event = buildTrackingEvent({
    reelId: "reel-1",
    productId: product.id,
    offerId: product.offerId,
    sellerId: product.sellerId,
    type: "product_click",
    sessionId: "session-1",
    occurredAt: "2026-12-17T00:00:00.000Z",
  });
  assert.equal(event.channel, "borvat");
  assert.match(event.idempotencyKey, /^reel-1:product_click:session-1:/);
  const good = rankScore({
    views: 100,
    completes: 80,
    productClicks: 20,
    addToCarts: 5,
    purchases: 2,
    returns: 0,
  });
  const bad = rankScore({
    views: 100,
    completes: 80,
    productClicks: 20,
    addToCarts: 5,
    purchases: 2,
    returns: 2,
  });
  assert.ok(good > bad);
});

test("external sync only queues published reels and disabled adapters cannot publish", async () => {
  const reel = {
    id: "reel-1",
    sellerId: "seller-a",
    commerceSellerId: product.commerceSellerId,
    productId: product.id,
    offerId: product.offerId,
    skuId: product.skuId,
    variantName: product.variantName,
    packQuantity: product.packQuantity,
    source: "seller_upload" as const,
    variant: null,
    status: "published" as const,
    title: "Organizer",
    caption: "Nine compartments",
    mediaUrl: "https://example.invalid/reel.mp4",
    posterUrl: null,
    durationSeconds: 20,
    width: 1080,
    height: 1920,
    priceCentsSnapshot: 1495,
    rightsConsent: true,
    moderationReasons: [],
    createdAt: "2026-12-17T00:00:00.000Z",
    updatedAt: "2026-12-17T00:00:00.000Z",
  };
  const jobs = buildSyncJobs({ reel, origin: "https://borvat.example" });
  assert.deepEqual(
    jobs.map((job) => job.channel),
    ["facebook", "instagram", "youtube", "tiktok"],
  );
  assert.ok(jobs.every((job) => job.productUrl.includes("/product/product-1?offer=demo-offer-1")));
  await assert.rejects(
    () => new DisabledReelChannelAdapter("tiktok").publish(jobs[3], reel),
    /reel_sync_disabled:tiktok/,
  );
  assert.throws(
    () => buildSyncJobs({ reel: { ...reel, status: "draft" }, origin: "https://borvat.example" }),
    /only_published/,
  );
});

test("seller upload always enters pending_review, never self-published", () => {
  assert.equal(sellerUploadStatus(), "pending_review");
});

test("visitor tracking cannot create purchase or return facts", () => {
  assert.doesNotThrow(() => assertVisitorEventType("add_to_cart"));
  assert.throws(() => assertVisitorEventType("purchase"), /visitor_event_forbidden/);
  assert.throws(() => assertVisitorEventType("return"), /visitor_event_forbidden/);
});

test("reel is bound to one offer and revalidates price/stock/variant at add time", () => {
  const reel = {
    offerId: product.offerId,
    productId: product.id,
    skuId: product.skuId,
    priceCentsSnapshot: product.priceCents,
  };
  assert.equal(assertOfferSellable(reel, product, 0).offerId, "demo-offer-1");
  assert.throws(() => assertOfferSellable(reel, { ...product, offerId: "other" }), /mismatch/);
  assert.throws(() => assertOfferSellable(reel, { ...product, priceCents: 1595 }), /price_changed/);
  assert.throws(() => assertOfferSellable(reel, { ...product, stock: 1 }, 1), /out_of_stock/);
  assert.throws(
    () => assertOfferSellable(reel, { ...product, offerState: "draft" }),
    /not_published/,
  );
});

import { shoppableReelState } from "../src/lib/reels/shoppable";

test("shoppable reel requires explicit variant and uses live price/stock", () => {
  const reel = {
    status: "published" as const,
    productId: product.id,
    offerId: product.offerId,
    priceCentsSnapshot: product.priceCents,
  };
  const offers = [
    {
      id: product.offerId,
      productId: product.id,
      sellerId: product.commerceSellerId,
      sellerName: "Seller A",
      skuId: product.skuId,
      variant: "Grey",
      packQuantity: 2,
      priceCents: product.priceCents,
      availabilityExample: 3,
      state: "published" as const,
    },
    {
      id: "offer-other-seller",
      productId: product.id,
      sellerId: "commerce-seller-b",
      sellerName: "Seller B",
      skuId: "sku-white",
      variant: "White",
      packQuantity: 2,
      priceCents: 1595,
      availabilityExample: 5,
      state: "published" as const,
    },
  ];
  assert.equal(
    shoppableReelState({ reel, offers, selectedOfferId: null }).visible &&
      shoppableReelState({ reel, offers, selectedOfferId: null }).reason,
    "variant_required",
  );
  const selected = shoppableReelState({
    reel,
    offers,
    selectedOfferId: product.offerId,
    quantityInCart: 1,
  });
  assert.equal(selected.visible && selected.canAdd, true);
  assert.equal(selected.visible && selected.remainingStock, 2);
  const otherSeller = shoppableReelState({
    reel,
    offers,
    selectedOfferId: "offer-other-seller",
  });
  assert.deepEqual(otherSeller.visible && otherSeller.offers.map((offer) => offer.id), [
    product.offerId,
  ]);
  assert.equal(otherSeller.visible && otherSeller.selected, null);
  assert.equal(otherSeller.visible && otherSeller.canAdd, false);
  assert.equal(otherSeller.visible && otherSeller.reason, "variant_required");
  const soldOut = shoppableReelState({
    reel,
    offers,
    selectedOfferId: product.offerId,
    quantityInCart: 3,
  });
  assert.equal(soldOut.visible && soldOut.reason, "out_of_stock");
  assert.equal(
    shoppableReelState({
      reel: { ...reel, status: "pending_review" },
      offers,
      selectedOfferId: null,
    }).visible,
    false,
  );
  assert.equal(
    shoppableReelState({
      reel,
      offers: offers.map((offer) => ({ ...offer, state: "draft" as const })),
      selectedOfferId: null,
    }).visible,
    false,
  );
});

test("VIP idempotency is stable and ranking uses clicks adds orders", () => {
  expect(vipIdempotencyKey("s", "o")).toBe(vipIdempotencyKey("s", "o"));
  const reels = [{ id: "a" }, { id: "b" }] as never[];
  const metrics = new Map([
    ["a", { views: 100, completes: 0, productClicks: 1, addToCarts: 0, purchases: 0, returns: 0 }],
    ["b", { views: 10, completes: 0, productClicks: 2, addToCarts: 1, purchases: 1, returns: 0 }],
  ]);
  expect(rankVipVariants(reels, metrics)[0].id).toBe("b");
});

test("VIP generation input comes only from trusted approved-offer record", () => {
  const offer = approvedOfferFromTrustedRecord(
    {
      seller_id: "seller-a",
      commerce_seller_id: "commerce-a",
      product_id: "product-1",
      offer_id: "offer-1",
      sku_id: "sku-1",
      variant_name: "Black",
      pack_quantity: 1,
      title: "Trusted title",
      description: null,
      image_url: "https://example.invalid/trusted.jpg",
      price_cents: 1495,
      stock_quantity: 4,
      offer_state: "published",
      highlights: ["Trusted highlight"],
      approved_claims: ["Trusted claim"],
      pre_purchase_answer: null,
      approved_at: "2026-12-17T00:00:00.000Z",
      approved_until: null,
    },
    "seller-a",
  );
  assert.equal(offer.title, "Trusted title");
  assert.deepEqual(offer.approvedClaims, ["Trusted claim"]);
  assert.throws(
    () => approvedOfferFromTrustedRecord({ ...offer, seller_id: "seller-b" } as never, "seller-a"),
    /another_sellers/,
  );
});

test("visitor ranking receives aggregate counts without private order details", () => {
  const aggregate = aggregateReelMetrics(
    ["a", "b"],
    [
      { reel_id: "a", event_type: "view", session_id: "private-session" },
      { reel_id: "b", event_type: "product_click" },
    ] as never[],
    [{ reel_id: "b", order_id: "private-order" }] as never[],
  );
  assert.deepEqual(aggregate.b, {
    views: 0,
    completes: 0,
    productClicks: 1,
    addToCarts: 0,
    purchases: 1,
    returns: 0,
  });
  assert.equal(JSON.stringify(aggregate).includes("private-order"), false);
  assert.equal(JSON.stringify(aggregate).includes("private-session"), false);
});

test("legacy VIP enqueue stores only drafts built from the approved record", () => {
  const migration = readFileSync(
    new URL(
      "../supabase/migrations/20261217120000_borvat_reels_approved_offers.sql",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(migration, /create or replace function public\.enqueue_vip_reel_generation/);
  assert.match(migration, /from public\.reel_approved_offers/);
  // Request drafts are ignored: canonical drafts are built server-side
  // from reel_approved_offers and are the only drafts stored in reels/jobs.
  assert.match(migration, /v_drafts := jsonb_build_array\(/);
  assert.match(migration, /'variant', 'introduction'/);
  assert.match(migration, /'variant', 'real_use'/);
  assert.match(migration, /'variant', 'pre_purchase_question'/);
  assert.match(migration, /'approvedClaims', to_jsonb\(v_claims\)/);
  assert.match(
    migration,
    /for v_draft in select value from jsonb_array_elements\(v_drafts\) loop/,
  );
  assert.doesNotMatch(migration, /jsonb_array_elements\(p_drafts\)/);
  assert.doesNotMatch(migration, /approved_offer_draft_not_approved/);
});
