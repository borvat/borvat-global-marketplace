// Enable Chromium's documented local WebMCP test feature for this private
// process only. Exercise the browser's actual registry and tool dispatcher.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE));
const origin = "http://127.0.0.1:4173/";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  headless: true,
  args: ["--enable-features=WebMCPTesting"],
});
const html = await readFile("apps/marketplace/dist/BORVAT-Kompas.html");
const names = [
  "compare_borvat_offers",
  "find_borvat_pairings",
  "get_borvat_product",
  "search_borvat",
];
const observations = [];
try {
  for (const [country, lang, width] of [
    ["NL", "nl", 1366],
    ["BE", "fr", 390],
    ["BE", "nl", 800],
    ["DE", "de", 320],
    ["FR", "fr", 1024],
    ["NL", "ar", 390],
    ["NL", "en", 800],
  ]) {
    const c = await browser.newContext({
      locale: lang + "-" + country,
      viewport: { width, height: 920 },
    });
    const p = await c.newPage();
    const el = (id) => p.getByTestId(id);
    const errors = [],
      network = [];
    const home =
      "/discover?view=assistant&country=" +
      country +
      "&lang=" +
      lang +
      "&trace=PRIVATE_MARKER";
    const route = async (path) =>
      p.evaluate((v) => {
        location.hash = v;
      }, path);
    const active = (state) =>
      p
        .locator('[data-testid="site-tools"][data-state="' + state + '"]')
        .waitFor();
    const tools = async () =>
      p.evaluate(async () =>
        (await document.modelContext.getTools()).map((t) => ({
          name: t.name,
          read: t.annotations?.readOnlyHint,
          write: t.annotations?.consequentialHint,
          fields: Object.keys(t.inputSchema.properties),
          description: t.description,
        })),
      );
    const count = async (number) =>
      p.waitForFunction(
        async (n) => (await document.modelContext.getTools()).length === n,
        number,
      );
    const call = async (name, args) => {
      const value = await p.evaluate(
        async ([id, input]) => {
          const api = document.modelContext;
          const tool = (await api.getTools()).find((t) => t.name === id);
          const data = await api.executeTool(tool, input);
          return typeof data === "string" ? JSON.parse(data) : data;
        },
        [name, args],
      );
      assert.doesNotMatch(
        JSON.stringify(value),
        /PRIVATE_MARKER|@|cookie|checkoutKey|session|buyerId|email|address|cart=|orderId|operator|conversation|invoice/i,
      );
      assert.equal(value.mode, "synthetic-read-only");
      assert.equal(value.country, country);
      assert.equal(value.language, lang);
      return value;
    };
    p.setDefaultTimeout(4500);
    p.on("pageerror", (err) => errors.push(err.message));
    await p.route("**/*", (route) => {
      if (
        route.request().url().split("#")[0] === origin &&
        route.request().isNavigationRequest()
      )
        return route.fulfill({
          contentType: "text/html; charset=utf-8",
          body: html,
        });
      network.push("unexpected");
      return route.abort();
    });
    const audit = !!process.env.AXE_MODULE;
    if (audit) await p.addInitScript({ path: process.env.AXE_MODULE });
    try {
      await p.goto(origin + "#" + home);
      assert(
        await p.evaluate(
          () => typeof document.modelContext?.executeTool === "function",
        ),
        "Use a local Chromium with WebMCPTesting.",
      );
      await active("active");
      const current = await tools();
      assert.equal(
        await el("site-toggle").getAttribute("aria-checked"),
        "true",
      );
      const help = el("site-tools").locator("summary");
      await help.focus();
      await p.keyboard.press("Enter");
      assert(await el("site-tools").locator("p").isVisible());
      await p.keyboard.press("Enter");
      await p.evaluate(() => {
        window.scrollTo(0, 0);
        document.activeElement?.blur();
      });
      assert.deepEqual(current.map((t) => t.name).sort(), names);
      for (const t of current) {
        assert.equal(t.read, true);
        assert.equal(t.write, false);
        assert(!t.fields.includes("country") && !t.fields.includes("language"));
        assert(t.description.includes(country));
      }
      await p.evaluate(() => {
        localStorage.setItem("DEMO_NOTE", "PRIVATE_MARKER");
        document.cookie = "lab=PRIVATE_MARKER";
      });
      const selected = await call(names[2], { offerId: "demo-offer-15" });
      assert.equal(selected.selected.offerId, "demo-offer-15");
      const compare = await call(names[0], {
        offerIds: ["demo-offer-15", "demo-offer-headphones-b"],
      });
      assert.equal(compare.samePack, true);
      assert.equal(compare.results.length, 2);
      const pairs = await call(names[1], { offerId: "demo-offer-alternative" });
      assert(pairs.combinations[0].reason);
      const term = { query: "thermos" };
      const results = await call(names[3], term);
      const bottle = results.results[0];
      assert.equal(bottle.offerId, "demo-offer-25");
      assert.equal(
        bottle.deliveredCents,
        bottle.packCents + bottle.deliveryCents,
      );
      const tooLittle = await call(names[3], {
        ...term,
        maxDeliveredCents: bottle.deliveredCents - 1,
      });
      assert.equal(tooLittle.matchCount, 0);
      const budget = await call(names[3], {
        ...term,
        maxDeliveredCents: bottle.deliveredCents,
        arriveBy: bottle.estimatedArrival.to,
      });
      assert.equal(budget.matchCount, 1);
      const snapshot = await p.evaluate(() => [
        location.href,
        JSON.stringify(localStorage),
      ]);
      const bad = await p.evaluate(async () => {
        const api = document.modelContext,
          t = (await api.getTools()).find((x) => x.name === "search_borvat");
        try {
          const r = await api.executeTool(t, {
            query: "thermos",
            country: "X",
            customer: "PRIVATE_MARKER",
          });
          return (typeof r === "string" ? JSON.parse(r) : r).error;
        } catch {
          return "BROWSER_REJECTED";
        }
      });
      assert(["INVALID_PRODUCT_FILTERS", "BROWSER_REJECTED"].includes(bad));
      assert.deepEqual(
        await p.evaluate(() => [location.href, JSON.stringify(localStorage)]),
        snapshot,
      );
      if (audit) {
        const issues = await p.evaluate(async () =>
          (
            await window.axe.run(document, {
              runOnly: {
                type: "tag",
                values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
              },
            })
          ).violations.map((v) => [
            v.id,
            v.nodes.slice(0, 3).map((n) => n.target),
          ]),
        );
        assert.deepEqual(issues, []);
      }
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (process.env.BORVAT_ASSISTANT_CAPTURES)
        await p.screenshot({
          path: join(
            process.env.BORVAT_ASSISTANT_CAPTURES,
            "webmcp-" + country + "-" + lang + ".jpg",
          ),
          quality: 90,
        });
      await el("site-toggle").click();
      await active("off");
      assert.equal(
        await el("site-toggle").getAttribute("aria-checked"),
        "false",
      );
      await count(0);
      await p.reload();
      await active("off");
      await count(0);
      await el("site-toggle").click();
      await active("active");
      await count(4);
      await route(bottle.productPath);
      await el("compass").waitFor({ state: "detached" });
      await count(4);
      assert.equal(
        (await call(names[2], { offerId: bottle.offerId })).selected
          .productPath,
        bottle.productPath,
      );
      for (const privatePath of [
        "/cart",
        "/requests",
        "/discover?view=lists",
        "/discover?view=saved",
        "/workbench",
      ]) {
        await route(privatePath);
        await count(0);
        await route(home);
        await active("active");
        await count(4);
      }
      assert.deepEqual(errors, []);
      assert.deepEqual(network, []);
      observations.push({
        country,
        lang,
        width,
        bottleCents: bottle.deliveredCents,
        tools: 4,
        privateRoutes: 5,
        requests: 0,
        audit,
      });
    } finally {
      await c.close();
    }
  }
  console.log(
    JSON.stringify({
      profile: "local WebMCP test flag",
      version: browser.version(),
      observations,
    }),
  );
} finally {
  await browser.close();
}
