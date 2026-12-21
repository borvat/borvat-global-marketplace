import assert from "node:assert/strict";
export async function accountReports({ page, origin, view, check, s }) {
  const main = page.locator("main");
  const heading = (name) =>
    main.getByRole("heading", { level: 1, name, exact: true }).waitFor();
  const contains = (text) => main.getByText(text).first().waitFor();
  const card = (title) =>
    main
      .getByRole("article")
      .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
  const go = async (path) =>
    page.goto(origin + "/seller/" + path, { waitUntil: "domcontentloaded" });
  const refresh = async () =>
    main.getByRole("button", { name: "Vernieuwen", exact: true }).click();
  await go("advertising");
  await heading("Advertenties");
  const east = card("lamp-0"),
    west = card("lamp-1");
  await east.getByText("Geen vrije voorraad").waitFor();
  assert.match(await east.innerText(), /73,04/);
  assert.doesNotMatch(await west.innerText(), /73,04/);
  assert.match(await west.innerText(), /Wit · 3 stuks/);
  assert.equal(await main.getByText("Gesponsord", { exact: true }).count(), 3);
  assert.ok(
    await main.getByRole("button", { name: "Campagnes starten" }).isDisabled(),
  );
  await view("reports-ads");
  await page.setViewportSize({ width: 360, height: 900 });
  const seller = main.getByRole("combobox", { name: "Verkoper", exact: true });
  await seller.selectOption("West");
  assert.equal(await main.getByRole("article").count(), 1);
  await view("reports-ads-mobile");
  await main.getByRole("combobox", { name: "Taal" }).selectOption("de");
  await heading("Anzeigen");
  await view("reports-ads-german");
  check(
    "actual seller-scoped campaign scores, separate stock and pack indicators, no launch",
  );
  const ad = s.tables.offer_inventory_snapshots[0];
  ad.product_id = "other";
  await page.reload({ waitUntil: "domcontentloaded" });
  await main.getByRole("alert").waitFor();
  assert.equal(await main.getByText("lamp-1", { exact: true }).count(), 0);
  ad.product_id = "lamp-0";
  await refresh();
  await east.getByText("Geen vrije voorraad").waitFor();
  check("stale campaign binding hides rather than infers publication");
  s.interrupted = "seller_ad_campaigns";
  await refresh();
  await main.getByRole("alert").waitFor();
  assert.equal(await main.getByText("Geen resultaten").count(), 0);
  assert.equal(await main.getByRole("article").count(), 0);
  await view("reports-ads-unavailable");
  delete s.interrupted;
  await refresh();
  await east.getByText("Geen vrije voorraad").waitFor();
  check(
    "an unreadable campaign response removes stale rows and offers a retry instead of a zero",
  );
  await go("vip");
  await heading("Videobundels");
  await contains("8 volledige reeksen");
  await view("reports-vip-mobile");
  await page.setViewportSize({ width: 1280, height: 940 });
  s.tables.seller_reel_entitlements[0].active = false;
  await refresh();
  await contains("Geen actieve bundel");
  assert.equal(await main.getByText("8 volledige reeksen").count(), 0);
  await view("reports-vip");
  const plan = s.tables.seller_reel_entitlements[0];
  const end = plan.current_period_end;
  plan.active = true;
  plan.current_period_end = new Date(Date.now() + 4500).toISOString();
  await refresh();
  await contains("8 volledige reeksen");
  await contains("De periode is afgelopen.");
  assert.equal(await main.getByText("8 volledige reeksen").count(), 0);
  plan.current_period_end = end;
  check("an open tab removes the remaining allowance at the end of the period");
  s.interrupted = "seller_reel_entitlements";
  await refresh();
  await main.getByRole("alert").waitFor();
  assert.equal(await main.getByText("Geen actieve bundel").count(), 0);
  delete s.interrupted;
  plan.plan_code = "vip_plus";
  await go("vip");
  await main.getByRole("alert").waitFor();
  assert.equal(await main.getByText("8 volledige reeksen").count(), 0);
  plan.plan_code = "vip";
  await refresh();
  await contains("8 volledige reeksen");
  check(
    "an unreadable entitlement and a plan with the wrong limit show no allowance or subscription status",
  );
  await main.getByRole("combobox", { name: "Taal" }).selectOption("fr");
  await heading("Forfaits vidéo");
  await view("reports-vip-fr");
  check(
    "owner's three-variant allowance remains separate from catalogue examples and disappears when inactive",
  );
  await go("sourcing");
  await heading("Inkooppartijen");
  await contains("Leeslamp");
  const loss = await page.evaluate(() =>
    new Intl.NumberFormat("nl-NL", {
      style: "currency",
      currency: "EUR",
    }).format(-1),
  );
  assert.match(loss, /[-−]/);
  assert.equal(
    await card("Leeslamp").getByText(loss, { exact: true }).count(),
    1,
  );
  assert.match(await card("Boekenkast").innerText(), /Onvolledig/);
  assert.doesNotMatch(await main.innerText(), /never|@|supplier_code/);
  await view("reports-lots");
  await page.setViewportSize({ width: 320, height: 900 });
  await card("Boekenkast").locator("summary").click();
  await view("reports-lots-mobile");
  await main.getByRole("combobox", { name: "Taal" }).selectOption("ar");
  await heading("دفعات التوريد");
  const positions = await main
    .getByRole("status")
    .filter({ hasText: "/" })
    .evaluate((el) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const xs = [];
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        for (const m of n.data.matchAll(/\p{Nd}/gu)) {
          const r = document.createRange();
          r.setStart(n, m.index);
          r.setEnd(n, m.index + 1);
          xs.push(r.getBoundingClientRect().x);
        }
      }
      return xs;
    });
  assert.equal(positions.length, 3);
  assert.deepEqual(
    positions.slice().sort((x, y) => x - y),
    positions,
    "RTL range still reads low to high",
  );
  await view("reports-lots-ar");
  check(
    "sourcing shows a loss, no assumed profit for missing freight and a separate certificate check without supplier contact",
  );
  const first = s.tables.sourcing_lots_seller[0];
  first.currency = "USD";
  await go("sourcing");
  await main.getByRole("alert").waitFor();
  assert.equal(await main.getByRole("article").count(), 0);
  first.currency = "EUR";
  await refresh();
  await contains("Leeslamp");
  check("a non-euro lot cannot be mistaken for an amount in euros");
  s.tables.user_roles = [];
  await go("sourcing");
  await main.getByRole("alert").waitFor();
  assert.equal(await main.getByRole("article").count(), 0);
  check(
    "a buyer without a seller or operator role cannot read supply reports through this UI",
  );
  s.tables.user_roles = [{ user_id: s.user, role: "seller" }];
  await page.setViewportSize({ width: 1280, height: 930 });
}
