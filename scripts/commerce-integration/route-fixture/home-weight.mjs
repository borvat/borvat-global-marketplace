// Compare equivalent cold visits to the compiled site. The fixture intercepts
// data calls. These are asset bytes and per-file gzip estimates, not latency
// measurements or field Web Vitals.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";

export function captureInitial(page, origin) {
  const assets = new Map();
  let duplicate = 0;
  const read = (response) => {
    const u = new URL(response.url());
    if (
      u.origin !== origin ||
      !/\.(?:js|css|woff2|webp|svg|png)$/.test(u.pathname)
    )
      return;
    if (assets.has(u.pathname)) {
      duplicate++;
      return;
    }
    assets.set(u.pathname, response);
  };
  page.on("response", read);
  return async (report) => {
    await page.waitForLoadState("load");
    await page.evaluate(() => document.fonts.ready);
    page.off("response", read);
    const initial = {
      unique: assets.size,
      duplicate,
      files: [],
      scripts: 0,
      rawScript: 0,
      gzipScript: 0,
      styles: 0,
      fonts: 0,
      images: 0,
      practice: [],
    };
    for (const [path, r] of assets) {
      assert.equal(r.status(), 200);
      const bytes = await r.body();
      const kind = path.endsWith(".js")
        ? "scripts"
        : path.endsWith(".css")
          ? "styles"
          : path.endsWith(".woff2")
            ? "fonts"
            : "images";
      const fingerprint = createHash("sha256").update(bytes).digest("hex");
      const gzip = gzipSync(bytes, { level: 9 }).length;
      initial.files.push({ kind, fingerprint, bytes: bytes.length, gzip });
      if (kind === "scripts") {
        initial.scripts++;
        initial.rawScript += bytes.length;
        initial.gzipScript += gzip;
        if (
          bytes.includes("Isolated commerce provider is missing.") ||
          bytes.includes("borvat-commercial-demo-v")
        )
          initial.practice.push(fingerprint);
      } else {
        initial[kind] += bytes.length;
        if (kind === "styles" && bytes.includes(".bv-header"))
          initial.practice.push(fingerprint);
      }
    }
    report.initial = initial;
    console.log("HOME", JSON.stringify({ ...initial, files: undefined }));
    assert.ok(initial.scripts > 0 && initial.styles > 0 && initial.fonts > 0);
    assert.deepEqual(
      initial.practice,
      [],
      "the rehearsal adapter and operator styles must stay out of the first public page",
    );
    // Chosen from the local synthetic reference. Keep an allowance for
    // assets added to the buyer interface without shipping the other app.
    assert.ok(
      initial.rawScript <= 1050000 &&
        initial.gzipScript <= 315000 &&
        initial.styles <= 200000,
      "check the initial script and stylesheet payload",
    );
  };
}
