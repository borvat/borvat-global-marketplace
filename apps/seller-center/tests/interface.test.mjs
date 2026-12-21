import test from "node:test";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { languages, translator, pages } from "../src/app.js";
import { createDesk, shops } from "../src/workflows.mjs";
const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("seller thumbnails point to the exact cells used by the shopper range, including the first bottle and mat", async () => {
  const ids = [
    ...(
      await read("../../marketplace/src/lib/commercial/assortment.ts")
    ).matchAll(/id: "prd_0(\d+)"/g),
  ].map((m) => Number(m[1]));
  assert.equal(ids.length, 16);
  const css = await read("../src/styles.css");
  const cells = new Map(
    [
      ...css.matchAll(
        /\.img(\d+)\s*\{\s*background-position:\s*([\d.]+)%\s+([\d.]+)%/g,
      ),
    ].map(([, id, x, y]) => [
      Number(id),
      Math.round(Number(x) * 0.03) + 4 * Math.round(Number(y) * 0.03),
    ]),
  );
  for (const shop of Object.keys(shops)) {
    const s = createDesk(shop);
    for (const p of s.products)
      assert.equal(cells.get(p.image), ids.indexOf(p.image), p.sku);
  }
  assert.equal(cells.get(24), 9);
  assert.equal(cells.get(25), 10);
});

test("all 15 sections have names and every static translation exists in the five supported interfaces", async () => {
  assert.equal(pages.length, 15);
  assert.equal(new Set(pages).size, 15);
  for (const lang of Object.keys(languages)) {
    const t = translator(lang);
    for (const page of pages) assert.ok(t(page));
    for (const screen of [
      "desk",
      "ui",
      "today",
      "fulfilment",
      "billing",
      "operations",
      "products",
    ]) {
      const source = await read("../src/" + screen + ".jsx");
      for (const [, key] of source.matchAll(/\bt\("(\w+)"\)/g))
        assert.ok(t(key));
      assert.doesNotMatch(source, /\bfetch\(|\bXMLHttpRequest\b|\bWebSocket\b/);
    }
  }
});

test("guide links can select only a language and a demo page, never act for a shop", async () => {
  const { guideEntry } = await import("../src/app.js");
  for (const lang of Object.keys(languages))
    for (const page of ["home", "orders", "products", "returns", "finance"])
      assert.deepEqual(guideEntry("#demo/" + lang + "/" + page), {
        lang,
        page,
      });
  for (const s of [
    "",
    "#demo/nl/constructor",
    "#demo/ar/finance?send=1",
    "#demo/en/../sales",
    "#demo/nl/reset",
    "#demo/toString/home",
    "#demo/fr/shop=other",
    "#demo/fr/finance/",
    "#demo/fr/orders%00",
  ])
    assert.equal(guideEntry(s), null);
});
