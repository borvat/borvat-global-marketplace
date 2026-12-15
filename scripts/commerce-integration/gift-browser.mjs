import assert from "node:assert/strict";

/** An interest and a EUR24.90 cap leave one gift including delivery. No saved profile. */
export async function giftJourney({ page, shot, connected = false }) {
  const test = (id) => page.getByTestId(id);
  await test("gift-campaign").click();
  await test("gift-finder").waitFor();
  await page.locator('[data-testid^="gift-date-"]').first().waitFor();
  const until = test("gift-until");
  const apply = async () => test("gift-apply").click();
  await shot("gifts");
  await test("gift-interest-away").check();
  await test("gift-budget").fill("24,901");
  await apply();
  await test("gift-error").waitFor();
  await test("gift-budget").fill("24,89");
  await apply();
  await test("gift-raise").waitFor();
  assert.equal(await test("discovery-product").count(), 0);
  await shot("gifts-budget");
  await test("gift-raise").click();
  await test("gift-total-prd_025").waitFor();
  assert.equal(await test("discovery-product").count(), 1);
  assert.equal(
    await test("gift-total-prd_025").getAttribute("data-cents"),
    "2490",
  );
  assert.equal(
    await test("gift-cost-prd_025").getAttribute("data-price"),
    "1995",
  );
  assert.equal(
    await test("gift-cost-prd_025").getAttribute("data-shipping"),
    "495",
  );
  assert.equal(await test("gift-interest-away").isChecked(), true);
  await test("gift-date-prd_025").waitFor();
  const dates = async () => test("gift-date-prd_025").getAttribute("data-to");
  const latest = await dates();
  assert.match(latest, /^\d{4}-\d{2}-\d{2}$/);
  const before = new Date(Date.parse(latest + "T00:00:00Z") - 86400000)
    .toISOString()
    .slice(0, 10);
  await until.fill(before);
  await apply();
  await test("gift-later").waitFor();
  assert.equal(await test("discovery-product").count(), 0);
  await test("gift-later").click();
  await test("gift-total-prd_025").waitFor();
  const kept = await dates();
  assert.equal(await until.inputValue(), kept);
  assert.ok(kept > before);
  assert.equal(await test("active-filter-chip").count(), 3);
  assert.equal(await test("discovery-product").count(), 1);
  await test("results-count").scrollIntoViewIfNeeded();
  await shot("gifts-choice");
  await test("product-link-prd_025").click();
  await test("gift-product-total").waitFor();
  assert.equal(
    await test("gift-product-total").getAttribute("data-cents"),
    "2490",
  );
  await test("offer-radio-demo-offer-bottle-b").check();
  await page
    .locator('[data-testid="gift-product"][data-matches="false"]')
    .waitFor();
  await test("gift-back").click();
  await test("gift-total-prd_025").waitFor();
  assert.equal(await until.inputValue(), kept);
  assert.equal(await test("discovery-product").count(), 1);
  await test("product-link-prd_025").click();
  await test("gift-product-total").waitFor();
  await test("add-to-cart-button").click();
  await test("add-to-cart-notice").waitFor();
  await test("nav-cart").click();
  await test("cart-line-demo-offer-25").waitFor();
  assert.doesNotMatch(page.url(), /[?&](?:interest|budget|until|view)=/);
  await test("cart-checkout-button").click();
  if (connected) await test("quote-ready").waitFor();
  const amount = Number(
    (await test("checkout-total").innerText())
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
      .replace(/\D/g, ""),
  );
  assert.equal(amount, 2490);
  await test("nav-cart").click();
  await test("cart-remove-demo-offer-25").click();
  await test("empty-cart").waitFor();
  return {
    totalCents: amount,
    shippingCents: 495,
    latest: kept,
    rejectedBudgetCents: 2489,
    rejectedDay: before,
    connected,
  };
}
