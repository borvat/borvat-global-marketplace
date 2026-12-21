/** Package the isolated storefront as one local HTML file, never the default or server build. */
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { resolve, dirname, extname, join } from "node:path";
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { build } from "vite";
import tailwind from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { register } from "tsx/esm/api";
const unregister = register();
const { demoMedia, inspiration, giftImage, studioImages } =
  await import("../src/components/commercial/shop/demo-media.ts");
const { createCommercialDemoAdapter } = await import("../src/lib/commercial/demo-adapter.ts");
const { memoryTestStorage } = await import("../src/lib/commercial/test-storage.ts");
const { basketRecommendations } = await import("../src/lib/commercial/basket-plan.ts");
unregister();

// The optional starter is a separate artifact and a separate local cart.
// Seed through the regular price and delivery reviews, never by editing a quote.
function starter() {
  if (!process.argv.includes("--basket")) return null;
  const shop = createCommercialDemoAdapter(() => "2026-12-14T08:30:00Z");
  const store = memoryTestStorage();
  shop.restore(store);
  const bottle = "demo-offer-25";
  shop.setOfferPrice(bottle, 1150);
  shop.requestReview(bottle);
  shop.moderate(bottle, "publish");
  const countries = ["NL", "BE", "DE", "FR"];
  for (const country of countries) {
    for (const [role, action, version] of [
      ["seller", "propose", 0],
      ["admin", "approve", 1],
    ])
      shop.reviewDelivery({
        role,
        command: { sellerId: "demo-a", country, profileId: "regional", action, version },
      });
  }
  for (const id of [bottle, "demo-offer-6-medium", "demo-offer-headphones-b"])
    shop.setQuantity(id, 1);
  const replay = createCommercialDemoAdapter();
  replay.restore(store);
  for (const country of countries) {
    const choices = basketRecommendations(
      replay.getSnapshot(),
      country,
      Date.parse("2026-12-14T08:30Z"),
    );
    assert.deepEqual(
      choices.map((i) => [i.goals, i.before.total, i.after.total]),
      [
        [["price"], 12085, 11635],
        [["earlier", "together"], 12085, 12385],
      ],
    );
  }
  return store.read();
}
const example = starter();
const compass = process.argv.includes("--kompas");
const identity = process.argv.includes("--identity");
assert.ok(!identity || compass, "The identity rehearsal uses the Kompas example");
const arabic = process.argv.includes("--ar");
assert.ok(!compass || example === null, "Choose one start page");
assert.ok(!arabic || compass, "--ar is available for the Kompas example");
const initialPage = compass
  ? "/discover?view=assistant&country=NL&lang=" + (arabic ? "ar" : "nl")
  : example === null
    ? "/"
    : "/cart";
