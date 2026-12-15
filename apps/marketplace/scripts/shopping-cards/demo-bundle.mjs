// An inspectable local host for the very same MCP Apps document. Both
// documents are fixed at build time. Neither can be supplied by the visitor.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";

const digest = (s, encoding = "hex") => createHash("sha256").update(s).digest(encoding);
const b64 = (bytes) => Buffer.from(bytes).toString("base64");
function verifiedScript(document) {
  const sources = [...document.toString().matchAll(/<script>([\s\S]+?)<\/script>/g)];
  assert.equal(sources.length, 1);
  const mark = "'sha256-" + digest(sources[0][1], "base64") + "'";
  assert(document.includes("script-src " + mark + ";"));
  return mark;
}
export async function buildConversation(app, seed, resource, shop) {
  const read = (file) => readFileSync(join(app, file));
  const { outputFiles, metafile } = await build({
    absWorkingDir: app,
    entryPoints: ["scripts/shopping-cards/demo.ts"],
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "es2022",
    minify: true,
    write: false,
    metafile: true,
    define: { __BORVAT_REVIEWED_SHOP__: JSON.stringify(seed) },
  });
  assert.equal(outputFiles.length, 1);
  for (const f of Object.keys(metafile.inputs)) {
    assert.match(
      f,
      /^(?:scripts\/(?:portable-schema\.ts|shopping-cards\/(?:demo(?:-copy|-host)?|selection|labels)\.ts)|node_modules\/zod\/|src\/lib\/commercial\/|\.\.\/\.\.\/packages\/markets\/|<define:__BORVAT_REVIEWED_SHOP__>)/,
    );
    assert.doesNotMatch(
      f,
      /demo-adapter|server-adapter|\/mcp\/|checkout|support|session|cart|orders|invoice|supabase/,
    );
  }
  const code = outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
  assert.doesNotMatch(
    code,
    /\bfetch\(|\.innerHTML|sendBeacon\(|\.cookie\b|localStorage|sessionStorage|window\.open\(|window\.location|XMLHttpRequest|new WebSocket\(/,
  );
  // Sandboxed srcdoc and blob navigations can also inherit the outer policy.
  const allowed = [
    "'sha256-" + digest(code, "base64") + "'",
    verifiedScript(resource.html),
    verifiedScript(shop),
  ].join(" ");
  const icon = "data:image/svg+xml;base64," + b64(read("src/assets/borvat-signature.svg"));
  const css = read("scripts/shopping-cards/demo.css")
    .toString()
    .replace("ICON_DATA", icon)
    .replace(
      "LATIN_DATA",
      "data:font/woff2;base64," + b64(read("public/fonts/borvat/manrope.woff2")),
    )
    .replace(
      "ARABIC_DATA",
      "data:font/woff2;base64," + b64(read("public/fonts/borvat/noto-sans-arabic.woff2")),
    );
  for (const lang of ["nl", "ar"]) {
    const ar = lang === "ar";
    const html = `<!doctype html>
<html lang="${lang}" dir="${ar ? "rtl" : "ltr"}"><head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${allowed}; style-src 'unsafe-inline'; frame-src 'self' blob:; img-src data:; font-src data:; form-action 'none'; base-uri 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>BORVAT Kompas · ${ar ? "تجربة محلية" : "Lokale demo"}</title>
<link rel="icon" href="${icon}"><style>${css}</style></head>
<body><noscript>${ar ? "افتح الملف في متصفح يدعم جافاسكربت." : "Open dit bestand in een browser met JavaScript."}</noscript>
<header><div class="top bound"><strong dir="ltr">BORVAT <span>Kompas</span></strong><div id="options"></div></div></header>
<main class="bound"><div id="form"></div><section id="chat"></section></main>
<footer class="bound"></footer>
<template id="card-data">${b64(resource.html)}</template><template id="shop-data">${b64(shop)}</template>
<script>${code}</script></body></html>`;
    const filename = "BORVAT-Chat-Demo" + (ar ? "-AR" : "") + ".html";
    assert(Buffer.byteLength(html) < 12000000);
    writeFileSync(join(app, "dist", filename), html);
    console.log(
      JSON.stringify({
        profile: "offline-conversation",
        filename,
        card: resource.uri,
        bytes: Buffer.byteLength(html),
        sha256: digest(html),
      }),
    );
  }
}
