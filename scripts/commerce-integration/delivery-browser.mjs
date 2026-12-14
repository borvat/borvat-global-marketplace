import assert from "node:assert/strict";

/** Same controls in the self-contained walkthrough and in the two-profile service. */
const test = (page, id) => page.getByTestId(id);
async function open(page, country, admin) {
  const details = test(page, "delivery-review");
  await details.waitFor();
  if ((await details.getAttribute("open")) === null)
    await test(page, "delivery-open").click();
  if (admin) await test(page, "delivery-seller").selectOption("demo-b");
  await test(page, "delivery-country-" + country).click();
  const countryButtons = details.locator('[aria-pressed="true"]');
  assert.equal(await countryButtons.count(), 1);
  assert.equal(
    await countryButtons.getAttribute("data-testid"),
    "delivery-country-" + country,
  );
}
export async function propose(page, country, profile) {
  await open(page, country, false);
  await test(page, "delivery-select").selectOption(profile);
  await test(page, "delivery-propose").click();
  await test(page, "delivery-withdraw").waitFor();
}
export async function decide(
  page,
  country,
  profile,
  before,
  decision = "approve",
) {
  await open(page, country, true);
  const panel = test(page, "delivery-review");
  await test(page, "delivery-" + decision).waitFor();
  const read = () =>
    panel
      .locator("[data-profile]")
      .evaluateAll((rows) => rows.map((r) => r.dataset.profile));
  const [active, pending] = await read();
  assert.equal(pending, profile);
  await before?.();
  await test(page, "delivery-" + decision).click();
  await test(page, "delivery-approve").waitFor({ state: "detached" });
  assert.deepEqual(await read(), [decision === "approve" ? profile : active]);
}
export const cents = async (page, id) =>
  Number((await test(page, id).innerText()).replace(/\D/g, ""));
export const windowOf = async (page, id) => {
  const loc = test(page, id);
  await loc.waitFor();
  const range = await Promise.all(
    ["data-from", "data-to"].map((k) => loc.getAttribute(k)),
  );
  for (const date of range) assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(range[0] <= range[1]);
  return range;
};
export async function localDeliveryExercise({
  page,
  shot,
  country,
  term,
  documentLoad,
}) {
  const item = (id) => test(page, id);
  const oldId = await item("order-id").innerText(),
    original = await windowOf(page, "order-delivery-window");
  const other = country === "NL" ? "BE" : "NL";
  await item("footer-workbench").click();
  await item("ops-seller").selectOption("demo-b");
  await propose(page, country, "light");
  await item("delivery-withdraw").click();
  await item("delivery-select").waitFor();
  await propose(page, country, "large");
  await propose(page, other, "light");
  await item("ops-role-Beheer").click();
  await decide(page, other, "light");
  await decide(page, country, "large", async () => {
    await item("delivery-open").evaluate((el) =>
      el.scrollIntoView({ block: "start" }),
    );
    await shot("delivery-review");
  });
  await page.goBack();
  await item("order-id").waitFor();
  await documentLoad(() => page.reload());
  assert.equal(await item("order-id").innerText(), oldId);
  assert.equal(await cents(page, "order-total"), 3490);
  assert.deepEqual(await windowOf(page, "order-delivery-window"), original);
  await item("search-input").fill(term);
  await item("search-input").press("Enter");
  await item("product-link-prd_006").waitFor();
  await item("delivery-toggle").click();
  assert.equal(
    await item("delivered-total-prd_006").getAttribute("data-cents"),
    "4290",
  );
  assert.equal(
    await item("delivered-cost-prd_006").getAttribute("data-shipping"),
    "1295",
  );
  const untouched = country === "FR" ? "DE" : "FR";
  const deliveryLabel = item("footer-delivery");
  const scopedLabel = await deliveryLabel.innerText();
  assert.doesNotMatch(scopedLabel, /50/);
  const checkDestination = async (key, total) => {
    await item("country-select").selectOption(key);
    await page
      .locator(
        '[data-testid="delivered-total-prd_006"][data-cents="' + total + '"]',
      )
      .waitFor();
    assert.equal(
      await item("delivery-toggle").getAttribute("aria-checked"),
      "true",
    );
    assert.doesNotMatch(await deliveryLabel.innerText(), /50/);
  };
  await checkDestination(untouched, 3490);
  await deliveryLabel.click();
  await item("delivery-scope").waitFor();
  await shot("delivery-scope", untouched);
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await checkDestination(other, 3290);
  await checkDestination(country, 4290);
  await item("search-input").fill(term + " ");
  assert.equal(
    await item("search-suggestion-prd_006").getAttribute("data-total"),
    "4290",
  );
  await item("search-suggestion-prd_006").click();
  assert.equal(await item("single-total").getAttribute("data-cents"), "4290");
  await item("product-title").waitFor();
  assert.equal(
    await item("product-delivery-standaard").getAttribute("data-cents"),
    "1295",
  );
  assert.equal(await item("product-delivery-express").count(), 0);
  await item("product-shipping-info").evaluate((el) =>
    el.scrollIntoView({ block: "center" }),
  );
  await shot("delivery-product");
  await item("add-to-cart-button").click();
  await item("nav-cart").click();
  assert.equal(await cents(page, "cart-shipping"), 1295);
  assert.equal(await cents(page, "cart-total"), 4290);
  await item("cart-checkout-button").click();
  await item("fill-example").click();
  assert.equal(await item("shipping-express").count(), 0);
  assert.equal(await cents(page, "checkout-total"), 4290);
  await item("checkout-country").selectOption(other);
  await item("shipping-express").check();
  assert.equal(await cents(page, "checkout-total"), 3690);
  await item("checkout-acceptTest").check();
  await item("checkout-country").selectOption(country);
  await item("shipping-express").waitFor({ state: "detached" });
  assert.equal(await item("checkout-acceptTest").isChecked(), false);
  assert.equal(
    await item("checkout-postalCode").inputValue(),
    { NL: "1234 AB", DE: "10115", BE: "1000", FR: "75001" }[country],
  );
  assert.equal(await item("shipping-standaard").isChecked(), true);
  assert.equal(await cents(page, "checkout-total"), 4290);
  const estimate = await windowOf(page, "arrival-standaard");
  await item("shipping-standaard").evaluate((el) =>
    el.scrollIntoView({ block: "center" }),
  );
  await shot("delivery-checkout");
  await item("checkout-acceptTest").check();
  await item("place-order-button").click();
  await item("order-id").waitFor();
  assert.notEqual(await item("order-id").innerText(), oldId);
  await documentLoad(() => page.reload());
  assert.equal(await cents(page, "order-shipping"), 1295);
  assert.equal(await cents(page, "order-total"), 4290);
  assert.deepEqual(await windowOf(page, "order-delivery-window"), estimate);
  return {
    country,
    other,
    previousCents: 3490,
    unchangedCountry: untouched,
    totalsByDestination: { [country]: 4290, [other]: 3290, [untouched]: 3490 },
    otherExpressCents: 3690,
    standardOnlyCents: 4290,
    estimate,
  };
}
