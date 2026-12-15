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
async function bundle(desktop = false) {
  const { outputFiles, metafile } = await build({
    absWorkingDir: root,
    entryPoints: ["apps/marketplace/scripts/shopping-server.mjs"],
    bundle: true,
    format: "esm",
    platform: "node",
    target: desktop ? "node22" : "node24",
    minifySyntax: desktop,
    sourcemap: false,
    write: false,
    metafile: true,
    define: {
      __BORVAT_DESKTOP_BUNDLE__: JSON.stringify(desktop),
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
  if (desktop) {
    assert.equal(outputFiles[0].path, "<stdout>");
    assert.equal(Object.values(metafile.outputs).flatMap((o) => o.imports).length, 0);
    assert.doesNotMatch(
      server,
      /node:(?:fs|net|http|child_process)|\bfetch\(|\.listen\(|\.connect\(|\/api\/commerce\/|new (?:WebSocket|XMLHttpRequest)\(|\brequire\(|\bimport\(/,
    );
  }
  return Buffer.from(server);
}
const dir = join(app, "dist", "borvat-shopping");
const output = {};
const names = ["plugin.json", "mcp.json", "README.md", "skills/borvat-shopping/SKILL.md"];
for (const f of names) output[f] = readFileSync(join(root, folder, f));
output["server.mjs"] = await bundle();
output["ZOD-LICENSE.txt"] = readFileSync(join(app, "node_modules/zod/LICENSE"));
const html = join(app, "dist", "BORVAT-Kompas.html");
assert.ok(existsSync(html), "Build commerce:build:kompas first");
output["BORVAT-Kompas.html"] = readFileSync(html);
assert.ok(output["BORVAT-Kompas.html"].includes("Content-Security-Policy"));
if (process.argv.includes("--chat")) {
  const { buildConversation } = await import("./shopping-cards/demo-bundle.mjs");
  await buildConversation(app, { products, offers }, resource, output["BORVAT-Kompas.html"]);
}
if (process.argv.includes("--desktop")) {
  const destination = join(app, "dist", "borvat-mcpb");
  mkdirSync(join(destination, "server"), { recursive: true });
  const desktop = await bundle(true);
  const manifest = readFileSync(join(root, folder, "desktop", "manifest.json"));
  assert.equal(JSON.parse(manifest).version, JSON.parse(output["plugin.json"]).version);
  writeFileSync(join(destination, "manifest.json"), manifest);
  writeFileSync(join(destination, "server/server.mjs"), desktop);
  writeFileSync(
    join(destination, "icon.png"),
    readFileSync(join(root, folder, "desktop", "icon.png")),
  );
  writeFileSync(join(destination, "ZOD-LICENSE.txt"), output["ZOD-LICENSE.txt"]);
  writeFileSync(
    join(destination, "README.md"),
    readFileSync(join(root, folder, "desktop", "README.md")),
  );
  console.log(
    JSON.stringify({
      profile: "offline-mcpb",
      bytes: desktop.length,
      sha256: createHash("sha256").update(desktop).digest("hex"),
    }),
  );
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
