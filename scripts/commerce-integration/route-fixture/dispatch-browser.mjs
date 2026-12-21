// Production router and SDK, disposable PostgreSQL, no provider connection.
import assert from "node:assert/strict";
import { dispatchPath, dispatchRequest } from "../dispatch-lab/bridge.mjs";
import {
  person,
  org,
  other,
  C,
  examples,
  protectedDB,
  line,
} from "../dispatch-lab/fixture.mjs";
import { shop, second, foreign } from "./register.mjs";
import {
  protectedDB as openStore,
  east as otherShop,
} from "../shipping-lab/fixture.mjs";
import { shippingPath, shippingRequest } from "../shipping-lab/bridge.mjs";
export async function bridge(off = false) {
  const state = { off, seen: [], storeReads: [], error: null };
  let shops;
  const db = off ? null : await protectedDB();
  try {
    shops = await openStore();
    if (db) {
      await examples(db, 117);
      await examples(db, 10, C.linked);
      await examples(db, 26, C.private);
      await examples(db, 2, C.abroad);
    }
    const route = async (req, url, r, headers, s, report) => {
      try {
        assert.ok(s.signedIn && req.method() === "POST");
        assert.equal(
          req.headers().authorization,
          "Bearer local-user-simulation",
        );
        assert.equal(url.search, "");
        const args = req.postDataJSON();
        if (url.pathname === shippingPath) {
          state.storeReads.push(args);
          report.reads.seller_shipping_check_v1 = state.storeReads.length;
          const response = await shippingRequest(shops, person, args);
          assert.equal(response.status, 200);
          assert.doesNotMatch(
            JSON.stringify(response.body),
            /@|PRIVATE|customer|buyer|address|metadata|external_ref|last_error/i,
          );
          if (state.holdStore?.match(args)) {
            const hold = state.holdStore;
            hold.seen();
            await hold.wait;
          }
          if (state.injectStore) state.injectStore(response);
          return r.fulfill({
            headers,
            status: response.status,
            json: response.body,
          });
        }
        assert.ok(db);
        state.seen.push(args);
        report.reads.seller_dispatch_v1 = state.seen.length;
        const response = await dispatchRequest(db, person, args);
        assert.doesNotMatch(
          JSON.stringify(response.body),
          /@|PRIVATE|customer|buyer|address|metadata|external_ref|last_error/i,
        );
        if (state.hold?.match(args)) {
          const held = state.hold;
          held.seen();
          await held.wait;
        }
        if (state.bad) state.bad(response);
        if (response.status !== 200) {
          assert.equal(args.p_page, 2);
          assert.equal(args.p_account, C.first);
          assert.deepEqual(
            [response.status, response.body.code],
            state.refusal,
          );
          (report.injectedRefusals ??= []).push(state.refusal);
          state.refusal = null;
        }
        return r.fulfill({
          headers,
          status: response.status,
          json: response.body,
        });
      } catch (e) {
        state.error = e;
        return r.abort();
      }
    };
    return {
      state,
      db,
      shops,
      matches: (url) =>
        url.pathname === dispatchPath || url.pathname === shippingPath,
      // Chromium logs the HTTP responses that this test deliberately
      // requires. Keep their exact diagnostics, once per verified SQL
      // failure, apart from application errors. No generic exclusions.
      verifiedNotification(message, report) {
        const loc = message.location();
        if (
          loc.url !== "https://catalogue.borvat.invalid" + dispatchPath ||
          loc.lineNumber !== 0
        )
          return false;
        const text = message.text();
        const examples = [
          [
            409,
            "Failed to load resource: the server responded with a status of 409 (Conflict)",
          ],
          [
            403,
            "Failed to load resource: the server responded with a status of 403 (Forbidden)",
          ],
        ];
        for (const [code, line] of examples) {
          if (
            text === line &&
            report.injectedRefusals?.some(([n]) => n === code) &&
            !report.refusalConsole?.includes(line)
          ) {
            (report.refusalConsole ??= []).push(line);
            console.log("EXPECTED HTTP", code);
            return true;
          }
        }
        return false;
      },
      route,
      close: async () => Promise.all([db?.close(), shops?.close()]),
    };
  } catch (e) {
    await Promise.all([db?.close(), shops?.close()]);
    throw e;
  }
}

