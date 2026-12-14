/** Same list, two SKUs and an explicit all-in budget across standalone and connected browsers. */
import assert from "node:assert/strict";
import { cents } from "./delivery-browser.mjs";
const find = (p, id) => p.getByTestId(id);
const center = (el) =>
  el.evaluate((n) => n.scrollIntoView({ block: "center" }));
const amount = (p, id, cents) =>
  p
    .locator('[data-testid="list-' + id + '"][data-cents="' + cents + '"]')
    .waitFor();
const fingerprint = "Weekend 34";
export async function listJourney({
  page,
  origin,
  country,
  lang,
  shot,
  documentLoad = (fn) => fn(),
  connected = false,
}) {
  const params = "?country=" + country + "&lang=" + lang;
  const test = (id) => find(page, id);
  const key = connected
    ? "borvat.connected.lists.v1"
    : "borvat.isolated.lists.v1";
  const storage = async () =>
    await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
  const calls = [];
  const monitor = (r) => {
    const text = decodeURIComponent(r.url().replace(/\+/g, " ")) + r.postData();
    if (text.includes(fingerprint) || text.includes("budgetCents"))
      calls.push(r.method());
  };
  page.on("request", monitor);
  const products = [
    ["prd_015", "demo-offer-headphones-b", "demo-offer-15"],
    ["prd_025", "demo-offer-bottle-b", "demo-offer-25"],
  ];
  try {
    assert.equal(await storage(), null);
    for (const [product, offer] of products) {
      await page.goto(
        origin + "/product/" + product + params + "&offer=" + offer,
      );
      await test("offer-radio-" + offer).waitFor();
      assert.ok(await test("offer-radio-" + offer).isChecked());
      await test("product-list").click();
      if (product === "prd_015") {
        await test("list-name").fill(fingerprint);
        await test("list-budget").fill("89,901");
        await test("list-save").click();
        await test("list-input-error").waitFor();
        assert.equal(await storage(), null);
        await test("list-budget").fill("89,90");
      } else {
        await test("list-select").waitFor();
        assert.equal(
          await test("list-select").locator("option:checked").innerText(),
          fingerprint,
        );
      }
      await test("list-save").click();
      await test("view-lists").waitFor();
    }
    const first = await storage();
    assert.equal(first.length, 1);
    assert.equal(first[0].budgetCents, 8990);
    assert.equal(first[0].country, country);
    assert.deepEqual(
      first[0].lines.map((l) => l.offerId),
      products.map((row) => row[1]),
    );
    assert.doesNotMatch(
      JSON.stringify(first),
      /priceCents|customer|email|address|stock|title|sellerName|deliveryRate|created/i,
    );
    await test("view-lists").click();
    await amount(page, "total", 9390);
    await amount(page, "balance", -400);
    assert.equal(await test("list-row").count(), 2);
    assert.doesNotMatch(page.url(), /Weekend|budget|name=/i);
    await documentLoad(() => page.reload());
    await amount(page, "total", 9390);
    assert.equal(
      await page.locator("main h1").innerText(),
      {
        nl: "Mijn lijstjes",
        de: "Meine Listen",
        fr: "Mes listes",
        en: "My lists",
        ar: "قوائمي",
      }[lang],
    );
    await center(test("list-cost"));
    await shot("list-over");
    await test("list-alternatives").click();
    await test("list-confirm-switch").waitFor();
    assert.ok(
      await page
        .locator("dialog[open]")
        .evaluate((el) => el.clientWidth >= el.scrollWidth - 1),
    );
    await shot("list-compare");
    await page.keyboard.press("Escape");
    await test("list-confirm-switch").waitFor({ state: "detached" });
    assert.deepEqual(await storage(), first);
    await test("list-alternatives").click();
    await test("list-confirm-switch").click();
    await amount(page, "total", 8990);
    await amount(page, "balance", 0);
    const second = await storage();
    assert.deepEqual(
      second[0].lines.map((l) => l.offerId),
      products.map((row) => row[2]),
    );
    assert.deepEqual(
      second[0].lines.map((l) => l.skuId),
      first[0].lines.map((l) => l.skuId),
    );
    assert.equal(await test("list-suggestion").count(), 0);
    await test("list-qty-demo-offer-25-increase").click();
    await amount(page, "total", 10985);
    await test("list-qty-demo-offer-25-decrease").click();
    await amount(page, "total", 8990);
    await center(test("list-cost"));
    await shot("list-exact");
    await test("nav-cart").click();
    await test("empty-cart").waitFor();
    await test("nav-saved").click();
    await test("saved-empty").waitFor();
    await test("saved-lists").click();
    await amount(page, "balance", 0);
    await test("list-add").click();
    await test("list-added").waitFor();
    await test("list-added").getByRole("link").click();
    for (const [, , offer] of products)
      await test("cart-line-" + offer).waitFor();
    assert.equal(await cents(page, "cart-total"), 8990);
    await test("cart-checkout-button").click();
    if (connected) await test("quote-ready").waitFor();
    assert.equal(await cents(page, "checkout-total"), 8990);
    await test("footer-lists").click();
    await amount(page, "merged", 17980);
    await test("list-create").click();
    await test("list-name").fill("Test 2");
    await test("list-save").click();
    await test("list-heading").filter({ hasText: "Test 2" }).waitFor();
    assert.equal((await storage()).length, 2);
    await test("list-edit").click();
    await test("list-name").fill("Test 3");
    await test("list-save").click();
    await test("list-heading").filter({ hasText: "Test 3" }).waitFor();
    await test("list-delete").click();
    await test("list-delete-yes").click();
    await amount(page, "total", 8990);
    await test("list-clear").click();
    await test("list-clear-yes").click();
    await test("list-detail").waitFor({ state: "detached" });
    assert.equal(await storage(), null);
    await test("nav-cart").click();
    assert.equal(await cents(page, "cart-total"), 8990);
    for (const [, , offer] of products)
      await test("cart-remove-" + offer).click();
    await test("empty-cart").waitFor();
    assert.deepEqual(calls, []);
    return {
      country,
      lang,
      connected,
      original: 9390,
      budget: 8990,
      checkout: 8990,
      withBasket: 17980,
      removedLocally: true,
    };
  } finally {
    page.off("request", monitor);
  }
}

