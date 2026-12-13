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
