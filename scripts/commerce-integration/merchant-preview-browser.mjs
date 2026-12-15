import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { scanPacks } from "./pack-check-browser.mjs";
import { preview, observeFirstMarket } from "./offline-preview.mjs";
import { inspectInvoiceWeek } from "./invoice-pricing-browser.mjs";
const { open, shot, pass, chromium, verify, close } = await preview({
  file: "BORVAT-Merchants",
  ready: "payout-next",
  scope:
    "Synthetic statements only. No real money, seller, ERP, bank, carrier or issuance.",
});
try {
  const p = await open();
  const el = (k) => p.getByTestId(k);
  const nav = async (k) => el("desk-nav-" + k).click();
  const checkGroups = async () => {
    for (const [label, stamp, count, day, date] of [
      ["calc-first-count", "calc-received", 15, "calc-due", 6],
      ["calc-second-count", "calc-second-received", 5, "calc-next-due", 7],
    ]) {
      const group = el(label);
      assert.equal(await group.innerText(), count + " / 20");
      assert.equal(await group.getAttribute("dir"), "ltr");
      const received = el(stamp).locator("time");
      assert.equal(await received.getAttribute("datetime"), "2026-12-0" + date);
      assert.equal(
        await el(day).locator("time").getAttribute("datetime"),
        date === 6 ? "2026-12-16" : "2026-12-23",
      );
      // Keep count and calendar day distinct, including in an RTL paragraph.
      const a = await group.boundingBox();
      const b = await received.boundingBox();
      assert.ok(
        a.x + a.width + 3 < b.x ||
          b.x + b.width + 3 < a.x ||
          a.y + a.height + 3 < b.y ||
          b.y + b.height + 3 < a.y,
        "An order count touches the date",
      );
    }
  };
  // Page width alone misses a final letter wrapping onto its own line.
  async function checkWords(lang, selector) {
    const broken = await p.evaluate((selector) => {
      const bad = [];
      for (const element of document.querySelectorAll(selector)) {
        const words = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        while (words.nextNode()) {
          const node = words.currentNode;
          for (const match of node.textContent.matchAll(/[\p{L}\p{M}]{3,}/gu)) {
            const range = document.createRange();
            range.setStart(node, match.index);
            range.setEnd(node, match.index + match[0].length);
            const lines = [...range.getClientRects()]
              .filter((r) => r.width > 0 && r.height > 0)
              .map((r) => r.top);
            if (lines.length > 1 && Math.max(...lines) - Math.min(...lines) > 3)
              bad.push(match[0]);
          }
        }
        if (element.scrollWidth > element.clientWidth + 1) bad.push("overflow");
      }
      return bad;
    }, selector);
    assert.deepEqual(
      broken,
      [],
      lang + " " + selector + " " + broken.join(", "),
    );
  }
  const compact = async (lang, width) => {
    for (const w of [320, 393, 456, 681, 890]) {
      await p.setViewportSize({ width: w, height: 900 });
      await checkWords(
        lang + " " + w,
        ".md-nav button, [data-testid='payout-open']",
      );
    }
    await p.setViewportSize({ width, height: 900 });
  };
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
  await compact("nl-NL", 1440);
  await p.setViewportSize({ width: 1440, height: 960 });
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
  await el("split-orders").click();
  await amount("payout-next", 0);
  await amount("calc-later", 5000);
  await day(16);
  assert.match(await el("calc-next-due").innerText(), /23 dec[.]? 2026/);
  await scenario("noTicket");
  await amount("payout-next", 5000);
  await amount("calc-later", 5000);
  await el("split-count").fill("5");
  await amount("payout-next", 7500);
  await amount("calc-later", 2500);
  await scenario("open");
  await amount("payout-next", 2500);
  await amount("calc-later", 2500);
  await checkGroups();
  await shot(p, "nl-NL-split", true);
  await scenario("day19");
  assert.equal(await el("calc-paid").count(), 2);
  await amount("payout-next", 0);
  await scenario("day20");
  await amount("payout-next", 5000);
  await scenario("open");
  await el("split-orders").click();
  await el("old-amount").fill("");
  await scenario("noTicket");
  await amount("payout-next", 10000);
  await el("calc-reset").click();
  pass(
    "Fifteen Sunday receipts and five Monday receipts keep separate Wednesdays. One EUR 50 hold, two earlier test payments, one release.",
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
  assert.equal(
    await el("trace-reported").getAttribute("dateTime"),
    "2026-12-07T11:00:00.000Z",
  );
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
  await inspectInvoiceWeek(p, { full: true, exportCsv: chromium });
  await shot(p, "nl-NL-weekly-issues", true);
  await el("invoice-rates").locator("summary").click();
  await el("invoice-checks").locator("summary").click();
  await shot(p, "nl-NL-invoice-checks", true);
  const line = el("invoice-check-original").first();
  const reference = await line.locator(":scope > bdi").nth(1).innerText();
  await line.click();
  await el("invoice-document").locator("summary").click();
  assert.ok((await el("invoice-document").innerText()).includes(reference));
  await el("close-order").click();
  await nav("invoices");
  await el("invoice-count").waitFor();
  assert.equal(await el("invoice-count").innerText(), "20");
  pass(
    "Every row reconciles to the week. The tenth is free, the eleventh is EUR 0.07, and a single click opens the matching invoice order.",
  );
  pass(
    "Twenty originals cost EUR 0.70 in the weekly preview. A separate calculation crosses every marginal threshold without changing the saved record.",
  );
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
    await compact(lang, width);
    await el("split-orders").click();
    await el("split-count").fill("5");
    await checkGroups();
    await shot(p, lang + "-split", true);
    for (const key of [
      "receipt-date",
      "unit-price",
      "split-count",
      "old-amount",
    ]) {
      await el(key).scrollIntoViewIfNeeded();
      await el(key).focus();
      const unobscured = await el(key).evaluate((node) => {
        const r = node.getBoundingClientRect();
        return (
          document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) ===
          node
        );
      });
      assert.ok(unobscured, lang + " " + key + " focus");
    }
    await p.evaluate(() => window.scrollTo(0, 0));
    await el("split-orders").click();
    await nav("overview");
    await shot(p, lang + "-dashboard", true);
    await nav("payments");
    await shot(p, lang + "-payouts", true);
    await nav("products");
    await shot(p, lang + "-products", true);
    await p.setViewportSize({ width: 320, height: 900 });
    await checkWords(lang + " 320", ".md-stock-row small");
    await p.setViewportSize({ width, height: 900 });
    await nav("picking");
    await el("pick-more").click();
    await shot(p, lang + "-pick", true);
    await p.setViewportSize({ width: 320, height: 900 });
    await checkWords(lang + " 320", ".md-stock-row small");
    await p.setViewportSize({ width, height: 900 });
    await nav("invoices");
    await inspectInvoiceWeek(p, { ar: lang === "ar" });
    await shot(p, lang + "-invoices", true);
    await el("invoice-rates").locator("summary").click();
    await el("invoice-checks").locator("summary").click();
    await p.setViewportSize({ width: 320, height: 900 });
    await shot(p, lang + "-invoice-checks", true);
    const fraction = el("invoice-check-more").locator("bdi");
    assert.equal(await fraction.count(), 1);
    assert.equal(await fraction.innerText(), "6 / 20");
    assert.equal(await fraction.getAttribute("dir"), "ltr");
    if (lang === "ar") {
      const line = el("invoice-check-original").first();
      const pos = await line.locator(":scope > bdi").first().boundingBox();
      const value = await line.locator("strong").boundingBox();
      assert.ok(
        pos.x > value.x + value.width + 40,
        "Arabic ordinal should stay on the right, clear of the amount",
      );
    }
    await p.setViewportSize({ width, height: 900 });
    await nav("simulator");
  }
  for (const [hash, expected] of [
    ["#nl-BE", "nl-BE"],
    ["#fr-BE", "fr-BE"],
    ["#de-DE", "de-DE"],
    ["#fr-FR", "fr-FR"],
    ["#en-NL", "en-NL"],
    ["#de-FR", "nl-NL"],
    ["#de-FR/invoices", "nl-NL"],
    ["#nl-BE/invoices/other", "nl-NL"],
    ["#main", "nl-NL"],
  ]) {
    await p.evaluate((v) => {
      location.hash = v;
    }, hash);
    await p.reload();
    await el("payout-next").waitFor();
    await p.waitForFunction(
      (v) => document.documentElement.lang === v,
      expected,
    );
    await amount("payout-next", 5000);
  }
  const firstInvoice = await observeFirstMarket(p, "invoice-count");
  for (const [hash, lang] of [
    ["#nl-NL/invoices", "nl-NL"],
    ["#nl-BE/invoices", "nl-BE"],
    ["#fr-BE/invoices", "fr-BE"],
    ["#fr-FR/invoices", "fr-FR"],
    ["#de-DE/invoices", "de-DE"],
    ["#en-NL/invoices", "en-NL"],
    ["#ar-NL/invoices", "ar"],
  ]) {
    await p.evaluate((v) => {
      location.hash = v;
    }, hash);
    await p.reload();
    await el("invoice-count").waitFor();
    await firstInvoice(lang);
    assert.equal(await p.locator("html").getAttribute("lang"), lang);
    assert.equal(await el("invoice-count").innerText(), "20");
    assert.equal(await el("issuer-save").count(), 0);
    assert.equal(await el("payout-next").count(), 0);
  }
  pass(
    "Each approved market shortcut opens the invoice review directly. Counts remain in reading order on narrow screens.",
  );
  await p.context().close();
  const a = await open(true);
  const info = await shot(a, "ar-first", true);
  assert.equal(info.lang, "ar");
  assert.equal(info.dir, "rtl");
  for (const invalid of ["١٠١", "0", "1e2", "2.3"]) {
    await a.getByTestId("count").fill(invalid);
    assert.equal(await a.getByTestId("payout-next").count(), 0);
  }
  await a.getByTestId("count").fill("٢٠");
  await a.getByTestId("unit-price").fill("١٢٣٤٥٫٦٧٨");
  assert.equal(await a.getByTestId("payout-next").count(), 0);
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
  verify();
} finally {
  await close();
}
