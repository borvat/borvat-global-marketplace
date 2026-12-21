/** Review artifacts. Reuse the pinned marketplace installation, build in memory
 * and write only the known outputs. Never read credentials or call a service. */
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { resolve, dirname } from "node:path";
const app = fileURLToPath(new URL("../", import.meta.url));
const market = resolve(app, "../marketplace");
const { build } = createRequire(resolve(market, "package.json"))("esbuild");
const sha = (body) => createHash("sha256").update(body).digest("base64");
const text = (path) => readFile(path, "utf8");
const escapeText = (value) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const modules = resolve(market, "node_modules");
export async function buildSeller() {
  const result = await build({
    absWorkingDir: app,
    entryPoints: ["src/desk.jsx"],
    write: false,
    bundle: true,
    format: "iife",
    target: "es2022",
    nodePaths: [modules],
    jsx: "automatic",
    minify: true,
    metafile: true,
    legalComments: "inline",
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
  });
  assert.equal(result.outputFiles.length, 1);
  assert.ok(
    Object.values(result.metafile.outputs).every((v) => !v.imports.length),
  );
  // Seller pricing is a quoted sample. Internal cost schedules, rules and
  // account access must not be sent to a browser as part of this exercise.
  const paths = Object.keys(result.metafile.inputs);
  const own = paths.filter((p) => !p.includes("node_modules/"));
  for (const p of own)
    assert.match(
      p,
      /^(src\/|\.\.\/marketplace\/src\/lib\/(commercial\/(catalog-locale|assortment)|shipping\/documents)\.ts$|\.\.\/\.\.\/packages\/markets\/[a-z-]+\.mjs$)/,
      p,
    );
  const js = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
  assert.doesNotMatch(
    js,
    /\bfetch\(|\bXMLHttpRequest\b|\bWebSocket\b|contractPriceCents|marginCentsExVat|supabase\.co/,
  );
  const raw = (
    await Promise.all(
      ["styles", "responsive"].map((name) =>
        text(resolve(app, "src/" + name + ".css")),
      ),
    )
  ).join("\n");
  const file = async (name, mime) =>
    "data:" +
    mime +
    ";base64," +
    (await readFile(resolve(market, "public", name))).toString("base64");
  const css = raw
    .replace(
      "__LATIN__",
      await file("fonts/borvat/manrope.woff2", "font/woff2"),
    )
    .replace(
      "__ARABIC__",
      await file("fonts/borvat/noto-sans-arabic.woff2", "font/woff2"),
    )
    .replace(
      "__ASSORTMENT__",
      await file("demo/signature/assortment.webp", "image/webp"),
    );
  assert.doesNotMatch(
    css,
    /@import|url\(["']?(?!data:)[A-Za-z/]|<\/style|__[A-Z]+__/,
  );
  const licensePaths = [
    "public/demo/ATTRIBUTION.md",
    ...["manrope", "noto-sans-arabic"].map(
      (p) => "public/fonts/borvat/" + p + ".LICENSE.txt",
    ),
    ...["react", "react-dom", "scheduler", "lucide-react"].map(
      (p) => "node_modules/" + p + "/LICENSE",
    ),
  ];
  const credits = (
    await Promise.all(
      licensePaths.map(
        async (p) => p + "\n" + (await text(resolve(market, p))),
      ),
    )
  ).join("\n\n");
  const html = (await text(resolve(app, "index.html")))
    .replace('lang="ar" dir="rtl"', 'lang="nl" dir="ltr"')
    .replace(
      "<!-- seller-credits -->",
      () => '<template id="licenses">' + escapeText(credits) + "</template>",
    );
  const csp = `default-src 'none'; script-src 'sha256-${sha(js)}'; style-src 'sha256-${sha(css)}'; img-src data:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'`;
  const portable = html
    .replace(
      '<link rel="stylesheet" href="./src/styles.css" />',
      () =>
        '<meta http-equiv="Content-Security-Policy" content="' +
        csp +
        '"/><style>' +
        css +
        "</style>",
    )
    .replace(
      '<script type="module" src="./src/app.js"></script>',
      () => "<script>" + js + "</script>",
    );
  assert.ok(portable.includes(sha(js)) && portable.includes(sha(css)));
  assert.doesNotMatch(
    portable,
    /<(?:script|link)[^>]+(?:src|href)="(?:https?:|\.\/)/,
  );
  assert.ok(portable.length < 1600000);
  const artifacts = {
    "index.html": html,
    "src/app.js": js,
    "src/styles.css": css,
    "BORVAT-Seller.html": portable,
    "BORVAT-Seller-AR.html": portable.replace(
      'lang="nl" dir="ltr"',
      'lang="ar" dir="rtl"',
    ),
  };
  for (const [path, body] of Object.entries(artifacts)) {
    const target = resolve(app, "dist", path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, body);
  }
  return {
    bytes: Buffer.byteLength(portable),
    sourceFiles: own.length,
    sha256: createHash("sha256").update(portable).digest("hex"),
  };
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  console.log(await buildSeller());
