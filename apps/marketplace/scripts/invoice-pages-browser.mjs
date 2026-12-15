/** Real authenticated lab responses in a browser-only route fixture. No HTTP
 * listener, token in the browser or external resources required. */
import assert from "node:assert/strict";
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";
import { registerFixture } from "../../../tests/commerce-server/_invoice-pages-support.mjs";

const app = fileURLToPath(new URL("../", import.meta.url));
const built = await build({
  root: app,
  configFile: false,
  envFile: false,
  mode: "portable",
  publicDir: join(app, "public"),
  plugins: [react()],
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    "import.meta.env.VITE_BORVAT_RUNTIME": JSON.stringify("connected-test"),
  },
  build: {
    write: false,
    target: "es2022",
    lib: {
      entry: join(app, "scripts/merchant-preview/register-test.tsx"),
      formats: ["iife"],
      name: "registerTest",
    },
    cssCodeSplit: false,
  },
});
const assets = [built].flat().flatMap((b) => b.output);
const code = assets.find((o) => o.type === "chunk").code;
const css = assets.find((o) => o.type === "asset" && o.fileName.endsWith(".css")).source;
const drivers = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE));
const engine = process.env.BORVAT_TEST_BROWSER ?? "chromium";
const browser = await drivers[engine].launch({
  headless: true,
  executablePath:
    engine === "chromium" ? process.env.CHROMIUM_PATH : process.env.BORVAT_TEST_EXECUTABLE,
});
const audit = engine === "chromium" && !!process.env.AXE_MODULE;
const captures = process.env.BORVAT_ASSISTANT_CAPTURES;
const cleanup = [];
try {
  const { read, a, b, book } = await registerFixture(
    {
      after(fn) {
        cleanup.push(fn);
      },
    },
    263,
  );
  const list = book.list(a);
  const first = list.orders.at(-1),
    origin = "http://127.0.0.1:4144";
  const data = [];
  for (const [lang, width] of [
    ["nl", 1366],
    ["de", 320],
    ["fr", 390],
    ["en", 768],
    ["ar", 390],
  ]) {
    const c = await browser.newContext({ viewport: { width, height: 940 }, acceptDownloads: true });
    const p = await c.newPage();
    p.setDefaultTimeout(7500);
    const el = (id) => p.getByTestId(id);
    const errors = [],
      downloads = [],
      steps = [],
      a11y = [];
    if (audit) await p.addInitScript({ path: process.env.AXE_MODULE });
    p.on("pageerror", (err) => errors.push(err.message));
    p.on("download", (d) => downloads.push(d));
    let swap = false;
    let pause = false;
    const waiting = Promise.withResolvers(),
      resume = Promise.withResolvers();
    await p.route("**/*", async (route) => {
      const req = route.request(),
        u = new URL(req.url());
      if (u.origin !== origin) {
        errors.push("external");
        return route.abort();
      }
      if (u.pathname === "/")
        return route.fulfill({
          contentType: "text/html; charset=utf-8",
          body: `<!DOCTYPE html><html lang="${lang}" dir="${lang === "ar" ? "rtl" : "ltr"}"><head><meta charset="utf-8"><title>BORVAT TEST</title><link rel="stylesheet" href="/fixture.css"></head><body><main class="bv" style="max-width:1070px;margin:auto;padding:10px"><h1>BORVAT TEST</h1><div id="register"></div></main><script src="/fixture.js"></script></body></html>`,
        });
      if (u.pathname === "/fixture.js")
        return route.fulfill({ contentType: "text/javascript", body: code });
      if (u.pathname === "/fixture.css")
        return route.fulfill({ contentType: "text/css", body: css });
      if (/^\/fonts\/borvat\/(manrope|noto-sans-arabic)\.woff2$/.test(u.pathname))
        return route.fulfill({ contentType: "font/woff2", path: join(app, "public", u.pathname) });
      const isPage =
        u.pathname === "/api/commerce/merchant-invoice-pages" && req.method() === "POST";
      if (
        !isPage &&
        !(u.pathname === "/api/commerce/merchant-invoicing" && req.method() === "GET")
      ) {
        errors.push(u.pathname);
        return route.abort();
      }
      const body = isPage ? req.postDataJSON() : undefined;
      const token = swap && body?.action === "csv" && body.offset === 250 ? b : a;
      if (pause && body?.action === "csv" && body.offset === 250) {
        waiting.resolve();
        await resume.promise;
        return route.abort();
      }
      const result = await read(token, body);
      assert.equal(result.status, token === b ? 409 : 200);
      steps.push([body?.action ?? "initial", body?.offset ?? 0, result.status]);
      return route.fulfill({
        contentType: "application/json",
        status: result.status,
        body: await result.text(),
      });
    });
    const click = async (key) => el(key).click();
    async function count(id, n) {
      await p.waitForFunction(
        ([name, k]) => document.querySelectorAll('[data-testid="' + name + '"]').length === k,
        [id, n],
      );
    }
    async function assertScreen(name) {
      await p.evaluate(() => document.fonts.ready);
      assert(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        "overflow " + lang,
      );
      if (captures && engine === "chromium")
        await p.screenshot({
          path: join(captures, "register-" + lang + "-" + name + ".jpg"),
          quality: 90,
        });
      if (audit) {
        const issues = await p.evaluate(async () =>
          (
            await window.axe.run(document, {
              runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
            })
          ).violations.map((v) => [v.id, v.nodes.slice(0, 3).map((n) => n.target)]),
        );
        a11y.push(...issues);
      }
    }
    try {
      await p.goto(origin);
      await count("invoice-row", 50);
      assert.equal(await el("invoice-count").innerText(), "263");
      await el("invoice-checks").locator("summary").focus();
      await p.keyboard.press("Enter");
      await count("invoice-check-original", 50);
      await el("invoice-usage").evaluate((e) => e.scrollIntoView());
      await assertScreen("checks");
      await click("invoice-check-next");
      await el("invoice-check-original").first().filter({ hasText: "#51" }).waitFor();
      await click("invoice-check-prev");
      await el("invoice-check-original").first().filter({ hasText: "#1" }).waitFor();
      await el("invoice-check-page").fill("6");
      await click("invoice-check-go");
      await count("invoice-check-original", 13);
      await el("invoice-check-original").last().filter({ hasText: "#263" }).waitFor();
      await el("invoice-check-page").fill("1");
      await el("invoice-check-page").press("Enter");
      await count("invoice-check-original", 50);
      await el("invoice-check-priced").check();
      await el("invoice-check-original").first().filter({ hasText: "#11" }).waitFor();
      await count("invoice-check-csv", 0);
      await el("invoice-check-filter").fill(first.invoice.id);
      await count("invoice-check-original", 0);
      await el("invoice-check-priced").uncheck();
      await count("invoice-check-original", 1);
      assert((await el("invoice-check-original").innerText()).includes(first.invoice.id));
      await click("invoice-check-original");
      assert.equal(await p.locator("body").getAttribute("data-open"), first.order);
      await el("invoice-check-filter").fill("");
      await count("invoice-check-original", 50);
      const ready = p.waitForEvent("download");
      await click("invoice-check-csv");
      const file = await ready;
      const csv = await readFile(await file.path(), "utf8");
      assert.equal(csv.trim().split("\r\n").length, 264);
      assert(!csv.includes(first.order) && !csv.includes(first.credits[0].id));
      assert.equal(
        csv
          .trim()
          .split("\r\n")
          .slice(1)
          .reduce((n, s) => n + Number(s.split(",")[5]), 0),
        1144,
      );
      await click("invoice-docs-next");
      await el("invoice-docs-range").filter({ hasText: "51–100" }).waitFor();
      await count("invoice-row", 50);
      await el("invoice-docs-page").fill("6");
      await click("invoice-docs-go");
      await count("invoice-row", 13);
      await el("invoice-row").last().filter({ hasText: first.invoice.id }).waitFor();
      await el("invoice-filter").fill(first.credits[0].id);
      await count("invoice-row", 1);
      assert((await el("invoice-row").innerText()).includes(first.invoice.id));
      await el("invoice-filter").fill("");
      await count("invoice-row", 50);
      pause = true;
      await click("invoice-check-csv");
      await Promise.race([
        waiting.promise,
        new Promise((_, reject) =>
          AbortSignal.timeout(6000).addEventListener("abort", () =>
            reject(Error("No second page")),
          ),
        ),
      ]);
      await click("invoice-check-stop");
      pause = false;
      resume.resolve();
      await count("invoice-check-stop", 0);
      await el("invoice-check-csv").waitFor();
      swap = true;
      await click("invoice-check-csv");
      await p.getByRole("alert").waitFor();
      await count("merchant-register", 0);
      assert.deepEqual(
        steps.filter((s) => s[0] === "csv"),
        [
          ["csv", 0, 200],
          ["csv", 250, 200],
          ["csv", 0, 200],
          ["csv", 0, 200],
          ["csv", 250, 409],
        ],
      );
      swap = false;
      await p.getByRole("alert").getByRole("button").click();
      await count("invoice-row", 50);
      assert.equal(downloads.length, 1);
      assert.deepEqual(errors, []);
      assert.deepEqual(a11y, []);
      data.push({
        lang,
        width,
        steps: steps.length,
        firstAndLast: "1-263",
        csvOriginals: 263,
        cents: 1144,
        interrupted: true,
        cancelled: true,
        downloads: 1,
        audit: !!audit,
      });
    } finally {
      await c.close();
    }
  }
  console.log(JSON.stringify({ engine, data }));
} finally {
  for (const close of cleanup.reverse()) close();
  await browser.close();
}
