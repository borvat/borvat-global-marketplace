/** Real TanStack routes, Nitro SSR, React Query and browser SDK.
 * Every remote path is intercepted. No real account, database or provider.
 * Run build.mjs default --synthetic-site in a disposable tree first. */
import assert from "node:assert/strict";
import { captureInitial } from "./home-weight.mjs";
import { productPage } from "./product-browser.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { nitroOrigin } from "../nitro-origin.mjs";
import { browseSample } from "./browse.mjs";
import {
  intercept,
  merchantSample,
  merchantJourney,
} from "./merchant-browser.mjs";

const app = fileURLToPath(
  new URL("../../../apps/marketplace/", import.meta.url),
);
const guard = new URL(
  "../../foundation/no-external-network.mjs",
  import.meta.url,
).href;
const {
  BORVAT_TEST_BROWSER: engine = "chromium",
  PLAYWRIGHT_MODULE,
  AXE_MODULE,
  BROWSER_EVIDENCE_DIR,
  CHROMIUM_PATH,
  BORVAT_TEST_EXECUTABLE,
} = process.env;
assert.ok(PLAYWRIGHT_MODULE && AXE_MODULE && BROWSER_EVIDENCE_DIR);
assert.ok(["chromium", "firefox", "webkit"].includes(engine));
const repeat = process.argv.includes("--repeat-category");
const output = resolve(BROWSER_EVIDENCE_DIR);
await mkdir(output, { recursive: true });
const sdkOrigin = "https://catalogue.borvat.invalid";
const pw = await import(pathToFileURL(resolve(PLAYWRIGHT_MODULE)));
const stores = process.argv.includes("--store-only")
  ? await import("./store-browser.mjs")
  : null;
const profileApi = stores ? await stores.profileServer() : null;
const supportOnly =
  process.argv.includes("--support-only") ||
  process.argv.includes("--help-off");
const help = supportOnly ? await import("./support-browser.mjs") : null;
const helpApi = help
  ? await help.bridge(process.argv.includes("--help-off"))
  : null;
const dispatchMode =
  process.argv.includes("--dispatch-only") ||
  process.argv.includes("--dispatch-default");
const shipping = dispatchMode ? await import("./dispatch-browser.mjs") : null;
const shippingApi = shipping
  ? await shipping.bridge(process.argv.includes("--dispatch-default"))
  : null;
