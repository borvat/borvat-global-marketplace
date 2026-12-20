/** Verify the self-contained review file. No HTTP server or web session is involved. */
import { fullPriceJourney } from "./full-price-browser.mjs";
import { inspectNotice } from "./guarantee-check.mjs";
import { comparisonJourney } from "./comparison-browser.mjs";
import { studioJourney } from "./studio-browser.mjs";
import { listJourney } from "./lists-browser.mjs";
import assert from "node:assert/strict";
import { giftJourney } from "./gift-browser.mjs";
import { compareCombination } from "./basket-browser.mjs";
import { localDeliveryExercise } from "./delivery-browser.mjs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

const file = resolve(
  process.argv[2] || "apps/marketplace/dist/BORVAT-Demo.html",
);
// Managed Chromium can disallow file: navigation. Fulfil just the document
// from a byte buffer at a loopback URL. Every other request is aborted.
// Firefox and WebKit can reject even a fulfilled top-level navigation when the offline flag is set.
const html = await readFile(file);
const url = "http://127.0.0.1:4122/BORVAT-Demo.html";
const out = resolve(process.env.BROWSER_EVIDENCE_DIR || "/tmp/borvat-portable");
await mkdir(out, { recursive: true });
if (!process.env.PLAYWRIGHT_MODULE)
  throw Error("Set PLAYWRIGHT_MODULE to the installed Playwright module");
const engine = process.env.BORVAT_TEST_BROWSER || "chromium";
if (!["chromium", "firefox", "webkit"].includes(engine))
  throw Error("Unsupported test browser");
