import assert from "node:assert/strict";
import { preview } from "./offline-preview.mjs";
const { open, shot, pass, verify, close } = await preview({
  file: "BORVAT-Basket",
  ready: "priority-earlier",
  scope:
    "An isolated three-item basket. Prices include illustrative standard shipping. No order, payment or reservation.",
});
try {
  const page = await open();
  const get = (id) => page.getByTestId(id);
  const money = async (id) =>
    Number(
      (await get(id).innerText())
        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
        .replace(/\D/g, ""),
    );
  for (const [country, lang, width] of [
    ["NL", "nl", 1440],
    ["DE", "de", 390],
    ["BE", "fr", 320],
    ["BE", "nl", 820],
    ["FR", "fr", 390],
    ["NL", "en", 1120],
    ["NL", "ar", 390],
  ]) {
    await page.setViewportSize({ width, height: 960 });
    await get("country-select").selectOption(country);
    await get("language-select").selectOption(lang);
    await page.waitForFunction(
      ([country, lang]) =>
        document.documentElement.lang === lang + "-" + country ||
        ((lang === "ar" || lang === "en") &&
          document.documentElement.lang === lang),
      [country, lang],
    );
    await get("priority-earlier").waitFor();
    assert.equal(await money("cart-separate-total"), 12085);
    assert.equal(await money("switch-saving"), 450);
    assert.equal(await get("priority-together").count(), 0);
    assert.deepEqual(
      (
        await page
          .locator('li[data-testid^="cart-line-"]')
          .evaluateAll((rows) => rows.map((r) => r.dataset.testid))
      ).sort(),
      [
        "cart-line-demo-offer-25",
        "cart-line-demo-offer-6-medium",
        "cart-line-demo-offer-headphones-b",
      ],
    );
    assert.equal(
      await page.evaluate(async () => {
        for (const image of document.images) {
          image.loading = "eager";
          await image.decode();
          if (!image.src.startsWith("data:image/")) return false;
        }
        return true;
      }),
      true,
    );
    const marker = lang + "-" + country;
    await shot(page, marker + "-basket", true, false);
    await get("switch-review").click();
    assert.equal(await money("switch-before"), 12085);
    assert.equal(await money("switch-after"), 11635);
    await shot(page, marker + "-price", true, false);
    await get("switch-confirm").click();
    await get("switch-success").waitFor();
    assert.equal(await money("cart-separate-total"), 11635);
    await get("switch-undo").click();
    await get("switch-restored").waitFor();
    assert.equal(await money("cart-separate-total"), 12085);
    await get("review-earlier").click();
    assert.equal(await money("switch-difference"), 300);
    assert.equal(await money("switch-after"), 12385);
    const [before, after] = await get("switch-arrival")
      .locator("time")
      .evaluateAll((nodes) => nodes.map((el) => el.dateTime));
    assert.ok(after < before);
    assert.deepEqual(
      await get("switch-shops").locator("td").allTextContents(),
      ["2", "1"],
    );
    await shot(page, marker + "-faster", true, false);
    await get("switch-cancel").click();
    assert.equal(await money("cart-separate-total"), 12085);
    await get("review-earlier").click();
    await get("switch-confirm").click();
    await get("switch-success").waitFor();
    assert.equal(await money("cart-total"), 12385);
    assert.equal(await get("cart-seller-demo-a").count(), 0);
    await get("switch-undo").click();
    await get("switch-restored").waitFor();
    assert.equal(await money("cart-separate-total"), 12085);
    pass(
      marker +
        " · EUR 120.85 across two shops, EUR 116.35 after saving, or EUR 123.85 for an earlier window at one shop. Both changes undo.",
    );
  }
  await get("review-earlier").click();
  await get("switch-confirm").click();
  await get("switch-success").waitFor();
  await page.reload();
  await get("cart-total").waitFor();
  assert.equal(await money("cart-total"), 12385);
  assert.equal(
    await page.evaluate(() =>
      localStorage.getItem("borvat.isolated-test-shop.v1"),
    ),
    null,
  );
  pass(
    "Reload retained only the accepted basket. The normal store's test cart remained empty.",
  );
  verify();
} finally {
  await close();
}
