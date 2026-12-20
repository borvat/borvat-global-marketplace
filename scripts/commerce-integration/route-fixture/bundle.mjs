import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { resolve, join } from "node:path";
import { readdir, readFile } from "node:fs/promises";
import assert from "node:assert/strict";

const root = fileURLToPath(new URL(".", import.meta.url));
const app = resolve(root, "../../../apps/marketplace");
const { build } = createRequire(join(app, "package.json"))("esbuild");
export async function artifacts() {
  const { outputFiles, metafile } = await build({
    absWorkingDir: app,
    tsconfig: join(app, "tsconfig.json"),
    entryPoints: [join(root, "entry.jsx")],
    write: false,
    bundle: true,
    jsx: "automatic",
    target: "es2022",
    minify: true,
    metafile: true,
    nodePaths: [join(app, "node_modules")],
    define: {
      "process.env.NODE_ENV": '"production"',
      "import.meta.env": '{"MODE":"fixture"}',
    },
    plugins: [
      {
        name: "synthetic",
        setup(host) {
          host.onResolve({ filter: /^@tanstack\/react-router$/ }, () => ({
            path: join(root, "router.jsx"),
          }));
          host.onResolve({ filter: /order-status\.functions$/ }, () => ({
            path: join(root, "status.mjs"),
          }));
          host.onResolve({ filter: /integrations\/lovable\/index$/ }, () => ({
            path: join(root, "sample.mjs"),
          }));
          host.onResolve(
            {
              filter:
                /(integrations\/supabase\/client|media\.functions|commercial\/application-provider|commercial\/shop\/initial-offer|commercial\/product-document\.server)$/,
            },
            () => ({ path: join(root, "sample.mjs") }),
          );
        },
      },
    ],
  });
  assert.equal(outputFiles.length, 1);
  for (const name of Object.keys(metafile.inputs))
    assert.doesNotMatch(
      name,
      /@supabase|integrations\/(?:supabase\/client|lovable\/index)|@lovable.dev|\.server\.ts|(?:media|order-status)\.functions\.ts/,
    );
  const where = join(app, ".output/public/assets");
  const styles = (await readdir(where)).filter((k) =>
    /^styles-[\w-]+\.css$/.test(k),
  );
  assert.equal(styles.length, 1, "Run the default build first");
  const files = new Map([
    ["/ui.js", [outputFiles[0].contents, "text/javascript"]],
    ["/style.css", [await readFile(join(where, styles[0])), "text/css"]],
  ]);
  for (const f of ["manrope", "roboto-slab", "noto-sans-arabic"]) {
    const path = "/fonts/borvat/" + f + ".woff2";
    files.set(path, [await readFile(join(app, "public", path)), "font/woff2"]);
  }
  for (const path of ["/demo/v6/p09-servies.jpg", "/demo/prd_001.jpg"]) {
    files.set(path, [await readFile(join(app, "public", path)), "image/jpeg"]);
  }
  for (const family of ["v6", "signature"]) {
    for (const file of await readdir(join(app, "public/demo", family))) {
      if (
        !(
          /^[cp][0-9]{1,2}-[\w-]+\.jpg$/.test(file) ||
          /^[\w-]+\.webp$/.test(file)
        )
      )
        continue;
      const url = `/demo/${family}/${file}`;
      files.set(url, [
        await readFile(join(app, "public", url)),
        file.endsWith(".webp") ? "image/webp" : "image/jpeg",
      ]);
    }
  }
  files.set("/demo/not-a-photo.jpg", [Buffer.from("absent"), "image/jpeg"]);
  const html =
    '<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>BORVAT · Test</title><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script src="/ui.js"></script></body></html>';
  files.set("/", [Buffer.from(html), "text/html"]);
  return files;
}
