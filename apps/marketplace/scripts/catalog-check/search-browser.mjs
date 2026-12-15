// Read each initial document without client scripts. No network is available,
// including for image URLs. Never start, submit or advertise the .test property.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { register } from "tsx/esm/api";
const unload = register();
const { rehearsePages } = await import("./search-pages.ts");
const { examples, reference, at } = await import("./examples.ts");
const { launchViews } = await import("../../src/lib/commercial/discovery-review.ts");
const { shoppingDesk } = await import("../../src/lib/commercial/shopping-assistant.ts");
unload();

const desk = shoppingDesk(reference, reference, at);
const { pages, sitemap, reviewOnly, exported } = rehearsePages(
  reference,
  (view) => examples(view).config.evidence,
);
assert.ok(reviewOnly && exported === 0 && pages.length === 25 && sitemap);
const engine = process.env.BORVAT_TEST_BROWSER ?? "chromium";
assert.ok(["chromium", "firefox", "webkit"].includes(engine));
const engines = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE));
const browser = await engines[engine].launch({
  headless: true,
  executablePath:
    engine === "chromium" ? process.env.CHROMIUM_PATH : process.env.BORVAT_TEST_EXECUTABLE,
});
const urls = new Map(pages.map((page) => [page.url, page]));
const stats = {
  documents: 0,
  offers: 0,
  packs: 0,
  groups: 0,
  alternateLinks: 0,
  imagesIntercepted: 0,
};
try {
  const page = await browser.newPage({
    offline: true,
    javaScriptEnabled: false,
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(7500);
  const faults = [];
  const mapUrl = "https://shop.example.test/sitemap.xml";
  await page.route("**/*", (route) => {
    const request = route.request();
    const url = request.url();
    if (request.method() === "GET") {
      if (url === mapUrl) return route.fulfill({ contentType: "application/xml", body: sitemap });
      if (urls.has(url))
        return route.fulfill({ contentType: "text/html; charset=utf-8", body: urls.get(url).text });
      if (
        request.resourceType() === "image" &&
        url.startsWith("https://assets.example.test/test/")
      ) {
        ++stats.imagesIntercepted;
        return route.abort();
      }
    }
    faults.push(request.resourceType());
    return route.abort();
  });
  // Use the browser's XML parser even when the XML viewer rewrites the document.
  // Firefox in offline mode refuses a .test navigation before interception.
  // Keep the browser offline and hand its parsers the same bytes in memory.
  const memory = engine === "firefox";
  const xml = memory ? null : await page.goto(mapUrl);
  if (!memory) assert.equal(xml.status(), 200);
  const links = await page.evaluate(
    (raw) => {
      const doc = new DOMParser().parseFromString(raw, "application/xml");
      return Array.from(
        doc.getElementsByTagNameNS("http://www.sitemaps.org/schemas/sitemap/0.9", "loc"),
        (el) => el.textContent,
      );
    },
    memory ? sitemap : await xml.text(),
  );
  assert.deepEqual(links, [...urls.keys()]);
  const visited = new Set();
  for (const url of links) {
    const current = urls.get(url);
    if (memory) await page.setContent(current.text);
    else {
      const response = await page.goto(url);
      assert.equal(response.status(), 200);
    }
    const result = await page.evaluate(() => {
      const collect = (root, selector) => Array.from(root.querySelectorAll(selector));
      const text = (root, selector) => root.querySelector(selector).textContent;
      return {
        lang: document.documentElement.lang,
        title: document.title,
        heading: text(document, "h1"),
        canonical: collect(document, 'link[rel="canonical"]').map((node) => node.href),
        alternatives: collect(document, 'link[rel="alternate"]').map((node) => [
          node.hreflang,
          node.href,
        ]),
        active: collect(document, 'script:not([type="application/ld+json"]),form,iframe,button')
          .length,
        graph: JSON.parse(text(document, 'script[type="application/ld+json"]')),
        sections: collect(document, "section").map((s) => ({
          sku: s.dataset.sku,
          name: text(s, "h2"),
          image: s.querySelector("img").src,
          pack: Number(text(s, "span")),
          offers: collect(s, "li").map((row) => ({
            offerId: row.dataset.offer,
            seller: text(row, "strong"),
            link: row.querySelector("a").href,
            prices: collect(row, "data").map((n) => ({
              cents: Number(n.value),
              text: n.textContent,
            })),
          })),
        })),
      };
    });
    assert.equal(result.active, 0);
    assert.equal(result.lang, current.locale);
    assert.deepEqual(result.canonical, [url]);
    assert.equal(result.title, result.heading + " · BORVAT");
    assert.equal(result.heading, result.graph.name);
    const view = launchViews.find((v) => v.language + "-" + v.country === current.locale);
    const order = new URL(url);
    assert.equal(order.searchParams.get("country"), view.country);
    assert.equal(order.searchParams.get("lang"), view.language);
    assert.equal(result.alternatives.length, launchViews.length);
    for (const [lang, target] of result.alternatives) {
      const translated = new URL(target);
      assert.equal(translated.pathname, order.pathname);
      assert.equal(translated.searchParams.get("sku"), order.searchParams.get("sku"));
      assert.equal(urls.get(target)?.locale, lang);
      stats.alternateLinks++;
    }
    assert.equal(new Set(result.alternatives.map((a) => a[0])).size, launchViews.length);
    const products = result.graph.hasVariant ?? [result.graph];
    if (result.graph.hasVariant) stats.groups++;
    assert.equal(products.length, result.sections.length);
    for (const section of result.sections) {
      const product = products.find((p) => p.sku === section.sku);
      assert.equal(product["@type"], "Product");
      assert.equal(product.name, section.name);
      assert.deepEqual(product.image, [section.image]);
      assert.equal(product.offers.length, section.offers.length);
      for (const entry of section.offers) {
        const identity = result.lang + "/" + entry.offerId;
        assert.ok(!visited.has(identity));
        visited.add(identity);
        const selected = desk.product({ ...view, offerId: entry.offerId }).selected;
        const offer = product.offers.find((o) => o.url === entry.link);
        const ship = offer.shippingDetails;
        assert.equal(offer.seller.name, selected.seller);
        assert.equal(offer.priceCurrency, "EUR");
        assert.equal(ship.shippingRate.currency, "EUR");
        assert.equal(ship.shippingDestination.addressCountry, view.country);
        assert.equal(offer.availability, "https://schema.org/InStock");
        assert.equal(entry.link, "https://shop.example.test" + selected.productPath);
        assert.equal(entry.seller, selected.seller);
        assert.equal(section.sku, selected.skuId);
        assert.equal(section.pack, selected.packQuantity);
        assert.equal(Number(offer.price.replace(".", "")), selected.packCents);
        assert.equal(Number(ship.shippingRate.value.replace(".", "")), selected.deliveryCents);
        const euros = new Intl.NumberFormat(result.lang, { style: "currency", currency: "EUR" });
        const prices = [selected.packCents, selected.deliveryCents, selected.deliveredCents].map(
          (cents) => ({ cents, text: euros.format(cents / 100) }),
        );
        assert.deepEqual(entry.prices, prices);
        stats.offers++;
      }
      stats.packs++;
    }
    stats.documents++;
  }
  assert.deepEqual(faults, []);
  assert.equal(stats.groups, 5);
  assert.equal(stats.offers, 45);
  assert.equal(stats.packs, 30);
  assert.equal(stats.alternateLinks, 125);
  console.log(
    JSON.stringify({
      engine,
      version: browser.version(),
      ...stats,
      transport: memory ? "in-memory document" : "intercepted GET",
      offline: true,
      scripts: false,
      exported,
    }),
  );
} finally {
  await browser.close();
}
