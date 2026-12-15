import { build } from "esbuild";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { register } from "tsx/esm/api";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
const app = fileURLToPath(new URL("../../", import.meta.url));
const unregister = register({ tsconfig: join(app, "tsconfig.json") });
const { createCommercialDemoAdapter } = await import("../../src/lib/commercial/demo-adapter.ts");
const { BorvatMark } = await import("../../src/components/commercial/shop/brand.tsx");
const { COUNTRIES } = await import("../../../../packages/markets/index.mjs");
unregister();
const { offers } = createCommercialDemoAdapter().getServerSnapshot();
const published = offers
  .filter((o) => o.state === "published" && o.availabilityExample > 0)
  .map(({ id, skuId, productId, countries }) => ({
    id,
    skuId,
    productId,
    countries: countries ?? COUNTRIES,
  }));
const out = join(app, "dist/borvat-login");
mkdirSync(out, { recursive: true });
const read = (path) => readFileSync(join(app, path));
const write = (name, body) => writeFileSync(join(out, name), body);
const raw = readFileSync(join(out, "identity-store.html"), "utf8");
assert.match(raw, /account-trial/);
assert.match(raw, /name="robots" content="noindex,nofollow"/);
assert.doesNotMatch(raw, /\/api\/commerce\/|auth\.openai\.com/);
const logo = renderToStaticMarkup(createElement(BorvatMark))
  .replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ')
  .replaceAll("currentColor", "white")
  .replaceAll("var(--bv-spark)", "#ffdd49");
write("brand.svg", logo);
const fonts = [
  ["manrope", "BV Sans"],
  ["noto-sans-arabic", "BV Arabic"],
  ["roboto-slab", "BV Slab"],
];
write(
  "style.css",
  fonts
    .map(
      ([file, family]) =>
        `@font-face{font-family:"${family}";font-weight:200 800;font-display:swap;src:url(data:font/woff2;base64,${read("public/fonts/borvat/" + file + ".woff2").toString("base64")}) format("woff2")}`,
    )
    .join("\n") +
    "\n" +
    read("scripts/identity-lab/login.css").toString(),
);
write(
  "LICENSES.txt",
  [
    "node_modules/jose/LICENSE.md",
    ...fonts.map(([name]) => "public/fonts/borvat/" + name + ".LICENSE.txt"),
  ]
    .map((f) => f + "\n" + read(f))
    .join("\n\n"),
);
const { outputFiles, metafile } = await build({
  absWorkingDir: app,
  entryPoints: ["scripts/identity-lab/site.mjs"],
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node24",
  sourcemap: false,
  write: false,
  metafile: true,
  define: { __IDENTITY_SHOP_OFFERS__: JSON.stringify(published) },
});
for (const f of Object.keys(metafile.inputs)) {
  if (f === "<define:__IDENTITY_SHOP_OFFERS__>") continue;
  assert.match(
    f,
    /^(?:scripts\/identity-lab\/|src\/lib\/commercial\/|node_modules\/jose\/|\.\.\/\.\.\/packages\/markets\/)/,
  );
}
assert.equal(outputFiles.length, 1);
const server = outputFiles[0].text;
assert.doesNotMatch(
  server,
  /process\.env\b|supabase|auth\.openai\.com|accounts\.google\.com|lovable\.dev|\/api\/commerce\//,
);
write("start.mjs", server);
console.log(
  JSON.stringify({
    profile: "two-origin-local-test",
    offers: published.length,
    bytes: server.length,
    sha256: createHash("sha256").update(server).digest("hex"),
  }),
);
