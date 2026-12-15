import test from "node:test";
import assert from "node:assert/strict";
import { launchViews } from "../../src/lib/commercial/discovery-review";
import { readReference } from "../../src/lib/commercial/offer-reference";
import { shoppingDesk } from "../../src/lib/commercial/shopping-assistant";
import { examples, records, ids, reference, at } from "./examples";
import { previewCatalog } from "./ucp";

const view = launchViews[2];
test("Zero real listings or enrolments. The default corpus has no review records", () => {
  for (const profile of launchViews) {
    const api = previewCatalog({ reference, source: reference, view: profile, at });
    assert.deepEqual(api.controls, {
      reviewOnly: true,
      submissionEnabled: false,
      allowed: 0,
      exported: 0,
    });
    const { request } = examples(profile);
    assert.deepEqual(api.search_catalog(request({ query: "thermos" })).products, []);
    assert.deepEqual(api.lookup_catalog(request({ ids })).products, []);
    const result = api.get_product(request({ id: ids[0] }));
    assert(result.messages?.[0].code === "not_found" && !result.product);
  }
});
test("Five storefronts, exact pack per seller, complete zero-prefixed GTIN and no quantity, account or buyer metadata", () => {
  for (const profile of launchViews) {
    const { config, request, api } = examples(profile);
    assert.equal(api.controls.allowed, ids.length);
    for (const id of ids) {
      const response = api.get_product(request({ id }));
      const v = response.product!.variants[0];
      assert.equal(v.id, id);
      const offer = config.source.offers.find((o) => o.id === id)!;
      assert.equal(v.sku, offer.skuId);
      assert.equal(v.price.amount, offer.priceCents);
      assert.equal(v.price.currency, "EUR");
      assert.equal(v.metadata.borvat.pack_quantity, offer.packQuantity);
      assert.equal(readReference(v.metadata.borvat.selection, reference.offers)?.offerId, id);
      const page = new URL(v.url);
      assert.equal(page.searchParams.get("offer"), id);
      assert.equal(page.searchParams.get("country"), profile.country);
      assert.equal(page.searchParams.get("lang"), profile.language);
      if (offer.productId === "prd_025")
        assert.deepEqual(v.barcodes, [{ type: "GTIN", value: "09506000134352" }]);
      assert.doesNotMatch(
        JSON.stringify(response),
        /availabilityExample|@|buyerId|sellerId|session|employee|checkoutKey|customer|workbench|creditCard/i,
      );
    }
    const pack = api.get_product(request({ id: "prd_001" })).product!;
    assert.equal(pack.variants.length, 3);
    assert.deepEqual(pack.price_range, {
      min: { amount: 74900, currency: "EUR" },
      max: { amount: 149800, currency: "EUR" },
    });
    assert.equal(new Set(pack.variants.map((o) => o.seller.name)).size, 2);
    assert.deepEqual(
      pack.variants.map((o) => o.metadata.borvat.pack_quantity),
      [1, 1, 2],
    );
  }
});
test("UCP filters the shelf price while the buyer assistant applies the delivered ceiling", () => {
  const { config, api, request } = examples(view);
  const query = "thermos";
  const shelf = api.search_catalog(request({ query, filters: { price: { max: 2000 } } }));
  const row = shelf.products[0].variants[0];
  assert.equal(row.price.amount, 1995);
  assert.equal(row.metadata.borvat.delivery.price.amount, 495);
  assert.equal(row.metadata.borvat.delivery.total.amount, 2490);
  const shop = shoppingDesk(reference, config.source, at);
  assert.equal(shop.search({ ...view, query, maxDeliveredCents: 2000 }).matchCount, 0);
  assert.equal(shop.search({ ...view, query, maxDeliveredCents: 2490 }).matchCount, 1);
  assert.deepEqual(
    api.search_catalog(request({ query, filters: { price: { max: 1994 } } })).products,
    [],
  );
  const filter = {
    categories: [shelf.products[0].categories[0].value],
    price: { min: 1995, max: 1995 },
  };
  assert.equal(api.search_catalog(request({ query, filters: filter })).products[0].id, "prd_025");
});
test("Stable filtered cursors, duplicate lookup correlation and no fallback when the chosen variant stops matching", () => {
  const { config, api, request } = examples(view);
  const filters = { price: { min: 1 } };
  const r = api.search_catalog(request({ filters, pagination: { limit: 2 } }));
  assert.equal(r.products.length, 2);
  assert.equal(r.pagination.total_count, 4);
  const cursor = r.pagination.cursor;
  assert(cursor);
  const page = request({ filters, pagination: { limit: 2, cursor } });
  const r2 = api.search_catalog(page);
  assert.equal(r2.pagination.has_next_page, false);
  assert(!("cursor" in r2.pagination));
  assert.equal(new Set([...r.products, ...r2.products].map((p) => p.id)).size, 4);
  assert.throws(() =>
    api.search_catalog(request({ query: "bankstel", filters, pagination: { cursor } })),
  );
  const lookup = api.lookup_catalog(
    request({
      ids: ["prd_025", "demo-offer-25", "demo-offer-25", "demo-offer-bottle-b", "missing"],
    }),
  );
  assert.equal(lookup.products.length, 1);
  const [a, b] = lookup.products[0].variants;
  assert.deepEqual(a.inputs, [
    { id: "demo-offer-25", match: "exact" },
    { id: "prd_025", match: "featured" },
  ]);
  assert.deepEqual(b.inputs, [{ id: "demo-offer-bottle-b", match: "exact" }]);
  const limited = request({ id: "demo-offer-2-zandbeige", filters: { price: { max: 129900 } } });
  assert.equal(api.get_product(limited).messages?.[0].code, "not_found");
  config.source.offers.find((o) => o.id === "demo-offer-bottle-b")!.availabilityExample = 0;
  const next = previewCatalog(config);
  assert.throws(() => next.search_catalog(page));
  assert.equal(next.get_product(request({ id: "demo-offer-bottle-b" })).product, undefined);
  assert.equal(next.controls.allowed, ids.length - 1);
});
test("No profile fetching, cross-market selection, empty search, reversed bounds, private context or publisher", () => {
  const { config, request, api } = examples(view);
  for (const bad of [
    {},
    { query: "€" },
    { query: "private@example.invalid" },
    { filters: {} },
    { filters: { price: { min: 2, max: 1 } } },
    { query: "thermos", context: { address_country: "FR", currency: "EUR", language: "fr-FR" } },
    { query: "thermos", signals: { client_id: "x" } },
    { query: "thermos", attribution: { id: "x" } },
    {
      query: "thermos",
      context: { currency: "USD", language: "fr-BE", address_country: "BE", postal_code: "1000" },
    },
  ]) {
    assert.throws(() => api.search_catalog(request(bad)), /INVALID_CATALOGUE_EXAMPLE/);
  }
  assert.throws(() => api.lookup_catalog(request({ ids: [] })));
  assert.throws(() =>
    api.get_product({
      ...request({ id: ids[0] }),
      meta: { "ucp-agent": { profile: "https://another.example.test" } },
    }),
  );
  config.evidence.get("demo-offer-25")!.page.priceCents++;
  assert.equal(previewCatalog(config).controls.allowed, ids.length - 1);
  assert.deepEqual(
    launchViews.map(records).map((r) => r.controls.exported),
    [0, 0, 0, 0, 0],
  );
});
