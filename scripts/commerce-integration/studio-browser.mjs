import { transferJourney, privacyAndHelp } from "./transfer-browser.mjs";
import assert from "node:assert/strict";
import { cents } from "./delivery-browser.mjs";

const leads = {
  NL: ["weekend", "027", "27", 27090],
  BE: ["kitchen", "006", "6-medium", 26290],
  DE: ["sports", "025", "25", 52885],
  FR: ["play", "002", "2-zandbeige", 138990],
};
const center = (node) =>
  node.evaluate((el) => el.scrollIntoView({ block: "center" }));
const amount = (page, id, n) =>
  page
    .locator('[data-testid="studio-' + id + '"][data-cents="' + n + '"]')
    .waitFor();
const current = (page, scene) =>
  page
    .locator('[data-testid="studio-story"][data-scene="' + scene + '"]')
    .waitFor();

/** Use the same buyer controls in the portable and extracted two-seller profiles.
 * Leave no cart or named list for the following checks. */
export async function studioJourney({
  page,
  origin,
  country,
  lang,
  shot,
  documentLoad = (fn) => fn(),
  connected = false,
}) {
  const test = (id) => page.getByTestId(id);
  const studio = (id) => test("studio-" + id);
  const params = "?country=" + country + "&lang=" + lang;
  const [scene, product, number, combined] = leads[country];
  const offer = "demo-offer-" + number;
  const selected = "prd_" + product;
  const key = connected
    ? "borvat.connected.lists.v1"
    : "borvat.isolated.lists.v1";
  const lists = () =>
    page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  assert.equal(await lists(), null);
  await studio("promo").click();
  await current(page, scene);
  assert.equal(await studio("review").isDisabled(), true);
  assert.equal(await page.locator('[data-testid^="studio-scene-"]').count(), 4);
  const title = await studio("title").innerText();
  const pins = await page.locator(".bv-studio-pin").evaluateAll((nodes) =>
    nodes.map((n) => {
      const b = n.getBoundingClientRect();
      return [b.width, b.height];
    }),
  );
  assert.equal(pins.length, scene === "play" ? 3 : 4);
  assert.ok(pins.every(([w, h]) => w >= 44 && h >= 44));
  const pin = studio("pin-" + selected);
  await pin.focus();
  await page.keyboard.press("Space");
  assert.equal(await pin.getAttribute("aria-pressed"), "true");
  assert.equal(
    await studio("pick-" + selected).getAttribute("aria-pressed"),
    "true",
  );
  await studio("detail-" + selected).click();
  await test("product-title").waitFor();
  const loc = page.url().split("?").at(-1);
  const productParams = new URLSearchParams(loc);
  assert.equal(productParams.get("offer"), offer);
  assert.equal(
    productParams.get("sku"),
    "sku-" + selected + ({ BE: "-medium", FR: "-zandbeige" }[country] ?? ""),
  );
  await studio("back").click();
  await current(page, scene);
  assert.equal(await pin.getAttribute("aria-pressed"), "true");
  if (country === "BE") {
    await test("language-select").selectOption("nl");
    await studio("title").filter({ hasText: "Koffie in Brussel" }).waitFor();
    assert.equal(await pin.getAttribute("aria-pressed"), "true");
    await test("language-select").selectOption(lang);
    await studio("title").filter({ hasText: title }).waitFor();
  }
  await studio("all").click();
  const full = connected && scene === "kitchen" ? combined + 495 : combined;
  await amount(page, "total", full);
  if (scene === "weekend" || scene === "sports") {
    const headset = scene === "weekend";
    const seller = studio("offer-prd_" + (headset ? "015" : "025"));
    await seller.selectOption(
      "demo-offer-" + (headset ? "headphones-b" : "bottle-b"),
    );
    await amount(page, "total", full + (headset ? 300 : 100));
    await seller.selectOption("demo-offer-" + (headset ? "15" : "25"));
    await amount(page, "total", full);
  }
  await center(studio("story"));
  await shot("studio");
  await studio("save").click();
  await test("list-name").waitFor();
  assert.equal(await test("list-name").inputValue(), title);
  await test("list-budget").fill((full / 100).toFixed(2).replace(".", ","));
  await test("list-save").click();
  await studio("saved").waitFor();
  const [saved] = await lists();
  assert.equal(saved.country, country);
  assert.equal(saved.budgetCents, full);
  assert.equal(saved.lines.length, pins.length);
  assert.ok(saved.lines.some((l) => l.offerId === offer));
  await studio("saved").getByRole("link").click();
  await page.locator('[data-testid="list-balance"][data-cents="0"]').waitFor();
  const transfer = await transferJourney({ page, shot, lists, full, saved });
  await test("list-delete").click();
  await test("list-delete-yes").click();
  await test("list-detail").waitFor({ state: "detached" });
  assert.equal(await lists(), null);
  await test("header-logo").click();
  await studio("promo").click();
  await current(page, scene);
  await amount(page, "total", full);
  await studio("all").click();
  assert.equal(await studio("review").isDisabled(), true);
  // A second city cannot change the checkout destination or leak a previous selection.
  await studio("scene-play").click();
  await current(page, "play");
  assert.equal(await test("country-select").inputValue(), country);
  await studio("pin-prd_021").click();
  await amount(page, "total", 2790);
  await studio("scene-kitchen").click();
  await current(page, "kitchen");
  assert.equal(await studio("review").isDisabled(), true);
  await studio("scene-play").click();
  await current(page, "play");
  await amount(page, "total", 2790);
  const review = () =>
    page.viewportSize().width <= 800 ? studio("quick") : studio("review");
  await review().click();
  await studio("review-panel").waitFor();
  await page.keyboard.press("Escape");
  await studio("review-panel").waitFor({ state: "detached" });
  await review().click();
  await studio("add").click();
  await studio("added").waitFor();
  assert.equal(await studio("review").isDisabled(), true);
  await studio("pin-prd_022").click();
  await amount(page, "total", 2290);
  await review().click();
  const expected = connected ? 5080 : 4585;
  await amount(page, "merged", expected);
  await shot("studio-merge");
  await studio("add").click();
  await studio("review-panel").waitFor({ state: "detached" });
  await studio("added").getByRole("link").click();
  for (const id of [21, 22]) await test("cart-line-demo-offer-" + id).waitFor();
  assert.equal(
    await cents(page, connected ? "cart-separate-total" : "cart-total"),
    expected,
  );
  for (const id of [21, 22]) await test("cart-remove-demo-offer-" + id).click();
  await test("empty-cart").waitFor();
  const unknown = origin + "/discover" + params + "&view=studio&scene=unknown";
  await documentLoad(() => page.goto(unknown));
  await studio("unavailable").waitFor();
  assert.equal(await studio("story").count(), 0);
  await privacyAndHelp({ page, shot, connected });
  await test("header-logo").click();
  await test("gift-campaign").waitFor();
  return {
    transfer,
    scene,
    title,
    pins: pins.length,
    variant: offer,
    full,
    merged: expected,
  };
}

