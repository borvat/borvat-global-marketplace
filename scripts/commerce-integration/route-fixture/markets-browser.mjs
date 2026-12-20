import assert from "node:assert/strict";
export async function visitMarkets({ page, origin, view, check }) {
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
}
