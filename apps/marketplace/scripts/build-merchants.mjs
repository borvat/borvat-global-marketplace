/** Single-file teaching example. No service imports, customers, provider or local credentials. */
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { resolve, dirname, join } from "node:path";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { build } from "vite";
import react from "@vitejs/plugin-react";

const app = fileURLToPath(new URL("../", import.meta.url));
const file = resolve(process.argv[2] || "dist/BORVAT-Merchants.html");
const payments = process.argv.includes("--payments");
const support = process.argv.includes("--support");
assert.ok(!(support && payments));
const views = support ? await (await import("./support-preview/record.mjs")).recordSupport() : null;
assert.match(file, /\.html$/);
const read = (p) => readFileSync(join(app, p), "utf8");
const escapeText = (s) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const hash = (content, mode = "hex") => createHash("sha256").update(content).digest(mode);
const inline = (src, type) =>
  "data:" + type + ";base64," + readFileSync(join(app, src)).toString("base64");
const built = await build({
  root: app,
  configFile: false,
  envFile: false,
  mode: "portable",
  publicDir: join(app, "public"),
  plugins: [react()],
  define: {
    ...(support && { __BORVAT_VIEWS__: JSON.stringify(views) }),
    "process.env.NODE_ENV": JSON.stringify("production"),
    "import.meta.env.VITE_BORVAT_RUNTIME": JSON.stringify("isolated"),
  },
  build: {
    write: false,
    copyPublicDir: false,
    target: "es2022",
    lib: {
      entry: join(
        app,
        support ? "scripts/support-preview/entry.tsx" : "scripts/merchant-preview/entry.tsx",
      ),
      name: "BORVAT",
      formats: ["iife"],
    },
    cssCodeSplit: false,
    sourcemap: false,
    minify: true,
  },
});
const files = [built].flat().flatMap((result) => result.output);
const chunks = files.filter((o) => o.type === "chunk");
assert.equal(chunks.length, 1);
const [chunk] = chunks;
assert.deepEqual(chunk.imports, []);
assert.deepEqual(chunk.dynamicImports, []);
const code = chunk.code.replace(/<\/script/gi, "<\\/script");
assert.doesNotMatch(code, /\/api\/commerce\/|\bfetch\(|XMLHttpRequest|new WebSocket\(/);
const css = files.find((o) => o.type === "asset" && o.fileName.endsWith(".css"));
const styles = String(css.source).replace(
  /url\(["']?(\/fonts\/borvat\/[a-z-]+\.woff2)["']?\)/g,
  (_, src) => "url(" + inline("public" + src, "font/woff2") + ")",
);
assert.ok(
  styles.includes(".pv-top") &&
    styles.includes(support ? ".cv-stage" : ".md-hero") &&
    styles.includes("data:font/woff2"),
);
assert.doesNotMatch(styles, /@import|url\(["']?(?:https?:|\/)/);
const notices = [
  "public/fonts/borvat/manrope.LICENSE.txt",
  "public/fonts/borvat/noto-sans-arabic.LICENSE.txt",
  ...["react", "react-dom", "scheduler", "zod", "lucide-react"].map(
    (n) => "node_modules/" + n + "/LICENSE",
  ),
]
  .map((p) => p + "\n\n" + read(p))
  .join("\n\n");
const icon = inline("src/assets/borvat-signature.svg", "image/svg+xml");
mkdirSync(dirname(file), { recursive: true });
for (const ar of [false, true]) {
  const output = ar ? file.replace(/\.html$/, "-AR.html") : file;
  const html = `<!doctype html>
<html lang="${ar ? "ar" : "nl-NL"}" dir="${ar ? "rtl" : "ltr"}"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash(code, "base64")}'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>BORVAT · ${support ? (ar ? "المحادثات والخصوصية" : "Berichten en privacy") : payments ? (ar ? "دفعات التاجر" : "Uitbetalingen") : ar ? "حاسبة التاجر" : "Verkoperscentrum"}</title>
<link rel="icon" type="image/svg+xml" href="${icon}">
<style>${styles}</style></head>
<body${payments ? " data-payments" : ""}><div id="workshop"><noscript>${ar ? "افتح هذا الملف في متصفح يدعم جافاسكربت." : "Open dit bestand in een browser met JavaScript."}</noscript></div>
<aside aria-label="Licenses" class="licenses" dir="ltr" lang="en"><details><summary>BORVAT · Software &amp; font licenses</summary><pre>${escapeText(notices)}</pre></details></aside>
<script>${code}</script></body></html>`;
  writeFileSync(output, html);
  console.log(
    JSON.stringify({
      profile: support
        ? "offline-conversations"
        : payments
          ? "offline-merchant-payments"
          : "offline-merchant",
      language: ar ? "ar" : "nl-NL",
      bytes: Buffer.byteLength(html),
      sha256: hash(html),
    }),
  );
}
