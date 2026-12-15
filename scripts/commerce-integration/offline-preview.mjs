/** Exercise the exact artifact offline. Firefox and WebKit load the file
 * directly. Managed Chromium can deny file navigation, so only its initial
 * document is fulfilled in memory, using the same bytes and no server. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";

// Capture the language at the first DOM commit that contains the result.
// Waiting for the language to change can hide a frame announced in the wrong locale.
export async function observeFirstMarket(page, ready) {
  await page.addInitScript((id) => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector(`[data-testid="${id}"]`)) return;
      const { lang, dir } = document.documentElement;
      window.firstVisibleMarket = { lang, dir };
      observer.disconnect();
    });
    observer.observe(document, { subtree: true, childList: true });
  }, ready);
  return async (lang) => {
    await page.getByTestId(ready).waitFor();
    assert.deepEqual(await page.evaluate(() => window.firstVisibleMarket), {
      lang,
      dir: lang === "ar" ? "rtl" : "ltr",
    });
  };
}

export async function preview({ file, scope, ready }) {
  const engine = process.env.BORVAT_TEST_BROWSER ?? "chromium";
  assert.ok(["chromium", "firefox", "webkit"].includes(engine));
  const app = resolve(
    process.argv[2] || "apps/marketplace/dist/" + file + ".html",
  );
  const out = resolve(
    process.env.BROWSER_EVIDENCE_DIR || "/tmp/" + file + "-preview-" + engine,
  );
  await mkdir(out, { recursive: true });
  const browsers = await import(
    pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE))
  );
  const chromium = engine === "chromium";
  const browser = await browsers[engine].launch({
    headless: true,
    executablePath: chromium
      ? process.env.CHROMIUM_PATH
      : process.env.BORVAT_TEST_EXECUTABLE,
  });
  const result = {
    scope,
    engine,
    version: browser.version(),
    load: chromium ? "document bytes" : "direct file",
    checks: [],
    files: [],
    accessibility: [],
    outbound: [],
    errors: [],
    screens: [],
    status: "FAILED",
  };
  const pass = (m) => {
    result.checks.push(m);
    console.log("PASS", m);
  };
  async function open(ar = false) {
    const name = ar ? app.replace(/\.html$/, "-AR.html") : app;
    const html = await readFile(name);
    const url = chromium
      ? "http://127.0.0.1:4122/" + file + ".html"
      : pathToFileURL(name).href;
    result.files.push({
      language: ar ? "ar" : "nl",
      bytes: html.length,
      sha256: createHash("sha256").update(html).digest("hex"),
    });
    const context = await browser.newContext({
      offline: true,
      viewport: { width: ar ? 390 : 1440, height: 960 },
      timezoneId: "America/Los_Angeles",
      reducedMotion: "reduce",
    });
    if (chromium) {
      assert.ok(process.env.AXE_MODULE);
      await context.addInitScript({ path: resolve(process.env.AXE_MODULE) });
    }
    await context.route("**/*", (route) => {
      const r = route.request();
      if (r.url() === url && r.isNavigationRequest())
        return chromium
          ? route.fulfill({
              body: html,
              contentType: "text/html; charset=utf-8",
            })
          : route.continue();
      result.outbound.push(new URL(r.url()).protocol);
      return route.abort();
    });
    const p = await context.newPage();
    p.setDefaultTimeout(7500);
    p.on("pageerror", (err) => result.errors.push(err.message.slice(0, 200)));
    p.on("console", (m) => {
      if (m.type() === "error") result.errors.push(m.text().slice(0, 210));
    });
    await p.goto(url);
    await p.getByTestId(ready).waitFor();
    return p;
  }
  async function shot(p, label, axe = false, fullPage = true) {
    const info = await p.evaluate(async () => {
      await document.fonts.ready;
      const loaded = [...document.fonts]
        .filter((f) => f.status === "loaded")
        .map((f) => f.family);
      return {
        dir: document.documentElement.dir,
        lang: document.documentElement.lang,
        loaded,
        overflow: document.documentElement.scrollWidth > innerWidth,
        width: innerWidth,
      };
    });
    assert.ok(info.loaded.length > 0);
    assert.equal(info.overflow, false, label + " overflow");
    if (axe && chromium) {
      const issues = await p.evaluate(async () =>
        (
          await window.axe.run({
            runOnly: {
              type: "tag",
              values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
            },
          })
        ).violations.map((v) => [
          v.id,
          v.nodes[0].target,
          v.nodes[0].failureSummary,
        ]),
      );
      result.accessibility.push({ label, issues });
      assert.deepEqual(
        issues,
        [],
        label + " accessibility " + JSON.stringify(issues),
      );
    }
    result.screens.push({ label, ...info });
    // Capture the complete document from the top, including sticky elements.
    await p.evaluate(() => {
      if (!document.querySelector("dialog[open]")) window.scrollTo(0, 0);
    });
    await p.screenshot({
      path: join(out, label + ".jpg"),
      quality: 90,
      fullPage,
    });
    return info;
  }

  function verify() {
    assert.deepEqual(result.errors, []);
    assert.deepEqual(result.outbound, []);
    result.status = "PASS";
  }
  async function close() {
    await writeFile(
      join(out, "result.json"),
      JSON.stringify(result, null, 2) + "\n",
    );
    await browser.close();
  }

  return { open, shot, verify, close, pass, chromium };
}
