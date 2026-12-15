/** Real isolated card → explicit pick → exact variant in the bundled shop. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
const playwright = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE));
const engine = process.env.BORVAT_TEST_BROWSER ?? "chromium";
assert(["chromium", "firefox", "webkit"].includes(engine));
const browser = await playwright[engine].launch({
  headless: true,
  ...(engine === "chromium"
    ? {
        executablePath: process.env.CHROMIUM_PATH,
        args: ["--disable-dev-shm-usage"],
      }
    : { executablePath: process.env.BORVAT_TEST_EXECUTABLE }),
});
const save = process.env.BORVAT_ASSISTANT_CAPTURES;
const files = process.argv.includes("--files");
const audit = engine === "chromium" && !!process.env.AXE_MODULE;
const output = [];
const url = "http://127.0.0.1:4173/";
async function shot(page, suffix) {
  if (save && engine === "chromium") {
    const viewport = page.viewportSize();
    const height = await page.evaluate(
      () => document.documentElement.scrollHeight,
    );
    if (height > viewport.height)
      await page.setViewportSize({ ...viewport, height });
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    await page.screenshot({
      path: join(save, "demo-" + suffix + ".jpg"),
      type: "jpeg",
      quality: 88,
      fullPage: true,
    });
    if (height > viewport.height) await page.setViewportSize(viewport);
  }
}
async function overflow(scope) {
  const [available, total] = await scope.evaluate(() => [
    innerWidth,
    document.documentElement.scrollWidth,
  ]);
  assert(total <= available, JSON.stringify({ total, available }));
}
async function checkAccessibility(page) {
  const issues = await page.evaluate(async () => {
    const report = await window.axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
      },
    });
    return report.violations.map((v) => [
      v.id,
      v.nodes.slice(0, 4).map((n) => n.target),
    ]);
  });
  assert.deepEqual(issues, []);
}
try {
  for (const [country, lang, width] of [
    ["NL", "nl", 1440],
    ["BE", "fr", 1280],
    ["NL", "ar", 390],
    ["DE", "de", 320],
    ["BE", "nl", 768],
    ["NL", "en", 861],
    ["FR", "fr", 390],
  ]) {
    const suffix = country + "-" + lang + "-" + width;
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      timezoneId: "Europe/Amsterdam",
      locale: lang,
    });
    const errors = [],
      network = [];
    // Playwright's "block" injects navigator.serviceWorker into the opaque
    // subframe, where even a property read throws. Audit workers separately.
    context.on("serviceworker", () => errors.push("worker"));
    context.setDefaultTimeout(7500);
    const file =
      "apps/marketplace/dist/BORVAT-Chat-Demo" +
      (lang === "ar" ? "-AR" : "") +
      ".html";
    const raw = await readFile(file);
    const entry = files ? pathToFileURL(file).href : url;
    context.on("page", (p) =>
      p.on("pageerror", (err) => errors.push(err.message)),
    );
    context.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text().slice(0, 225));
    });
    context.on("request", (r) => {
      if (r.url() !== entry && !/^(?:blob:|data:|about:)/.test(r.url()))
        network.push(r.url().slice(0, 80));
    });
    await context.route(/^https?:/, async (route) => {
      if (!files && route.request().url() === entry)
        await route.fulfill({
          contentType: "text/html; charset=utf-8",
          body: raw,
        });
      else await route.abort();
    });
    if (audit) await context.addInitScript({ path: process.env.AXE_MODULE });
    const p = await context.newPage();
    try {
      await p.goto(entry);
      const frame = p.frameLocator("iframe");
      const radios = frame.locator("input.pick");
      const primary = frame.locator("button.primary");
      const link = p.locator(".confirmation a");
      assert.equal(
        await p.locator("html").getAttribute("lang"),
        lang === "ar" ? "ar" : "nl",
      );
      await p.locator("#country").selectOption(country);
      await p.locator("#language").selectOption(lang);
      await radios.nth(1).waitFor({ state: "attached" });
      assert.equal(await radios.count(), 2);
      assert.equal(await primary.isDisabled(), true);
      assert.equal(await link.count(), 0);
      assert.equal(
        await p.locator("iframe").getAttribute("sandbox"),
        "allow-scripts",
      );
      assert.equal(await frame.locator("html").getAttribute("lang"), lang);
      assert.equal(await p.locator(".spread strong").count(), 1);
      await p.evaluate(() => document.fonts.ready);
      await p.waitForFunction(
        () => document.querySelector("iframe")?.style.height,
      );
      await overflow(p);
      const visibleFrame = p.frames().find((f) => f.parentFrame());
      await overflow(visibleFrame);
      if (audit) await checkAccessibility(p);
      await shot(p, suffix);
      await frame.locator("label.option").nth(1).click();
      assert.equal(await link.count(), 0);
      await primary.click();
      await link.waitFor();
      const path = await link.getAttribute("href");
      assert(path.startsWith("blob:"));
      assert.equal(
        path.split("#")[1],
        "/product/prd_015?country=" +
          country +
          "&lang=" +
          lang +
          "&sku=sku-prd_015&offer=demo-offer-headphones-b&price=delivered",
      );
      await shot(p, suffix + "-shared");
      const [shop] = await Promise.all([
        context.waitForEvent("page"),
        link.click(),
      ]);
      const chosen = shop.getByTestId("offer-radio-demo-offer-headphones-b");
      await chosen.waitFor({ state: "attached" });
      assert.equal(await chosen.isChecked(), true);
      assert.equal(await shop.evaluate(() => opener === null), true);
      await overflow(shop);
      await shop.getByTestId("offer-compass").click();
      assert.equal(
        await shop.getByTestId("compass-result").getAttribute("data-offer"),
        "demo-offer-headphones-b",
      );
      await shop.close();
      await frame.locator("button.refresh").click();
      await link.waitFor({ state: "detached" });
      assert.equal(await primary.isDisabled(), true);
      for (const [example, count] of [
        ["bottle", 1],
        ["sofa", 2],
        ["table", 3],
      ]) {
        await p.locator('[data-preset="' + example + '"]').click();
        await radios.nth(count - 1).waitFor({ state: "attached" });
        assert.equal(await radios.count(), count);
        assert.equal(await p.locator(".spread").count(), 0);
      }
      const search = p.locator("#term"),
        amount = p.locator("#amount");
      await search.fill("zandbeige");
      await amount.fill("1350");
      await amount.press("Enter");
      await radios.first().waitFor({ state: "attached" });
      assert.equal(await radios.count(), 1);
      assert.equal(
        await radios.first().getAttribute("value"),
        "demo-offer-2-zandbeige",
      );
      await search.fill("thermos");
      await amount.fill(lang === "ar" ? "٢٤٫٩٠" : "24,90");
      await amount.press("Enter");
      await radios.first().waitFor({ state: "attached" });
      assert.equal(await radios.count(), 1);
      assert.equal(await radios.first().getAttribute("value"), "demo-offer-25");
      await amount.fill("24,89");
      await amount.press("Enter");
      assert.equal(await p.locator("iframe").count(), 0);
      assert((await p.locator(".hint").textContent()).trim().length > 0);
      await amount.fill("24,899");
      await amount.press("Enter");
      assert.equal(await amount.getAttribute("aria-invalid"), "true");
      assert.equal(await p.locator("iframe").count(), 0);
      await search.fill("test@example.invalid");
      await amount.fill("2500");
      await amount.press("Enter");
      assert.equal(await search.getAttribute("aria-invalid"), "true");
      assert.equal(await p.locator("iframe").count(), 0);
      assert.equal(await link.count(), 0);
      await overflow(p);
      assert.deepEqual(network, []);
      assert.deepEqual(errors, []);
      output.push({
        country,
        lang,
        width,
        exactSeller: true,
        sharedOnlyWhenPicked: true,
        otherPresets: 3,
        centBoundary: true,
        network: network.length,
        errors: errors.length,
      });
    } catch (e) {
      console.error(
        JSON.stringify({
          country,
          lang,
          width,
          errors,
          network,
          rendered: (await p.locator("main").textContent()).slice(-180),
        }),
      );
      await shot(p, suffix + "-error");
      throw e;
    } finally {
      await context.close();
    }
  }
  console.log(
    JSON.stringify({
      engine,
      version: browser.version(),
      files,
      audit,
      output,
    }),
  );
} finally {
  await browser.close();
}
