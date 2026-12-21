import assert from "node:assert/strict";
export async function visitMarkets({ page, origin, view, check, s }) {
  const tid = (name) => page.getByTestId(name);
  const html = page.locator("html");
  const home = page.locator("#marketplace-home");
  const country = tid("shop-country"),
    language = tid("shop-language");
  const trigger = tid("shop-market");
  const expected = [
    ["NL", "nl", "Vergelijk vóór je kiest.", "Product zoeken", 1440],
    ["BE", "nl", "Vergelijk vóór je kiest.", "Product zoeken", 360],
    ["BE", "fr", "Comparez avant de choisir.", "Rechercher un article", 320],
    ["DE", "de", "Erst vergleichen, dann entscheiden.", "Produkt suchen", 390],
    ["FR", "fr", "Comparez avant de choisir.", "Rechercher un article", 1290],
    ["NL", "en", "Compare before you choose.", "Search for a product", 768],
    ["DE", "ar", "قارن قبل ما تختار.", "ابحث عن منتج", 320],
  ];
  for (const [region, lang, title, search, width] of expected) {
    await page.setViewportSize({ width, height: 920 });
    const url = new URL("/", origin);
    url.searchParams.set("country", region);
    if ((region === "BE" && lang === "fr") || lang === "en" || lang === "ar")
      url.searchParams.set("lang", lang);
    const res = await page.goto(url.href, { waitUntil: "domcontentloaded" });
    assert.equal(res.status(), 200);
    const body = await res.text();
    const start = body.match(/<html\b[^>]*>/i)?.[0] ?? "";
    assert.ok(start.includes('lang="' + lang + "-" + region + '"'), start);
    assert.ok(body.includes(title), title);
    assert.match(body, /<input[^>]*type="search"[^>]*disabled[^>]*>/);
    await page.locator("main article").nth(11).waitFor();
    assert.equal((await home.innerText()).replace(/\s+/g, " "), title);
    assert.equal(await html.getAttribute("lang"), lang + "-" + region);
    assert.equal(await html.getAttribute("dir"), lang === "ar" ? "rtl" : "ltr");
    await page.getByRole("searchbox", { name: search }).waitFor();
    assert.ok(await trigger.isVisible());
    await view("language-" + region + "-" + lang);
    const checks = await page.locator("header nav").evaluateAll((bars) =>
      bars.flatMap((b) => {
        const r = b.getBoundingClientRect();
        return [...b.querySelectorAll("a,button")].flatMap((a) => {
          const x = a.getBoundingClientRect();
          return x.width > 0 &&
            x.height > 0 &&
            (x.left < r.left - 0.5 ||
              x.right > r.right + 0.5 ||
              x.left < -0.5 ||
              x.right > innerWidth + 0.5)
            ? [a.textContent.trim()]
            : [];
        });
      }),
    );
    assert.deepEqual(
      checks,
      [],
      region + " " + lang + " has partially hidden navigation",
    );
    check(
      region +
        " " +
        lang +
        " starts in the server document, stays through hydration and names search",
    );
  }
  await trigger.press("Enter");
  await country.waitFor();
  await country.selectOption("FR");
  assert.equal(await language.inputValue(), "fr");
  await page.keyboard.press("Escape");
  assert.ok(await trigger.evaluate((el) => document.activeElement === el));
  assert.equal(await html.getAttribute("lang"), "ar-DE");
  await trigger.click();
  await country.selectOption("FR");
  await country.selectOption("BE");
  assert.equal(await language.inputValue(), "fr");
  await view("market-rtl");
  await tid("shop-apply").click();
  await page.locator('html[lang="fr-BE"]').waitFor();
  await page.locator("main article").nth(11).waitFor();
  assert.ok(await trigger.evaluate((el) => document.activeElement === el));
  check("market and language are separate, cancellable keyboard choices");
  await page.getByRole("searchbox", { name: expected[2][3] }).fill("100%_test");
  await page.getByRole("searchbox", { name: expected[2][3] }).press("Enter");
  await page.waitForURL((u) => u.pathname === "/search");
  const params = () => Object.fromEntries(new URL(page.url()).searchParams);
  assert.deepEqual(params(), { q: "100%_test", country: "BE", lang: "fr" });
  const link = page.locator("main article a").first();
  await page.locator("#browse-name").filter({ hasText: "100%_test" }).waitFor();
  await link.waitFor();
  assert.equal(await page.locator("main article").count(), 1);
  const result = new URL(await link.getAttribute("href"), origin);
  assert.equal(result.pathname, "/product/sample-52");
  assert.deepEqual(Object.fromEntries(result.searchParams), {
    country: "BE",
    lang: "fr",
  });
  await trigger.click();
  await country.selectOption("DE");
  assert.equal(await language.inputValue(), "de");
  await tid("shop-apply").click();
  await page.locator('html[lang="de-DE"]').waitFor();
  assert.deepEqual(params(), { q: "100%_test", country: "DE", lang: "de" });
  // The driver reload command can create a second history entry in
  // Firefox even on a static page. Require a real browser reload.
  const length = await page.evaluate(() => history.length);
  await Promise.all([
    page.waitForEvent("load"),
    page.evaluate(() => location.reload()),
  ]);
  assert.equal(await page.evaluate(() => history.length), length);
  await link.waitFor();
  assert.equal(await html.getAttribute("lang"), "de-DE");
  await page.goBack();
  await page.locator('html[lang="fr-BE"]').waitFor();
  assert.deepEqual(params(), { q: "100%_test", country: "BE", lang: "fr" });
  check(
    "a literal query survives a region change and browser history, while item links carry just the selected pair",
  );
  const directory = tid("category-directory");
  const filter = tid("find-category");
  const content = page.getByRole("dialog", { name: "Catégories", exact: true });
  s.tables.categories.push(
    ...Array.from({ length: 25 }, (_, i) => ({
      id: "category-j-" + i,
      slug: "jardin-" + i,
      name: "Jardinière " + (i + 1),
      sort_order: 10 + i,
    })),
  );
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto(origin + "/?country=BE&lang=fr", {
    waitUntil: "domcontentloaded",
  });
  await page.locator("main article").nth(11).waitFor();
  const all = page
    .locator("main")
    .getByRole("button", { name: "Toutes les catégories", exact: true });
  assert.equal(
    await all.count(),
    1,
    "the link above the scenes must open all categories in place",
  );
  await all.press("Enter");
  await content.waitFor();
  assert.equal(await content.locator("a[href*='/c/']").count(), 18);
  await page.keyboard.press("Escape");
  assert.ok(await all.evaluate((el) => document.activeElement === el));
  await directory.press("Enter");
  await filter.waitFor();
  assert.ok(await filter.evaluate((el) => document.activeElement === el));
  const links = content.locator("a[href*='/c/']");
  assert.equal(await links.count(), 18);
  await content.getByRole("button", { name: "Suivante", exact: true }).click();
  await content
    .getByRole("link", { name: "Jardinière 25", exact: true })
    .waitFor();
  assert.equal(await links.count(), 13);
  await view("directory-last");
  await filter.fill("JARDINIERE 25");
  await links.first().waitFor();
  assert.equal(await links.count(), 1);
  assert.equal(await links.first().innerText(), "Jardinière 25");
  await filter.fill("NooNée 314");
  await content.getByRole("button", { name: "Effacer", exact: true }).click();
  assert.ok(await filter.evaluate((el) => document.activeElement === el));
  assert.equal(await filter.inputValue(), "");
  await filter.fill("eclai");
  await view("directory-match");
  assert.equal(await links.count(), 1);
  assert.equal(await links.first().innerText(), "Éclairage");
  assert.doesNotMatch(page.url(), /JARDINI|314|eclai/);
  await filter.press("Escape");
  assert.ok(await directory.evaluate((el) => document.activeElement === el));
  await directory.click();
  await filter.waitFor();
  assert.equal(await filter.inputValue(), "");
  await content.getByRole("link", { name: "Maison", exact: true }).click();
  await page
    .locator("main")
    .getByRole("heading", { level: 1, name: "Maison", exact: true })
    .waitFor();
  assert.equal(new URL(page.url()).pathname, "/c/wonen");
  assert.deepEqual(params(), { country: "BE", lang: "fr" });
  assert.equal(await content.count(), 0);
  check(
    "the whole category list is reachable by keyboard, tolerates accents, resets on close and carries only validated storefront choices",
  );
}
