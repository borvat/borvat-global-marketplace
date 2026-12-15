import assert from "node:assert/strict";
import test from "node:test";
import {
  launchViews,
  reviewDiscovery,
  listingTitle,
  publicBarcode,
  type DiscoveryEvidence,
} from "../src/lib/commercial/discovery-review";
import { createCommercialDemoAdapter, type DemoSnapshot } from "../src/lib/commercial/demo-adapter";
import { exactProductPath } from "../src/lib/commercial/shopping-pairs";
import { productDetails } from "../src/lib/commercial/demo-product-details";
import { catalogText } from "../src/lib/commercial/catalog-locale";
import { onePack } from "../src/lib/commercial/one-pack";
import { demoProduct } from "../../../packages/markets/demo-product.mjs";
const snapshot = () => createCommercialDemoAdapter().getServerSnapshot();
const profile = launchViews[2];
const registry = {
  storeOrigin: "https://shop.example.test",
  imageOrigin: "https://assets.example.test",
};
const id = "demo-offer-25";

function checked(
  data: DemoSnapshot,
  offerId = id,
  view: (typeof launchViews)[number] = profile,
): DiscoveryEvidence {
  const o = data.offers.find((o) => o.id === offerId)!;
  const product = data.products.find((p) => p.id === o.productId)!;
  const local = (copy: string) => catalogText(copy, view.language);
  const title = listingTitle(local(product.title), o, view.language);
  const img = registry.imageOrigin + "/test/" + o.skuId + ".jpg";
  return {
    offerId,
    publicSellerId: o.sellerId,
    publicSellerName: local(o.sellerName),
    storeCountry: "NL",
    productId: o.productId,
    skuId: o.skuId,
    packQuantity: o.packQuantity,
    packSource: o.packQuantity > 1 ? "manufacturer" : "single",
    ...(o.variant !== "Voorbeeldvariant" && {
      variant: { size: local(o.variant) },
      groupTitle: local(product.title),
    }),
    title,
    description: local(productDetails(o.productId).description),
    brand: "Lab",
    assignment: { status: "unassigned" },
    page: {
      market: view,
      url: registry.storeOrigin + exactProductPath(o, view.country, view.language),
      skuId: o.skuId,
      offerId,
      title,
      sellerName: local(o.sellerName),
      priceCents: o.priceCents,
      deliveryCents: onePack(o, view.country, null)!.shippingCents,
      available: true,
      noIndex: false,
      imageUrl: img,
    },
    image: { url: img, skuId: o.skuId, rights: "reviewed", variantAccurate: true },
    publicContentReviewed: true,
    sellerReviewed: true,
    safetyReviewed: true,
  };
}
function inspect(data: DemoSnapshot, items: DiscoveryEvidence[]) {
  return reviewDiscovery(
    data,
    profile,
    new Map(items.map((item) => [item.offerId, item])),
    registry,
  );
}
function row(data: DemoSnapshot, item: DiscoveryEvidence) {
  return inspect(data, [item]).rows.find((o) => o.offerId === item.offerId)!;
}
test("The actual pilot never publishes a product or supplies a fake brand, barcode, seller location or public image", () => {
  const data = snapshot();
  for (const view of launchViews) {
    const report = reviewDiscovery(data, view);
    assert.equal(report.submissionEnabled, false);
    assert.deepEqual(report.counts, { total: data.offers.length, previews: 0, exported: 0 });
    assert.ok(
      report.rows.every(
        (r) =>
          r.holds.includes("TEST_CATALOGUE") &&
          r.holds.includes("OPENAI_EU_NOT_CONFIRMED") &&
          r.holds.includes("REVIEW_REQUIRED") &&
          r.preview === null,
      ),
    );
    assert.ok(report.rows.some((r) => r.holds.includes("NO_STOCK")));
    assert.ok(report.rows.some((r) => r.holds.includes("UNPUBLISHED")));
  }
  const wrong = reviewDiscovery(data, { country: "DE", language: "ar" });
  assert.ok(wrong.rows.every((r) => r.holds.includes("NOT_LAUNCH_VIEW")));
});
test("A synthetic review packet keeps item price, delivery, seller and destination distinct across every launch view", () => {
  const data = snapshot();
  for (const view of launchViews) {
    const sample = checked(data, id, view);
    sample.assignment = {
      status: "assigned",
      gtin: "09506000134352",
      verifiedForSku: sample.skuId,
    };
    const report = reviewDiscovery(data, view, new Map([[id, sample]]), registry);
    assert.equal(report.counts.previews, 1);
    const preview = report.rows.find((row) => row.offerId === id)!.preview!;
    const { google, chatgpt, structuredData } = preview;
    assert.equal(google.external_seller_id, sample.publicSellerId);
    assert.equal(chatgpt.store_country, "NL");
    assert.deepEqual(chatgpt.target_countries, [view.country]);
    assert.equal(chatgpt.marketplace_seller, "BORVAT");
    assert.equal(chatgpt.seller_name, sample.publicSellerName);
    assert.equal(chatgpt.gtin, "09506000134352");
    assert.equal(google.gtin, chatgpt.gtin);
    assert.equal(google.price, "19.95 EUR");
    assert.equal(google.shipping[0].price, "4.95 EUR");
    assert.equal(google.link, sample.page.url);
    assert.equal(chatgpt.url, sample.page.url);
    assert.equal(structuredData.offers.url, sample.page.url);
    assert.equal(structuredData.offers.price, "19.95");
    assert.equal(structuredData.offers.shippingDetails.shippingRate.value, "4.95");
    assert.equal(
      structuredData.offers.shippingDetails.shippingDestination.addressCountry,
      view.country,
    );
    assert.ok(
      !chatgpt.is_ads_eligible && !chatgpt.is_eligible_search && !chatgpt.is_eligible_checkout,
    );
    assert.ok(!("aggregateRating" in structuredData));
    assert.equal(report.counts.exported, 0);
  }
});
test("Distinct merchant offers of the same SKU retain stable item IDs across edits. Seller and manufacturer multipacks are different", () => {
  const data = snapshot();
  const a = checked(data),
    b = checked(data, "demo-offer-bottle-b");
  const both = inspect(data, [a, b])
    .rows.filter((r) => r.preview)
    .map((r) => r.preview!);
  assert.equal(both.length, 2);
  assert.notEqual(both[0].chatgpt.item_id, both[1].chatgpt.item_id);
  const previous = row(data, a).preview!;
  data.offers.find((o) => o.id === id)!.priceCents = 1595;
  assert.ok(row(data, a).holds.includes("PRICE_OR_STOCK_CHANGED"));
  const next = row(data, checked(data)).preview!;
  assert.equal(previous.chatgpt.item_id, next.chatgpt.item_id);
  assert.equal(previous.chatgpt.offer_id, next.chatgpt.offer_id);
  assert.notEqual(previous.chatgpt.price, next.chatgpt.price);
  const pack = checked(data, "demo-offer-pack-2");
  assert.equal(row(data, pack).preview!.google.multipack, undefined);
  pack.packSource = "seller";
  assert.equal(row(data, pack).preview!.google.multipack, 2);
  assert.match(row(data, pack).preview!.chatgpt.title, /× 2/);
});
test("Variant previews use a common group, different selected options, and reject crossed GTIN assignments on both affected SKUs", () => {
  const data = snapshot();
  const small = checked(data, "demo-offer-6-medium"),
    large = checked(data, "demo-offer-6");
  const two = inspect(data, [small, large])
    .rows.filter((r) => r.preview)
    .map((r) => r.preview!);
  assert.equal(two.length, 2);
  assert.equal(two[0].chatgpt.group_id, two[1].chatgpt.group_id);
  assert.notEqual(two[0].chatgpt.group_id, two[0].chatgpt.item_id);
  assert.notEqual(two[0].chatgpt.variant_dict?.size, two[1].chatgpt.variant_dict?.size);
  assert.equal(two[0].structuredData.isVariantOf?.["@type"], "ProductGroup");
  assert.deepEqual(
    two[0].google.variant_option?.map((o) => o.name),
    ["size"],
  );
  const dropped = structuredClone(small);
  delete dropped.variant;
  assert.ok(row(data, dropped).holds.includes("VARIANT_INCOMPLETE"));
  for (const record of [small, large])
    record.assignment = { status: "assigned", gtin: "0036000291452", verifiedForSku: record.skuId };
  const rejected = inspect(data, [small, large]);
  assert.equal(rejected.counts.previews, 0);
  assert.equal(rejected.rows.filter((r) => r.holds.includes("IDENTITY_COLLISION")).length, 2);
});
test("Restricted-circulation barcodes, stale pages, unsafe links, contacts, unverified media and withdrawn products produce no channel preview", () => {
  assert.equal(publicBarcode("0036000291452"), "0036000291452");
  assert.equal(publicBarcode("036000291452"), "036000291452");
  for (const invalid of ["2098406000012", "00000000000000", "09506000134353", "123", 36000291452])
    assert.equal(publicBarcode(invalid), null);
  const data = snapshot();
  for (const corrupt of [
    (x: DiscoveryEvidence) => x.page.priceCents++,
    (x: DiscoveryEvidence) => x.page.deliveryCents++,
    (x: DiscoveryEvidence) => (x.page.sellerName = "Wrong seller"),
    (x: DiscoveryEvidence) => (x.page.noIndex = true),
    (x: DiscoveryEvidence) => (x.page.available = false),
    (x: DiscoveryEvidence) => (x.page.url += "&code=private"),
    (x: DiscoveryEvidence) => (x.skuId = "different"),
    (x: DiscoveryEvidence) => (x.image.skuId = "different"),
    (x: DiscoveryEvidence) =>
      (x.image.url = x.page.imageUrl = "https://other.example.test/image.jpg"),
    (x: DiscoveryEvidence) =>
      (x.image.url = x.page.imageUrl = registry.imageOrigin + "/demo/example.png"),
    (x: DiscoveryEvidence) =>
      (x.assignment = { status: "assigned", gtin: "2098406000012", verifiedForSku: x.skuId }),
    (x: DiscoveryEvidence) =>
      (x.assignment = { status: "assigned", gtin: "09506000134352", verifiedForSku: "different" }),
    (x: DiscoveryEvidence) => (x.brand = "someone@example.test"),
    (x: DiscoveryEvidence) => (x.description = "<b>shop</b>"),
    (x: DiscoveryEvidence) => Object.assign(x, { buyerEmail: "user@example.test" }),
  ]) {
    const sample = checked(data);
    corrupt(sample);
    assert.equal(row(data, sample).preview, null);
  }
  const sample = checked(data);
  const o = data.offers.find((o) => o.id === id)!;
  o.countries = ["FR"];
  assert.ok(row(data, sample).holds.includes("DESTINATION"));
  o.countries = ["BE"];
  o.availabilityExample = 0;
  assert.ok(row(data, sample).holds.includes("NO_STOCK"));
  o.availabilityExample = 1;
  data.productSheets = { [o.productId]: { ...demoProduct(o.productId), restricted: true } };
  assert.ok(row(data, sample).holds.includes("RESTRICTED"));
  o.state = "review";
  assert.ok(row(data, sample).holds.includes("UNPUBLISHED"));
});