const server = spawn(
  process.execPath,
  ["--import", guard, ".output/server/index.mjs"],
  {
    cwd: app,
    env: {
      PATH: process.env.PATH,
      NITRO_HOST: "127.0.0.1",
      NITRO_PORT: "0",
      ...profileApi?.env,
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
const exited = once(server, "exit");
let browser, page;
const report = {
  engine,
  checks: [],
  accessibility: [],
  reads: {},
  violations: [],
  errors: [],
  outbound: [],
  passed: false,
};
let stopped = false;
server.stderr.on("data", (chunk) => {
  if (!stopped) {
    report.errors.push("server");
    console.log("SSR", String(chunk).split("\n")[0].slice(0, 115));
  }
});
function check(name) {
  report.checks.push(name);
  console.log("PASS", name);
}
const s = {
  tables: {
    product_reels: [],
    seller_trust_badge_public: [],
    public_seller_names_v1: [
      { id: "seller-a", seller_shop_name: "Noord Test" },
      { id: "seller-b", seller_shop_name: "Linde Test" },
    ],
  },
};
browseSample(s);
const merchant = merchantSample();
const buyer =
  process.argv.includes("--account-control") ||
  process.argv.includes("--account-language")
    ? await import("./buyer-browser.mjs")
    : null;
const buyerApi = buyer?.buyerFixture(s);
function rowsFor(path, p) {
  const rows = s.tables[path];
  assert.ok(Array.isArray(rows));
  let items = rows.slice();
  const columns = p.get("select")?.split(",");
  assert.ok(columns?.length && columns.every((k) => /^\w+$/.test(k)));
  for (const [k, v] of p.entries()) {
    if (["select", "limit", "offset", "order"].includes(k)) continue;
    const n = v.indexOf("."),
      op = v.slice(0, n),
      value = v.slice(n + 1);
    if (op === "eq") items = items.filter((r) => String(r[k]) === value);
    else if (op === "neq") items = items.filter((r) => String(r[k]) !== value);
    else if (op === "in")
      items = items.filter((r) => value.slice(1, -1).split(",").includes(r[k]));
    else if (op === "ilike")
      items = items.filter((r) =>
        r[k].toLowerCase().includes(
          value
            .slice(1, -1)
            .replace(/\\([\\_%])/g, "$1")
            .toLowerCase(),
        ),
      );
    else if (op === "gte" || op === "lte")
      items = items.filter((r) =>
        op === "gte" ? r[k] >= Number(value) : r[k] <= Number(value),
      );
    else throw Error("unhandled fixture filter");
  }
  const order = (p.get("order") ?? "")
    .split(",")
    .filter(Boolean)
    .map((key) => key.split("."));
  if (order.length)
    items.sort((a, b) => {
      for (const [k, dir] of order)
        if (a[k] !== b[k])
          return (a[k] > b[k] ? 1 : -1) * (dir === "desc" ? -1 : 1);
      return 0;
    });
  const start = Number(p.get("offset") ?? 0),
    count = items.length;
  const data = items
    .slice(start, start + Number(p.get("limit") ?? count))
    .map((r) => Object.fromEntries(columns.map((k) => [k, r[k] ?? null])));
  return { data, count, start };
}

try {
  const origin = await nitroOrigin(server);
  report.entrySha256 = createHash("sha256")
    .update(await readFile(join(app, ".output/server/index.mjs")))
    .digest("hex");
  browser = await pw[engine].launch({
    headless: true,
    executablePath:
      engine === "chromium" ? CHROMIUM_PATH : BORVAT_TEST_EXECUTABLE,
  });
  report.version = browser.version();
  page = await browser.newPage({
    viewport: { width: 1290, height: 940 },
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(7500);
  page.on("pageerror", (err) => {
    console.log(
      "SCRIPT",
      new URL(page.url()).pathname,
      err.name,
      err.message.slice(0, 128),
      String(err.stack ?? "")
        .split("\n")
        .slice(0, 3)
        .join(" ")
        .slice(0, 198),
    );
    report.errors.push(err.name || "script");
  });
  page.on("console", (message) => {
    if (message.type() === "error") {
      if (shippingApi?.verifiedNotification(message, report)) return;
      const loc = message.location();
      console.log(
        "CONSOLE",
        new URL(page.url()).pathname,
        loc.url?.split("?")[0]?.split("/").pop()?.slice(0, 70),
        loc.lineNumber,
        message.text().slice(0, 115),
      );
      report.errors.push(message.text().slice(0, 115));
    }
  });
  page.on("requestfailed", (req) => {
    if (process.argv.includes("--trace-browser"))
      console.log(
        "FAILED",
        new URL(page.url()).pathname,
        req.method(),
        new URL(req.url()).pathname.slice(0, 89),
        req.failure()?.errorText?.slice(0, 80),
      );
  });
  await page.addInitScript({ path: resolve(AXE_MODULE) });
  await page.addInitScript(() => {
    window.policyBlocks = [];
    if (location.pathname === "/c/wonen") {
      window.initialHeadings = [];
      const observed = new MutationObserver(() => {
        const h = document.querySelector("#browse-name");
        const values = window.initialHeadings;
        if (h && values.at(-1)?.name !== h.textContent)
          values.push({
            name: h.textContent,
            ms: Math.round(performance.now()),
          });
      });
      observed.observe(document, {
        subtree: true,
        childList: true,
        characterData: true,
      });
      window.addEventListener("error", () => {
        window.initialHeadings.push({
          name: "error",
          ms: Math.round(performance.now()),
        });
      });
    }
    document.addEventListener("securitypolicyviolation", (e) =>
      window.policyBlocks.push([
        e.effectiveDirective,
        e.blockedURI?.split(":")[0],
        e.sourceFile?.split("/").pop()?.split("?")[0],
        e.lineNumber,
      ]),
    );
  });
  await page.route("**/*", (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.origin === origin && req.method() === "GET")
      return route.continue();
    if (url.origin !== sdkOrigin) {
      report.outbound.push(url.protocol);
      return route.abort();
    }
    const headers = {
      "access-control-allow-origin": origin,
      "access-control-allow-methods": "GET,HEAD,POST,OPTIONS",
      "access-control-allow-headers":
        "apikey,x-client-info,accept,authorization,prefer,accept-profile,content-type,range,content-profile,x-supabase-api-version",
      "access-control-expose-headers": "content-range",
    };
    if (req.method() === "OPTIONS")
      return route.fulfill({ status: 204, headers });
    const resource = url.pathname.split("/").pop();
    try {
      assert.equal(req.headers().apikey, "local-browser-test-only");
      if (shippingApi?.matches(url))
        return shippingApi.route(req, url, route, headers, merchant, report);
      const intercepted = helpApi?.route(
        req,
        url,
        (json, range) =>
          route.fulfill({
            json,
            headers: range ? { ...headers, "content-range": range } : headers,
          }),
        report,
      );
      if (intercepted) return intercepted;
      const response = buyerApi?.intercept(req, url, route, headers, report);
      if (response) return response;
      const answer = intercept(merchant, req, url, route, headers, report);
      if (answer) return answer;
      assert.ok(url.pathname.startsWith("/rest/v1/") && req.method() === "GET");
      assert.notEqual(
        resource,
        "profiles",
        "the public client cannot use owner rows",
      );
      if (resource === "public_seller_names_v1") {
        assert.equal(url.pathname, "/rest/v1/rpc/public_seller_names_v1");
        assert.deepEqual([...url.searchParams.keys()], ["p_ids"]);
        const sel = url.searchParams.get("p_ids");
        assert.match(sel, /^\{seller-[ab](,seller-[ab])?\}$/);
        const ids = sel.slice(1, -1).split(",");
        report.reads[resource] = (report.reads[resource] || 0) + 1;
        return route.fulfill({
          headers,
          json: s.tables[resource].filter((row) => ids.includes(row.id)),
        });
      }
      if (
        s.noAlternatives &&
        resource === "products" &&
        url.searchParams.get("id")?.startsWith("neq.")
      )
        return route.fulfill({
          headers,
          contentType: "application/json",
          body: "null",
        });
      const { data, count, start } = rowsFor(resource, url.searchParams);
      report.reads[resource] = (report.reads[resource] || 0) + 1;
      const range = data.length
        ? `${start}-${start + data.length - 1}/${count}`
        : "*/" + count;
      return route.fulfill({
        headers: { ...headers, "content-range": range },
        json: data,
      });
    } catch {
      report.errors.push("unexpected synthetic request for " + resource);
      return route.abort();
    }
  });
  const view = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    const result = await page.evaluate(async () => {
      const axe = await window.axe.run({
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
        },
      });
      return {
        width: innerWidth,
        content: document.documentElement.scrollWidth,
        blocks: window.policyBlocks,
        gaps: axe.violations.map((v) => [
          v.id,
          v.nodes.length,
          v.nodes[0].target,
        ]),
      };
    });
    report.accessibility.push({ name, ...result });
    if (
      result.gaps.length ||
      result.blocks.length ||
      result.content > result.width + 1
    )
      console.log("ISSUE", name, JSON.stringify(result));
    await page.screenshot({ path: join(output, name + ".jpg"), quality: 90 });
  };
  const main = page.locator("main");
  const weighing = process.argv.includes("--weigh-home");
  if (weighing) await page.setViewportSize({ width: 390, height: 900 });
  const total = weighing ? captureInitial(page, origin) : null;
  const home = await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
  assert.equal(home.status(), 200);
  const csp = home.headers()["content-security-policy"] ?? "";
  report.policy = {
    framed: /frame-ancestors 'none'/.test(csp),
    sdk: csp.includes("connect-src 'self' " + sdkOrigin),
    deny: home.headers()["x-frame-options"] === "DENY",
  };
  await main
    .getByRole("heading", { name: "Vergelijk vóór je kiest." })
    .waitFor();
  await main.locator("article").nth(11).waitFor();
  assert.equal(await main.locator("article").count(), 12);
  await view("site-home");
  if (total) {
    await total(report);
    check(
      "cold buyer page stays within its script allowance and omits the rehearsal",
    );
  }
  check(
    "default server response and hydrated anonymous catalogue use the local SDK double",
  );
  await main
    .getByRole("checkbox", {
      name: "Vergelijk Eettafel van eikenhout",
      exact: true,
    })
    .click();
  await main.getByText("1 van 3").waitFor();
  await main.getByRole("link", { name: "Wonen", exact: true }).click();
  await main.getByText("1 – 10 van 10 artikelen").waitFor();
  assert.equal(new URL(page.url()).pathname, "/c/wonen");
  await main
    .getByRole("checkbox", {
      name: "Vergelijk Bank met chaise longue",
      exact: true,
    })
    .click();
  await main.getByText("2 van 3").waitFor();
  await main.getByRole("button", { name: "Vergelijk", exact: true }).click();
  await page.getByRole("dialog").locator("table").waitFor();
  await page.getByRole("button", { name: "Vergelijking sluiten" }).click();
  const search = page.getByRole("searchbox", { name: "Product zoeken" });
  await search.fill("100%_test");
  await search.press("Enter");
  await main.getByText("1 – 1 van 1 artikel").waitFor();
  assert.equal(new URL(page.url()).searchParams.get("q"), "100%_test");
  assert.equal(
    await main.locator("article a").getAttribute("href"),
    "/product/sample-52",
  );
  await page.goBack();
  await main.getByText("1 – 10 van 10 artikelen").waitFor();
  await main.getByText("2 van 3").waitFor();
  if (weighing)
    await main.getByRole("button", { name: "Filteren en sorteren" }).click();
  await main.getByRole("combobox", { name: "Sorteren op" }).selectOption("low");
  await page.waitForURL(
    (u) => u.pathname === "/c/wonen" && u.searchParams.get("order") === "low",
  );
  for (let i = 0; i < (repeat ? 12 : 1); i++) {
    const documentResponse = await page.reload({
      waitUntil: "domcontentloaded",
    });
    await main.getByText("1 – 10 van 10 artikelen").waitFor();
    if (repeat) {
      const initial = (await documentResponse.text()).match(
        /<h1[^>]*id="browse-name"[^>]*>([^<]+)/,
      );
      const events = await page.evaluate(() => window.initialHeadings);
      console.log("HYDRATION", i + 1, initial?.[1], JSON.stringify(events));
      assert.equal(initial?.[1], "Categorie");
      assert.equal(events.at(-1).name, "Wonen");
    }
  }
  if (weighing)
    await main.getByRole("button", { name: "Filteren en sorteren" }).click();
  assert.equal(
    await main.getByRole("combobox", { name: "Sorteren op" }).inputValue(),
    "low",
  );
  assert.equal(
    await main.getByRole("region", { name: "Mijn vergelijking" }).count(),
    0,
  );
  await view("site-category");
  check(
    "links, history, literal query, reloadable filters and transient comparison use the actual router",
  );
  if (weighing) {
    for (const hidden of [
      "/workbench",
      "/requests",
      "/discover",
      "/afrekenen",
      "/bestelling/TEST-SAMPLE",
    ]) {
      const response = await fetch(origin + hidden, { redirect: "manual" });
      assert.equal(response.status, 404, hidden);
      assert.match(await response.text(), /Pagina niet gevonden\./);
    }
    check("the public build still rejects every rehearsal-only page");
  } else if (shipping && shippingApi) {
    await shipping.checkShipping({
      page,
      s: merchant,
      origin,
      view,
      check,
      api: shippingApi,
      report,
    });
    assert.ok(!shippingApi.state.error);
  } else if (helpApi && help) {
    await help.helpJourney({ page, api: helpApi, origin, view, check });
    assert.ok(!helpApi.state.error);
  } else if (stores && profileApi) {
    await stores.storeJourney({ page, api: profileApi, origin, view, check });
    report.reads.public_get_store_profile = profileApi.seen.length;
  } else if (buyer && buyerApi) {
    await buyer.internationalAccount({
      page,
      api: buyerApi,
      origin,
      view,
      check,
    });
  } else if (process.argv.includes("--product-language")) {
    const { internationalProduct } = await import("./product-language.mjs");
    await internationalProduct({ page, origin, view, check, s });
  } else if (process.argv.includes("--shopping-language")) {
    const { internationalShopping } = await import("./shopping-language.mjs");
    await internationalShopping({ page, origin, view, check, s });
  } else if (process.argv.includes("--languages")) {
    const { visitMarkets } = await import("./markets-browser.mjs");
    await visitMarkets({ page, origin, view, check, s });
  } else if (!repeat) {
    await productPage({ page, s, origin, view, check });
    if (!process.argv.includes("--product-only")) {
      await page.goto(origin + "/seller/seller-b", {
        waitUntil: "domcontentloaded",
      });
      await main
        .getByRole("heading", { name: "Linde Test", level: 1 })
        .waitFor();
      await page.getByRole("link", { name: "Borvat home" }).waitFor();
      assert.equal(
        await main.getByText("Verkopen op BORVAT", { exact: true }).count(),
        0,
      );
      await view("site-public-shop");
      assert.ok(report.reads.public_seller_names_v1 > 0);
      assert.ok(!report.reads.profiles);
      check(
        "public seller deep link renders the selected storefront with the buyer navigation",
      );
      await page.setViewportSize({ width: 360, height: 890 });
      await page.goto(origin + "/seller");
      await main
        .getByRole("heading", { name: "Verkopen op BORVAT", level: 1 })
        .waitFor();
      await view("site-seller");
      check("seller landing remains available separately on narrow screens");
      s.tables.categories = [
        "boeken",
        "elektronica",
        "speelgoed",
        "wonen",
        "mode",
        "sport",
        "beauty",
        "games",
      ].map((slug, i) => ({
        id: "category-" + i,
        slug,
        name: slug[0].toUpperCase() + slug.slice(1),
        sort_order: i,
      }));
      await page.goto(origin + "/");
      await main.locator('a[href="/c/boeken"]').waitFor();
      const icons = main.locator('a[href^="/c/"] svg');
      assert.equal(
        new Set(
          await icons.evaluateAll((list) => list.map((svg) => svg.innerHTML)),
        ).size,
        6,
      );
      await view("site-departments-mobile");
      await page.setViewportSize({ width: 1440, height: 910 });
      await view("site-departments-desktop");
      check(
        "six distinct icons when the original department slugs have no dedicated photos",
      );
      await merchantJourney({ page, s: merchant, origin, view, check });
    }
  } else
    check(
      "twelve server responses agree with the first client render before the category resolves",
    );
  assert.deepEqual(report.policy, { framed: true, sdk: true, deny: true });
  assert.ok(
    report.accessibility.every(
      (v) => !v.blocks.length && !v.gaps.length && v.content <= v.width + 1,
    ),
  );
  assert.deepEqual(report.outbound, []);
  assert.deepEqual(report.errors, []);
  report.passed = true;
} finally {
  if (page && !page.isClosed()) {
    report.violations = await page
      .evaluate(() => window.policyBlocks)
      .catch(() => []);
    if (!report.passed)
      await page
        .screenshot({ path: join(output, "failure.jpg") })
        .catch(() => {});
  }
  await browser?.close();
  stopped = true;
  if (server.exitCode === null && server.signalCode === null)
    server.kill("SIGTERM");
  const timer = setTimeout(() => {
    if (server.exitCode === null && server.signalCode === null)
      server.kill("SIGKILL");
  }, 5000);
  await exited;
  clearTimeout(timer);
  await profileApi?.close();
  await shippingApi?.close();
  await helpApi?.close();
  await writeFile(join(output, "site.json"), JSON.stringify(report, null, 2));
}
