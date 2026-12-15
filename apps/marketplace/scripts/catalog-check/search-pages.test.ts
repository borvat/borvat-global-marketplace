import test from "node:test";
import assert from "node:assert/strict";
import { launchViews } from "../../src/lib/commercial/discovery-review";
import { examples, reference, type Market } from "./examples";
import { rehearsePages } from "./search-pages";
import { registry } from "./fixtures";
const packet = (view: Market) => examples(view).config.evidence;
const id = "demo-offer-25";

test("No reviewed packet produces no index, sitemap or publication", () => {
  assert.deepEqual(rehearsePages(reference), {
    reviewOnly: true,
    exported: 0,
    pages: [],
    sitemap: null,
  });
  assert.throws(
    () => rehearsePages({ ...reference, mode: "connected-test" }, packet),
    /LOCAL_FIXTURES_ONLY/,
  );
  assert.throws(
    () => rehearsePages({ ...reference, connectionError: "offline" }, packet),
    /LOCAL_FIXTURES_ONLY/,
  );
});

test("Sellers share a trade item, colours share a family and the double pack stays distinct", () => {
  const preview = rehearsePages(reference, packet);
  assert.equal(preview.exported, 0);
  assert.equal(preview.pages.length, 25);
  assert.equal(preview.sitemap?.match(/<loc>/g)?.length, 25);
  assert.doesNotMatch(preview.sitemap!, /offer=|price=|product\/.*#/);
  assert.match(preview.sitemap!, /country=BE&amp;lang=fr/);
  for (const view of launchViews) {
    const pages = preview.pages.filter((p) => p.locale === view.language + "-" + view.country);
    assert.equal(pages.length, 5);
    assert.equal(
      pages.reduce((n, p) => n + (p.text.match(/<li data-offer=/g) ?? []).length, 0),
      9,
    );
    assert.equal(pages.filter((p) => new URL(p.url).searchParams.has("sku")).length, 1);
    for (const p of pages) {
      assert.equal(new URL(p.url).origin, registry.storeOrigin);
      assert.equal(p.text.match(/hreflang=/g)?.length, 5);
      assert.doesNotMatch(
        p.text,
        /account|sender|mailto:|cookie|cart=|PRIVATE_MARKER|cloud\.example|checkout|chatgpt|is_eligible|reviewOnly|ratingCount|password/i,
      );
      assert.equal(p.text.match(/<h1>/g)?.length, 1);
    }
    const bottle = pages.find((p) => p.url.includes("prd_025"))!;
    assert.match(bottle.text, /"gtin":"09506000134352"/);
    assert.match(bottle.text, /class="price" value="1995"/);
    assert.match(bottle.text, /class="delivery" value="495"/);
    assert.match(bottle.text, /class="total" value="2490"/);
    const family = pages.find((p) => p.url.includes("prd_002"))!;
    assert.match(family.text, /"@type":"ProductGroup"/);
    assert.equal(family.text.match(/<section data-sku/g)?.length, 2);
    assert.match(pages.find((p) => p.url.includes("sku-pack-2"))!.text, /<span>2<\/span>/);
  }
});

test("Remove a held market from the sitemap and all reciprocal annotations, preserve the other four", () => {
  const result = rehearsePages(reference, (view) => {
    const evidence = packet(view);
    if (view.country === "BE" && view.language === "fr") {
      evidence.get(id)!.page.noIndex = true;
      evidence.get("demo-offer-bottle-b")!.page.deliveryCents++;
    }
    return evidence;
  });
  assert.equal(result.pages.length, 24);
  const remaining = result.pages.filter((p) => p.url.includes("prd_025"));
  assert.equal(remaining.length, 4);
  for (const page of remaining) {
    assert.equal(page.text.match(/hreflang=/g)?.length, 4);
    assert.doesNotMatch(page.text, /hreflang="fr-BE"/);
  }
  assert.doesNotMatch(result.sitemap!, /prd_025\?country=BE&amp;lang=fr/);
});

test("Fresh local review blocks identity contradictions across views and does not broaden absent coverage", () => {
  assert.throws(
    () =>
      rehearsePages(reference, (view) => {
        const evidence = packet(view);
        if (view.country === "DE") {
          evidence.get(id)!.assignment = { status: "unassigned" };
          evidence.get("demo-offer-bottle-b")!.assignment = { status: "unassigned" };
        }
        return evidence;
      }),
    /CONFLICTING_EVIDENCE/,
  );
  const source = structuredClone(reference);
  source.offers.find((o) => o.id === id)!.availabilityExample = 0;
  const kept = rehearsePages(source, packet);
  assert.ok(kept.pages.length > 0);
  for (const p of kept.pages.filter((p) => p.url.includes("prd_025"))) {
    assert.doesNotMatch(p.text, /demo-offer-25/);
    assert.match(p.text, /demo-offer-bottle-b/);
  }
});
