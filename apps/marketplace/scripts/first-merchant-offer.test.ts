import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { applyInventorySnapshots, type PublicInventorySnapshot } from "../src/lib/inventory/domain";
import { sellerCompanySlug } from "../src/hooks/useSellerData";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("new account can link its own company without an invite or self-approval", () => {
  assert.equal(sellerCompanySlug("Example Trading B.V.", "abc123"), "example-trading-b-v-abc123");
  assert.match(sellerCompanySlug("!!!", "xyz"), /^company-xyz$/);

  const hook = read("../src/hooks/useSellerData.ts");
  assert.match(hook, /supabase\.auth\.getUser\(\)/);
  assert.match(hook, /\.from\("companies"\)/);
  assert.match(hook, /owner_user_id: user\.id/);
  assert.doesNotMatch(hook, /admin_review_seller_application|status: "approved"/);

  const onboarding = read("../src/routes/_authenticated/seller.onboarding.tsx");
  assert.match(onboarding, /Create and link company/);
  assert.match(onboarding, /No invite is required/);
  assert.match(onboarding, /seller approval is still granted by Borvat administrators/);
  assert.match(onboarding, /no offer becomes visible before that approval/);
});

test("first offer is hidden before approval and visible to a separate buyer after publication", () => {
  const offer = {
    id: "first-offer",
    productId: "first-product",
    sellerId: "first-commerce-seller",
    skuId: "first-sku",
    variant: "Standard",
    packQuantity: 1,
    priceCents: 2495,
    availabilityExample: 7,
    state: "review" as const,
  };

  const beforeApproval = applyInventorySnapshots([offer], {
    status: "loaded",
    requestedOfferIds: [offer.id],
    snapshots: [],
  })[0];
  assert.equal(beforeApproval.state, "draft");
  assert.equal(beforeApproval.priceCents, 0);
  assert.equal(beforeApproval.availabilityExample, 0);

  const publishedSnapshot: PublicInventorySnapshot = {
    commerceSellerId: offer.sellerId,
    productId: offer.productId,
    offerId: offer.id,
    skuId: offer.skuId,
    variantName: offer.variant,
    packQuantity: 1,
    priceCents: 2495,
    availableQuantity: 7,
    isLowStock: false,
    offerState: "published",
  };
  const afterApproval = applyInventorySnapshots([offer], {
    status: "loaded",
    requestedOfferIds: [offer.id],
    snapshots: [publishedSnapshot],
  })[0];
  assert.equal(afterApproval.state, "published");
  assert.equal(afterApproval.priceCents, 2495);
  assert.equal(afterApproval.availabilityExample, 7);

  const privacyMigration = read(
    "../supabase/migrations/20261217200000_borvat_inventory_public_privacy.sql",
  );
  assert.match(privacyMigration, /where offer_state = 'published'/);
});

test("approval gate fixes application submission and hides unapproved products", () => {
  const migration = read(
    "../supabase/migrations/20261217250000_borvat_first_merchant_approval_gate.sql",
  );
  assert.match(migration, /i\.identifier_type = 'kvk'[\s\S]*i\.status = 'active'/);
  assert.match(migration, /i\.identifier_type = 'vat'[\s\S]*i\.status = 'active'/);
  assert.doesNotMatch(migration, /i\.revoked_at/);
  assert.match(migration, /seller_is_approved_for_publication\(new\.seller_id\)/);
  assert.match(migration, /new\.is_active := false/);
  assert.match(migration, /new\.is_draft := true/);
  assert.match(
    migration,
    /create policy "products_public_read_published"[\s\S]*seller_is_approved_for_publication\(seller_id\)/,
  );

  const onboarding = read("../src/routes/_authenticated/seller.onboarding.tsx");
  assert.match(onboarding, /Save legal identity/);
  assert.match(onboarding, /KvK number/);
  assert.match(onboarding, /VAT number/);
});
