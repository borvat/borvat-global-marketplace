import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { listingLabels } from "../src/lib/catalog/store-listing";
import {
  attachPublicSellerNames,
  publicSellerName,
  verifiedProductRating,
} from "../src/lib/catalog/public-product-claims";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("seller offers are attributed to the seller/store, never BORVAT", () => {
  assert.equal(publicSellerName("  Example   Trading B.V. "), "Example Trading B.V.");
  assert.equal(publicSellerName("Borvat"), null);
  assert.equal(publicSellerName("BORVAT®"), null);
  assert.equal(publicSellerName(""), null);
  assert.equal(publicSellerName(null), null);

  assert.deepEqual(
    attachPublicSellerNames(
      [
        { id: "offer-1", seller_id: "seller-1" },
        { id: "offer-2", seller_id: "seller-2" },
      ],
      [
        { id: "seller-1", seller_shop_name: "Example Trading B.V." },
        { id: "seller-2", seller_shop_name: "Borvat" },
      ],
    ),
    [
      { id: "offer-1", seller_id: "seller-1", seller_name: "Example Trading B.V." },
      { id: "offer-2", seller_id: "seller-2", seller_name: null },
    ],
  );

  const hook = read("../src/hooks/useSellerData.ts");
  assert.match(hook, /seller_shop_name: companyName/);
  assert.match(hook, /does not approve the seller/);

  const product = read("../src/routes/product.$id.tsx");
  assert.match(
    product,
    /shopName\s*\?\s*ui\.soldBy\.replace\("\{seller\}",\s*\(\)\s*=>\s*shopName\)\s*:\s*ui\.genericSeller/,
  );
  assert.equal(listingLabels.nl.soldBy, "Verkocht door {seller}");
  assert.equal(listingLabels.nl.genericSeller, "Verkoper op BORVAT");
  for (const labels of Object.values(listingLabels)) {
    assert.equal(labels.soldBy.match(/\{seller\}/g)?.length, 1);
    assert.ok(!labels.soldBy.includes("BORVAT"));
    assert.notEqual(labels.genericSeller.toUpperCase(), "BORVAT");
  }
  assert.doesNotMatch(product, /full_name|\|\| "Borvat"/);
});

test("legacy 4.5 rating is hidden without verified reviews", () => {
  assert.equal(verifiedProductRating({ average: 4.5, verifiedReviewCount: 0 }), null);
  assert.equal(verifiedProductRating({ average: 4.5 }), null);
  assert.equal(verifiedProductRating({ average: 4.5, verifiedReviewCount: null }), null);
  assert.deepEqual(verifiedProductRating({ average: 4.5, verifiedReviewCount: 3 }), {
    average: 4.5,
    reviewCount: 3,
  });

  for (const path of [
    "../src/components/product-card.tsx",
    "../src/routes/product.$id.tsx",
    "../src/routes/index.tsx",
    "../src/routes/search.tsx",
    "../src/routes/c.$slug.tsx",
    "../src/lib/mcp/tools/search_products.ts",
    "../src/lib/mcp/tools/compare_products.ts",
    "../src/lib/mcp/tools/get_recommendations.ts",
    "../src/lib/mcp/tools/get_shop_information.ts",
  ]) {
    const source = read(path);
    assert.doesNotMatch(source, /(?<!verified_)review_count|\.order\("rating"|p\.rating/, path);
  }
});

test("catalog and product pages make no stale delivery, payment or discount claims", () => {
  for (const path of [
    "../src/components/product-card.tsx",
    "../src/routes/product.$id.tsx",
    "../src/routes/index.tsx",
    "../src/routes/__root.tsx",
    "../src/routes/seller.$id.tsx",
    "../src/components/trust/seller-trust-storefront.tsx",
    "../src/components/site-header.tsx",
  ]) {
    const source = read(path);
    assert.doesNotMatch(
      source,
      /Gratis verzending|Veilig(?: achteraf)? betalen|Snelle bezorging|original_price_cents|Verkocht en geleverd|Betaalmethoden|iDEAL, creditcard, achteraf betalen/,
      path,
    );
  }
});
