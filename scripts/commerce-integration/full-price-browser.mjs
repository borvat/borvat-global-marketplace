import assert from "node:assert/strict";

export async function fullPriceJourney({
  page,
  origin,
  country,
  lang,
  term,
  shot,
  documentLoad = async (fn) => fn(),
}) {
  const test = (id) => page.getByTestId(id);
  const url = (path, more = "") =>
    origin + path + "?country=" + country + "&lang=" + lang + more;
  const go = (path, more) => documentLoad(() => page.goto(url(path, more)));
  const snap = async (name, anchor) => {
    if (anchor)
      await test(anchor).evaluate((el) =>
        el.scrollIntoView({ block: "start" }),
      );
    await shot("delivered-" + name);
  };
  const sorted = async (firstTotal) => {
    await page.waitForFunction(
      (amount) =>
        document.querySelector('[data-testid^="delivered-total-"]')?.dataset
          .cents === String(amount),
      firstTotal,
    );
    const amounts = await page
      .locator('[data-testid^="delivered-total-"]')
      .evaluateAll((nodes) => nodes.map((n) => Number(n.dataset.cents)));
    assert.ok(amounts.length >= 3);
    assert.equal(amounts.length, await test("discovery-product").count());
    return amounts;
  };
  const inStockId = "prd_006";
  const total = test("delivered-total-" + inStockId);
  const toggle = test("delivery-toggle");
  await go("/discover", "&category=Tuin&max=30");
  await test("product-link-" + inStockId).waitFor();
  assert.equal(await toggle.getAttribute("aria-checked"), "false");
  assert.equal(await total.count(), 0);
  await toggle.focus();
  await page.keyboard.press("Space");
  await test("no-results").waitFor();
  assert.equal(await toggle.getAttribute("aria-checked"), "true");
  assert.equal(await test("product-link-" + inStockId).count(), 0);
  assert.equal(await test("above-limit").getAttribute("data-cents"), "490");
  await snap("budget", "price-mode");
  const href = await test("clear-maximum").getAttribute("href");
  assert.match(href, /[?&]category=Tuin(&|$)/);
  assert.match(href, /[?&]price=delivered(&|$)/);
  assert.doesNotMatch(href, /[?&]max=/);
  await test("clear-maximum").click();
  await total.waitFor();
  assert.equal(await total.getAttribute("data-cents"), "3490");
  assert.equal(await test("discovery-product").count(), 3);
  await page.goBack();
  await test("above-limit").waitFor();
  await toggle.click();
  await test("product-link-" + inStockId).waitFor();
  await go("/discover", "&category=Tuin");
  await test("product-link-prd_009").waitFor();
  await toggle.click();
  await test("delivered-date-prd_006").waitFor();
  assert.equal(await test("product-link-prd_009").count(), 0);
  assert.equal(await total.getAttribute("data-cents"), "3490");
  assert.equal(
    await test("delivered-cost-prd_006").getAttribute("data-shipping"),
    "495",
  );
  await test("sort-select").selectOption("price");
  const ascending = await sorted(3490);
  assert.deepEqual(ascending, [3490, 24900, 189900]);
  await snap("items", "price-mode");
  await test("explain-sort").click();
  await page.getByRole("dialog").waitFor();
  await snap("method");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await test("sort-select").selectOption("price-desc");
  assert.deepEqual(await sorted(189900), ascending.slice().reverse());
  await test("product-link-prd_006").click();
  await test("single-total").waitFor();
  assert.equal(await test("single-total").getAttribute("data-cents"), "3490");
  await test("buyer-sku-select").selectOption("sku-prd_006");
  await page.locator('[data-testid=single-total][data-cents="5900"]').waitFor();
  await test("back-results").click();
  await test("delivered-total-prd_006").waitFor();
  assert.equal(await toggle.getAttribute("aria-checked"), "true");
  assert.equal(await test("sort-select").inputValue(), "price-desc");
  await test("search-input").fill(term);
  const suggested = test("search-suggestion-prd_006");
  await suggested.waitFor();
  assert.equal(await suggested.getAttribute("data-total"), "3490");
  await snap("search");
  await test("search-input").press("Enter");
  await test("delivered-date-prd_006").waitFor();
  assert.equal(await toggle.getAttribute("aria-checked"), "true");
  assert.equal(await total.getAttribute("data-cents"), "3490");
  await documentLoad(() => page.reload());
  await test("delivered-date-prd_006").waitFor();
  await test("search-input").fill(term + " ");
  await suggested.click();
  await test("single-total").waitFor();
  assert.equal(await test("single-total").getAttribute("data-cents"), "3490");
  await test("product-title").waitFor();
  return {
    eligible: ascending,
    shipping: 495,
    budgetCents: 3000,
    aboveLimitCents: 490,
    variantTotal: 5900,
  };
}