export async function checkShipping({
  page,
  origin,
  view,
  check,
  api,
  report,
}) {
  const { state, db, shops } = api;
  const from = "/seller/shipping";
  await page.goto(origin + "/auth?next=" + encodeURIComponent(from), {
    waitUntil: "domcontentloaded",
  });
  const form = page
    .locator("form")
    .filter({ has: page.locator("input[type=email]") });
  await form.locator("input[type=email]").fill("member@example.invalid");
  await form.locator("input[type=password]").fill("synthetic-login-example");
  await form.getByRole("button", { name: "Inloggen", exact: true }).click();
  await page.waitForURL((u) => u.pathname === from);
  const main = page.locator("main");
  await main.locator("h1").first().waitFor();
  assert.equal(await main.count(), 1, "one application landmark");
  assert.doesNotMatch(
    await main.innerText(),
    /New configuration|NL Business|Vandenberg|Demo mode/,
  );
  await main
    .getByRole("heading", { level: 1, name: "Verzending", exact: true })
    .waitFor();
  assert.equal(state.seen.length, 0);
  check(
    "a seller starts on BORVAT shipping without an imported order read or demo actions",
  );

  const by = (role, name) => main.getByRole(role, { name, exact: true });
  const btn = (name) => by("button", name),
    select = (name) => by("combobox", name),
    text = (name) => main.getByText(name, { exact: true });
  const languages = main.locator("header select");
  const workspace = select("Bedrijf en winkel");
  const trial = btn("bol · oefening");
  await workspace.waitFor();
  assert.equal(await trial.count(), state.off ? 0 : 1);
  assert.equal(await workspace.inputValue(), "");
  assert.equal(await main.locator("article").count(), 0);
  const west = org + ":" + shop,
    east = org + ":" + second,
    north = other + ":" + foreign;
  const scan = by("textbox", "Scan of typ de barcode");
  const enter = async (input, code) => {
    await input.fill(code);
    await input.press("Enter");
  };
  const alert = main.getByRole("alert");
  await workspace.selectOption(west);
  await scan.waitFor();
  const readsBefore = { ...report.reads };
  assert.equal(state.storeReads.length, 0);
  assert.ok(!report.reads.catalog_skus && !report.reads.channel_ean_map);
  await page.setViewportSize({ width: 320, height: 680 });
  await enter(scan, "036000291453");
  await alert.waitFor();
  assert.equal(state.storeReads.length, 0);
  assert.equal(await main.locator("article").count(), 0);
  await enter(scan, "00036000291452");
  await text("€ 24,95").waitFor();
  await text("€ 27,95").waitFor();
  assert.equal(state.storeReads.length, 1);
  const cards = main.locator("article");
  const totals = Object.fromEntries(
    Object.entries(report.reads)
      .map(([k, v]) => [k, v - (readsBefore[k] ?? 0)])
      .filter(([, n]) => n),
  );
  report.firstShipment = totals;
  console.log("SCAN", JSON.stringify(totals));
  {
    assert.equal(totals.seller_shipping_check_v1, 1);
    assert.ok(
      !totals.seller_store_facts_v1 &&
        !totals.catalog_skus &&
        !totals.channel_ean_map,
    );
  }
  {
    await page.waitForFunction(
      () => document.activeElement?.id === "shipping-item",
    );
    assert.deepEqual(totals, { seller_shipping_check_v1: 1 });
    const bounds = await cards.first().boundingBox();
    console.log("FIRST CARD", JSON.stringify(bounds));
    assert.ok(
      bounds.y < 680 - 96,
      "At least the first 96px of the first observation should be visible",
    );
  }
  assert.equal(await cards.count(), 4);
  for (const name of ["Nederland", "België", "Duitsland", "Frankrijk"])
    assert.ok((await cards.allInnerTexts()).some((t) => t.includes(name)));
  assert.doesNotMatch(
    (await cards.allInnerTexts()).slice(2).join(),
    /€|Depot Noord/,
  );
  assert.doesNotMatch(
    await main.innerText(),
    /private@|support_email|2300|Vandenberg|16:00/i,
  );
  assert.match(await cards.nth(2).innerText(), /Transitschema/);
  assert.match(await cards.nth(3).innerText(), /offerte/);
  await view("dispatch-borvat-phone");
  await btn("FR · Frankrijk").click();
  assert.equal(
    await page.evaluate(() => document.activeElement?.id),
    "market-FR",
  );
  await view("dispatch-borvat-jump");
  await btn("Volgend artikel").click();
  assert.equal(await scan.inputValue(), "");
  assert.ok(await scan.evaluate((node) => document.activeElement === node));
  assert.equal(await workspace.inputValue(), west);
  assert.equal(await cards.count(), 0);
  assert.equal(state.storeReads.length, 1);
  await page.setViewportSize({ width: 1390, height: 995 });
  await enter(scan, "036000291452");
  await text("€ 24,95").waitFor();
  assert.equal(state.storeReads.length, 2);
  assert.equal(state.storeReads[1].p_key, "00036000291452");
  await view("dispatch-borvat-nl");
  check(
    "a 320 px scan focuses visible results, country shortcuts work and the next scan keeps only the shop and lookup type",
  );
  check(
    "one exact GTIN reads the four store observations, two priced and two unconfirmed, without a shipping charge",
  );
  for (const [lang, width, label] of [
    ["de", 390, "Versand"],
    ["fr", 320, "Expédition"],
    ["ar", 320, "الشحن"],
    ["en", 875, "Shipping"],
  ]) {
    await page.setViewportSize({ width, height: 970 });
    await languages.selectOption(lang);
    await main
      .getByRole("heading", { level: 1, name: label, exact: true })
      .waitFor();
    assert.equal(await cards.count(), 4);
    assert.equal(
      await main.locator("section[lang]").first().getAttribute("dir"),
      lang === "ar" ? "rtl" : "ltr",
    );
    await view("dispatch-borvat-" + lang);
  }
  await languages.selectOption("nl");
  assert.equal(state.storeReads.length, 2);
  check(
    "language changes retain only the chosen item without rereading or repricing the four observations",
  );
  const wait = Promise.withResolvers(),
    seen = Promise.withResolvers();
  state.holdStore = {
    match: (p) => p.p_store === shop,
    seen: seen.resolve,
    wait: wait.promise,
  };
  await btn("Opnieuw controleren").click();
  let deadline;
  try {
    await Promise.race([
      seen.promise,
      new Promise((_, reject) => {
        deadline = setTimeout(
          () => reject(Error("store lookup missing")),
          10000,
        );
      }),
    ]);
    assert.equal(await cards.count(), 0);
    await workspace.selectOption(east);
    await scan.waitFor();
    assert.equal(await scan.inputValue(), "");
    await select("Zoeken met").selectOption("sku");
    const sku = by("textbox", "Volledige SKU");
    await enter(sku, "SKU-00002");
    await alert.waitFor();
    assert.equal(await cards.count(), 0);
    await enter(sku, "SKU-00000");
    await text("€ 11,95").waitFor();
    await page.evaluate(() => {
      window.stalePrice = false;
      window.watchPrice = new MutationObserver(() => {
        if (/24,95|27,95/.test(document.querySelector("main").textContent))
          window.stalePrice = true;
      });
      window.watchPrice.observe(document.querySelector("main"), {
        childList: true,
        subtree: true,
        characterData: true,
      });
    });
  } finally {
    clearTimeout(deadline);
    wait.resolve();
    delete state.holdStore;
  }
  await view("dispatch-borvat-east");
  assert.equal(
    await page.evaluate(() => {
      window.watchPrice.disconnect();
      return window.stalePrice;
    }),
    false,
  );
  assert.equal(await text("€ 27,95").count(), 0);
  assert.equal(await text("€ 11,95").count(), 1);
  check(
    "late store response cannot overwrite a second shop. Its own SKU lookup rejects an inactive article",
  );
  state.injectStore = (response) => {
    response.body.markets.pop();
  };
  await btn("Opnieuw controleren").click();
  await alert.waitFor();
  assert.equal(await cards.count(), 0);
  await view("dispatch-borvat-held");
  delete state.injectStore;
  await btn("Opnieuw controleren").click();
  await text("€ 11,95").waitFor();
  await shops.run(
    "update public.merchant_store_offer_prices set valid_to=statement_timestamp()+interval '2 seconds' where merchant_store_id=$1",
    [otherShop.store],
  );
  await btn("Opnieuw controleren").click();
  await cards.first().getByText(/Tot /).waitFor();
  await alert.waitFor({ timeout: 5000 });
  assert.match(await alert.innerText(), /verlopen/);
  assert.equal(await cards.count(), 0);
  assert.equal(await text("€ 11,95").count(), 0);
  await btn("Opnieuw controleren").click();
  await cards.nth(3).waitFor();
  assert.ok(!(await cards.allInnerTexts()).some((t) => t.includes("€")));
  assert.match(await cards.first().innerText(), /Instellingen gevonden/);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await alert.waitFor();
  assert.equal(await cards.count(), 0);
  await btn("Opnieuw controleren").click();
  await cards.nth(3).waitFor();
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await alert.waitFor();
  assert.equal(await cards.count(), 0);
  assert.equal(new URL(page.url()).search, "");
  assert.equal(
    await page.evaluate(() =>
      [...Object.values(localStorage), ...Object.values(sessionStorage)].some(
        (x) =>
          x.includes("036000291452") ||
          x.includes("SKU-00000") ||
          x.includes("Bureaulamp"),
      ),
    ),
    false,
  );
  assert.ok(
    !report.reads.catalog_skus &&
      !report.reads.channel_ean_map &&
      !report.reads.seller_store_facts_v1,
  );
  check(
    "actual two-second price expiry, a hidden tab and offline state discard the result without a persistent scan history",
  );
  await workspace.selectOption(north);
  await scan.waitFor();
  assert.equal(await scan.inputValue(), "");
  await enter(scan, "036000291452");
  await alert.waitFor();
  assert.match(await alert.innerText(), /Geen uniek/);
  assert.equal(await cards.count(), 0);
  assert.equal(state.seen.length, 0);
  check(
    "unavailable facts suppress every price. An explicit retry works, a new company starts empty",
  );
  if (state.off) {
    await page.setViewportSize({ width: 320, height: 900 });
    await view("dispatch-no-channel");
    assert.equal(await trial.count(), 0);
    assert.ok(!report.reads.seller_dispatch_v1);
    check(
      "the normal build has no active channel control and never asks for an imported record",
    );
    return;
  }
  await page.setViewportSize({ width: 1366, height: 935 });
  await trial.click();
  const selectCompany = select("Bedrijf voor de oefening");
  const selectChannel = select("Toegewezen bol-account");
  await selectCompany.waitFor();
  assert.equal(await selectCompany.inputValue(), "");
  assert.equal(state.seen.length, 0);
  await selectCompany.selectOption(org);
  await selectChannel.waitFor();
  assert.equal(await selectChannel.inputValue(), "");
  assert.equal(state.seen.length, 1);
  assert.equal(state.seen[0].p_account, null);
  assert.equal(await selectChannel.locator("option").count(), 3);
  assert.equal(await main.locator("li").count(), 0);
  await view("dispatch-choose");
  check(
    "choosing an independent company lists only its two assigned accounts. No order is read before a deliberate selection",
  );
  await selectChannel.selectOption(C.first);
  const lines = main.locator("ol > li");
  const title = main.locator("#dispatch-lines");
  await lines.nth(23).waitFor();
  assert.equal(await lines.count(), 24);
  assert.match(await title.innerText(), /117/);
  assert.match(await lines.first().innerText(), /Aanbod niet gekoppeld/);
  assert.match(await lines.nth(1).innerText(), /Verzendmelding mislukt/);
  assert.equal(state.seen.length, 2);
  assert.equal(state.seen.at(-1).p_account, C.first);
  await page.evaluate(() => window.scrollTo(0, 0));
  await view("dispatch-external-nl");
  check(
    "117 lines start with the 24 needing a check, separated from pending and handled lines",
  );

  const group = (g) =>
    main
      .getByRole("group", { name: "Regelstatus", exact: true })
      .getByRole("button", { name: g });
  const firstSlot = async () => {
    await selectChannel.selectOption(C.first);
    await lines.nth(23).waitFor();
  };
  const page2 = () => btn("Volgende").first().click();
  const externalScan = by("textbox", "Filter op GTIN of EAN");
  await page2();
  await title.getByText("25 – 48 / 117", { exact: true }).waitFor();
  assert.match(await lines.first().innerText(), /Wacht op reservering/);
  assert.equal(await title.evaluate((e) => document.activeElement === e), true);
  assert.ok(state.seen.at(-1).p_revision);
  await group(/In afwachting/).click();
  await title.getByText("1 – 24 / 36", { exact: true }).waitFor();
  await page2();
  await title.getByText("25 – 36 / 36", { exact: true }).waitFor();
  assert.equal(await lines.count(), 12);
  await group(/Bij bol/).click();
  await title.getByText("1 – 23 / 23", { exact: true }).waitFor();
  assert.match(await lines.first().innerText(), /Afhandeling door bol/);
  await group(/Afgehandeld/).click();
  await title.getByText("1 – 24 / 34", { exact: true }).waitFor();
  for (const name of ["Bezorging gemeld", "Retour gemeld", "Regel geannuleerd"])
    await text(name).first().waitFor();
  assert.doesNotMatch(
    await main.innerText(),
    /€|SECRET|private@|TEST-PRIVATE|hidden-/i,
  );
  check(
    "adjacent pages honor one revision. Four groups show distinct notices, no tracking, contact, monetary or receipt claim",
  );
  const calls = state.seen.length;
  for (const bad of [
    "036000291453",
    "foo@private.invalid",
    "00000000000000",
    "",
  ]) {
    await enter(externalScan, bad);
    await alert.waitFor();
    assert.equal(state.seen.length, calls);
  }
  await enter(externalScan, "036000291452");
  await title.getByText("1 – 24 / 81", { exact: true }).waitFor();
  assert.equal(state.seen.at(-1).p_gtin, "00036000291452");
  assert.equal(state.seen.at(-1).p_group, "all");
  assert.equal(await externalScan.inputValue(), "00036000291452");
  await lines.first().locator("summary").focus();
  await lines.first().locator("summary").press("Enter");
  await text(line(7)).waitFor();
  const before = state.seen.length;
  for (const [lang, width, label] of [
    ["fr", 320, "Expédition"],
    ["ar", 320, "الشحن"],
    ["de", 390, "Versand"],
    ["en", 1080, "Shipping"],
  ]) {
    await page.setViewportSize({ width, height: 959 });
    await languages.selectOption(lang);
    await main
      .getByRole("heading", { level: 1, name: label, exact: true })
      .waitFor();
    await lines.first().scrollIntoViewIfNeeded();
    await view("dispatch-external-" + lang);
    assert.equal(await lines.count(), 24);
    assert.equal(state.seen.length, before);
  }
  await languages.selectOption("nl");
  await btn("Filter wissen").click();
  await title.getByText("1 – 24 / 117", { exact: true }).waitFor();
  await enter(externalScan, "4006381333931");
  await text("Geen regels voor deze selectie.").waitFor();
  assert.equal(await lines.count(), 0);
  assert.equal(state.seen.at(-1).p_gtin, "04006381333931");
  check(
    "four bad inputs make no call, a valid scan returns 81 lines, a conflicting barcode gives no match and language changes keep the filter",
  );
  await selectChannel.selectOption(C.linked);
  await title.getByText("1 – 10 / 10", { exact: true }).waitFor();
  assert.equal(await externalScan.inputValue(), "");
  assert.equal(state.seen.at(-1).p_revision, null);
  assert.equal(state.seen.at(-1).p_gtin, null);
  await firstSlot();
  await db.run("update public.channel_order_lines set quantity=5 where id=$1", [
    line(1),
  ]);
  state.refusal = [409, "40001"];
  await page2();
  await alert.waitFor();
  assert.match(await alert.innerText(), /gewijzigd/);
  assert.equal(await lines.count(), 0);
  assert.equal(await selectChannel.count(), 0);
  await view("dispatch-changed");
  const retry = btn("Accounts opnieuw laden");
  await retry.click();
  await firstSlot();
  assert.match(await lines.first().innerText(), /Aantal besteld\s*·\s*5/);
  check(
    "changing a different page blocks an old revision. Retry requires a fresh account choice",
  );
  const barrier = Promise.withResolvers(),
    pending = Promise.withResolvers();
  state.hold = {
    match: (p) => p.p_account === C.first && p.p_page === 2,
    seen: pending.resolve,
    wait: barrier.promise,
  };
  await page2();
  try {
    await Promise.race([
      pending.promise,
      new Promise((_, reject) => {
        deadline = setTimeout(
          () => reject(Error("channel lookup missing")),
          10000,
        );
      }),
    ]);
    assert.equal(await lines.count(), 0);
    await selectCompany.selectOption(other);
    await selectChannel.waitFor();
    assert.equal(await selectChannel.locator("option").count(), 2);
    await selectChannel.selectOption(C.abroad);
    await title.getByText("1 – 2 / 2", { exact: true }).waitFor();
    await page.evaluate(() => {
      window.oldChannel = false;
      window.watchChannel = new MutationObserver(() => {
        if (
          document.querySelector("main ol")?.children.length > 2 ||
          document.querySelector("#dispatch-lines")?.textContent.includes("117")
        )
          window.oldChannel = true;
      });
      window.watchChannel.observe(document.querySelector("main"), {
        childList: true,
        subtree: true,
        characterData: true,
      });
    });
  } finally {
    clearTimeout(deadline);
    barrier.resolve();
    delete state.hold;
  }
  await view("dispatch-company");
  assert.equal(
    await page.evaluate(() => {
      window.watchChannel.disconnect();
      return window.oldChannel;
    }),
    false,
  );
  assert.equal(await selectChannel.inputValue(), C.abroad);
  assert.equal(await lines.count(), 2);
  assert.equal(state.seen.at(-1).p_company, other);
  check(
    "a delayed page for the first company disappears before a separately assigned account is chosen at another company",
  );
  state.bad = (r) => {
    r.body.page.entries[0].extra = "unapproved";
  };
  await btn("Vernieuwen").click();
  await alert.waitFor();
  delete state.bad;
  assert.equal(await lines.count(), 0);
  await selectCompany.selectOption(org);
  await firstSlot();
  await db.run(
    "update public.company_members set status='suspended' where user_id=$1 and company_id=$2",
    [person, org],
  );
  state.refusal = [403, "42501"];
  await page2();
  await alert.waitFor();
  assert.deepEqual(report.injectedRefusals, [
    [409, "40001"],
    [403, "42501"],
  ]);
  assert.equal(await lines.count(), 0);
  await view("dispatch-revoked");
  await db.run(
    "update public.company_members set status='active' where user_id=$1 and company_id=$2",
    [person, org],
  );
  await retry.click();
  await firstSlot();
  check(
    "an extra response field or suspended membership clears all lines, including a previously verified page",
  );
  await db.run(
    "update dispatch_private_v1.assignments set until_at=statement_timestamp()+interval '2 seconds' where actor=$1 and account=$2",
    [person, C.first],
  );
  await btn("Vernieuwen").click();
  await lines.nth(23).waitFor();
  await alert.waitFor({ timeout: 4000 });
  assert.match(await alert.innerText(), /gesloten/);
  assert.equal(await lines.count(), 0);
  await retry.click();
  await selectChannel.waitFor();
  assert.equal(await selectChannel.locator("option").count(), 2);
  await selectChannel.selectOption(C.linked);
  await title.getByText("1 – 10 / 10", { exact: true }).waitFor();
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await alert.waitFor();
  assert.equal(await lines.count(), 0);
  await btn("BORVAT-winkels").click();
  await workspace.waitFor();
  assert.equal(await workspace.inputValue(), north);
  assert.equal(await lines.count(), 0);
  assert.equal(new URL(page.url()).search, "");
  assert.equal(
    await page.evaluate(() =>
      Object.values(sessionStorage).some(
        (x) => x.includes("channel-review") || x.includes("036000291452"),
      ),
    ),
    false,
  );
  assert.deepEqual(
    [...new Set(state.seen.map((p) => p.p_account))].sort(),
    [null, C.first, C.linked, C.abroad].sort(),
  );
  check(
    "the actual two-second SQL deadline and pagehide both dismiss the data. A company channel never changes the chosen BORVAT shop",
  );
}
