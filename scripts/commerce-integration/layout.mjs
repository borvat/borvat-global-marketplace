/** Chromium loopback only. These are cold loads, not field data or a Lighthouse score. */
import assert from "node:assert/strict";

export async function measureLayouts(browser, origin) {
  const samples = [];
  for (const width of [390, 1440]) {
    for (const [path, lang] of [
      ["/", "nl-NL"],
      ["/discover?country=DE", "de-DE"],
      ["/product/prd_001?country=FR", "fr-FR"],
    ]) {
      const context = await browser.newContext({
        viewport: { width, height: width === 1440 ? 900 : 844 },
      });
      try {
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => {
          if (message.type() === "error") errors.push(message.text());
        });
        await context.route("**/*", (route) => {
          if (new URL(route.request().url()).origin === origin)
            return route.continue();
          errors.push("external request");
          return route.abort();
        });
        await page.addInitScript(() => {
          window.initialLayout = { shiftSum: 0 };
          new PerformanceObserver((list) => {
            for (const row of list.getEntries())
              if (!row.hadRecentInput)
                window.initialLayout.shiftSum += row.value;
          }).observe({ type: "layout-shift", buffered: true });
          new PerformanceObserver((list) => {
            for (const row of list.getEntries())
              window.initialLayout.paintMs = Math.round(row.startTime);
          }).observe({ type: "largest-contentful-paint", buffered: true });
        });
        const response = await page.goto(origin + path, {
          waitUntil: "networkidle",
        });
        assert.equal(response.status(), 200);
        const html = await response.text();
        assert.match(html, /data-testid="discovery-product"/);
        assert.match(html, new RegExp('<html[^>]+lang="' + lang + '"'));
        await page.waitForFunction(
          () =>
            window.initialLayout.paintMs > 0 &&
            document.fonts.status === "loaded" &&
            document.querySelector("main .bv-save:enabled"),
        );
        const sample = await page.evaluate(() => ({
          ...window.initialLayout,
          lang: document.documentElement.lang,
          width: window.innerWidth,
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          resourceBytes: performance
            .getEntriesByType("resource")
            .reduce((n, r) => n + r.encodedBodySize, 0),
        }));
        assert.deepEqual(errors, []);
        assert.equal(sample.lang, lang);
        assert.equal(sample.width, width);
        assert.equal(sample.overflow, 0);
        // Sum over initial non-input shifts. This also bounds the largest session window.
        assert.ok(sample.shiftSum <= 0.1, JSON.stringify({ path, sample }));
        samples.push({ path, ...sample });
      } finally {
        await context.close();
      }
    }
  }
  return {
    case: "Cold Chromium page loads through network idle on loopback. Sum of shifts without recent input. Paint timings are observations only.",
    status: "PASS",
    samples,
  };
}
