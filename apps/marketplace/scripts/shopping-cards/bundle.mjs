// Only pre-cleared demo imagery, stored locally. No remote fonts, arbitrary
// image URLs, external frame permission or account state in the card.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";

const digest = (s, encoding = "hex") => createHash("sha256").update(s).digest(encoding);
export async function selectionResource(app, products, offers) {
  const { demoMedia } = await import("../../src/components/commercial/shop/demo-media.ts");
  const { catalogText } = await import("../../src/lib/commercial/catalog-locale.ts");
  const { languages } = await import("./labels.ts");
  const { publicOfferKey } = await import("../../src/lib/commercial/offer-reference.ts");
  const pictures = new Map();
  const index = {};
  for (const o of offers) {
    const { src, sheet, x, y } = demoMedia(o.productId, o.skuId);
    assert.match(
      src,
      /^\/demo\/(?:signature\/(?:variants|assortment)\.webp|v6\/p[0-9]{2}-[a-z]+\.jpg)$/,
    );
    if (!pictures.has(src)) pictures.set(src, pictures.size);
    const p = products.find((product) => product.id === o.productId);
    assert(p);
    const labels = Object.fromEntries(
      languages.map((lang) => [
        lang,
        {
          title: catalogText(p.title, lang),
          seller: catalogText(o.sellerName, lang),
          variant: o.variant === "Voorbeeldvariant" ? null : catalogText(o.variant, lang),
        },
      ]),
    );
    index[o.id] = {
      key: publicOfferKey(o),
      productId: p.id,
      skuId: o.skuId,
      packQuantity: o.packQuantity,
      image: pictures.get(src),
      sheet,
      x,
      y,
      labels,
    };
  }
  const encoded = Array.from(
    pictures.keys(),
    (src) =>
      "data:image/" +
      (src.endsWith(".webp") ? "webp" : "jpeg") +
      ";base64," +
      readFileSync(join(app, "public", src), "base64"),
  );
  const { outputFiles, metafile } = await build({
    absWorkingDir: app,
    entryPoints: ["scripts/shopping-cards/view.ts"],
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "es2022",
    minify: true,
    write: false,
    metafile: true,
    define: {
      __BORVAT_CARD_INDEX__: JSON.stringify(index),
      __BORVAT_CARD_PICTURES__: JSON.stringify(encoded),
    },
  });
  assert.equal(outputFiles.length, 1);
  for (const path of Object.keys(metafile.inputs))
    assert.match(
      path,
      /^(?:scripts\/shopping-cards\/(?:bridge|labels|view|check)\.ts|src\/lib\/commercial\/offer-reference\.ts|<define:__BORVAT_CARD_(?:INDEX|PICTURES)__>)$/,
    );
  const script = outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
  assert.doesNotMatch(
    script,
    /\bfetch\(|\.innerHTML|sendBeacon\(|\.cookie\b|localStorage|sessionStorage|window\.open\(|window\.location|XMLHttpRequest|new WebSocket\(/,
  );
  const css = readFileSync(join(app, "scripts/shopping-cards/view.css"), "utf8").replace(
    "ICON_DATA",
    "data:image/svg+xml;base64," +
      readFileSync(join(app, "src/assets/borvat-signature.svg"), "base64"),
  );
  const html = `<!doctype html><html lang="nl" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${digest(script, "base64")}'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
 <title>BORVAT Kompas</title><style>${css}</style></head>
 <body><main><p role="status">BORVAT Kompas…</p></main><script>${script}</script></body></html>`;
  assert(Buffer.byteLength(html) < 3000000);
  return { html, uri: "ui://borvat/selection-" + digest(html).slice(0, 20) + ".html" };
}
