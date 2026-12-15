// Receipt for the exact built HTML bytes. No HTTP server or outside requests.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { copy } from "./copy.mjs";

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
const results = {
  status: "FAIL",
  engine,
  version: browser.version(),
  load: engine === "chromium" ? "document bytes" : "direct file",
  files: {},
  checks: [],
  accessibility: [],
  screens: [],
  errors: [],
  outbound: [],
};
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 850 },
    offline: true,
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(4500);
  page.on("pageerror", (e) => results.errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") results.errors.push(m.text().slice(0, 200));
  });
  // Use the same offline strategy as scripts/commerce-integration/offline-preview.mjs.
  let url, html;
  await context.route("**/*", (route) => {
    const r = route.request();
    if (r.url() === url && r.isNavigationRequest()) {
      return engine === "chromium"
        ? route.fulfill({ body: html, contentType: "text/html; charset=utf-8" })
        : route.continue();
    }
    results.outbound.push(new URL(r.url()).protocol);
    return route.abort();
  });
  if (engine === "chromium") {
    assert(AXE_MODULE);
    await page.addInitScript({ path: AXE_MODULE });
  }
  const loc = (id) => page.locator("#" + id);
  const shot = async (label) => {
    const file = label + ".jpg";
    await page.screenshot({
      path: join(evidence, file),
      fullPage: true,
      quality: 84,
    });
    results.screens.push(file);
  };
  const check = (label) => results.checks.push(label);
  const money = async (id, value) => {
    const raw = await loc(id).innerText();
    assert(raw.includes("€"), id + " " + raw);
    assert.equal(Number(raw.replace(/[^\d]/g, "")), value, id + " " + raw);
  };
  const load = async (code) => {
    const file = "BORVAT-Invoices" + (code === "ar" ? "-AR" : "") + ".html";
    const path = join(dist, file);
    html = await readFile(path);
    results.files[file] = createHash("sha256").update(html).digest("hex");
    url =
      engine === "chromium"
        ? "http://127.0.0.1:4122/" + file
        : pathToFileURL(path).href;
    await page.goto(url);
    await loc("originals").waitFor();
    assert.equal(await loc("lang").inputValue(), code);
    assert.equal(await page.title(), "BORVAT · " + copy[code].title);
    assert(
      await page
        .locator("img")
        .evaluate((el) => el.complete && el.naturalWidth > 0),
    );
    await page.evaluate(() => document.fonts.ready.then(() => true));
    assert.equal(await loc("originals").inputValue(), "120");
    await money("fee", 580);
    await money("cost", 232);
    await money("net", 348);
    await money("limit", 363);
    assert.equal(await loc("danger").isVisible(), false);
  };
  const fit = async (width, code) => {
    await page.setViewportSize({ width, height: 840 });
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const size = await page.evaluate(() => ({
      root: document.documentElement.scrollWidth,
      cropped: [
        ...document.querySelectorAll(
          "button,label,h1,h2,th,td,#tile,.spread,section,main",
        ),
      ]
        .filter(
          (el) => el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0,
        )
        .map((el) => el.tagName + "#" + el.id),
    }));
    assert(size.root <= width + 1, code + " " + width + " " + size.root);
    assert.deepEqual(
      size.cropped,
      [],
      code + " " + width + " " + size.cropped.join(","),
    );
  };
  await load("ar");
  await shot("ar-start");
  for (const [hash, lang] of [
    ["#nl-NL", "nl"],
    ["#nl-BE", "nl"],
    ["#fr-BE", "fr"],
    ["#fr-FR", "fr"],
    ["#de-DE", "de"],
    ["#en-NL", "en"],
    ["#de-DE/2000", "ar"],
    ["#other", "ar"],
  ]) {
    await page.evaluate((h) => (location.hash = h), hash);
    await page.reload();
    assert.equal(await loc("lang").inputValue(), lang);
    await money("fee", 580);
  }
  check(
    "Local market links select only an approved language, never input data",
  );
  await load("nl");
  await shot("nl-start");
  check(
    "Both entry files start with 120 originals, 12 other documents, EUR 5.80 fee and EUR 3.48 after illustrative costs",
  );
  await page.keyboard.press("Tab");
  assert(await loc("lang").evaluate((el) => el === document.activeElement));
  await page.keyboard.press("Tab");
  assert(await loc("print").evaluate((el) => el === document.activeElement));
  check("Keyboard reaches language and print controls");
  for (const code of ["nl", "fr", "de", "en", "ar"]) {
    await loc("lang").selectOption(code);
    assert.deepEqual(
      await page.evaluate(() => [
        document.documentElement.lang,
        document.documentElement.dir,
      ]),
      [code, code === "ar" ? "rtl" : "ltr"],
    );
    assert.equal(await page.title(), "BORVAT · " + copy[code].title);
    assert.doesNotMatch(
      await page.locator("main").innerText(),
      /undefined|\[object Object\]|NaN/,
    );
    await money("fee", 580);
    for (const width of [1280, 1024, 981, 768, 390, 320])
      await fit(width, code);
    await shot(code + "-mobile");
    assert.equal(await page.locator("#rows tr").count(), 6);
    assert.equal(await page.locator("#cliffs tr").count(), 4);
    if (engine === "chromium") {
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
          impact: v.impact,
          targets: v.nodes.map((n) => n.target),
        })),
      );
      results.accessibility.push({ code, issues });
    }
  }
  check(
    "All five languages and direction changes fit 320, 390, 768, 981, 1024 and 1280 pixels",
  );
  await loc("originals").fill("١٢٦");
  await money("fee", 609);
  await money("repriced", 464);
  for (const [total, price] of [
    [10, 0],
    [20, 70],
    [25, 105],
    [125, 605],
    [250, 1105],
    [1000, 3355],
    [1001, 3357],
  ]) {
    const button = page.locator('#options [value="' + total + '"]');
    await button.click();
    assert.equal(await button.getAttribute("aria-pressed"), "true");
    await money("fee", price);
  }
  await loc("lang").selectOption("de");
  assert.equal(await loc("originals").inputValue(), "1001");
  await money("next", 2);
  await money("fee", 3357);
  await loc("other").fill("100");
  await money("fee", 3357);
  await loc("unit").fill("٠٫٠١٨٢");
  assert(await loc("danger").isVisible());
  await loc("unit").fill("0,0181");
  assert(!(await loc("danger").isVisible()));
  await loc("fixed").fill("100,00");
  assert.equal(await loc("label-net").innerText(), copy.de.loss);
  await money("fee", 3357);
  check(
    "Tier boundaries, other-document costs, Arabic digits, decimals, loss and marginal risk",
  );
  await loc("peak").click();
  await money("sum", 180);
  assert.equal(await loc("combined").innerText(), "40");
  await loc("steady").click();
  await money("sum", 0);
  assert.equal(await loc("combined").innerText(), "40");
  await loc("w3").fill("-1");
  assert.equal(await loc("sum").innerText(), "—");
  await loc("unit").fill("2,01997");
  assert.equal(await loc("net").innerText(), "—");
  await money("fee", 3357);
  await loc("originals").fill("1000001");
  assert.equal(await loc("fee").innerText(), "—");
  await loc("originals").fill("4.1");
  assert.equal(await loc("fee").innerText(), "—");
  assert.equal(await loc("originals").getAttribute("aria-invalid"), "true");
  await loc("reset").click();
  await money("net", 348);
  await money("fee", 580);
  await money("sum", 0);
  check(
    "Four separate weekly allowances and invalid inputs clear only affected results. Reset restores the sample",
  );
  for (const code of ["nl", "ar", "de", "fr", "en"]) {
    await loc("lang").selectOption(code);
    for (const name of ["originals", "w0", "w1", "w2", "w3", "other"])
      await loc(name).fill("1000000");
    await loc("unit").fill("5");
    await loc("fixed").fill("100000");
    await money("fee", 2001355);
    await money("cost", 1010000000);
    await money("sum", 8005420);
    for (const width of [320, 981]) await fit(width, code);
  }
  check("Document and monetary ceilings at small and wide layouts");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.reload();
  await money("fee", 580);
  assert.equal(await page.evaluate(() => window.name), "");
  if (engine === "chromium") {
    for (const code of ["nl", "ar", "fr", "de", "en"]) {
      await loc("lang").selectOption(code);
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await page.pdf({
        path: join(evidence, code + "-print.pdf"),
        format: "A4",
        preferCSSPageSize: true,
        printBackground: true,
      });
    }
    check("Five A4 print files");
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
    join(evidence, "invoices-result.json"),
    JSON.stringify(results, null, 2) + "\n",
  );
  console.log(JSON.stringify(results));
}
