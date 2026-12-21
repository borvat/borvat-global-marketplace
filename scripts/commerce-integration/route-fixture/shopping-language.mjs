import assert from "node:assert/strict";
export async function internationalShopping({ page, origin, view, check }) {
  const main = page.getByRole("main"),
    route = (path) =>
      page.goto(origin + path, { waitUntil: "domcontentloaded" }),
    tid = (name) => page.getByTestId(name),
    params = () => Object.fromEntries(new URL(page.url()).searchParams);
  async function choose(country, lang) {
    await tid("shop-market").click();
    await tid("shop-country").selectOption(country);
    await tid("shop-language").selectOption(lang);
    await tid("shop-apply").click();
    await page.locator('html[lang="' + lang + "-" + country + '"]').waitFor();
  }
  const chooseProduct = async (name) => {
    const el = main.getByRole("checkbox", { name, exact: true });
    await el.click();
    await el.and(page.locator("input:checked")).waitFor();
    assert.ok(await el.isChecked(), name);
  };
  const card = main.locator("article").first();
  await page.setViewportSize({ width: 320, height: 820 });
  await route("/search?country=BE&lang=fr");
  await card.waitFor();
  assert.equal(await main.locator("h1").innerText(), "Tous les articles");
  assert.match(await page.title(), /Rechercher et comparer/);
  await main.getByText("1 – 24 sur 57 articles").waitFor();
  await main.getByRole("button", { name: "Filtrer et trier" }).click();
  await main
    .getByRole("combobox", { name: "Catégorie" })
    .selectOption("category-0");
  await main.getByText("1 – 10 sur 10 articles").waitFor();
  await main
    .getByRole("combobox", { name: "Prix maximum par article" })
    .selectOption("25");
  await main.getByRole("checkbox", { name: "En stock uniquement" }).click();
  await page.waitForURL((u) => u.searchParams.get("stock") === "1");
  assert.deepEqual(params(), {
    cat: "category-0",
    max: "25",
    stock: "1",
    lang: "fr",
    country: "BE",
  });
  await main.getByRole("button", { name: "Filtrer et trier" }).click();
  await main.getByText(/Maison · jusqu’à.*25/).waitFor();
  await card.getByRole("button", { name: /Ajouter à mes favoris/ }).waitFor();
  assert.match((await card.innerText()).replace(/\s/g, " "), /12,95 €/);
  await chooseProduct("Comparer Eettafel van eikenhout");
  await chooseProduct("Comparer Bank met chaise longue");
  const show = async (title) => {
    await main.getByRole("button", { name: title, exact: true }).click();
    await page.getByRole("dialog").locator("table").waitFor();
  };
  await show("Comparer");
  const modal = page.getByRole("dialog");
  await modal.getByRole("heading", { name: "Comparer les articles" }).waitFor();
  await modal.getByText("Linde Test").waitFor();
  await modal.getByText("Noord Test").waitFor();
  await modal.getByText("Marque").waitFor();
  assert.doesNotMatch(
    await modal.innerText(),
    /example\.invalid|Geen|Voorraad/,
  );
  await view("compare-belgique");
  const pair = await modal
    .getByRole("region", { name: "Tableau comparatif" })
    .evaluate((el) => {
      const row = el.querySelector("tbody tr");
      const box = el.getBoundingClientRect();
      return {
        viewport: el.clientWidth,
        width: el.scrollWidth,
        cells: [...row.cells].map((cell) => {
          const r = cell.getBoundingClientRect();
          return (
            r.left >= box.left - 1 &&
            r.right <= box.right + 1 &&
            cell.scrollWidth <= cell.clientWidth + 1
          );
        }),
      };
    });
  assert.equal(
    pair.width,
    pair.viewport,
    "both price columns should fit on a 320 pixel phone",
  );
  assert.deepEqual(pair.cells, [true, true, true]);
  await modal.getByRole("button", { name: "Fermer le comparateur" }).click();
  await choose("BE", "nl");
  await main.getByText("2 van 3").waitFor();
  assert.deepEqual(params(), {
    cat: "category-0",
    max: "25",
    stock: "1",
    lang: "nl",
    country: "BE",
  });
  await choose("DE", "de");
  await main.getByText(/Wohnen · bis/).waitFor();
  assert.equal(
    await main.getByRole("region", { name: "Mein Vergleich" }).count(),
    0,
  );
  assert.deepEqual(params(), {
    cat: "category-0",
    max: "25",
    stock: "1",
    lang: "de",
    country: "DE",
  });
  await view("filters-germany");
  check(
    "Belgian shoppers can filter and compare in French, switch language and retain filters without carrying selections across markets",
  );
  await chooseProduct("Vergleichen Eettafel van eikenhout");
  await chooseProduct("Vergleichen Bank met chaise longue");
  await chooseProduct("Vergleichen Eettafel van eikenhout 13");
  await choose("DE", "ar");
  await show("قارن");
  const table = modal.getByRole("region", { name: "جدول المقارنة" });
  await table.getByText("العلامة التجارية").waitFor();
  await table.getByText("Eettafel van eikenhout", { exact: true }).waitFor();
  await table.getByText("Eettafel van eikenhout 13", { exact: true }).waitFor();
  const fixed = await table.evaluate((el) => {
    const first = el.querySelector("th");
    const before = first.getBoundingClientRect().right;
    const origin = el.scrollLeft;
    el.scrollLeft = -el.scrollWidth;
    return {
      scrolled: el.scrollLeft !== origin,
      right: Math.abs(first.getBoundingClientRect().right - before) < 1.5,
    };
  });
  assert.deepEqual(fixed, { scrolled: true, right: true });
  await view("compare-rtl");
  await page.keyboard.press("Escape");
  await main.getByRole("button", { name: "مسح المقارنة" }).click();
  await main.getByRole("button", { name: "مسح الفلاتر" }).click();
  await page.waitForURL((u) => !u.searchParams.has("max"));
  await main.getByText("نفد المخزون", { exact: true }).first().waitFor();
  assert.deepEqual(params(), { country: "DE", lang: "ar" });
  check(
    "optional Arabic keeps merchant titles and a fixed feature column on the right, and reset only clears filters",
  );
}
