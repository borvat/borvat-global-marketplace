import assert from "node:assert/strict";
import { checkImagesOn } from "./shop-navigation.mjs";

const pot = "demo-offer-6-medium";
const bottle = "demo-offer-25";
const other = "demo-offer-bottle-b";
export async function compareBasket({
  page,
  origin,
  params,
  shot,
  separate = false,
}) {
  const test = (id) => page.getByTestId(id);
  const number = async (id) =>
    Number(
      (await test(id).innerText())
        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
        .replace(/\D/g, ""),
    );
  for (const [product, id] of [
    ["prd_006", pot],
    ["prd_025", bottle],
  ]) {
    await page.goto(origin + "/product/" + product + params + "&offer=" + id);
    await test("add-to-cart-button").click();
    await test("add-to-cart-notice").waitFor();
    await checkImagesOn(page);
  }
  await test("nav-cart").click();
  await test("cart-line-" + pot).waitFor();
  await test("cart-line-" + bottle).waitFor();
  const before = separate ? 5980 : 5485;
  assert.equal(await number("switch-saving"), before - 5090);
  await test("switch-review").click();
  await test("switch-comparison").waitFor();
  assert.equal(await number("switch-before"), before);
  assert.equal(await number("switch-after"), 5090);
  assert.ok(
    await test("switch-comparison").evaluate(
      (el) => el.scrollWidth <= el.clientWidth + 1,
    ),
    "comparison width",
  );
  await checkImagesOn(page);
  const thumb = await test("switch-comparison")
    .locator(".bv-product-image")
    .boundingBox();
  assert.ok(
    thumb && thumb.width >= 42 && thumb.height >= 42,
    "comparison product photo is visible",
  );
  await shot("basket-check");
  await test("switch-cancel").click();
  assert.equal(await test("cart-line-" + other).count(), 0);
  assert.equal(
    await number(separate ? "cart-separate-total" : "cart-total"),
    before,
  );
  await test("switch-review").click();
  await test("switch-confirm").click();
  await test("switch-success").waitFor();
  assert.equal(await test("cart-line-" + bottle).count(), 0);
  assert.equal(await test("cart-seller-demo-a").count(), 0);
  assert.equal(await number("cart-total"), 5090);
  await checkImagesOn(page);
  await page.reload();
  await test("cart-line-" + other).waitFor();
  await test("cart-line-" + pot).waitFor();
  assert.equal(await number("cart-total"), 5090);
  await test("cart-checkout-button").click();
  if (separate) await test("quote-ready").waitFor();
  assert.equal(await number("checkout-total"), 5090);
  await checkImagesOn(page);
  await page.goto(origin + "/cart" + params);
  await test("cart-remove-" + other).click();
  await test("cart-remove-" + pot).click();
  await test("empty-cart").waitFor();
  return {
    beforeCents: before,
    afterCents: 5090,
    savedCents: before - 5090,
    separate,
    stockReserved: false,
  };
}

// Both changes are necessary in a basket paid by shop. Each individual change
// introduces a delivery fee larger than the saving on that line.
export async function compareCombination({
  page,
  origin,
  params,
  shot,
  separate = false,
  connected = false,
  originalShipping = 0,
}) {
  const test = (id) => page.getByTestId(id);
  const start = 9390 + originalShipping,
    end = 8990;
  const money = async (id) =>
    Number(
      (await test(id).innerText())
        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
        .replace(/\D/g, ""),
    );
  const sources = [
    ["prd_015", "demo-offer-headphones-b", "demo-offer-15"],
    ["prd_025", "demo-offer-bottle-b", "demo-offer-25"],
  ];
  for (const [product, offer] of sources) {
    await page.goto(
      origin + "/product/" + product + params + "&offer=" + offer,
    );
    await test("add-to-cart-button").click();
    await test("add-to-cart-notice").waitFor();
  }
  await test("nav-cart").click();
  async function verify(isApplied) {
    for (const [, from, to] of sources) {
      await test("cart-line-" + (isApplied ? to : from)).waitFor();
      assert.equal(
        await test("cart-line-" + (isApplied ? from : to)).count(),
        0,
      );
    }
    assert.equal(await money("cart-total"), isApplied ? end : start);
  }
  await verify(false);
  assert.equal(await money("switch-saving"), start - end);
  assert.equal(await money("switch-count"), 2);
  await test("switch-review").click();
  const pane = test("switch-comparison");
  await pane.waitFor();
  assert.equal(await money("switch-before"), start);
  assert.equal(await money("switch-after"), end);
  for (const [, from] of sources) await test("switch-line-" + from).waitFor();
  assert.ok(await pane.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  assert.equal(await test("switch-shipping").count(), Number(separate));
  await checkImagesOn(page);
  await shot("combination");
  if (separate) {
    await test("switch-shipping").locator("summary").click();
    assert.equal(await test("switch-shipping").locator("li").count(), 2);
    await test("switch-shipping").evaluate((el) =>
      el.scrollIntoView({ block: "center" }),
    );
    assert.ok(
      await test("switch-shipping")
        .locator("li")
        .evaluateAll((items) =>
          items.every((li) => {
            const row = li.firstElementChild;
            return (
              row.clientWidth >= li.clientWidth * 0.9 &&
              row.scrollWidth <= row.clientWidth + 1
            );
          }),
        ),
      "shop names and freight are not squeezed into a product thumbnail column",
    );
    await shot("combination-terms");
  }
  await page.keyboard.press("Escape");
  await pane.waitFor({ state: "detached" });
  await verify(false);
  await test("switch-review").click();
  await test("switch-confirm").click();
  await test("switch-success").waitFor();
  await verify(true);
  await test("switch-undo").click();
  await test("switch-restored").waitFor();
  await verify(false);
  await test("switch-review").click();
  await test("switch-confirm").click();
  await verify(true);
  await test("cart-checkout-button").click();
  if (connected) await test("quote-ready").waitFor();
  assert.equal(await money("checkout-total"), end);
  await test("nav-cart").click();
  for (const [, , to] of sources) await test("cart-remove-" + to).click();
  await test("empty-cart").waitFor();
  return {
    separate,
    changes: 2,
    undone: true,
    beforeCents: start,
    acceptedCents: end,
    savedCents: start - end,
  };
}