const browsers = await import(
  pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE))
);
const browser = await browsers[engine].launch({
  executablePath:
    engine === "chromium"
      ? process.env.CHROMIUM_PATH
      : process.env.BORVAT_TEST_EXECUTABLE,
  headless: true,
});
const version = browser.version();
const results = [];
try {
  for (const [country, lang, width, term] of [
    ["NL", "nl", 1440, "plantenpot"],
    ["DE", "de", 390, "Übertopf"],
    ["BE", "fr", 320, "cache-pot"],
    ["FR", "fr", 390, "cache-pot"],
  ]) {
    const label = lang + "-" + country + "-" + width;
    const report = {
      label,
      status: "RUNNING",
      errors: [],
      externalRequests: [],
      screens: [],
    };
    results.push(report);
    const context = await browser.newContext({
      offline: engine === "chromium",
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    const documentLoad = async (action) => {
      if (engine !== "chromium") await context.setOffline(false);
      try {
        await action();
      } finally {
        if (engine !== "chromium") await context.setOffline(true);
      }
    };
    page.setDefaultTimeout(6500);
    await context.route("**/*", (route) => {
      const request = route.request();
      const target = new URL(request.url());
      target.hash = "";
      if (request.isNavigationRequest() && target.href === url)
        return route.fulfill({
          contentType: "text/html; charset=utf-8",
          body: html,
        });
      return route.abort();
    });
    page.on("pageerror", (e) => report.errors.push(e.message.slice(0, 200)));
    page.on("console", (m) => {
      if (m.type() === "error") report.errors.push(m.text().slice(0, 200));
    });
    page.on("request", (r) => {
      if (!r.url().startsWith(url) && !r.url().startsWith("data:"))
        report.externalRequests.push(r.url().slice(0, 120));
    });
    const test = (id) => page.getByTestId(id);
    const shot = async (name, expectedCountry = country) => {
      const info = await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(
          [...document.images].map((img) => {
            img.loading = "eager";
            return img.decode();
          }),
        );
        return {
          lang: document.documentElement.lang,
          overflow: document.documentElement.scrollWidth > innerWidth,
          fonts: [...document.fonts]
            .filter((f) => f.status === "loaded")
            .map((f) => f.family),
          remote: [...document.images].some(
            (img) => !img.src.startsWith("data:image/"),
          ),
        };
      });
      assert.equal(info.overflow, false);
      assert.equal(info.remote, false);
      assert.equal(info.lang, lang + "-" + expectedCountry);
      assert.ok(info.fonts.length >= 1);
      await page.screenshot({
        path: join(out, label + "-" + name + ".jpg"),
        quality: 90,
      });
      report.screens.push(name);
    };
    try {
      await documentLoad(() => page.goto(url));
      await test("gift-campaign").waitFor();
      assert.equal(await test("country-select").inputValue(), "NL");
      assert.equal(await test("language-select").inputValue(), "nl");
      await test("country-select").selectOption(country);
      await page.waitForFunction(
        (c) => document.documentElement.lang.endsWith("-" + c),
        country,
      );
      if (country === "BE") await test("language-select").selectOption(lang);
      await page.waitForFunction(
        (l) => document.documentElement.lang === l,
        lang + "-" + country,
      );
      await test("category-tile-wonen").waitFor();
      await shot("home");
      report.fullPrice = await fullPriceJourney({
        page,
        origin: url + "#",
        country,
        lang,
        term,
        shot,
        documentLoad,
      });
      report.comparison = await comparisonJourney({
        page,
        origin: url + "#",
        country,
        lang,
        shot,
        documentLoad,
      });
      report.studio = await studioJourney({
        page,
        origin: url + "#",
        country,
        lang,
        shot,
        documentLoad,
      });
      assert.match(
        await test("gift-campaign").getAttribute("href"),
        /^#\/discover/,
      );
      await test("gift-campaign").click();
      await test("results-count").waitFor();
      await page.goBack();
      await test("gift-campaign").waitFor();
      report.gifts = await giftJourney({ page, shot });
      report.lists = await listJourney({
        page,
        origin: url + "#",
        lang,
        country,
        shot,
        documentLoad,
      });
      await test("search-input").fill(term);
      await test("search-suggestion-prd_006").waitFor();
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await test("product-title").waitFor();
      await inspectNotice(page, lang, { portable:true, capture:()=>shot("guarantee") });
      assert.match(await test("product-price").innerText(), /29[,.]95/);
      await test("add-to-cart-button").click();
      await test("nav-cart").click();
      await test("cart-line-demo-offer-6-medium").waitFor();
      await documentLoad(() => page.reload());
      await test("cart-line-demo-offer-6-medium").waitFor();
      assert.equal(
        await page.locator("html").getAttribute("lang"),
        lang + "-" + country,
      );
      await shot("cart");
      await test("cart-checkout-button").click();
      await test("fill-example").click();
      assert.equal(await test("checkout-country").inputValue(), country);
      await inspectNotice(page, lang, { portable:true });
      assert.equal(await test("checkout-acceptTest").isChecked(),false);
      await test("checkout-acceptTest").check();
      await test("place-order-button").click();
      await test("order-id").waitFor();
      const id = await test("order-id").innerText();
      assert.match(id, /^TEST-/);
      await documentLoad(() => page.reload());
      await test("order-id").waitFor();
      assert.equal(await test("order-id").innerText(), id);
      await inspectNotice(page,lang,{portable:true});
      await shot("order");
      await test("footer-workbench").click();
      await test("ops-seller").selectOption("demo-b");
      await test("prepare-" + id).click();
      await test("ops-role-Beheer").click();
      await shot("admin");
      await page.goBack();
      await test("request-return-demo-b").locator("summary").click();
      await test("notice-send-demo-b").click();
      await test("notice-demo-b").waitFor();
      await documentLoad(() => page.reload());
      await test("notice-demo-b").waitFor();
      report.delivery = await localDeliveryExercise({
        page,
        shot,
        country,
        term,
        documentLoad,
      });
      // After approval checkout is per shop. These two alternatives belong to
      // the same store so both the large and ordinary fees remain visible.
      const params = "?country=" + country + "&lang=" + lang;
      report.combination = await compareCombination({
        page,
        origin: url + "#",
        params,
        shot,
        separate: true,
        originalShipping: 1295,
      });
      assert.deepEqual(report.externalRequests, []);
      assert.deepEqual(report.errors, []);
      report.status = "PASS";
    } catch (error) {
      report.status = "FAIL";
      console.error(
        label,
        error.message.slice(0, 400),
        report.errors,
        report.externalRequests,
      );
      await page
        .screenshot({ path: join(out, label + "-failure.jpg") })
        .catch(() => {});
      process.exitCode = 1;
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  const sha256 = createHash("sha256").update(html).digest("hex");
  await writeFile(
    join(out, "portable.json"),
    JSON.stringify(
      {
        scope:
          (engine !== "chromium"
            ? "Offline during interactions. Navigation fulfilled in memory with all other URLs blocked. "
            : "Browser offline. ") +
          "Single HTML document fulfilled in memory at a loopback URL. file: permissions are browser specific.",
        engine,
        version,
        sha256,
        results,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(results.map((r) => [r.label, r.status]));
}
