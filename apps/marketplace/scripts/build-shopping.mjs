/** Build a self-contained, inspectable local MCP plugin from an explicit
 * set of public files. Do not bundle the storefront application server. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { build } from "esbuild";
import { register } from "tsx/esm/api";
import { selectionResource } from "./shopping-cards/bundle.mjs";
const app = fileURLToPath(new URL("../", import.meta.url));
const root = resolve(app, "../..");
const folder = "integrations/borvat-shopping";
const unregister = register();
const { createCommercialDemoAdapter } = await import("../src/lib/commercial/demo-adapter.ts");
const seed = createCommercialDemoAdapter().getServerSnapshot();
assert.equal(seed.mode, "synthetic-memory-only");
const offers = seed.offers
  .filter((o) => o.state === "published")
  .map((o) => ({
    id: o.id,
    productId: o.productId,
    skuId: o.skuId,
    sellerId: o.sellerId,
    sellerName: o.sellerName,
    variant: o.variant,
    packQuantity: o.packQuantity,
    availabilityExample: o.availabilityExample > 0 ? 1 : 0,
    countries: o.countries,
    state: o.state,
    priceCents: o.priceCents,
    delivery: "",
  }));
const products = seed.products
  .filter((p) => offers.some((o) => o.productId === p.id))
  .map((p) => ({ id: p.id, title: p.title, category: p.category, image: null }));
assert.equal(products.length, 29);
assert.equal(offers.length, 35);
const resource = await selectionResource(app, products, offers);
unregister();
const { outputFiles, metafile } = await build({
  absWorkingDir: root,
  entryPoints: ["apps/marketplace/scripts/shopping-server.mjs"],
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node24",
  sourcemap: false,
  write: false,
  metafile: true,
  define: {
    __BORVAT_REVIEWED_SHOP__: JSON.stringify({ products, offers }),
    __BORVAT_CARD_URI__: JSON.stringify(resource.uri),
    __BORVAT_CARD_HTML__: JSON.stringify(resource.html),
  },
});
for (const f of Object.keys(metafile.inputs)) {
  if (f === "<define:__BORVAT_REVIEWED_SHOP__>") continue;
  if (f === "apps/marketplace/scripts/shopping-cards/selection.ts") continue;
  assert.match(
    f,
    /^(?:apps\/marketplace\/(?:node_modules\/zod\/|scripts\/shopping-(?:server|protocol)\.|src\/lib\/commercial\/)|packages\/markets\/)/,
  );
  assert.doesNotMatch(
    f,
    /demo-adapter|server-adapter|\/mcp\/|checkout|support|session|cart|orders|invoice|supabase/,
  );
}
assert.equal(outputFiles.length, 1);
const server = outputFiles[0].text;
assert.doesNotMatch(
  server,
  /\/api\/commerce\/(?!catalog\?)|process\.env\b|supabase|@lovable|\/workbench|\/api\/email/,
);
const dir = join(app, "dist", "borvat-shopping");
const output = {};
const names = ["plugin.json", "mcp.json", "README.md", "skills/borvat-shopping/SKILL.md"];
for (const f of names) output[f] = readFileSync(join(root, folder, f));
output["server.mjs"] = Buffer.from(server);
output["ZOD-LICENSE.txt"] = readFileSync(join(app, "node_modules/zod/LICENSE"));
const html = join(app, "dist", "BORVAT-Kompas.html");
assert.ok(existsSync(html), "Build commerce:build:kompas first");
output["BORVAT-Kompas.html"] = readFileSync(html);
assert.ok(output["BORVAT-Kompas.html"].includes("Content-Security-Policy"));
if (process.argv.includes("--chat")) {
  const { buildConversation } = await import("./shopping-cards/demo-bundle.mjs");
  await buildConversation(app, { products, offers }, resource, output["BORVAT-Kompas.html"]);
}
for (const [file, body] of Object.entries(output)) {
  const path = join(dir, file);
  mkdirSync(resolve(path, ".."), { recursive: true });
  writeFileSync(path, body);
}
console.log(
  JSON.stringify({
    profile: "read-only-shopping",
    directory: relative(root, dir),
    products: products.length,
    offers: offers.length,
    files: Object.keys(output),
    serverBytes: output["server.mjs"].length,
    serverSha256: createHash("sha256").update(output["server.mjs"]).digest("hex"),
  }),
);
