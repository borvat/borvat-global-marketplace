// Check the local menu with both entry points. Chromium reads only the
// in-memory document. Firefox and WebKit follow the actual sibling links.
import assert from "node:assert/strict";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
const {
  PLAYWRIGHT_MODULE,
  BORVAT_TEST_BROWSER: engine = "chromium",
  AXE_MODULE,
  BROWSER_EVIDENCE_DIR,
  CHROMIUM_PATH,
  BORVAT_TEST_EXECUTABLE,
} = process.env;
const dist = resolve(process.argv[2]);
const evidence = resolve(BROWSER_EVIDENCE_DIR);
await mkdir(evidence, { recursive: true });
const { [engine]: runner } = await import(PLAYWRIGHT_MODULE);
const browser = await runner.launch({
  headless: true,
  executablePath:
    BORVAT_TEST_EXECUTABLE ||
    (engine === "chromium" ? CHROMIUM_PATH : undefined),
});
const chromium = engine === "chromium";
const results = {
  status: "FAIL",
  engine,
  version: browser.version(),
  load: chromium ? "document bytes" : "direct file",
  files: {},
  checks: [],
  accessibility: [],
  screens: [],
  errors: [],
  outbound: [],
};
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 840 },
    offline: true,
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  page.on("pageerror", (e) => results.errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") results.errors.push(m.text().slice(0, 200));
  });
  if (chromium) {
    assert(AXE_MODULE);
    await page.addInitScript({ path: AXE_MODULE });
  }
  let url, html;
  await context.route("**/*", (route) => {
    const r = route.request();
    if (chromium && r.url().split("#")[0] === url && r.isNavigationRequest()) {
      return route.fulfill({
        body: html,
        contentType: "text/html; charset=utf-8",
      });
    }
    if (
      !chromium &&
      r.url().startsWith(pathToFileURL(dist).href + "/") &&
      r.isNavigationRequest()
    )
      return route.continue();
    results.outbound.push(new URL(r.url()).protocol);
    return route.abort();
  });
  const open = async (ar = false) => {
    const name = ar ? "START-AR.html" : "START.html";
    html = await readFile(join(dist, name));
    results.files[name] = createHash("sha256").update(html).digest("hex");
    url = chromium
      ? "http://127.0.0.1:4122/" + name
      : pathToFileURL(join(dist, name)).href;
    await page.goto(url);
    await page.locator(".start").waitFor();
    assert.equal(
      await page.locator("select").inputValue(),
      ar ? "ar-NL" : "nl-NL",
    );
    await page.evaluate(() => document.fonts.ready.then(() => true));
  };
  const shot = async (label) => {
    const file = label + ".jpg";
    await page.screenshot({
      path: join(evidence, file),
      quality: 85,
      fullPage: true,
    });
    results.screens.push(file);
  };
  await open();
  const modes = ["nl-NL", "nl-BE", "fr-BE", "de-DE", "fr-FR", "en-NL", "ar-NL"];
  const links = new Set();
  for (const mode of modes) {
    await page.locator("select").selectOption(mode);
    await page.waitForFunction(
      (mode) => document.documentElement.lang === mode,
      mode,
    );
    assert.equal(
      await page.locator("html").getAttribute("dir"),
      mode === "ar-NL" ? "rtl" : "ltr",
    );
    const suffix = mode === "ar-NL" ? "-AR" : "";
    const urls = await page
      .locator("main a")
      .evaluateAll((els) => els.map((n) => n.getAttribute("href")));
    assert.deepEqual(
      urls.slice(0, 4),
      ["Merchants", "Invoices", "Conversations", "Receipts"].map(
        (key, i) =>
          "BORVAT-" + key + suffix + ".html#" + mode + (i ? "" : "/invoices"),
      ),
    );
    assert.equal(urls.length, 8);
    for (const href of urls) {
      const file = href.split("#")[0];
      assert.match(file, /^BORVAT[-A-Za-z]+\.(html|pdf|zip)$/);
      assert.ok((await stat(join(dist, file))).size > 0);
      links.add(file);
    }
    for (const width of [320, 390, 768, 1024, 1280]) {
      await page.setViewportSize({ width, height: 885 });
      const view = await page.evaluate(async () => {
        await document.fonts.ready;
        return {
          width: document.documentElement.scrollWidth,
          overflow: [
            ...document.querySelectorAll(
              "h1,h2,.doc,.start,.card,.item,p,code",
            ),
          ]
            .filter((n) => n.scrollWidth > n.clientWidth + 1)
            .map((n) => n.tagName),
        };
      });
      assert.equal(view.width, width, mode + " " + width);
      assert.deepEqual(
        view.overflow,
        [],
        mode + " " + width + " " + view.overflow.join(),
      );
      if (
        (width === 1280 && mode === "nl-NL") ||
        (width === 320 && ["de-DE", "ar-NL"].includes(mode))
      )
        await shot(mode + "-" + width);
    }
    if (chromium) {
      const issues = await page.evaluate(async () =>
        (
          await window.axe.run(document, {
            runOnly: {
              type: "tag",
              values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
            },
          })
        ).violations.map((v) => ({
          id: v.id,
          targets: v.nodes.map((n) => n.target),
        })),
      );
      results.accessibility.push({ mode, issues });
    }
  }
  assert.equal(links.size, 22);
  results.checks.push(
    "Seven market choices, twenty-two local destinations, both reading directions and five widths from 320 to 1280",
  );
  await open(true);
  await shot("ar-NL-1280");
  await page.locator("select").selectOption("nl-BE");
  await page.locator("#quick").click();
  await page.waitForFunction(() => document.documentElement.dir === "rtl");
  if (!chromium) {
    for (const [selector, mode] of [
      [".start", "ar-NL"],
      [".start", "de-DE"],
      ['[data-task="support"]', "fr-BE"],
      ['[data-task="receipt"]', "nl-BE"],
      ['[data-task="calc"]', "fr-FR"],
    ]) {
      await open(mode === "ar-NL");
      await page.locator("select").selectOption(mode);
      await page.waitForFunction((v) => location.hash === "#" + v, mode);
      const dest = await page.locator(selector).getAttribute("href");
      await page.locator(selector).click();
      await page.waitForURL(
        pathToFileURL(join(dist, dest.split("#")[0])).href +
          "#" +
          dest.split("#")[1],
      );
      if (selector === ".start") {
        const q = page.getByTestId("invoice-count");
        await q.waitFor();
        assert.equal(await q.innerText(), "20");
        assert.equal(await page.getByTestId("issuer-save").count(), 0);
      } else if (selector.includes("receipt")) {
        await page.getByTestId("proof-jump").click();
        assert.equal(
          await page.getByTestId("proof-due").getAttribute("datetime"),
          "2026-12-16",
        );
      } else if (selector.includes("support")) {
        await page.getByTestId("conversation-preview").waitFor();
        assert.equal(await page.getByTestId("visible-count").innerText(), "1");
      } else {
        assert.equal(await page.locator("#lang").inputValue(), "fr");
        assert.equal(
          (await page.locator("#fee").innerText()).replace(/\D/g, ""),
          "580",
        );
      }
      assert.equal(
        await page.locator("html").getAttribute("dir"),
        mode === "ar-NL" ? "rtl" : "ltr",
      );
      results.checks.push("Direct navigation to " + dest);
    }
  }
  assert.deepEqual(results.errors, []);
  assert.deepEqual(results.outbound, []);
  assert.deepEqual(
    results.accessibility.flatMap((a) => a.issues),
    [],
  );
  results.status = "PASS";
} finally {
  await browser.close();
  await writeFile(
    join(evidence, "guide-result.json"),
    JSON.stringify(results, null, 2) + "\n",
  );
  console.log(JSON.stringify(results));
}
