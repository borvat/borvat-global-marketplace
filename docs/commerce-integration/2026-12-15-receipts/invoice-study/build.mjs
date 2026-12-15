// From the repository root, pass an output directory outside the source tree.
// No remote fonts, runtime dependencies, customer inputs or service calls.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Script } from "node:vm";
import { copy } from "./copy.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = resolve(here, "../../../..");
if (!process.argv[2]) throw Error("Provide an output directory");
const out = resolve(process.argv[2]);
const read = (file) => readFile(join(here, file), "utf8");
const escape = (x) =>
  x.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const base64 = (bytes) => Buffer.from(bytes).toString("base64");
const sha = (x) => createHash("sha256").update(x);
const logoSource = await readFile(
  join(root, "apps/marketplace/src/components/commercial/shop/brand.tsx"),
  "utf8",
);
const logo = logoSource
  .match(/<svg [^]*?<\/svg>/)?.[0]
  .replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ')
  .replaceAll("fillRule", "fill-rule")
  .replaceAll("currentColor", "#18388e")
  .replaceAll("var(--bv-spark)", "#f5b519");
if (!logo || !logo.includes("<path")) throw Error("BORVAT logo unavailable");
const fonts = join(root, "apps/marketplace/public/fonts/borvat");
let notices = "",
  faces = "";
for (const [name, file] of [
  ["Manrope", "manrope"],
  ["Arabic", "noto-sans-arabic"],
]) {
  const data = await readFile(join(fonts, file + ".woff2"));
  notices +=
    name +
    "\n" +
    (await readFile(join(fonts, file + ".LICENSE.txt"), "utf8")) +
    "\n\n";
  faces +=
    "@font-face{font-family:" +
    name +
    ";font-weight:100 900;font-style:normal;font-display:swap;src:url(data:font/woff2;base64," +
    base64(data) +
    ') format("woff2")}\n';
}
const css = faces + (await read("style.css"));
const template = await read("layout.html");
const body = template
  .replace("@wordmark@", "data:image/svg+xml;base64," + base64(logo))
  .replace("@notices@", () => escape(notices));
const required = new Set(
  [...template.matchAll(/data-(?:word|name)="([^"]+)"/g)].map((m) => m[1]),
);
const keys = Object.keys(copy.nl).sort().join();
for (const [code, words] of Object.entries(copy)) {
  if (
    Object.keys(words).sort().join() !== keys ||
    [...required].some((k) => !words[k])
  )
    throw Error("Missing labels for " + code);
}
// Keep one source of truth for the ranges and the integer calculations.
// The bundle is intentionally built from these four pure, local modules.
const model = (await read("model.mjs")).replace(
  /^import \{[^}]+\} from "\.\.\/\.\.\/\.\.\/\.\.\/packages\/markets\/invoice-tiers\.mjs";\s*/,
  "",
);
const script =
  '(() => {\n"use strict";\n' +
  [
    await readFile(join(root, "packages/markets/invoice-tiers.mjs"), "utf8"),
    model,
    await read("copy.mjs"),
    await read("page.mjs"),
  ]
    .join("\n")
    .replace(/^export /gm, "") +
  "\n})();";
if (/<\/script\b/i.test(script) || /<\/style\b/i.test(css))
  throw Error("Unsafe bundle");
new Script(script);
const csp =
  "default-src 'none'; script-src 'sha256-" +
  sha(script).digest("base64") +
  "'; style-src 'unsafe-inline'; font-src data:; img-src data:; base-uri 'none'; form-action 'none'";
await mkdir(out, { recursive: true });
for (const code of ["nl", "ar"]) {
  const html = `<!doctype html>
<html lang="${code}" dir="${code === "ar" ? "rtl" : "ltr"}">
<head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>BORVAT · ${escape(copy[code].title)}</title><style>${css}</style></head>
<body>${body}<script>${script}</script></body></html>
`;
  const name = "BORVAT-Invoices" + (code === "ar" ? "-AR" : "") + ".html";
  await writeFile(join(out, name), html);
  console.log(sha(html).digest("hex"), name);
}
