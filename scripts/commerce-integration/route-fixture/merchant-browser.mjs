// Artificial accounts only. intercept() always fulfils, aborts or hands the
// request back to the existing public GET stub for this exact .invalid origin.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { reportSample } from "./account-report.mjs";
import { accountReports } from "./reports-browser.mjs";
import {
  storeSample,
  person,
  org,
  other,
  shop,
  second,
  foreign,
  keyFor,
  sampleTime,
  records,
  readFunction,
} from "./register.mjs";
const identity = {
  id: person,
  email: "member@example.invalid",
  role: "authenticated",
  aud: "authenticated",
  created_at: sampleTime,
  app_metadata: {},
  user_metadata: {},
};
const active = {
  access_token: "local-user-simulation",
  refresh_token: "tab-only-simulation",
  token_type: "bearer",
  expires_in: 3600,
  user: identity,
};
export function merchantSample() {
  const s = storeSample(53);
  s.tables.companies = [
    { id: org, name: "Linde Groep" },
    { id: other, name: "Noord SA" },
  ];
  s.tables.cart_items = [];
  s.tables.wishlist_items = [];
  s.tables.user_roles = [{ user_id: person, role: "seller" }];
  s.tables.catalog_products[2].title = "=2+2";
  Object.assign(s.tables, reportSample());
  return s;
}
function factsFor(s, p) {
  const {
    p_store_id: store,
    p_company_id: company,
    p_destination: market,
    p_skus: ids,
  } = p;
  assert.ok(
    s.tables.merchant_stores.some(
      (r) => r.id === store && r.company_id === company,
    ),
  );
  assert.ok(["NL", "BE", "DE", "FR"].includes(market));
  assert.ok(Array.isArray(ids) && ids.length > 0 && ids.length <= 24);
  return {
    actor: person,
    store,
    company,
    market,
    observed: sampleTime,
    currency: "EUR",
    items: ids.map((sku) => {
      const row = s.tables.catalog_skus.find(
        (x) => x.company_id === company && x.id === sku,
      );
      assert.ok(row);
      const price =
        sku === keyFor(100000)
          ? store === second
            ? market === "NL"
              ? 1195
              : null
            : market === "NL"
              ? 2495
              : market === "BE"
                ? 2795
                : null
          : null;
      return {
        sku,
        product: row.product_id,
        price_minor: price,
        price_until: null,
        price_conflict: false,
        publication: null,
        tax_approved: price !== null,
        assignments:
          price === null
            ? []
            : [{ mode: "merchant_fulfilled", origin: "Depot Noord" }],
      };
    }),
  };
}
export function intercept(s, req, url, route, headers, report) {
  const key = url.pathname.split("/").pop();
  const reply = (json) => route.fulfill({ headers, json });
  const read = req.method() === "GET";
  if (url.pathname === "/auth/v1/token") {
    assert.ok(
      req.method() === "POST" &&
        url.searchParams.get("grant_type") === "password",
    );
    assert.equal(req.postDataJSON().email, identity.email);
    s.signedIn = true;
    return reply(active);
  }
  if (!s.signedIn || (read && url.pathname === "/rest/v1/categories"))
    return null;
  assert.equal(req.headers().authorization, "Bearer " + active.access_token);
  if (url.pathname === "/auth/v1/user" && read) return reply(identity);
  if (!url.pathname.startsWith("/rest/v1/")) return null;
  report.reads[key] = (report.reads[key] ?? 0) + 1;
  if (url.pathname.startsWith("/rest/v1/rpc/") && req.method() === "POST") {
    const input = req.postDataJSON();
    if (key === "seller_store_facts_v1") {
      if (s.missing) return reply(null);
      const response = factsFor(s, input);
      if (s.hold?.match(input)) {
        const held = s.hold;
        held.seen();
        return held.wait.then(() => reply(response));
      }
      return reply(response);
    }
    return reply(readFunction(s, key, input));
  }
  if (req.method() === "HEAD" && url.pathname === "/rest/v1/wishlist_items") {
    assert.equal(url.searchParams.get("user_id"), "eq." + person);
    return route.fulfill({
      status: 200,
      headers: { ...headers, "content-range": "*/0" },
    });
  }
  if (read && key === "seller_profitability_ledger") {
    const p = url.searchParams;
    assert.equal(p.get("seller_id"), "eq." + person);
    assert.equal(p.get("commerce_seller_id"), "in.(Oost,West)");
    assert.equal(p.getAll("occurred_at").length, 2);
    assert.match(p.get("created_at"), /^lte\./);
    assert.doesNotMatch(p.get("select"), /recorded_by|email|\*/);
    const stamp = new Date(Date.now() - 86400000).toISOString();
    const ledger = ["Oost", "West"].flatMap((shop, i) =>
      Object.entries({
        revenue: 12100,
        cogs: 4000,
        commission: 800,
        ...(i ? {} : { shipping: 700 }),
        returns_refunds: 0,
        ad_spend: 300,
        vat: 2100,
      }).map(([entry_type, amount_cents]) => ({
        id: shop + entry_type,
        seller_id: person,
        commerce_seller_id: shop,
        currency: "EUR",
        entry_type,
        amount_cents,
        product_id: "Beker",
        order_id: "internal-" + shop,
        reel_id: null,
        offer_id: "o1",
        confirmed_zero: amount_cents === 0,
        source: "test",
        external_ref: shop + entry_type,
        occurred_at: stamp,
        vat_treatment: "included_in_revenue",
      })),
    );
    s.ledgerReads = (s.ledgerReads || 0) + 1;
    if (s.revoked) s.tables.user_roles = [];
    return route.fulfill({
      headers: {
        ...headers,
        "content-range": "0-" + (ledger.length - 1) + "/" + ledger.length,
      },
      json: ledger,
    });
  }
  if (!read || !Object.hasOwn(s.tables, key)) throw Error("not a read");
  if (s.interrupted === key)
    return route.fulfill({
      status: 200,
      headers,
      body: "null",
      contentType: "application/json",
    });
  const { data, count, start } = records(s, key, url.searchParams);
  const range = data.length
    ? `${start}-${start + data.length - 1}/${count}`
    : "*/" + count;
  return route.fulfill({
    headers: { ...headers, "content-range": range },
    json: data,
  });
}