/** A second shop publishes a lower price while a Studio agreement is open. */
export async function watchStudio({ page, origin, shot }) {
  const test = (id) => page.getByTestId(id);
  await page.goto(
    origin + "/discover?country=BE&lang=fr&view=studio&scene=kitchen",
  );
  await test("studio-pin-prd_006").click();
  await amount(page, "total", 3490);
  await test("studio-review").click();
  await test("studio-review-panel").waitFor();
  return async () => {
    await test("studio-add").click();
    await test("studio-changed").waitFor();
    await amount(page, "total", 3345);
    assert.equal(
      await test("studio-price-delta").getAttribute("data-before"),
      "3490",
    );
    assert.equal(
      await test("studio-price-delta").getAttribute("data-after"),
      "3345",
    );
    assert.equal(await test("studio-add").count(), 0);
    await shot("studio-changed");
    await page.keyboard.press("Escape");
    await test("nav-cart").click();
    await test("empty-cart").waitFor();
    await page.goBack();
    await amount(page, "total", 3345);
    await test("studio-review").click();
    await test("studio-add").click();
    await test("studio-added").getByRole("link").click();
    assert.equal(await cents(page, "cart-total"), 3345);
    await test("cart-checkout-button").click();
    await test("quote-ready").waitFor();
    assert.equal(await cents(page, "checkout-total"), 3345);
    return { before: 3490, after: 3345, quoted: 3345 };
  };
}
