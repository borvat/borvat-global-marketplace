import assert from "node:assert/strict";
export async function internationalProduct({ page, origin, view, check }) {
  const main = page.getByRole("main"),
    summary = page.getByTestId("listing-summary");
  const tid = (id) => page.getByTestId(id);
  const params = () => Object.fromEntries(new URL(page.url()).searchParams);
  const choose = async (c, l) => {
    await tid("shop-market").click();
    await tid("shop-country").selectOption(c);
    await tid("shop-language").selectOption(l);
    await tid("shop-apply").click();
    await page.locator('html[lang="' + l + "-" + c + '"]').waitFor();
  };
  const link = (name) => main.getByRole("link", { name, exact: true });
  const btn = (name) => main.getByRole("button", { name, exact: true });
  const verifyNotice = async (language, file) => {
    assert.equal(await tid("legal-guarantee").getAttribute("lang"), language);
    await tid("legal-guarantee-open").click();
    const picture = tid("legal-guarantee-image");
    await picture.waitFor();
    assert.ok(
      (await picture.getAttribute("src")).endsWith(
        "/guarantees/eu-" + file + ".png",
      ),
    );
    assert.ok(
      (await tid("legal-guarantee-europe").getAttribute("href")).endsWith(
        "index_" + file + ".htm",
      ),
    );
    await tid("legal-guarantee-close").click();
  };
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "share", {
      value: async (d) => {
        window.sharedProduct = d;
      },
    }),
  );
  const href = origin + "/product/sample-00";
  await page.setViewportSize({ width: 390, height: 900 });
  const initial = await page.goto(
    href + "?country=BE&lang=fr&src=private#extra",
  );
  await summary.waitFor();
  assert.equal(
    await summary.locator("h1").innerText(),
    "Eettafel van eikenhout",
  );
  assert.match(await initial.text(), /Article sur BORVAT/);
  assert.equal(await tid("legal-guarantee").getAttribute("lang"), "fr");
  await link("Vendu par Linde Test").waitFor();
  assert.match((await summary.innerText()).replace(/\s/g, " "), /12,95 €/);
  await btn("Partager").click();
  assert.deepEqual(await page.evaluate(() => window.sharedProduct), {
    title: "Eettafel van eikenhout",
    url: href + "?country=BE&lang=fr",
  });
  await verifyNotice("fr", "fr");
  await btn("Augmenter").click();
  await summary.getByText(/2 articles.*25,90/).waitFor();
  await view("product-fr-be");
  await choose("BE", "nl");
  await summary.getByText(/2 stuks.*25,90/).waitFor();
  await verifyNotice("nl", "nl");
  await choose("DE", "de");
  await summary.waitFor();
  await verifyNotice("de", "de");
  await summary.getByText(/4 verfügbar/).waitFor();
  assert.equal(await summary.getByText(/2 stuks|25,90/).count(), 0);
  await view("product-de");
  await btn("Andere Verkäufer").click();
  const list = main.getByRole("region", { name: "Weitere Artikel in Wohnen" });
  await list.getByText("Noord Test", { exact: true }).first().waitFor();
  assert.doesNotMatch(await list.innerText(), /Linde Test/);
  await view("product-other-shop-de");
  await choose("FR", "ar");
  await summary.waitFor();
  await verifyNotice("ar", "fr");
  await link("البائع Linde Test").waitFor();
  await view("product-ar-fr");
  check(
    "product links share only explicit marketplace choices, switch notice and currency, and reset quantities on cross-border changes",
  );
  await page.goto(href + "?country=FR&reel=missing");
  await tid("linked-product").getByRole("status").waitFor();
  assert.equal(await btn("Ajouter au panier").count(), 0);
  await choose("BE", "fr");
  await tid("linked-product").getByRole("status").waitFor();
  assert.equal(await btn("Ajouter au panier").count(), 0);
  await link("Voir l’article sans la sélection vidéo").click();
  await btn("Ajouter au panier").waitFor();
  assert.deepEqual(params(), { country: "BE", lang: "fr" });
  await view("product-selection-fr");
  check(
    "a malformed video link cannot become a basket choice through a locale edit. Explicit exit returns to the base listing",
  );
  await link("Vendu par Linde Test").click();
  await main
    .getByRole("heading", { level: 1, name: "Linde Test", exact: true })
    .waitFor();
  assert.deepEqual(params(), { country: "BE", lang: "fr" });
  await main.getByText("Vendeur sur BORVAT", { exact: true }).waitFor();
  await main
    .getByRole("heading", { name: "Informations sur le vendeur" })
    .waitFor();
  await main.getByText("Eettafel van eikenhout", { exact: true }).waitFor();
  assert.doesNotMatch(
    await main.innerText(),
    /Bank met chaise longue|example\.invalid|Verkoper op BORVAT/,
  );
  await view("seller-fr");
  await choose("DE", "de");
  await main.getByRole("heading", { name: "Verkäuferinformationen" }).waitFor();
  await main.getByRole("heading", { name: "Artikel", exact: true }).waitFor();
  await main.getByRole("button", { name: "Weiter" }).click();
  await main.getByText("Seite 2").waitFor();
  await view("seller-de");
  await page.goto(origin + "/reels?country=FR");
  await main
    .getByText("Aucune vidéo avec une offre confirmée pour le moment.")
    .waitFor();
  await view("reels-fr");
  check(
    "translated public seller pages keep the published name, seller scope and pagination. No unconfirmed video becomes an offer",
  );
}
