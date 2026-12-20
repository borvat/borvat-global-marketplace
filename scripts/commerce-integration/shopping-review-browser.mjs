// Check the unpacked review links. Direct local files for Firefox and WebKit.
// Managed Chromium sees the same bytes via request interception, with no server.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

const engine = process.env.BORVAT_TEST_BROWSER || "chromium";
const driver = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE));
assert.ok(["chromium", "firefox", "webkit"].includes(engine));
assert.ok(process.argv[2], "Pass the extracted BORVAT review directory");
assert.ok(
  process.argv.length === 3 ||
    (process.argv.length === 4 && process.argv[3] === "--journeys"),
);
const journeys = process.argv[3] === "--journeys";
const root = resolve(process.argv[2]);
const sums = (await readFile(join(root, "SHA256SUMS"), "utf8"))
  .trim()
  .split("\n");
assert.equal(sums.length, journeys ? 22 : 20);
const files = new Map();
for (const line of sums) {
  const match = /^([a-f0-9]{64})  ([\w.-]+)$/.exec(line);
  assert.ok(match);
  const [, digest, name] = match;
  const data = await readFile(join(root, name));
  assert.equal(createHash("sha256").update(data).digest("hex"), digest);
  if (name.endsWith(".html")) files.set(name, data);
}
assert.equal(files.size, journeys ? 15 : 13);
const direct = engine !== "chromium";
const origin = direct
  ? pathToFileURL(root).href + "/"
  : "http://127.0.0.1:4173/";
const save = process.env.BORVAT_ASSISTANT_CAPTURES;
const audit = !direct && !!process.env.AXE_MODULE;
const browser = await driver[engine].launch({
  headless: true,
  executablePath: direct
    ? process.env.BORVAT_TEST_EXECUTABLE
    : process.env.CHROMIUM_PATH,
});
async function settled(p) {
  await p.locator("h1:visible").first().waitFor();
  await p.evaluate(() => document.fonts.ready);
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
    p.url().split("#")[1] || "page",
  );
}
async function shot(p, label, fullPage = false) {
  if (save && !direct)
    await p.screenshot({
      path: join(save, "review-" + label + ".jpg"),
      quality: 90,
      type: "jpeg",
      fullPage,
    });
}
try {
  for (const [lang, width] of [
    ["nl", 1440],
    ["ar", 390],
    ["nl", 320],
    ["ar", 1366],
  ]) {
    const p = await browser.newPage({ viewport: { width, height: 900 } });
    const faults = [];
    const began = origin + (lang === "ar" ? "START-AR.html" : "START.html");
    p.setDefaultTimeout(12000);
    p.on("pageerror", (error) => faults.push(error.name));
    p.on("request", (r) => {
      if (!r.url().startsWith(origin) && !r.url().startsWith("data:"))
        faults.push("external");
    });
    p.on("console", (c) => {
      if (c.type() === "error" && /content.security.policy/i.test(c.text()))
        faults.push("policy");
    });
    if (!direct)
      await p.route("**/*", (route) => {
        const s = route.request().url();
        const f = files.get(s.slice(origin.length));
        if (!s.startsWith(origin) || !f || route.request().method() !== "GET")
          return route.abort();
        return route.fulfill({
          body: f,
          contentType: "text/html; charset=utf-8",
        });
      });
    if (audit) await p.addInitScript({ path: process.env.AXE_MODULE });
    const label = lang + "-" + width;
    try {
      await p.goto(began);
      await settled(p);
      assert.equal(await p.locator("html").getAttribute("lang"), lang);
      assert.equal(
        await p
          .locator(".quote")
          .evaluate((el) => getComputedStyle(el).display),
        "grid",
      );
      await shot(p, label, true);
      for (const s of await p.locator("details summary").all()) await s.click();
      await settled(p);
      if (audit) {
        const issues = await p.evaluate(async () =>
          (
            await window.axe.run(document, {
              runOnly: {
                type: "tag",
                values: [
                  "wcag2a",
                  "wcag2aa",
                  "wcag21a",
                  "wcag21aa",
                  "wcag22aa",
                ],
              },
            })
          ).violations.map((v) => [
            v.id,
            v.nodes.slice(0, 3).map((n) => n.target),
          ]),
        );
        assert.deepEqual(issues, []);
      }
      const links = await p
        .locator("a")
        .evaluateAll((anchors) =>
          anchors.map((a) => [a.dataset.nav || "language", a.href]),
        );
      assert.equal(links.length, journeys ? 18 : 13);
      for (const [, url] of links) {
        assert.ok(url.startsWith(origin));
        assert.ok(files.has(url.slice(origin.length).split("#")[0]));
      }
      let visits = 0;
      if (width === 1440 || width === 390) {
        for (const [id, url] of links) {
          const link =
            id === "language"
              ? p.locator("header a[hreflang]")
              : p.locator(`[data-nav="${id}"]`);
          await Promise.all([p.waitForURL(url), link.click()]);
          await settled(p);
          if (id.startsWith("seller-")) {
            assert.equal(await p.locator("html").getAttribute("lang"), lang);
            assert.equal(
              await p.locator("html").getAttribute("dir"),
              lang === "ar" ? "rtl" : "ltr",
            );
            await p
              .locator(
                `.side-nav [data-nav="${id.slice(7)}"][aria-current="page"]`,
              )
              .first()
              .waitFor({ state: "attached" });
            if (id === "seller-home")
              await p.getByTestId("today-open").waitFor();
          }
          if (id === "store") await p.getByTestId("compass-result").waitFor();
          if (id === "chat") await p.locator("iframe").first().waitFor();
          const item = new URLSearchParams(url.split("?")[1]).get("offer");
          if (item) {
            const search = new URLSearchParams(url.split("?")[1]);
            assert.equal(
              (await p.locator("html").getAttribute("lang")).split("-")[0],
              search.get("lang"),
            );
            await p.getByTestId("product-title").waitFor();
            assert.ok(await p.getByTestId("offer-radio-" + item).isChecked());
            const expected = {
              "offer-a": 6995,
              "offer-b": 7295,
              "bottle-nl": 2490,
              "bottle-fr": 2490,
              "pair-de": 75900,
              "pair-fr": 75900,
            }[id];
            assert.equal(
              Number(
                await p
                  .getByTestId("delivered-price-" + item)
                  .getAttribute("data-cents"),
              ),
              expected,
            );
            if (id.startsWith("pair-")) {
              const plate = p.getByTestId("pair-prd_011");
              assert.equal(await plate.getAttribute("data-total"), "83800");
              await p.getByTestId("offer-radio-demo-offer-1").check();
              await p
                .locator('[data-testid="pair-prd_011"][data-total="82800"]')
                .waitFor();
            }
            if (id === "offer-b" || id === "pair-de") {
              await p.evaluate(async () => {
                for (const img of document.querySelectorAll("img"))
                  img.loading = "eager";
                await Promise.all(
                  Array.from(document.images, (img) => img.decode()),
                );
              });
              await p.evaluate(() => window.scrollTo(0, 0));
              await shot(p, "product-" + id + "-" + label, true);
            }
          }
          assert.deepEqual(faults, [], id);
          ++visits;
          await p.goto(began);
        }
      }
      assert.deepEqual(faults, []);
      console.log(
        JSON.stringify({
          engine,
          direct,
          lang,
          width,
          links: links.length,
          visits,
          audit,
          errors: faults.length,
        }),
      );
    } finally {
      await p.close();
    }
  }
} finally {
  await browser.close();
}
