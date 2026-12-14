/** Exercise the exact artifact offline. Firefox and WebKit load the file
 * directly. Managed Chromium can deny file navigation, so only its initial
 * document is fulfilled in memory, using the same bytes and no server. */
import assert from "node:assert/strict";
import { scanPacks } from "./pack-check-browser.mjs";
import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
const engine = process.env.BORVAT_TEST_BROWSER ?? "chromium";
assert.ok(["chromium", "firefox", "webkit"].includes(engine));
const app = resolve(
  process.argv[2] || "apps/marketplace/dist/BORVAT-Merchants.html",
);
const out = resolve(
  process.env.BROWSER_EVIDENCE_DIR || "/tmp/borvat-merchant-preview-" + engine,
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
  scope:
    "Synthetic statements only. No real money, seller, ERP, bank, carrier or issuance.",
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
    ? "http://127.0.0.1:4122/BORVAT-Merchants.html"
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
        ? route.fulfill({ body: html, contentType: "text/html; charset=utf-8" })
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
  await p.getByTestId("payout-next").waitFor();
  return p;
}
async function shot(p, label, axe = false) {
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
  await p.screenshot({
    path: join(out, label + ".jpg"),
    quality: 90,
    fullPage: true,
  });
  return info;
}
try {
  const p = await open();
  const el = (k) => p.getByTestId(k);
  const nav = async (k) => el("desk-nav-" + k).click();
  const amount = async (key, cents) => {
    const raw = await el(key).innerText();
    assert.ok(raw.includes("€"), key + " " + raw);
    assert.equal(Number(raw.replace(/\D/g, "")), cents, key + " " + raw);
  };
  const day = async (n) =>
    assert.match(
      await el("payout-day").innerText(),
      new RegExp("woensdag " + n + " dec[.]? 2026"),
    );
  await amount("calc-total", 10000);
  await amount("calc-effect", 5000);
  await amount("payout-next", 5000);
  await day(16);
  await shot(p, "nl-NL-wednesday", true);
  const scenario = async (key) => el("scenario").selectOption(key);
  await scenario("noTicket");
  await amount("payout-next", 10000);
  await amount("calc-effect", 0);
  await scenario("open");
  await amount("payout-next", 5000);
  await el("choose-monday").click();
  await day(23);
  await amount("payout-next", 5000);
  await shot(p, "nl-NL-monday");
  await el("choose-atPoint").click();
  await amount("payout-next", 0);
  assert.equal(await el("calc-due").count(), 0);
  assert.doesNotMatch(await el("payout-day").innerText(), /2026/);
  await el("choose-sunday").click();
  await day(16);
  pass(
    "20 x EUR 5, earlier paid order, immediate EUR 50 hold. Sunday 6 December to Wednesday 16, Monday 7 to 23, no collection to no accrual.",
  );
  await scenario("credited");
  await amount("payout-next", 5000);
  await amount("calc-effect", 5000);
  await scenario("day19");
  await amount("calc-paid", 5000);
  await amount("payout-next", 0);
  await day(30);
  await scenario("day20");
  await amount("calc-paid", 5000);
  await amount("calc-effect", 5000);
  await amount("payout-next", 5000);
  await day(30);
  await shot(p, "nl-NL-release", true);
  await scenario("transit");
  await amount("calc-paid", 5000);
  await amount("payout-next", 0);
  await scenario("dispute");
  await amount("payout-next", 0);
  await amount("calc-effect", 5000);
  await scenario("review");
  assert.match(await el("payout-next").innerText(), /Controle/);
  pass(
    "Refund replaces reserve without a second debit. Day 19 holds, day 20 releases only the remaining EUR 50, transit or an escalated dispute keeps the hold, inconsistent evidence suppresses the forecast.",
  );
  await scenario("open");
  await el("unit-price").fill("3,01");
  await el("count").fill("12");
  await amount("calc-total", 3612);
  await amount("calc-shortfall", 1388);
  await amount("payout-next", 0);
  await el("old-amount").fill("11.11");
  await amount("payout-next", 2501);
  await el("unit-price").fill("0,001");
  assert.equal(await el("payout-next").count(), 0);
  await el("calc-reset").click();
  await amount("payout-next", 5000);
  await el("receipt-date").fill("2026-12-31");
  assert.match(await el("payout-day").innerText(), /13 jan[.]? 2027/);
  await el("calc-reset").click();
  pass(
    "New Year, browser outside Europe, exact fractional prices, negative remainder, invalid precision, reset.",
  );
  await el("payout-open").click();
  await el("merchant-finance").waitFor();
  await el("week-2026-12-16").locator("summary").click();
  await shot(p, "nl-NL-calculation", true);
  if (chromium) {
    const d = p.waitForEvent("download");
    await el("desk-download").click();
    const csv = await readFile(await (await d).path(), "utf8");
    assert.equal(csv.trim().split("\n").length, 25);
    assert.equal(
      csv
        .trim()
        .split("\n")
        .filter((l) => l.includes("2026-12-16,matched,")).length,
      20,
    );
    assert.doesNotMatch(csv, /demo-b|email|address|@/i);
  }
  await el("trace-search").fill("box-a-1001");
  assert.equal(await el("trace-due").getAttribute("dateTime"), "2026-12-16");
  await el("trace-search").fill("#TEST-A-PACK");
  assert.equal(await el("trace-due").count(), 0);
  assert.equal(await el("trace-parcel").count(), 1);
  await el("trace-search").fill("TICKET-A");
  assert.equal(await el("trace-due").getAttribute("dateTime"), "2026-12-02");
  await el("trace-clear").click();
  await el("week-2026-12-16").locator(".md-entries button").first().click();
  await el("order-dialog").waitFor();
  await el("invoice-document").locator("summary").click();
  await shot(p, "nl-NL-amount-proof", true);
  await p.keyboard.press("Escape");
  await el("order-dialog").waitFor({ state: "detached" });
  await nav("overview");
  await el("desk-task-dispatch").click();
  await el("order-dialog").waitFor();
  assert.equal(await el("invoice-document").count(), 0);
  await el("close-order").click();
  await nav("picking");
  await el("pick-row").waitFor();
  assert.equal(await el("pick-units").innerText(), "2");
  await scanPacks(p);
  await shot(p, "nl-NL-pick", true);
  await nav("orders");
  await el("order-search").fill("TEST-A-1000");
  assert.equal(await el("order-row").count(), 1);
  await el("order-row").click();
  await el("close-order").click();
  await nav("invoices");
  await el("issuer-seller").check();
  assert.ok(await el("issuer-save").isDisabled());
  await el("issuer-consent").check();
  await el("issuer-save").click();
  assert.equal(await el("active-issuer").getAttribute("data-mode"), "seller");
  await el("invoice-filter").fill("TEST-A-1000");
  assert.equal(
    await el("invoice-row").getAttribute("data-source"),
    "delegated",
  );
  await shot(p, "nl-NL-invoice", true);
  await nav("products");
  for (const [i, n] of [28, 12, 6, 7, 8, 9].entries()) {
    await el("shop").selectOption(String(i));
    await el("stock-search").fill(i % 2 ? "02098406000050" : "2098406000050");
    assert.equal(await el("stock-units").innerText(), String(n));
  }
  await el("shop").selectOption("0");
  await nav("invoices");
  assert.equal(await el("active-issuer").getAttribute("data-mode"), "seller");
  pass(
    "Receipt weeks, detail and customer-document drill-down, filtered order, picking list, six independent item views, future issuer and prior document.",
  );
  await nav("simulator");
  for (const [i, lang, width] of [
    [1, "nl-BE", 390],
    [2, "fr-BE", 820],
    [3, "de-DE", 390],
    [4, "fr-FR", 320],
    [5, "en-NL", 1120],
    [6, "ar", 390],
  ]) {
    await p.setViewportSize({ width, height: 900 });
    await el("market").selectOption(String(i));
    await p.waitForFunction((v) => document.documentElement.lang === v, lang);
    const info = await shot(p, lang + "-calculator", true);
    assert.equal(info.dir, lang === "ar" ? "rtl" : "ltr");
    await nav("overview");
    await shot(p, lang + "-dashboard", true);
    await nav("payments");
    await shot(p, lang + "-payouts", true);
    await nav("products");
    await shot(p, lang + "-products", true);
    await nav("picking");
    await el("pick-more").click();
    await shot(p, lang + "-pick", true);
    await nav("invoices");
    await shot(p, lang + "-invoices", true);
    await nav("simulator");
  }
  await p.context().close();
  const a = await open(true);
  const info = await shot(a, "ar-first", true);
  assert.equal(info.lang, "ar");
  assert.equal(info.dir, "rtl");
  await a.getByTestId("unit-price").fill("٥٫٥٠");
  await a.getByTestId("old-amount").fill("٥٠");
  assert.match(
    await a.getByTestId("payout-next").innerText(),
    /60[.,]00|٦٠٫٠٠/,
  );
  await a.getByTestId("shop").selectOption("1");
  await a.getByTestId("shop").selectOption("0");
  assert.match(
    await a.getByTestId("payout-next").innerText(),
    /60[.,]00|٦٠٫٠٠/,
  );
  await a.context().close();
  pass(
    "NL, DE, BE in French and Dutch, FR, optional English and RTL Arabic. Second document starts in Arabic. No horizontal overflow.",
  );
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.outbound, []);
  result.status = "PASS";
} finally {
  await writeFile(
    join(out, "result.json"),
    JSON.stringify(result, null, 2) + "\n",
  );
  await browser.close();
}
