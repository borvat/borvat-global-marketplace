// Join the two extracted ZIPs in a disposable process. The buyer has no
// operator identity. The merchant and reviewer each have a separate context.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const tid = (p, id) => p.getByTestId(id);
const offerId = "demo-offer-6-medium";
const product = "get_borvat_product";
const country = "BE",
  language = "fr";
const clean = (value) =>
  assert.doesNotMatch(
    JSON.stringify(value),
    /PRIVATE_MARKER|@|cookie|checkoutKey|session|buyerId|email|address|cart=|orderId|operator|conversation|invoice/i,
  );
const inspect = (p, name, input) =>
  p.evaluate(
    async ([id, args]) => {
      const api = document.modelContext;
      const tool = (await api.getTools()).find((t) => t.name === id);
      const output = await api.executeTool(tool, args);
      return typeof output === "string" ? JSON.parse(output) : output;
    },
    [name, input],
  );
const publicTools = (p) =>
  p.evaluate(async () =>
    (await document.modelContext.getTools()).map((t) => t.name).sort(),
  );

// Measure the initial response separately from the interactive application.
// The connected lab has no verified public listings. Never publish test stock.
async function initialResponse(browser, origin, item, expected = true) {
  const url = new URL(item.productPath, origin);
  assert.equal(url.origin, origin);
  assert.equal(url.pathname, "/product/" + item.productId);
  const page = await browser.newPage({
    javaScriptEnabled: false,
    serviceWorkers: "block",
  });
  const requests = [];
  try {
    await page.route("**/*", async (route) => {
      const request = route.request();
      if (request.resourceType() !== "document") return route.abort();
      const headers = await request.allHeaders();
      if (
        request.url() !== url.href ||
        request.method() !== "GET" ||
        headers.cookie ||
        headers.authorization ||
        headers.referer
      )
        return route.abort();
      requests.push(request.method());
      await route.continue();
    });
    const response = await page.goto(url.href);
    assert.equal(response.status(), 200);
    assert.deepEqual(requests, ["GET"]);
    const heading = await page.locator("h1").allTextContents();
    const body = await page.getByTestId("initial-seller").allTextContents();
    const documentOffer = page.getByTestId("initial-offer");
    const report = {
      status: response.status(),
      scripts: false,
      namedTitle: (await page.title()).includes(item.title),
      namedHeading: heading.some((text) => text.includes(item.title)),
      namedSeller: body.length === 1 && body[0].includes(item.seller),
      noIndex:
        response.headers()["x-robots-tag"]?.includes("noindex") === true &&
        (await page
          .locator('head meta[name="robots"][content~="noindex,nofollow"]')
          .count()) === 1,
      noStorage:
        response.headers()["cache-control"]?.includes("no-store") === true &&
        !response.headers()["set-cookie"],
      exactPack:
        (await page
          .locator(
            `[data-testid="initial-price"][data-cents="${item.packCents}"]`,
          )
          .count()) === 1,
      exactDelivery:
        (await page
          .locator(
            `[data-testid="initial-delivery"][data-cents="${item.deliveryCents}"]`,
          )
          .count()) === 1,
      exactTotal:
        (await page
          .locator(
            `[data-testid="single-total"][data-cents="${item.deliveredCents}"]`,
          )
          .count()) === 1,
      canonical: await page.locator('head link[rel="canonical"]').count(),
      linkedData: await page
        .locator('script[type="application/ld+json"]')
        .count(),
      alternate: await page
        .locator('head link[rel="alternate"][hreflang]')
        .count(),
    };
    assert.equal(
      report.linkedData,
      0,
      "The test shop must not advertise fictitious listings",
    );
    assert.ok(report.noIndex && report.noStorage, JSON.stringify(report));
    for (const key of [
      "namedTitle",
      "namedHeading",
      "namedSeller",
      "exactPack",
      "exactDelivery",
      "exactTotal",
    ])
      assert.equal(report[key], expected, JSON.stringify(report));
    assert.equal(await documentOffer.count(), expected ? 1 : 0);
    if (expected) {
      assert.equal(
        await documentOffer.getAttribute("data-offer"),
        item.offerId,
      );
      assert.equal(await documentOffer.getAttribute("data-sku"), item.skuId);
      assert.equal(await documentOffer.locator("input,button,form").count(), 0);
    }
    return report;
  } finally {
    await page.close();
  }
}

