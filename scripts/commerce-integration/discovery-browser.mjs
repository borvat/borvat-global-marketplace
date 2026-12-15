import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE));
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  args: ["--disable-dev-shm-usage"],
});
const origin = "http://127.0.0.1:4173/";
const body = await readFile("apps/marketplace/dist/BORVAT-Discovery-AR.html");
try {
  for (const width of [320, 390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 960 } });
    page.setDefaultTimeout(5000);
    const failures = [];
    page.on("pageerror", () => failures.push("script"));
    await page.route("**/*", (route) => {
      if (route.request().url() === origin)
        return route.fulfill({ contentType: "text/html; charset=utf-8", body });
      failures.push("network");
      return route.abort();
    });
    if (process.env.AXE_MODULE)
      await page.addInitScript({ path: process.env.AXE_MODULE });
    await page.goto(origin);
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator("#available").textContent(), "34");
    assert.equal(await page.locator("#published").textContent(), "29");
    assert.equal(await page.locator("#rows tr").count(), 36);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.AXE_MODULE)
      assert.deepEqual(
        await page.evaluate(async () =>
          (
            await window.axe.run(document, {
              runOnly: {
                type: "tag",
                values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
              },
            })
          ).violations.map((v) => v.id),
        ),
        [],
      );
    for (const market of ["0", "1", "2", "3", "4"]) {
      await page.locator("#market").selectOption(market);
      for (const [key, n] of [
        ["shown", 34],
        ["sold", 1],
        ["review", 1],
        ["", 36],
      ]) {
        await page.locator("#filter").selectOption(key);
        assert.equal(await page.locator("#rows tr").count(), n);
      }
      await page.locator("#query").fill("sku-prd_025");
      assert.equal(await page.locator("#rows tr").count(), 2);
      assert.match(await page.locator("#rows").innerText(), /24,90/);
      if (market === "2" && process.env.BORVAT_ASSISTANT_CAPTURES)
        await page.screenshot({
          path:
            process.env.BORVAT_ASSISTANT_CAPTURES +
            "/discovery-" +
            width +
            ".jpg",
          quality: 88,
          type: "jpeg",
        });
      await page.locator("#query").fill("");
    }
    assert.deepEqual(failures, []);
    console.log(
      JSON.stringify({
        width,
        views: 5,
        offers: 36,
        errors: failures.length,
        axe: !!process.env.AXE_MODULE,
      }),
    );
    await page.close();
  }
} finally {
  await browser.close();
}
