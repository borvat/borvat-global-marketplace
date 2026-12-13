import assert from "node:assert/strict";

// An independent inventory of the published rehearsal catalog, excluding the draft.
const departments = {
  Wonen: [1, 2],
  Tuin: [6, 7, 8, 9],
  Verlichting: [4, 10],
  Textiel: [5, 13],
  Koken: [11, 14],
  Opbergen: [12],
  Elektronica: [15, 16, 17, 18],
  Speelgoed: [21, 22],
  Beauty: [19, 20],
  Sport: [23, 24, 25],
  Reizen: [26, 27],
  Huishouden: [28, 29, 30],
};
const name = (n) => "prd_" + String(n).padStart(3, "0");

// Back-to-back keyboard activation and Back must not cancel pending thumbnails.
// Force decode including offscreen lazy images to cover the full catalog.
export const checkImagesOn = (page) =>
  page.evaluate(async () => {
    await Promise.all(
      [...document.images].map((img) => {
        img.loading = "eager";
        return img.decode();
      }),
    );
  });

export async function checkShopNavigation(page, origin, params, width, locale) {
  const test = (key) => page.getByTestId(key);
  const menu = page.locator(width > 800 ? ".bv-categories" : ".bv-mobile-menu");
  const home = origin + "/" + params;
  const checked = new Set();
  const checkImages = () => checkImagesOn(page);
  const readCards = () =>
    page.locator(".bv-results .bv-card").evaluateAll((cards) =>
      cards.map((el) => {
        const a = el.querySelector(".bv-card-title");
        const url = new URL(a.href);
        return {
          id: url.pathname.split("/").pop(),
          url: a.href,
          offer: url.searchParams.get("offer"),
          sku: url.searchParams.get("sku"),
          title: a.textContent,
          price: el.querySelector(".bv-card-price bdi").textContent,
          photo: el.querySelector(".bv-plate img")?.getAttribute("src"),
        };
      }),
    );
  const checkWidth = async (label) => {
    await page.evaluate(() => document.fonts.ready);
    await checkImages();
    assert.equal(await page.locator("html").getAttribute("lang"), locale);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Horizontal scrolling at " + label,
    );
  };
  await checkImages();
  await page.goto(home);
  await test("category-tile-wonen").waitFor();
  for (const [category, ids] of Object.entries(departments)) {
    const key = category.toLowerCase();
    const tile = test("category-tile-" + key);
    const target = await tile.getAttribute("href");
    await checkImages();
    await menu.click();
    const control = test("nav-category-" + key);
    assert.equal(await control.getAttribute("href"), target);
    const label = await control.locator("span").last().innerText();
    await checkImages();
    await control.focus();
    await page.keyboard.press("Enter");
    await page.waitForURL(origin + target);
    await test("results-count").waitFor();
    assert.equal(await page.getByRole("dialog").count(), 0);
    assert.equal(await page.locator("#listing-title").innerText(), label);
    await checkWidth(category);
    const cards = await readCards();
    assert.deepEqual(
      cards.map((c) => c.id).sort(),
      ids.map(name).sort(),
      category,
    );
    const banner = test("category-highlight");
    const featured = new URL(await banner.getAttribute("href"), origin).href;
    const main = cards.find((c) => c.url === featured);
    assert.ok(main, category + " banner has no matching result");
    assert.equal(await banner.locator("bdi").textContent(), main.price);
    const clipped = await banner.evaluate((el) =>
      Array.from(
        el.querySelectorAll(
          ".bv-guide-head,.bv-guide-price span,.bv-guide-price bdi",
        ),
      )
        .filter((node) => node.scrollWidth > node.clientWidth + 1)
        .map((node) => node.textContent),
    );
    assert.deepEqual(clipped, [], category + " clipped promotion text");
    for (const card of cards) {
      assert.ok(card.photo && card.offer && card.sku);
      const short = test("shortcut-" + card.id);
      if (await short.count())
        assert.equal(
          new URL(await short.getAttribute("href"), origin).href,
          card.url,
        );
      await (card === main ? banner : test("product-link-" + card.id)).click();
      await page.waitForURL(card.url);
      await test("product-title").waitFor();
      assert.equal(await test("product-title").textContent(), card.title);
      assert.equal(
        await test("product-price").locator("bdi").textContent(),
        card.price,
      );
      if (await test("buyer-sku-select").count()) {
        const select = test("buyer-sku-select");
        assert.equal(await select.inputValue(), card.sku);
        assert.ok(
          (await select.locator("option:checked").textContent()).includes(
            card.price,
          ),
        );
      }
      if (await page.locator(".bv-offers").count())
        assert.equal(await test("offer-radio-" + card.offer).isChecked(), true);
      assert.equal(await test("no-offer").count(), 0);
      assert.equal(
        await page.locator(".bv-gallery-plate img").first().getAttribute("src"),
        card.photo,
      );
      await checkWidth(card.id);
      assert.ok(!checked.has(card.id));
      checked.add(card.id);
      await page.goBack();
      await page.waitForURL(origin + target);
      await test("category-highlight").waitFor();
      await checkImages();
    }
    await page.goBack();
    await page.waitForURL(home);
    await test("category-tile-wonen").waitFor();
  }
  assert.equal(checked.size, 29);
  await checkImages();
  await page.goto(origin + "/discover" + params);
  await test("results-count").waitFor();
  const paginated = [];
  for (const n of [1, 2, 3]) {
    if (n > 1) {
      await page
        .locator(".bv-pages")
        .getByRole("button", { name: String(n), exact: true })
        .click();
      await page.waitForURL((u) => u.searchParams.get("page") === String(n));
    }
    await page
      .locator(".bv-pages [aria-current=page]")
      .getByText(String(n), { exact: true })
      .waitFor();
    const cards = await readCards();
    assert.equal(cards.length, n === 3 ? 5 : 12);
    await checkImages();
    paginated.push(...cards.map((c) => c.id));
  }
  assert.deepEqual(paginated.sort(), [...checked].sort());
  await test("sort-select").selectOption("price");
  await page.waitForURL(
    (u) =>
      u.searchParams.get("sort") === "price" && !u.searchParams.has("page"),
  );
  assert.equal((await readCards()).length, 12);
  await checkImages();
  await test("search-input").fill("zz-nothing-999999");
  await page.keyboard.press("Enter");
  await test("no-results").waitFor();
  await test("no-results-clear").click();
  await page
    .locator(".bv-pages [aria-current=page]")
    .getByText("1", { exact: true })
    .waitFor();
  assert.equal((await readCards()).length, 12);
  return {
    departments: Object.keys(departments).length,
    pricesAndSelections: checked.size,
    paginated: paginated.length,
  };
}