/** A separate connected buyer deliberately leaves this list open while the
 * seller revises their offer. A second tab also holds an older edit dialog. */
export async function watchList({ origin, tab, shot, watch }) {
  const page = await tab(390);
  const key = "borvat.connected.lists.v1";
  const query = "?country=BE&lang=fr";
  const listUrl = origin + "/discover" + query + "&view=lists";
  const test = (id) => find(page, id);
  await page.goto(
    origin + "/product/prd_006" + query + "&offer=demo-offer-6-medium",
  );
  await test("product-list").click();
  await test("list-name").fill("Balcon");
  await test("list-budget").fill("33,45");
  await test("list-save").click();
  await test("view-lists").click();
  await amount(page, "total", 3490);
  await amount(page, "balance", -145);
  const later = await tab(390, page.context());
  await later.goto(listUrl);
  await amount(later, "total", 3490);
  await find(later, "list-edit").click();
  await find(later, "list-name").fill("Ancien nom");
  watch(page);
  await test("list-edit").click();
  await test("list-name").fill("Mon balcon");
  await test("list-save").click();
  await test("list-heading").filter({ hasText: "Mon balcon" }).waitFor();
  watch(later);
  await find(later, "list-save").click();
  await find(later, "list-input-error")
    .filter({ hasText: "Vos listes ont changé" })
    .waitFor();
  await shot(later, "fr-BE-lab-list-concurrent");
  await find(later, "list-review-latest").click();
  await find(later, "list-heading").filter({ hasText: "Mon balcon" }).waitFor();
  await later.close();
  watch(page);
  await page.goto(origin + "/discover?country=DE&view=lists");
  await test("list-destination").waitFor();
  assert.equal(await test("list-total").count(), 0);
  assert.equal(await test("list-add").count(), 0);
  await test("list-destination").click();
  await amount(page, "total", 3490);
  assert.equal(await test("country-select").inputValue(), "BE");
  await page.goto(listUrl);
  await amount(page, "total", 3490);
  await test("list-heading").filter({ hasText: "Mon balcon" }).waitFor();
  return async () => {
    watch(page);
    assert.equal(await test("list-total").getAttribute("data-cents"), "3490");
    await test("list-add").click();
    await amount(page, "total", 3345);
    await amount(page, "balance", 0);
    await test("list-status")
      .filter({ hasText: "Votre liste ou votre panier a changé" })
      .waitFor();
    assert.equal(await test("list-added").count(), 0);
    assert.equal(
      await test("list-price-delta").getAttribute("data-before"),
      "3490",
    );
    assert.equal(
      await test("list-price-delta").getAttribute("data-after"),
      "3345",
    );
    await shot(page, "fr-BE-lab-list-reprice");
    await test("nav-cart").click();
    await test("empty-cart").waitFor();
    await test("footer-lists").click();
    await amount(page, "balance", 0);
    await test("list-add").click();
    await test("list-added").waitFor();
    await test("list-added").getByRole("link").click();
    assert.equal(await cents(page, "cart-total"), 3345);
    await test("cart-checkout-button").click();
    await test("quote-ready").waitFor();
    assert.equal(await cents(page, "checkout-total"), 3345);
    await page.evaluate((key) => localStorage.setItem(key, "{"), key);
    await page.goto(listUrl);
    await test("list-privacy").getByRole("alert").waitFor();
    assert.equal(await test("list-create").count(), 0);
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), key), "{");
    await test("list-clear").click();
    await test("list-clear-yes").click();
    await test("list-create").waitFor();
    assert.equal(
      await page.evaluate((k) => localStorage.getItem(k), key),
      null,
    );
    await test("nav-cart").click();
    assert.equal(await cents(page, "cart-total"), 3345);
    return {
      oldTotalCents: 3490,
      newTotalCents: 3345,
      conflictingEdit: "stopped",
      wrongCountry: "switch required",
      invalidStorage: "explicit reset",
    };
  };
}
