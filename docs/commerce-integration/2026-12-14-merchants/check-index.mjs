/** Exercise the distributed START.html after extraction.
 * Use a new, private output directory outside the review and kit.
 * Node 24, installed Playwright, local browser and the original exercise files.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

const env = process.env;
assert.equal(
  process.argv.length,
  4,
  "node check-index.mjs /path/to/BORVAT-Pilot /new/capture-folder",
);
const where = await fs.realpath(process.argv[2]);
const out = path.resolve(process.argv[3]);
const browserName = env.BORVAT_TEST_BROWSER ?? "chromium";
assert(["chromium", "firefox", "webkit"].includes(browserName));
const metadata = new URL("./evidence/review-kit.json", import.meta.url);
const inventory = JSON.parse(await fs.readFile(metadata, "utf8"));
const files = Object.entries(inventory.files);
assert.equal(files.length, 27);
const digest = async (name) =>
  createHash("sha256")
    .update(await fs.readFile(path.join(where, name)))
    .digest("hex");
async function verifyKit() {
  for (const [name, expected] of files) {
    assert.match(name, /^(?:Voorbeelden\/)?[\w.-]+$/);
    const file = path.join(where, name);
    assert.equal(await fs.realpath(file), file);
    assert((await fs.lstat(file)).isFile());
    assert.equal(await digest(name), expected.sha256, name);
  }
}
await verifyKit();
assert(!out.startsWith(where + path.sep));
await fs.mkdir(out);
const pw = await import(pathToFileURL(path.resolve(env.PLAYWRIGHT_MODULE)));
const engine = browserName,
  chrome = engine === "chromium";
const base = "http://127.0.0.1:49191/";
const checks = [],
  errors = [],
  links = [],
  outbound = [];
const fileURL = (name) =>
  chrome ? base + name : pathToFileURL(path.resolve(where, name)).href;
const htmls = [
  "START.html",
  "BORVAT-Merchants.html",
  "BORVAT-Merchants-AR.html",
  "BORVAT-Basket.html",
  "BORVAT-Demo.html",
];
const checklist = [
  "BORVAT-Merchants.html",
  "BORVAT-Merchants-AR.html",
  "BORVAT-Basket.html",
  "BORVAT-Demo.html",
  "BORVAT-Werkblad.xlsx",
  "BORVAT-Verkauf-DE.pdf",
  "BORVAT-Vendeurs-FR.pdf",
  "BORVAT-Sellers-EN.pdf",
  "BORVAT-Verkopersgids.pdf",
  "BORVAT-Pilot-AR.pdf",
  "BORVAT-Local-Shop.zip",
  "BORVAT-Team-Lab.zip",
  "BORVAT-Receipt.mp4",
  ...["NL", "FR", "DE", "EN"].map((l) => "BORVAT-Receipt-" + l + ".mp4"),
];
const browser = await pw[engine].launch({
  headless: true,
  executablePath: chrome ? env.CHROMIUM_PATH : env.BORVAT_TEST_EXECUTABLE,
});
try {
  const ctx = await browser.newContext({
    offline: true,
    reducedMotion: "reduce",
  });
  if (chrome) await ctx.addInitScript({ path: env.AXE_MODULE });
  await ctx.route("**/*", (route) => {
    const r = route.request();
    if (
      r.isNavigationRequest() &&
      htmls.some((f) => r.url().split("#")[0] === fileURL(f))
    ) {
      if (!chrome) return route.continue();
      return route.fulfill({
        path: path.join(where, new URL(r.url()).pathname.slice(1)),
        contentType: "text/html; charset=utf-8",
      });
    }
    outbound.push(new URL(r.url()).protocol);
    return route.abort();
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(7500);
  p.on("pageerror", (err) => errors.push(err.message.slice(0, 200)));
  p.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text().slice(0, 210));
  });
  const find = (selector) => p.locator(".lang:not([hidden]) " + selector);
  const opened = () => p.goto(fileURL("START.html"));
  await opened();
  assert.equal(await p.locator("html").getAttribute("lang"), "nl");
  for (const [lang, country] of [
    ["nl", "NL"],
    ["fr-BE", "BE"],
    ["nl-BE", "BE"],
    ["de", "DE"],
    ["fr", "FR"],
    ["ar", "NL"],
    ["en", "NL"],
  ]) {
    const choose = async () => {
      await p.locator("#lang").selectOption(lang);
      assert.equal(await p.locator("html").getAttribute("lang"), lang);
      assert.equal(
        await p.locator("html").getAttribute("dir"),
        lang === "ar" ? "rtl" : "ltr",
      );
      assert.equal(await p.getByRole("heading", { level: 1 }).count(), 1);
    };
    await choose();
    const anchors = await find("a").evaluateAll((nodes) =>
      nodes.map((n) => n.getAttribute("href")),
    );
    assert.equal(anchors.length, 12);
    const guide = {
      de: "Verkauf-DE",
      fr: "Vendeurs-FR",
      en: "Sellers-EN",
      nl: "Verkopersgids",
      ar: "Pilot-AR",
    }[lang.slice(0, 2)];
    assert.equal(
      await find("a.current-guide").getAttribute("href"),
      "./BORVAT-" + guide + ".pdf",
    );
    assert.equal(await find("footer .guides a").count(), 5);
    for (const a of anchors) {
      const f = a.split("#")[0].slice(2);
      assert(checklist.includes(f));
      if (!links.includes(f)) links.push(f);
    }
    for (const [width, height] of [
      [1440, 1120],
      [820, 1000],
      [390, 844],
      [320, 760],
    ]) {
      await p.setViewportSize({ width, height });
      await p.evaluate(() => document.fonts.ready);
      const excess = await p.evaluate(
        () =>
          Math.max(
            document.documentElement.scrollWidth,
            document.body.scrollWidth,
          ) - window.innerWidth,
      );
      assert(excess <= 1, lang + " " + width + " " + excess);
      if (chrome) {
        const issues = await p.evaluate(async () =>
          (
            await axe.run(document, {
              runOnly: {
                type: "tag",
                values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
              },
            })
          ).violations.map((v) => [
            v.id,
            v.nodes.map((n) => n.target[0]).slice(0, 3),
          ]),
        );
        if (issues.length) console.log(lang, width, issues);
        assert.deepEqual(issues, []);
      }
      await p.screenshot({
        path: path.join(out, lang + "-" + width + ".jpg"),
        fullPage: true,
        quality: 78,
      });
      checks.push(lang + " " + width);
    }
    for (const target of ["seller", "basket", "store"]) {
      const l = lang.slice(0, 2);
      const btn =
        target === "seller"
          ? find("a.primary")
          : target === "basket"
            ? find("article:first-child .actions a:first-child")
            : find("a.simple");
      await btn.click();
      if (target === "seller") {
        const s = await p.getByTestId("payout-next").innerText();
        assert(s.includes("50") || s.includes("٥٠"));
        await p.waitForFunction(
          (v) => document.documentElement.lang === v,
          l === "ar" ? "ar" : l + "-" + country,
        );
      } else {
        await p
          .getByTestId(
            target === "basket" ? "priority-earlier" : "country-select",
          )
          .waitFor();
        const actual = [
          await p.getByTestId("language-select").inputValue(),
          await p.getByTestId("country-select").inputValue(),
        ];
        assert.deepEqual(
          actual,
          [l, country],
          target + " " + lang + " " + actual.join(" "),
        );
      }
      checks.push(target + " " + lang);
      await opened();
      await choose();
    }
  }
  assert.deepEqual(links.sort(), checklist.sort());
  for (const link of links)
    assert((await fs.stat(path.join(where, link))).size > 1000);
  assert.deepEqual(errors, []);
  assert.deepEqual(outbound, []);
  await verifyKit();
  assert.deepEqual(checks, inventory.readers[engine].checks);
  assert.deepEqual(links, inventory.readers[engine].links);
  assert.equal(checks.length, 49);
  assert.equal(links.length, 17);
  console.log(
    "PASS",
    engine,
    checks.length,
    "index checks,",
    links.length,
    "linked files and",
    files.length,
    "verified files",
  );
  await fs.writeFile(
    path.join(out, "result.json"),
    JSON.stringify(
      {
        name: "START.html",
        sha256: await digest("START.html"),
        engine,
        version: browser.version(),
        checks,
        links,
        errors,
        outbound,
      },
      null,
      2,
    ) + "\n",
  );
} finally {
  await browser.close();
}
