// Public route through the actual SSR server, router and browser SDK. All
// requests for the .invalid catalogue are intercepted before any network hop.
import assert from "node:assert/strict";
export async function productPage({ page, s, origin, view, check }) {
  const main = page.locator("main");
  const role = (role, name) => main.getByRole(role, { name, exact: true });
  const btn = (name) => role("button", name);
  const list = () => role("region", "Andere keuzes in Wonen");
  const rows = () =>
    list()
      .locator("article a")
      .evaluateAll((links) =>
        links.map((a) => a.getAttribute("href").slice(-2)),
      );
  const title = "Eettafel van eikenhout";
  const items = s.tables.products;
  const original = structuredClone(items);
  try {
    Object.assign(items[0], {
      description: "Massief eiken.\nOnbehandeld blad.",
      highlights: ["Eenvoudig te monteren", "owner@example.invalid"],
      specs: {
        ...items[0].specs,
        Afmetingen: "180 × 90 cm",
        Rekening: "private",
        Kleur: "Naturel",
      },
    });
    items[12].stock = 0;
    [13, 24, 25, 36, 37, 48, 49].forEach((i, j) => {
      items[i].price_cents = [1296, 1245, 1294, 1300, 1244, 1200, 1680][j];
    });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "share", {
        value: async (d) => {
          window.sharedProduct = d;
        },
      });
    });
    const href = origin + "/product/sample-00";
    await page.goto(href + "?src=internal#private", {
      waitUntil: "domcontentloaded",
    });
    await role("heading", title).waitFor();
    await main.getByText("180 × 90 cm", { exact: true }).waitFor();
    assert.doesNotMatch(
      await main.innerText(),
      /private|invalid|Rekening|Contact|object Object/,
    );
    await main
      .getByTestId("listing-summary")
      .getByText("Verkocht door Linde Test", { exact: true })
      .waitFor();
    await btn("Delen").click();
    assert.deepEqual(await page.evaluate(() => window.sharedProduct), {
      title,
      url: href,
    });
    await view("product-overview");
    check(
      "actual product shows only approved feature fields, shares a clean address and binds the public seller",
    );
    const ready = async (ids) => {
      if (ids.length)
        await list()
          .locator("article")
          .nth(ids.length - 1)
          .waitFor();
      assert.deepEqual(await rows(), ids);
    };
    await ready(["25", "13", "36", "24", "37", "48"]);
    await btn("Tot deze prijs").click();
    await ready(["25", "24", "37", "48"]);
    await list().scrollIntoViewIfNeeded();
    await view("product-price-limit");
    await btn("Andere verkopers").click();
    await ready(["25", "13", "37", "49", "01"]);
    assert.doesNotMatch(await list().innerText(), /Linde Test/);
    await btn("Dicht bij deze prijs").click();
    await ready(["25", "13", "36", "24", "37", "48"]);
    check(
      "similar price, up to the displayed price and another seller use live in-stock matches in the chosen department",
    );
    const words = role("combobox", "Woord uit de titel");
    await words.selectOption("Eettafel");
    await ready(["36", "24", "48"]);
    await btn("Tot deze prijs").click();
    await ready(["24", "48"]);
    await view("product-filtered");
    await btn("Andere verkopers").click();
    await list()
      .getByText("Er zijn nu geen andere artikelen voor deze keuze.")
      .waitFor();
    assert.deepEqual(await rows(), []);
    await words.selectOption("");
    await ready(["25", "13", "37", "49", "01"]);
    await btn("Dicht bij deze prijs").click();
    await ready(["25", "13", "36", "24", "37", "48"]);
    check(
      "buyer-selected title words combine with price and seller filters without silently broadening an empty selection",
    );
    const choose = async (label, position) => {
      const field = role("checkbox", "Vergelijk " + label);
      await field.click();
      await main.getByText(position + " van 3").waitFor();
      assert.equal(await field.isChecked(), true);
    };
    await choose(title, 1);
    await choose(items[25].title, 2);
    await btn("Vergelijk").click();
    const dialog = page.getByRole("dialog");
    await dialog.locator("table").waitFor();
    await dialog.getByText("180 × 90 cm").waitFor();
    assert.doesNotMatch(await dialog.innerText(), /private|@|Rekening/);
    await view("product-compare");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    await page.setViewportSize({ width: 320, height: 900 });
    await list().scrollIntoViewIfNeeded();
    await view("product-related-mobile");
    // Only the comparison follows the user on narrow product pages. A second
    // fixed bar used to cover the title filter after returning from the dialog.
    await words.evaluate((field) => {
      window.scrollBy(0, Math.round(field.getBoundingClientRect().top) - 12);
      field.focus({ preventScroll: true });
    });
    assert.equal(
      await words.evaluate((field) => {
        const { x, y, width, height } = field.getBoundingClientRect();
        return (
          document.activeElement === field &&
          document.elementFromPoint(x + width / 2, y + height / 2) === field
        );
      }),
      true,
      "the focused title filter is usable at the top of a narrow screen",
    );
    await view("product-options-mobile");
    await btn("Vergelijking wissen").click();
    check(
      "the original product and an alternative can be compared together without a stored preference",
    );
    s.noAlternatives = true;
    await btn("Andere verkopers").click();
    await list().getByRole("alert").waitFor();
    assert.equal(await list().locator("article").count(), 0);
    assert.equal(await btn("In winkelwagen").isEnabled(), true);
    delete s.noAlternatives;
    await list().getByRole("button", { name: "Opnieuw proberen" }).click();
    await ready(["25", "13", "37", "49", "01"]);
    check(
      "a partial recommendation failure never blocks the product, and can be retried",
    );
    items[0].stock = 0;
    await page.reload({ waitUntil: "domcontentloaded" });
    await btn("Uitverkocht").waitFor();
    assert.equal(await btn("Uitverkocht").isDisabled(), true);
    const jump = role("link", "Bekijk alternatieven");
    assert.ok(
      await jump.evaluate(
        (el) => el.getBoundingClientRect().bottom <= innerHeight,
      ),
      "the sold-out jump fits on 320px mobile before scroll",
    );
    assert.equal(await btn("Vermeerder").count(), 0);
    await view("product-empty-stock");
    await role("link", "Bekijk alternatieven").click();
    await ready(["25", "13", "36", "24", "37", "48"]);
    assert.ok(
      await list().evaluate(
        (el) =>
          el.getBoundingClientRect().top >= 0 &&
          el.getBoundingClientRect().top < innerHeight,
      ),
    );
    await page.goto(href + "?offer=missing&reel=missing");
    await main.getByTestId("linked-product").waitFor();
    assert.equal(await list().count(), 0);
    assert.equal(await btn("In winkelwagen").count(), 0);
    assert.equal(await btn("Delen").count(), 0);
    check(
      "sold-out buyers can reach alternatives and a video-specific selection is never silently replaced",
    );
    await page.goto(origin + "/product/sample-57");
    await main.getByText("Product niet gevonden.", { exact: true }).waitFor();
    assert.equal(await main.getByRole("checkbox").count(), 0);
    assert.equal(await btn("In winkelwagen").count(), 0);
    check(
      "an inactive direct link cannot open a comparison or add to the basket",
    );
  } finally {
    delete s.noAlternatives;
    s.tables.products = original;
    await page.setViewportSize({ width: 1290, height: 940 });
  }
}