export async function merchantJourney({ page, s, origin, view, check }) {
  await page.setViewportSize({ width: 1320, height: 940 });
  const from = `/seller/stores/${shop}/listings`;
  const initial = await page.goto(
    origin + "/auth?next=" + encodeURIComponent(from),
    {
      waitUntil: "domcontentloaded",
    },
  );
  const source = await initial.text();
  for (const entry of ["email", "password"]) {
    const tag = source.match(
      new RegExp(`<input [^>]*type="${entry}"[^>]*>`),
    )?.[0];
    assert.ok(
      tag && /\bdisabled\b/.test(tag),
      "Unhydrated " + entry + " field must not accept input",
    );
  }
  check(
    "server-rendered credentials stay disabled before the browser owns the form",
  );
  const form = page
    .locator("form")
    .filter({ has: page.locator('input[type="email"]') });
  await form.locator('input[type="email"]').fill(identity.email);
  await form.locator('input[type="password"]').fill("synthetic-login-example");
  await form.getByRole("button", { name: "Inloggen", exact: true }).click();
  await page.waitForURL((u) => u.pathname === from);
  check(
    "the real password form and SDK resume a nested authorised route in a local simulation",
  );
  const main = page.locator("main");
  await main.getByRole("heading", { level: 1, name: "Winkelaanbod" }).waitFor();
  await main.getByText("Bureaulamp", { exact: true }).first().waitFor();
  await view("manager-direct");
  check(
    "direct store listing link renders its child and can read the first item",
  );
  if (process.argv.includes("--finance-only"))
    return financeJourney({ page, s, origin, view, check });
  if (process.argv.includes("--account-reports"))
    return accountReports({ page, origin, view, check, s });
  const exact = (text) => main.getByText(text, { exact: true });
  const role = (role, name) => main.getByRole(role, { name, exact: true });
  const button = (name) => role("button", name),
    link = (name) => role("link", name);
  const title = (name) => role("heading", name).waitFor();
  const contains = (s) => main.getByText(s).first().waitFor();
  const expectText = async (locator, text) =>
    assert.equal((await locator.innerText()).trim(), String(text));
  const articles = main.locator("article");
  const lamp = articles.filter({ hasText: "Bureaulamp" });
  const datum = (base, name) =>
    base
      .locator("dl > div")
      .filter({ has: page.getByText(name, { exact: true }) })
      .locator("dd");
  await exact("1 – 24 van 53").waitFor();
  await expectText(datum(lamp, "Laatst doorgegeven"), 0);
  await expectText(datum(lamp, "Publicatie"), "Nog niet klaar");
  await button("Volgende").click();
  await exact("25 – 48 van 53").waitFor();
  await button("Volgende").click();
  await exact("49 – 53 van 53").waitFor();
  assert.equal(await articles.count(), 5);
  await role("searchbox", "Zoeken in aanbod").fill("00036000291452");
  await exact("1 – 1 van 1").waitFor();
  await role("combobox", "Status van aanbod").selectOption("active");
  await exact("Geen resultaten").waitFor();
  await role("combobox", "Status van aanbod").selectOption("draft");
  await link("Details van Bureaulamp SKU-00000").click();
  await title("Aanbodgegevens");
  await exact("Bureaulamp").waitFor();
  assert.equal(
    new URL(page.url()).pathname,
    "/seller/listings/" + keyFor(500000),
  );
  await expectText(datum(lamp, "Publicatieversie"), 2);
  await view("manager-item");
  check(
    "paging, GTIN search and listing detail keep the shop's publication distinct from catalogue and inventory",
  );
  await link("Terug naar winkelaanbod").click();
  await link("Winkelgegevens").click();
  await title("Winkelgegevens");
  await title("Linde West");
  await view("manager-shop");
  await link("Alle winkels").first().click();
  await title("Alle winkels");
  await link("Aanbod van Linde Oost").click();
  await title("Winkelaanbod");
  await exact("1 – 1 van 1").waitFor();
  await expectText(datum(lamp, "Laatst doorgegeven"), 700);
  await expectText(datum(lamp, "Publicatie"), "Gepubliceerd");
  check(
    "the other store has independent historical publication and quantity even for the same SKU",
  );
  await link("Bedrijf").click();
  await title("Bedrijfsoverzicht");
  const workspace = role("combobox", "Bedrijf en winkel");
  await workspace.waitFor();
  assert.equal(await workspace.inputValue(), "");
  assert.equal(await main.getByText("Voorraad van Linde Groep").count(), 0);
  await view("manager-choice");
  const west = org + ":" + shop,
    east = org + ":" + second,
    north = other + ":" + foreign;
  await workspace.selectOption(west);
  await title("Voorraad van Linde Groep");
  for (const [name, n] of [
    ["Geteld", 18],
    ["Verkoopbaar", 15],
    ["Overig", 3],
    ["Gereserveerd", 8],
    ["Vrij", 7],
  ])
    await expectText(datum(main, name), n);
  await view("manager-summary");
  check(
    "opening a link never chooses a workspace, then company totals subtract one reservation across two warehouse bins",
  );
  await main.getByRole("link", { name: /Geen vrije voorraad/ }).click();
  await title("Voorraad");
  await exact("Pennenbakje").waitFor();
  await exact("1 – 1 van 1").waitFor();
  await expectText(datum(articles.first(), "Vrij"), 0);
  const stock = role("combobox", "Voorraadfilter"),
    field = role("searchbox", "Zoeken of scannen");
  assert.equal(await stock.inputValue(), "empty");
  await stock.selectOption("unknown");
  await exact("1 – 24 van 51").waitFor();
  assert.equal(
    await main.getByText("Geen saldo vastgelegd", { exact: true }).count(),
    24,
  );
  await field.fill("00036000291452");
  await field.press("Enter");
  await contains("Exact gevonden");
  await button("Vernieuwen").click();
  await contains("Exact gevonden");
  assert.equal(await field.inputValue(), "00036000291452");
  await contains("7 vrij");
  await expectText(datum(lamp, "Vrij"), 7);
  await main.getByText("Bedrijfstotaal", { exact: false }).first().click();
  await title("Voorraad van Linde Groep");
  await main.locator("summary").filter({ hasText: "Bedrijfstotaal" }).click();
  await lamp.locator("summary").click();
  await contains("Pad A03");
  await contains("Pad Z01");
  await view("manager-locations");
  await page.setViewportSize({ width: 320, height: 900 });
  await view("manager-inventory-mobile");
  check(
    "empty and unrecorded stock differ, exact scanner resets the filter, both locations have their own counts",
  );
  async function csv(n) {
    const download = page.waitForEvent("download");
    await button(`CSV downloaden (${n})`).click();
    const file = await download;
    assert.ok(file.suggestedFilename().startsWith("BORVAT-voorraad-" + org));
    const text = await readFile(await file.path(), "utf8");
    assert.ok(text.startsWith("\uFEFF"));
    assert.equal(text.split("\r\n").length, n + 2);
    return text;
  }
  const only = await csv(1);
  assert.match(only, /"'036000291452"/);
  assert.doesNotMatch(only, /private@|Pennenbakje|Linde Oost/);
  await button("Filters wissen").click();
  const all = await csv(53);
  assert.match(all, /"'=2\+2"/);
  check(
    "actual spreadsheet download follows the chosen rows across pages with protected code and formula cells",
  );
  s.tables.inventory_balances[0].quantity++;
  await button("CSV downloaden (53)").click();
  await contains("Download gestopt.");
  s.tables.inventory_balances[0].quantity--;
  check("a changed balance cancels the download");
  await page.setViewportSize({ width: 1280, height: 910 });
  await link("Catalogus").click();
  await title("Catalogus");
  await exact("€ 24,95").waitFor();
  await view("manager-catalog");
  const market = role("combobox", "Bestemmingsland");
  await market.selectOption("BE");
  await exact("€ 27,95").waitFor();
  await button("Vernieuwen").click();
  await exact("€ 27,95").waitFor();
  assert.equal(await market.inputValue(), "BE");
  check("manual refresh preserves selected destination and scanned code");
  await market.selectOption("FR");
  await lamp.getByText("Geen prijs bevestigd").waitFor();
  await market.selectOption("NL");
  await exact("€ 24,95").waitFor();
  check("the same SKU has distinct Dutch, Belgian and missing French evidence");
  const seen = Promise.withResolvers(),
    wait = Promise.withResolvers();
  s.hold = {
    match: (p) => p.p_store_id === shop && p.p_destination === "BE",
    seen: seen.resolve,
    wait: wait.promise,
  };
  await market.selectOption("BE");
  await contains("Winkelgegevens controleren…");
  assert.equal(await exact("€ 24,95").count(), 0);
  let deadline;
  try {
    await Promise.race([
      seen.promise,
      new Promise((_, reject) => {
        deadline = setTimeout(
          () => reject(Error("evidence request not received")),
          10000,
        );
      }),
    ]);
  } finally {
    clearTimeout(deadline);
  }
  await workspace.selectOption(east);
  await exact("€ 11,95").waitFor();
  await page.evaluate(() => {
    window.seenOldPrice = false;
    window.detectLate = new MutationObserver(() => {
      if (/27,95/.test(document.querySelector("main").textContent))
        window.seenOldPrice = true;
    });
    window.detectLate.observe(document.querySelector("main"), {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  wait.resolve();
  delete s.hold;
  await page.setViewportSize({ width: 390, height: 900 });
  await view("manager-catalog-mobile");
  assert.equal(await exact("€ 27,95").count(), 0);
  assert.equal(await exact("€ 11,95").count(), 1);
  assert.equal(
    await page.evaluate(() => {
      window.detectLate.disconnect();
      return window.seenOldPrice;
    }),
    false,
  );
  check("an old Belgian response cannot flash or replace another shop's price");
  s.missing = true;
  await market.selectOption("DE");
  await contains("Winkelgegevens zijn niet beschikbaar");
  assert.equal(await exact("€ 11,95").count(), 0);
  s.missing = false;
  await button("Opnieuw laden").click();
  await lamp.getByText("Geen prijs bevestigd").waitFor();
  await workspace.selectOption(north);
  await contains("Dit bedrijf heeft nog geen SKU");
  assert.equal(await articles.count(), 0);
  check(
    "no price substitution on unavailable service, safe retry and company switch clear prior items",
  );
  await page.setViewportSize({ width: 360, height: 850 });
  await link("Alle winkels").first().click();
  await link("Profiel van Linde West").click();
  await title("Linde West");
  await view("manager-shop-mobile");
  await link("Werk in deze winkel").click();
  await title("Voorraad van Linde Groep");
  assert.equal(await workspace.inputValue(), west);
  await page.reload({ waitUntil: "domcontentloaded" });
  await title("Voorraad van Linde Groep");
  assert.equal(await workspace.inputValue(), west);
  await view("manager-summary-mobile");
  await link("Winkelprofiel").click();
  await title("Linde West");
  await expectText(datum(main, "Valuta"), "EUR");
  assert.doesNotMatch(await main.innerText(), /private@|hidden/);
  check(
    "an explicit store selection survives reload and profile reveals no contact fields",
  );
  s.permissions.delete("inventory.read");
  await link("Voorraad").click();
  await contains("geen toegang tot voorraadsaldi");
  assert.equal(await main.getByText("Vrij", { exact: true }).count(), 0);
  await view("manager-no-access");
  s.permissions.add("inventory.read");
  s.permissions.delete("listings.read");
  await page.goto(origin + from);
  await exact("Bureaulamp").waitFor();
  await expectText(datum(lamp, "Publicatie"), "Niet bevestigd");
  await page.goto(origin + "/seller/stores/" + keyFor(98) + "/listings");
  await contains("De winkel is niet beschikbaar");
  assert.equal(await articles.count(), 0);
  await view("manager-not-found");
  check(
    "revoked inventory or publication access and unknown direct links never become totals or public status",
  );
  await accountReports({ page, origin, view, check, s });
}

async function financeJourney({ page, s, origin, view, check }) {
  const home = () =>
    page.goto(origin + "/seller/finances", { waitUntil: "domcontentloaded" });
  await home();
  const lab = page.getByTestId("practice");
  await page.getByRole("heading", { name: "Financiën", exact: true }).waitFor();
  if (await lab.isVisible()) {
    await view("finance-first");
  }
  assert.equal(
    await page.locator("main").count(),
    1,
    "keep one main landmark in the account",
  );
  assert.equal(
    await lab.count(),
    0,
    "the account must not open on sample payments",
  );
  await page
    .getByRole("heading", { name: "Winst per winkel", exact: true })
    .waitFor();
  const id = (name) => page.getByTestId(name);
  const lang = id("finance-language");
  await id("ledger-profit").waitFor();
  assert.match(await id("ledger-profit").innerText(), /EUR\s+42,00/);
  assert.doesNotMatch(
    await page.locator("main").innerText(),
    /Vandenberg|internal-Oost|DEMO MODE|TEST-/,
  );
  assert.equal(
    await page.locator('link[rel="stylesheet"][href*="practice"]').count(),
    0,
  );
  assert.match(await id("ledger-net-sales").innerText(), /EUR\s+100,00/);
  assert.match(
    await id("ledger-result").innerText(),
    /Marge op de omzet zonder btw/,
  );
  await view("finance-account");
  await id("ledger-shop").selectOption("West");
  assert.equal(await id("ledger-profit").innerText(), "Nog niet bevestigd");
  const count = s.ledgerReads;
  await lang.selectOption("de");
  assert.equal(await id("ledger-profit").innerText(), "Noch nicht bestätigt");
  await page
    .getByText("Kosten und fehlende Zuordnungen", { exact: true })
    .click();
  await view("finance-costs-de");
  await lang.selectOption("nl");
  assert.equal(s.ledgerReads, count);
  check(
    "the account opens on its ledger, preserves the shop through a language change and avoids estimating missing shipping",
  );
  await page
    .getByRole("button", { name: "Uitbetaling simuleren", exact: true })
    .click();
  await lab.waitFor();
  assert.equal(
    await lab
      .locator(".pv-number")
      .first()
      .evaluate((n) => getComputedStyle(n).display),
    "grid",
  );
  assert.equal(await page.getByTestId("ledger-result").count(), 0);
  await view("finance-practice");
  check(
    "an explicitly selected simulation has its own styling and cannot be mistaken for the account ledger",
  );
  await page.getByRole("button", { name: "Ma 7 dec.", exact: true }).click();
  await lab
    .getByText(/woensdag 23 dec 2026/)
    .first()
    .waitFor();
  await lang.selectOption("fr");
  assert.match(await lab.innerText(), /commandes fictives/);
  await view("finance-simulation-fr");
  await id("finance-invoices").click();
  await id("invoice-store-1").waitFor();
  assert.equal(await lab.count(), 0);
  const fee = (n) => id("invoice-fee-" + n).innerText();
  assert.match(await fee(1), /0,35/);
  assert.match(await fee(2), /0,07/);
  await id("invoice-total-1").locator("summary").click();
  await view("finance-week-fr");
  await id("invoice-company-3").selectOption("1");
  assert.match(await fee(1), /1,10/);
  assert.equal(await id("invoice-total-2").count(), 0);
  await id("invoice-source-3").selectOption("own");
  assert.match(await fee(1), /0,35/);
  await id("invoice-count-1").fill("5.5");
  await page.getByRole("alert").waitFor();
  assert.equal(await id("invoice-fee-1").count(), 0);
  await id("invoice-count-1").fill("994");
  assert.match(await fee(1), /33,57/);
  check(
    "the free allowance is shared across stores of the same legal seller and excludes self-issued documents",
  );
  await page.setViewportSize({ width: 320, height: 900 });
  await lang.selectOption("ar");
  await id("invoice-count-1").fill("٩٩٤");
  assert.ok(
    await id("invoice-fee-1").evaluate(
      (n) =>
        getComputedStyle(n).direction === "rtl" || !!n.closest("[dir=rtl]"),
    ),
  );
  await id("invoice-total-1").scrollIntoViewIfNeeded();
  await view("finance-week-ar");
  await lang.selectOption("en");
  await page.getByRole("button", { name: "Add shop", exact: true }).click();
  await id("invoice-count-4").waitFor();
  await page.waitForFunction(() => document.activeElement?.id === "volume-4");
  await id("invoice-count-4").fill("2");
  assert.match(await fee(1), /33\.61/);
  await page.getByRole("button", { name: /^Remove · Shop 4/ }).click();
  assert.match(await fee(1), /33\.57/);
  await page.getByRole("button", { name: "Reset example" }).click();
  assert.match(await fee(1), /0\.35/);
  await view("finance-week-en");
  await id("finance-samples").click();
  const search = page.getByRole("searchbox");
  await search.fill("2026-07-16");
  assert.ok((await page.locator("main li").count()) >= 1);
  await search.fill("No match for this period");
  await page.getByText("No matching examples.", { exact: true }).waitFor();
  await view("finance-documents-en");
  assert.equal(s.ledgerReads, count);
  check(
    "the five languages, local calculator, keyboard focus and example filters are independent of account reads",
  );
  await lang.selectOption("nl");
  s.revoked = true;
  await id("finance-actual").click();
  await page.getByRole("alert").waitFor();
  assert.equal(await id("ledger-result").count(), 0);
  assert.equal(s.ledgerReads, count + 1);
  await page.getByRole("button", { name: "Vernieuwen", exact: true }).click();
  await page.getByRole("alert").waitFor();
  assert.equal(s.ledgerReads, count + 1);
  await view("finance-removed");
  check(
    "revocation after a ledger read withholds the result and retry cannot fetch new entries without a role",
  );
}