const app = fileURLToPath(new URL("../", import.meta.url));
const output = resolve(process.argv[2] || "dist/BORVAT-Demo.html");
assert.equal(extname(output), ".html");
const pub = join(app, "public");
const read = (path) => readFileSync(join(app, path), "utf8");
const escapeText = (text) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const encode = (value, kind) => "data:" + kind + ";base64," + Buffer.from(value).toString("base64");
const dataURL = (p) => {
  if (/^\/guarantees\/eu-(nl|fr|de)\.png$/.test(p))
    return encode(readFileSync(join(pub, p)), "image/png");
  assert.match(p, /^\/(demo\/(signature|v6)|fonts\/borvat)\/[a-z\d-]+\.(jpg|webp|woff2)$/);
  return encode(
    readFileSync(join(pub, p)),
    p.endsWith(".woff2") ? "font/woff2" : p.endsWith(".jpg") ? "image/jpeg" : "image/webp",
  );
};
const files = new Set([
  giftImage,
  ...Object.values(studioImages),
  "/guarantees/eu-nl.png",
  "/guarantees/eu-de.png",
  "/guarantees/eu-fr.png",
]);
for (const line of createCommercialDemoAdapter().getSnapshot().offers) {
  const file = demoMedia(line.productId, line.skuId);
  assert.ok(file, "Missing photo for " + line.productId);
  files.add(file.src);
  const extra = inspiration(line.productId);
  if (extra) files.add(extra);
}
const images = Object.fromEntries([...files].sort().map((p) => [p, dataURL(p)]));
const licenseFiles = [
  "public/guarantees/NOTICE.txt",
  ...readdirSync(join(pub, "fonts/borvat"))
    .filter((name) => name.endsWith(".LICENSE.txt"))
    .sort()
    .map((name) => "public/fonts/borvat/" + name),
  ...["react", "react-dom", "scheduler", "zod", "lucide-react", "tailwindcss"].map(
    (name) => "node_modules/" + name + "/LICENSE",
  ),
];
const credits = licenseFiles.map((p) => p + "\n\n" + read(p)).join("\n\n");
const result = await build({
  root: app,
  configFile: false,
  envFile: false,
  publicDir: pub,
  mode: "portable",
  plugins: [react(), tailwind()],
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    __BORVAT_CART_SAMPLE__: JSON.stringify(example),
    __BORVAT_START_PAGE__: JSON.stringify(initialPage),
    __BORVAT_IDENTITY_LAB__: JSON.stringify(identity),
    "import.meta.env.VITE_BORVAT_RUNTIME": JSON.stringify("isolated"),
  },
  build: {
    write: false,
    copyPublicDir: false,
    target: "es2022",
    lib: { entry: join(app, "scripts/portable-entry.tsx"), name: "BORVAT", formats: ["iife"] },
    cssCodeSplit: false,
    sourcemap: false,
    minify: true,
  },
});
const artifacts = [result].flat().flatMap((bundle) => bundle.output);
const chunk = artifacts.find((x) => x.type === "chunk");
assert.equal(artifacts.filter((x) => x.type === "chunk").length, 1);
assert.deepEqual(chunk.imports, []);
assert.deepEqual(chunk.dynamicImports, []);
assert.ok(!chunk.code.includes("/api/commerce/"), "Connected profile leaked into offline build");
const css = artifacts.find((x) => x.type === "asset" && x.fileName.endsWith(".css"));
const styles = String(css.source).replace(
  /url\(["']?(\/fonts\/borvat\/[a-z-]+\.woff2)["']?\)/g,
  (_, p) => "url(" + dataURL(p) + ")",
);
assert.ok(styles.includes(".bv-header") && styles.includes("data:font/woff2"));
assert.doesNotMatch(styles, /@import|url\(["']?(?:https?:|\/)/);
const code = (
  "const __BORVAT_INLINE__=Object.freeze(" +
  JSON.stringify(images) +
  ");\n" +
  chunk.code
).replace(/<\/script/gi, "<\\/script");
const signature = createHash("sha256").update(code).digest("base64");
const icon = encode(read("src/assets/borvat-signature.svg"), "image/svg+xml");
const html = `<!doctype html>
<html lang="nl-NL" dir="ltr"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${signature}'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>BORVAT · Marketplace</title>
<link rel="icon" type="image/svg+xml" href="${icon}">
<style>${styles}</style></head>
<body><div id="shop"><noscript>Open dit bestand in een browser met JavaScript. / Open this file in a browser with JavaScript.</noscript></div>
<aside aria-label="Licenses" lang="en" dir="ltr" style="max-width:1152px;margin:12px auto;font:12px/1.5 system-ui;padding:0 16px">
<details><summary style="cursor:pointer">BORVAT · Demo media and software licenses</summary><p>Synthetic catalog. These illustrations are sample media, not supplier photographs.</p>
<pre style="white-space:pre-wrap;overflow-wrap:anywhere">${escapeText(credits)}</pre></details>
</aside>
<script>${code}</script></body></html>`;
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, html);
console.log(
  JSON.stringify({
    profile: identity
      ? "identity-lab"
      : compass
        ? "portable-kompas"
        : example
          ? "portable-basket"
          : "portable-isolated",
    initialPage,
    files: files.size,
    bytes: Buffer.byteLength(html),
    sha256: createHash("sha256").update(html).digest("hex"),
  }),
);
