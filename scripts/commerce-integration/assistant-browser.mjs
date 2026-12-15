/** Drive the actual portable buyer UI. Only serve a memory copy to the browser. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";

const { chromium, webkit, firefox } = await import(
  pathToFileURL(process.env.PLAYWRIGHT_MODULE)
);
const engine = process.env.BORVAT_TEST_BROWSER ?? "chromium";
const driver = { chromium, webkit, firefox }[engine];
assert.ok(driver);
const browser = await driver.launch(
  engine === "chromium"
    ? {
        executablePath: process.env.CHROMIUM_PATH,
        headless: true,
        args: ["--disable-dev-shm-usage"],
      }
    : { headless: true, executablePath: process.env.BORVAT_TEST_EXECUTABLE },
);
const raw = await readFile(
  process.argv.slice(2).find((arg) => arg.endsWith(".html")) ??
    "apps/marketplace/dist/BORVAT-Kompas.html",
);
const info = [];
const save = process.env.BORVAT_ASSISTANT_CAPTURES;
const origin = "http://127.0.0.1:4173/";
async function shot(page, name) {
  if (save)
    await page.screenshot({
      path: join(save, "kompas-" + name + ".jpg"),
      type: "jpeg",
      quality: 87,
    });
}
async function overflow(page) {
  const [width, content] = await page.evaluate(() => [
    innerWidth,
    document.documentElement.scrollWidth,
  ]);
  assert.ok(
    content <= width,
    "Horizontal overflow " + JSON.stringify({ width, content }),
  );
}
async function accessibility(page) {
  return page.evaluate(async () => {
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
}
try {
  if (process.argv.includes("--files")) {
    for (const language of ["nl", "ar"]) {
      const file = pathToFileURL(
        "apps/marketplace/dist/BORVAT-Kompas" +
          (language === "ar" ? "-AR" : "") +
          ".html",
      ).href;
      const page = await browser.newPage({
        viewport: { width: language === "ar" ? 390 : 1366, height: 900 },
      });
      const failures = [];
      page.setDefaultTimeout(5000);
      page.on("pageerror", () => failures.push("page"));
      page.on("request", (r) => {
        if (!r.url().startsWith("file:") && !r.url().startsWith("data:"))
          failures.push("network");
      });
      await page.goto(file);
      await page.getByTestId("compass-result").waitFor();
      assert.equal(
        (await page.locator("html").getAttribute("lang")).split("-")[0],
        language,
      );
      await page.getByTestId("compass-product").click();
      await page.getByTestId("offer-compass").click();
      assert.equal(
        await page.getByTestId("compass-result").getAttribute("data-offer"),
        "demo-offer-15",
      );
      await page.getByTestId("compass-preview").click();
      assert.match(
        await page.getByTestId("compass-note").inputValue(),
        /demo-offer-15/,
      );
      assert.deepEqual(failures, []);
      await page.close();
      info.push({ file: language, failCount: failures.length });
    }
  }
  for (const [country, lang, width] of [
    ["BE", "nl", 1440],
    ["DE", "de", 390],
    ["BE", "fr", 320],
    ["NL", "ar", 390],
    ["FR", "fr", 1024],
    ["NL", "en", 768],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height: width > 900 ? 970 : 870 },
      locale: lang,
      timezoneId: "Europe/Amsterdam",
    });
    const p = await context.newPage();
    const errors = [],
      network = [];
    p.setDefaultTimeout(4500);
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route("**/*", async (r) => {
      if (r.request().url() === origin)
        await r.fulfill({ contentType: "text/html; charset=utf-8", body: raw });
      else {
        network.push(r.request().url());
        await r.abort();
      }
    });
    const test = (id) => p.getByTestId("compass-" + id);
    const audit = engine === "chromium" && !!process.env.AXE_MODULE;
    if (audit) await p.addInitScript({ path: process.env.AXE_MODULE });
    const label = lang + "-" + width;
    try {
      await p.goto(
        origin +
          "#/discover?view=assistant&country=" +
          country +
          "&lang=" +
          lang +
          "&trace=PRIVATE_MARKER",
      );
      await test("result").waitFor();
      await p.evaluate(() => document.fonts.ready);
      await overflow(p);
      assert.equal(
        await test("result").getAttribute("data-offer"),
        "demo-offer-15",
      );
      assert.equal(
        await p.locator("html").getAttribute("dir"),
        lang === "ar" ? "rtl" : "ltr",
      );
      await shot(p, label);
      const issues = audit ? await accessibility(p) : [];
      await test("choose-demo-offer-headphones-b").click();
      assert.equal(
        await test("result").getAttribute("data-offer"),
        "demo-offer-headphones-b",
      );
      await test("preview").click();
      const note = test("note");
      assert.match(
        await note.inputValue(),
        /demo-offer-headphones-b[\s\S]+demo-offer-15/,
      );
      assert.doesNotMatch(
        await note.inputValue(),
        /PRIVATE_MARKER|@|https?:|session|cart=|orderId/,
      );
      if (audit) issues.push(...(await accessibility(p)));
      await overflow(p);
      await shot(p, "note-" + label);
      await test("include").uncheck();
      assert.doesNotMatch(await note.inputValue(), /demo-offer-15/);
      // Exercise the no-clipboard fallback even when browser permissions differ.
      await p.evaluate(() =>
        Object.defineProperty(navigator, "clipboard", {
          value: undefined,
          configurable: true,
        }),
      );
      await test("copy").click();
      assert.equal(
        await note.evaluate(
          (e) => e.selectionStart === 0 && e.selectionEnd === e.value.length,
        ),
        true,
      );
      await p.keyboard.press("Escape");
      await note.waitFor({ state: "detached" });
      await test("product").click();
      assert.match(
        p.url(),
        /\/product\/prd_015\?country=..&lang=..&sku=sku-prd_015&offer=demo-offer-headphones-b&price=delivered$/,
      );
      assert.equal(
        new URLSearchParams(p.url().split("?")[1]).get("country"),
        country,
      );
      assert.equal(
        await p.getByTestId("offer-radio-demo-offer-headphones-b").isChecked(),
        true,
      );
      await p.getByTestId("offer-compass").click();
      assert.equal(
        await test("result").getAttribute("data-offer"),
        "demo-offer-headphones-b",
      );
      await overflow(p);
      await test("example-1").click();
      assert.equal(
        await test("result").getAttribute("data-offer"),
        "demo-offer-25",
      );
      await test("budget").fill(lang === "ar" ? "٢٤٫٨٩" : "24,89");
      await test("submit").click();
      await test("empty").waitFor();
      await test("budget").fill("24.90");
      await test("submit").click();
      assert.equal(
        await test("result").getAttribute("data-offer"),
        "demo-offer-25",
      );
      await test("date").fill("2021-01-01");
      await test("submit").click();
      await test("empty").waitFor();
      await test("example-2").click();
      assert.equal(
        await test("result").getAttribute("data-offer"),
        "demo-offer-6-medium",
      );
      await test("budget").fill("24.905");
      await test("submit").click();
      assert.equal(
        await p.getByTestId("compass").getByRole("alert").count(),
        1,
      );
      assert.equal(await test("product").count(), 0);
      await p.goto(
        origin +
          "#/discover?view=assistant&pick=demo-offer-missing&country=" +
          country +
          "&lang=" +
          lang,
      );
      await test("empty").waitFor();
      assert.equal(await test("product").count(), 0);
      await overflow(p);
      assert.deepEqual(errors, []);
      assert.deepEqual(network, []);
      info.push({
        country,
        language: lang,
        width,
        issues: audit ? issues : null,
        noUnexpectedNetwork: true,
      });
    } catch (e) {
      await shot(p, "failure-" + label);
      console.error({
        country,
        lang,
        width,
        errors,
        network,
        summary: (await p.locator("body").innerText()).slice(0, 530),
      });
      throw e;
    } finally {
      await context.close();
    }
  }
  assert.equal(
    info.flatMap((r) => r.issues ?? []).length,
    0,
    "Accessibility findings",
  );
} finally {
  await browser.close();
  console.log(JSON.stringify({ engine, results: info }));
}