export async function shoppingLab({
  origin,
  dir,
  tab,
  signIn,
  shot,
  pass,
  watch,
}) {
  const zip = resolve("apps/marketplace/dist/BORVAT-Shopping.zip");
  const pluginSha256 = createHash("sha256")
    .update(await readFile(zip))
    .digest("hex");
  execFileSync("python3", ["-B", "-m", "zipfile", "-e", zip, dir]);
  const m = resolve(
    process.env.BORVAT_MCP_TEST_MODULES,
    "@modelcontextprotocol/client",
  );
  const version = JSON.parse(
    await readFile(join(m, "package.json"), "utf8"),
  ).version;
  assert.equal(version, "2.5.0");
  const { Client } = await import(pathToFileURL(join(m, "dist/index.mjs")));
  const { StdioClientTransport } = await import(
    pathToFileURL(join(m, "dist/stdio.mjs"))
  );
  const client = new Client(
    { name: "borvat-shopping-lab", version: "0.2.0" },
    {
      capabilities: {
        extensions: {
          "io.modelcontextprotocol/ui": {
            mimeTypes: ["text/html;profile=mcp-app"],
          },
        },
      },
    },
  );
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [
      "--import",
      resolve("./scripts/foundation/no-external-network.mjs"),
      join(dir, "borvat-shopping/server.mjs"),
      "--team",
    ],
    stderr: "pipe",
    env: { PATH: process.env.PATH },
  });
  const call = async (name, args) => {
    const value = await client.callTool({
      name,
      arguments: { country, language, ...args },
    });
    assert.equal(value.isError, false);
    const data = value.structuredContent;
    clean(data);
    assert.equal(data.source, "team-lab");
    assert.equal(data.shopBase, origin);
    return data;
  };
  const page = await tab(390);
  await page.goto(
    origin + "/discover?view=assistant&country=BE&lang=fr&trace=PRIVATE_MARKER",
  );
  await page
    .locator('[data-testid="site-tools"][data-state="active"]')
    .waitFor();
  assert.deepEqual(await publicTools(page), [
    "compare_borvat_offers",
    "find_borvat_pairings",
    product,
    "search_borvat",
  ]);
  await page.evaluate(() => {
    document.cookie = "synthetic=PRIVATE_MARKER; Path=/";
    localStorage.setItem("sample", "PRIVATE_MARKER");
  });
  const reads = [];
  let blocked = false;
  await page.route(
    origin + "/api/commerce/catalog?view=grouped",
    async (route) => {
      const req = route.request(),
        headers = await req.allHeaders();
      reads.push({
        get: req.method() === "GET" && !req.postData(),
        anonymous:
          !headers.cookie &&
          !headers.authorization &&
          !headers.referer &&
          !JSON.stringify(headers).includes("PRIVATE_MARKER"),
        blocked,
      });
      if (blocked)
        return route.fulfill({
          status: 503,
          contentType: "application/json",
          body: '{"error":"PRIVATE_MARKER"}',
        });
      await route.continue();
    },
  );
  const row = async () => {
    const r = await fetch(origin + "/api/commerce/catalog?view=grouped");
    assert.equal(r.status, 200);
    return (await r.json()).offers.find((o) => o.id === offerId);
  };
  const compare = async (cents) => {
    const raw = await row();
    assert.equal(raw.price, cents);
    const browser = await inspect(page, product, { offerId });
    clean(browser);
    const agent = (await call(product, { offerId })).selected;
    assert.equal(browser.country, country);
    assert.equal(browser.language, language);
    assert.deepEqual(browser.selected, agent);
    assert.equal(agent.offerId, offerId);
    assert.equal(agent.packCents, cents);
    assert.equal(agent.deliveredCents, agent.packCents + agent.deliveryCents);
    return agent;
  };
  const card = (amount) =>
    call("show_borvat_selection", {
      offerIds: [offerId],
      maxDeliveredCents: amount,
    });
  try {
    await client.connect(transport);
    assert.equal((await client.listTools()).tools.length, 5);
    const before = await compare(2995);
    const initial = await initialResponse(
      page.context().browser(),
      origin,
      before,
    );
    // Conflicting links must not display this seller's price on the initial load.
    for (const path of [
      before.productPath + "&offer=demo-offer-1",
      before.productPath.replace(before.skuId, "sku-prd_001"),
      before.productPath.replace("country=BE", "country=US"),
    ])
      await initialResponse(
        page.context().browser(),
        origin,
        { ...before, productPath: path },
        false,
      );
    const documents = [];
    for (const [market, lang] of [
      ["NL", "nl"],
      ["BE", "nl"],
      ["BE", "fr"],
      ["DE", "de"],
      ["FR", "fr"],
      ["NL", "ar"],
      ["DE", "en"],
    ]) {
      const read = await call(product, {
        country: market,
        language: lang,
        offerId: "demo-offer-headphones-b",
      });
      assert.equal(read.country, market);
      assert.equal(read.language, lang);
      const document = await initialResponse(
        page.context().browser(),
        origin,
        read.selected,
      );
      const direct = await tab(lang === "ar" ? 390 : 1100);
      try {
        const reply = await direct.goto(origin + read.selected.productPath);
        assert.equal(reply.status(), 200);
        await tid(direct, "product-title").waitFor();
        assert.equal(await tid(direct, "initial-offer").count(), 0);
        assert.equal(
          await tid(direct, "product-title").innerText(),
          read.selected.title,
        );
        assert.ok(
          await tid(direct, "offer-radio-" + read.selected.offerId).isChecked(),
        );
        assert.equal(
          Number(await tid(direct, "single-total").getAttribute("data-cents")),
          read.selected.deliveredCents,
        );
        assert.equal(await direct.locator("#buyer-main h1").count(), 1);
        if (lang === "ar" || (market === "BE" && lang === "fr"))
          await shot(direct, "product-ready-" + market + "-" + lang);
      } finally {
        await direct.context().close();
        watch(page);
      }
      documents.push({
        country: market,
        language: lang,
        hydrated: true,
        ...document,
      });
    }
    pass(
      "The script-free product response shows the exact seller and full one-pack cost in seven views. Three ambiguous or mismatched links have no price. Every test document stays unindexed and uncached.",
    );
    const baseline = await row();
    const quote = await card(before.deliveredCents);
    assert.equal(quote.offers[0].deliveredCents, before.deliveredCents);
    const entry = await tab(390);
    await entry.goto(origin + "/discover?view=assistant&country=NL&lang=fr");
    await tid(entry, "compass-result").waitFor();
    const priorUrl = entry.url();
    const code = quote.offers[0].shopCode;
    await entry.evaluate(() => {
      document.cookie = "synthetic=PRIVATE_MARKER; Path=/";
    });
    const anonymous = [];
    let down = false;
    const inspectRead = async (route) => {
      const req = route.request(),
        headers = await req.allHeaders();
      anonymous.push(
        req.method() === "GET" &&
          !req.postData() &&
          !headers.cookie &&
          !headers.referer &&
          !headers.authorization &&
          !JSON.stringify(headers).includes(code),
      );
      if (down)
        return route.fulfill({
          status: 503,
          contentType: "application/json",
          body: '{"error":"PRIVATE_MARKER"}',
        });
      return route.continue();
    };
    const catalogUrl = origin + "/api/commerce/catalog?view=grouped";
    await entry.route(catalogUrl, inspectRead);
    const bar = tid(entry, "search-input");
    const codeState = async (state) =>
      entry
        .locator('[data-testid="code-review"][data-state="' + state + '"]')
        .waitFor();
    const price = async () =>
      Number((await tid(entry, "code-total").textContent()).replace(/\D/g, ""));
    await bar.fill(code);
    await bar.press("Enter");
    await codeState("ready");
    assert.equal(await price(), before.deliveredCents);
    assert.equal(entry.url(), priorUrl);
    const term = { query: "zandbeige" };
    const query = await inspect(page, "search_borvat", term);
    assert.deepEqual(
      query.results,
      (await call("search_borvat", term)).results,
    );
    assert.deepEqual(query.results[0].matchingOfferIds, [
      "demo-offer-2-zandbeige",
    ]);
    pass(
      "The extracted plugin, the browser's WebMCP registry and the public lab agree on one exact Belgian offer. Colour filters survive a French comparison.",
    );

    const seller = await signIn("demo-b", 390);
    const admin = await signIn("admin", 1280);
    for (const operator of [seller, admin])
      assert.deepEqual(await publicTools(operator), []);
    watch(seller);
    await tid(seller, "price-new").waitFor();
    if (!(await tid(seller, "price-editor").isVisible()))
      await tid(seller, "price-new").click();
    await tid(seller, "price-search").fill("sku-prd_006-medium");
    await tid(seller, "price-entry-" + offerId).fill("31,25");
    await tid(seller, "price-preview").click();
    await tid(seller, "price-submit").click();
    const pending =
      '[data-testid="price-request-demo-b"][data-state="propose"]';
    await seller.locator(pending).waitFor();
    await compare(2995);
    await initialResponse(page.context().browser(), origin, before);
    watch(admin);
    await tid(admin, "operator-refresh").click();
    await admin.locator(pending).waitFor();
    await tid(admin, "price-check-demo-b").check();
    await tid(admin, "price-accept-demo-b").click();
    await tid(admin, "price-request-demo-b").waitFor({ state: "detached" });
    watch(page);
    const after = await compare(3125);
    const refreshed = await initialResponse(
      page.context().browser(),
      origin,
      after,
    );
    pass(
      "Without JavaScript the proposed price remains hidden until approval and the next request shows the revised price and total.",
    );
    assert.equal(after.deliveredCents - before.deliveredCents, 130);
    assert.notEqual(after.shopCode, code);
    watch(entry);
    await tid(entry, "code-product").click();
    await codeState("changed");
    assert.equal(entry.url(), priorUrl);
    assert.equal(await price(), after.deliveredCents);
    await shot(entry, "fr-BE-code-changed");
    down = true;
    await tid(entry, "code-product").click();
    await codeState("offline");
    assert.equal(await tid(entry, "code-total").count(), 0);
    assert.equal(await tid(entry, "code-product").count(), 0);
    down = false;
    await tid(entry, "code-retry").click();
    await codeState("changed");
    assert.equal(entry.url(), priorUrl);
    assert.equal(await price(), after.deliveredCents);
    assert.deepEqual(anonymous, [true, true, true, true]);
    await entry.unroute(catalogUrl, inspectRead);
    await tid(entry, "code-product").click();
    await entry.waitForURL(origin + after.productPath);
    await tid(entry, "offer-compass").click();
    assert.equal(
      await tid(entry, "compass-result").getAttribute("data-offer"),
      offerId,
    );
    assert.equal(
      Number(
        (await tid(entry, "compass-total").textContent()).replace(/\D/g, ""),
      ),
      after.deliveredCents,
    );
    await entry.close();
    watch(page);
    pass(
      "A code from a Belgian comparison entered in a Dutch-market tab stays on review after repricing. A failed follow-up clears the quote. Retry, confirmation and the exact product all show the new Belgian amount.",
    );
    const expired = await card(before.deliveredCents);
    assert.deepEqual(expired.offers, []);
    assert.equal(expired.omitted, 1);
    const current = await card(after.deliveredCents);
    assert.equal(current.offers[0].productPath, after.productPath);
    assert.equal(current.offers[0].deliveredCents, after.deliveredCents);
    pass(
      "The proposal is invisible before review. Both tools replace €29.95 with €31.25 after approval. The previous all-in budget now excludes the item.",
    );
    const link = await tab(390);
    await link.goto(current.shopBase + current.offers[0].productPath);
    await tid(link, "offer-compass").click();
    assert.equal(
      await tid(link, "compass-result").getAttribute("data-offer"),
      offerId,
    );
    await shot(link, "fr-BE-assistant-link");
    await link.close();
    watch(page);

    blocked = true;
    const unavailable = await inspect(page, product, { offerId });
    assert.deepEqual(unavailable, {
      error: "BORVAT_TEST_UNAVAILABLE",
      retryInShop: true,
    });
    blocked = false;
    await compare(3125);
    assert.equal(reads.filter((r) => r.blocked).length, 1);
    assert.equal(reads.length, 6);
    assert(reads.every((r) => r.get && r.anonymous));
    await tid(page, "site-toggle").click();
    await page
      .locator('[data-testid="site-tools"][data-state="off"]')
      .waitFor();
    assert.deepEqual(await publicTools(page), []);
    assert.equal((await row()).available, baseline.available);
    pass(
      "All six registry reads omit the cookie, referrer and private markers. The outage returns no old price, a retry recovers, and switching off retires all tools. No unit moved.",
    );
    return {
      pluginSha256,
      initial,
      documents,
      refreshed,
      client: version,
      country,
      language,
      publicOnly: reads.length,
      oldPackCents: before.packCents,
      newPackCents: after.packCents,
      oldTotalCents: before.deliveredCents,
      newTotalCents: after.deliveredCents,
      unchangedQuantity: true,
      exactHandoff: true,
      expiredBudgetRejected: true,
      anonymousCodeLookups: anonymous.length,
      separatePriceConfirmation: true,
    };
  } finally {
    await client.close();
  }
}
