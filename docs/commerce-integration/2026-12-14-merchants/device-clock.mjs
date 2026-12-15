/**
 * Render the same shop from three different device clocks. The time zone of
 * the merchant's device must never move a handover, maturity or hold deadline.
 * Supply the exact BORVAT-Merchants.html and a new output path, outside the
 * archive. The browser is offline and reads only the supplied file.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";

const [, , file, destination] = process.argv;
const { PLAYWRIGHT_MODULE, CHROMIUM_PATH } = process.env;
assert(file && destination && PLAYWRIGHT_MODULE && CHROMIUM_PATH);
const { chromium } = await import(PLAYWRIGHT_MODULE);
const bytes = await readFile(file);
const sha = (data) => createHash("sha256").update(data).digest("hex");
const browser = await chromium.launch({ executablePath: CHROMIUM_PATH });
const url = "http://127.0.0.1:49191/";
const receipts = [
  "2000-01-01",
  "2024-02-29",
  "2026-03-29",
  "2026-10-25",
  "2026-12-06",
  "2026-12-07",
  "2026-12-31",
  "2099-12-31",
];
const languages = ["nl-NL", "nl-BE", "fr-BE", "de-DE", "fr-FR", "en-NL", "ar"];
// Count weekdays from a date without using the settlement implementation.
function maturity(day) {
  const d = new Date(day + "T00:00:00.000Z");
  const advance = () => d.setUTCDate(d.getUTCDate() + 1);
  while (d.getUTCDay() !== 0) advance();
  const sunday = d.toISOString().slice(0, 10);
  let seen = 0;
  while (seen < 2) {
    advance();
    if (d.getUTCDay() === 3) seen++;
  }
  return { receipt: day, sunday, due: d.toISOString().slice(0, 10) };
}
const expected = receipts.map(maturity);
const audit = {
  fileSha256: sha(bytes),
  browser: browser.version(),
  labels: [
    "customer receipt",
    "closing Sunday",
    "original Wednesday",
    "payout window",
    "held until",
    "amount",
  ],
  languages,
  expected,
  devices: [],
  errors: [],
  outbound: [],
};
const cents = (text) =>
  Number(
    text.replace(/[٠-٩]/g, (n) => "٠١٢٣٤٥٦٧٨٩".indexOf(n)).replace(/\D/g, ""),
  );
let first;
try {
  for (const [timezoneId, january, july] of [
    ["Europe/Amsterdam", -60, -120],
    ["Pacific/Honolulu", 600, 600],
    ["Pacific/Kiritimati", -840, -840],
  ]) {
    const ctx = await browser.newContext({
      offline: true,
      timezoneId,
      locale: "nl-NL",
      reducedMotion: "reduce",
      viewport: { width: 390, height: 844 },
    });
    try {
      const p = await ctx.newPage();
      p.on("pageerror", (e) => audit.errors.push(e.message));
      p.setDefaultTimeout(8000);
      await p.route("**/*", (r) => {
        if (r.request().isNavigationRequest() && r.request().url() === url)
          return r.fulfill({
            contentType: "text/html; charset=utf-8",
            body: bytes,
          });
        audit.outbound.push(new URL(r.request().url()).protocol);
        return r.abort();
      });
      const get = (name) => p.getByTestId(name);
      await p.goto(url);
      await get("payout-next").waitFor();
      const offsets = await p.evaluate(() =>
        [0, 6].map((m) => new Date(2026, m, 1, 12).getTimezoneOffset()),
      );
      assert.deepEqual(offsets, [january, july]);
      const samples = [];
      let pickups = 0;
      for (const [i, lang] of languages.entries()) {
        await get("market").selectOption(String(i));
        await p.waitForFunction(
          (value) => document.documentElement.lang === value,
          lang,
        );
        await get("calc-reset").click();
        for (const { receipt, sunday, due } of expected) {
          await get("receipt-date").fill(receipt);
          await p.waitForFunction(
            (day) =>
              document.querySelector('[data-testid="calc-received"] time')
                ?.dateTime === day,
            receipt,
          );
          const view = await p.evaluate(
            ({ lang, receipt, sunday, due }) => {
              const keys = [
                "calc-received",
                "calc-week",
                "calc-due",
                "payout-day",
                "calc-expiry",
                "payout-next",
              ];
              const node = (key) =>
                document.querySelector('[data-testid="' + key + '"]');
              const values = keys.map((key) => node(key).innerText.trim());
              const format = (date, weekday) =>
                new Intl.DateTimeFormat(lang.split("-")[0], {
                  timeZone: "UTC",
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                  ...(weekday && { weekday: "long" }),
                }).format(new Date(date + "T00:00:00Z"));
              const dates = [
                format(receipt),
                format(sunday),
                format(due, true),
              ];
              const normalize = (s) => s.replace(/\s+/g, " ");
              const labelsMatch = dates.every(
                (v, i) => normalize(v) === normalize(values[i]),
              );
              return {
                values,
                due: node("calc-due").querySelector("time").dateTime,
                labelsMatch,
              };
            },
            { lang, receipt, sunday, due },
          );
          assert.equal(view.due, due);
          assert(
            view.labelsMatch,
            lang + " " + receipt + " " + view.values.slice(0, 3).join(" "),
          );
          assert(view.values.every(Boolean));
          assert.equal(view.values[2], view.values[3]);
          assert.equal(cents(view.values[5]), 5000);
          samples.push([lang, receipt, view]);
        }
        await get("choose-atPoint").click();
        assert.equal(await get("calc-due").count(), 0);
        assert.equal(cents(await get("payout-next").innerText()), 0);
        pickups++;
      }
      first ??= samples;
      assert.deepEqual(
        samples,
        first,
        "A merchant's device shifted the displayed payout",
      );
      audit.devices.push({
        timezoneId,
        offsets,
        receiptViews: samples.length,
        amountCents: 5000,
        uncollectedZero: pickups,
        visibleSha256: sha(JSON.stringify(samples)),
      });
    } finally {
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
assert.deepEqual(audit.errors, []);
assert.deepEqual(audit.outbound, []);
await writeFile(destination, JSON.stringify(audit, null, 2) + "\n", {
  flag: "wx",
});
console.log(
  "PASS",
  audit.devices.length * languages.length * receipts.length,
  "receipt views and",
  audit.devices.length * languages.length,
  "uncollected parcels",
);
