import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildSellerTrustSummary } from "../src/lib/trust/storefront";

test("unknown seller metrics stay غير مثبت instead of becoming fake zeroes", () => {
  const summary = buildSellerTrustSummary({});
  for (const metric of Object.values(summary)) {
    assert.equal(metric.status, "unproven");
    if (metric.status === "unproven") assert.equal(metric.label, "غير مثبت");
  }
});

test("seed ratings and seller claims never prove trust metrics", () => {
  const summary = buildSellerTrustSummary({
    rating: { average: 5, reviewCount: 500, source: "product_seed" },
    shipping: { medianDays: 1, deliveredOrders: 500, source: "seller_claim" },
    returns: { returnRatePercent: 0, deliveredOrders: 500, source: "seller_claim" },
    followers: { count: 10000, source: "client_estimate" },
  });
  assert.ok(Object.values(summary).every((metric) => metric.status === "unproven"));
});

test("small samples stay unproven even from server aggregates", () => {
  const summary = buildSellerTrustSummary({
    rating: { average: 4.8, reviewCount: 4, source: "verified_purchase" },
    shipping: { medianDays: 2, deliveredOrders: 9, source: "server_delivery_events" },
    returns: { returnRatePercent: 2, deliveredOrders: 9, source: "server_return_events" },
  });
  assert.equal(summary.rating.status, "unproven");
  assert.equal(summary.shipping.status, "unproven");
  assert.equal(summary.returns.status, "unproven");
});

test("server aggregates with sufficient samples are proven", () => {
  const summary = buildSellerTrustSummary({
    rating: { average: 4.7, reviewCount: 25, source: "verified_purchase" },
    shipping: { medianDays: 3, deliveredOrders: 40, source: "server_delivery_events" },
    returns: { returnRatePercent: 4.5, deliveredOrders: 40, source: "server_return_events" },
    followers: { count: 123, source: "server_followers" },
  });
  assert.ok(Object.values(summary).every((metric) => metric.status === "proven"));
});

test("seller storefront reads only public product and reel columns", () => {
  const route = readFileSync(new URL("../src/routes/seller.$id.tsx", import.meta.url), "utf8");
  const reels = readFileSync(new URL("../src/lib/reels/repository.ts", import.meta.url), "utf8");
  const reader = readFileSync(
    new URL("../src/lib/catalog/public-seller-names.ts", import.meta.url),
    "utf8",
  );
  assert.match(route, /publicNames\(supabase, \[id\]\)/);
  assert.match(reader, /public_seller_names_v1/);
  assert.doesNotMatch(route + reader, /from\("profiles"\)|\bfull_name\b/);
  assert.doesNotMatch(route, /select\("[^"]*(full_name|rating|review_count)/);
  const publicColumns = reels.match(/const PUBLIC_REEL_COLUMNS =\s*"([^"]+)"/)?.[1] ?? "";
  assert.ok(publicColumns.length > 0);
  assert.doesNotMatch(publicColumns, /media_object_path|media_checksum|upload_intent_id/);
});
