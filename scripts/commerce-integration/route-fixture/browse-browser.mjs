import assert from "node:assert/strict";

export async function catalogue(
  width,
  { begin, route, shot, btn, verify, change, wait, page },
) {
  await begin(width, false, true);
  const p = page(),
    main = p.locator("main");
  const links = main.locator('article a[href^="/product/"]');
  const shown = () =>
    links.evaluateAll((rows) => rows.map((r) => r.getAttribute("href")));
  const pick = (title) =>
    main.getByRole("checkbox", { name: "Vergelijk " + title, exact: true });
  const choose = async (title) => {
    const control = pick(title);
    await control.click();
    await control.and(main.locator("input:checked")).waitFor();
  };
  const choice = p.getByRole("region", {
    name: "Mijn vergelijking",
    exact: true,
  });
  const compare = btn("Vergelijk");
  const dialog = p.getByRole("dialog", { name: "Producten vergelijken" });
  const search = p.getByRole("searchbox", { name: "Product zoeken" });
  const submit = async (term) => {
    await search.fill(term);
    await search.press("Enter");
  };
  const combobox = (name) => main.getByRole("combobox", { name, exact: true });
  const check = (label) => verify(label + " at " + width);
  const top = () => change(() => window.scrollTo(0, 0));
  await wait(() => document.querySelectorAll("main article").length >= 12);
  await shot("catalogue-" + width);
  const ids = await shown();
  assert.equal(
    new Set(ids).size,
    ids.length,
    "no duplicated cards across homepage sections",
  );
  assert.equal(ids.length, 12);
  assert.doesNotMatch(
    await main.innerText(),
    /deals|aanbiedingen|Populaire categorieën/iu,
  );
  assert.equal(
    await change(
      () =>
        fixture.sample.log.filter(
          (e) => e.name === "products" && e.method === "read",
        ).length,
    ),
    1,
  );
  assert.equal(
    await change(
      () =>
        fixture.sample.log.filter(
          (e) => e.name === "categories" && e.method === "read",
        ).length,
    ),
    1,
  );
  assert.equal(
    new Set(
      await main
        .locator('a[href^="/c/"] img')
        .evaluateAll((images) =>
          images.filter((i) => i.complete && i.naturalWidth).map((i) => i.src),
        ),
    ).size,
    6,
  );
  assert.equal(
    await main
      .getByRole("link", { name: "Bekijk het assortiment" })
      .getAttribute("href"),
    "/search",
  );
  check(
    "homepage has six category scenes, one catalogue read and no duplicate or unsupported deal",
  );

  await choose("Eettafel van eikenhout");
  assert.equal(await compare.isDisabled(), true);
  await route("category", "wonen");
  await main.getByRole("heading", { level: 1, name: "Wonen" }).waitFor();
  await choose("Bank met chaise longue");
  assert.equal(await pick("Eettafel van eikenhout").isChecked(), true);
  await submit("");
  await main.getByText("1 – 24 van 57 artikelen", { exact: true }).waitFor();
  await choose("Tuinset met zes stoelen");
  assert.equal(await pick("Terracotta pot").isDisabled(), true);
  await choice.getByText("3 van 3").waitFor();
  await top();
  await shot("catalogue-selection-" + width);
  check(
    "retains two choices across category and search routes, can include sold-out items, fourth choice blocked",
  );

  await change(() => {
    const [a, b, c] = fixture.sample.tables.products;
    a.price_cents = 1455;
    b.stock = 0;
    c.seller_id = "new-account";
  });
  await compare.click();
  await dialog.locator("table").waitFor();
  const summary = await dialog.innerText();
  for (const slice of [
    "Bezorgkosten",
    "Bij selectie",
    "12,95",
    "14,55",
    "Gewijzigd",
    "Uitverkocht",
    "Niet meer beschikbaar",
    "Noord Test",
    "Linde Test",
    "Serie",
    "Thuis",
    "Materiaal",
    "Metaal",
    "Hout",
  ])
    assert.ok(summary.includes(slice), slice);
  assert.doesNotMatch(summary, /example.invalid|Contact|new-account|nested/);
  assert.equal(await dialog.locator("table a").count(), 2);
  await shot("catalogue-comparison-" + width);
  if (width < 640) {
    const positions = await dialog
      .getByRole("region", { name: "Vergelijkingstabel" })
      .evaluate(async (el) => {
        const left = () =>
          el.querySelector("tbody th").getBoundingClientRect().left;
        const x = left();
        el.scrollLeft = el.scrollWidth;
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const moved = el.scrollLeft;
        const delta = Math.abs(left() - x);
        el.scrollLeft = 0;
        return { moved, delta };
      });
    assert.ok(
      positions.moved > 0 && positions.delta < 2,
      JSON.stringify(positions),
    );
  }
  await dialog
    .getByRole("checkbox", { name: "Alleen afwijkende kenmerken" })
    .check();
  assert.doesNotMatch(await dialog.innerText(), /Serie|Thuis/);
  assert.match(await dialog.innerText(), /Materiaal/);
  await change(() => (fixture.sample.failReads = "products"));
  await btn("Gegevens vernieuwen").click();
  await dialog.getByRole("alert").waitFor();
  assert.equal(await dialog.locator("table").count(), 0);
  await change(() => (fixture.sample.failReads = ""));
  await btn("Gegevens vernieuwen").click();
  await dialog.locator("table").waitFor();
  await p.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  await wait(() => document.activeElement?.textContent.trim() === "Vergelijk");
  assert.match(await links.first().innerText(), /14,55/);
  check(
    "current price, stock and seller changes checked, private fields omitted, difference switch, failed refresh, focus return and refreshed cards",
  );

  await change(() => {
    fixture.sample.account("buyer-b");
  });
  await choice.waitFor({ state: "detached" });
  await wait(() =>
    document.querySelector("main label input[type=checkbox]:not(:disabled)"),
  );
  assert.equal(await pick("Bank met chaise longue").isChecked(), false);
  await change(() => {
    fixture.sample.account("buyer-a");
  });
  await wait(() =>
    document.querySelector("main label input[type=checkbox]:not(:disabled)"),
  );
  assert.equal(await pick("Eettafel van eikenhout").isChecked(), false);
  await change(() => {
    const [a, b, c] = fixture.sample.tables.products;
    a.price_cents = 1295;
    b.stock = 4;
    c.seller_id = "seller-b";
  });
  await choose("Terracotta pot");
  if (width < 1024) await choice.locator("summary").click();
  await btn("Verwijder Terracotta pot uit vergelijking").click();
  await choice.waitFor({ state: "detached" });
  check(
    "comparison resets for an account switch and individual choices can be removed",
  );

  const found = [...(await shown())];
  await btn("Volgende").click();
  await main.getByText("25 – 48 van 57 artikelen", { exact: true }).waitFor();
  found.push(...(await shown()));
  await btn("Volgende").click();
  await main.getByText("49 – 57 van 57 artikelen", { exact: true }).waitFor();
  found.push(...(await shown()));
  assert.equal(await btn("Volgende").isDisabled(), true);
  assert.equal(new Set(found).size, 57);
  assert.deepEqual(
    found,
    Array.from(
      { length: 57 },
      (_, i) => "/product/sample-" + String(i).padStart(2, "0"),
    ),
  );
  if (width < 640) {
    assert.equal(await combobox("Categorie").isVisible(), false);
    await btn("Filteren en sorteren").click();
  }
  await combobox("Categorie").selectOption("category-1");
  await main.getByText("1 – 10 van 10 artikelen", { exact: true }).waitFor();
  await combobox("Maximale artikelprijs").selectOption("25");
  await main.getByText("1 – 5 van 5 artikelen", { exact: true }).waitFor();
  await main.getByRole("checkbox", { name: "Alleen op voorraad" }).check();
  await main.getByText("1 – 4 van 4 artikelen", { exact: true }).waitFor();
  assert.deepEqual(
    await shown(),
    [14, 26, 38, 50].map((i) => "/product/sample-" + i),
  );
  await btn("Filters wissen").click();
  await main.getByText("1 – 24 van 57 artikelen", { exact: true }).waitFor();
  await combobox("Sorteren op").selectOption("high");
  await wait(
    () =>
      document.querySelector("main article a")?.getAttribute("href") ===
      "/product/sample-05",
  );
  await top();
  await shot("catalogue-sorted-" + width);
  await combobox("Sorteren op").selectOption("low");
  await wait(
    () =>
      document.querySelector("main article a")?.getAttribute("href") ===
      "/product/sample-00",
  );
  check(
    "all 57 active results paginated once, category and budget reset page, stock and both price orders applied",
  );

  await submit("100%_test");
  await main.getByText("1 – 1 van 1 artikel", { exact: true }).waitFor();
  assert.deepEqual(await shown(), ["/product/sample-52"]);
  await change(
    () =>
      (fixture.sample.hold = {
        name: "products",
        user: "buyer-a",
        fields: "id,title,price_cents",
      }),
  );
  await submit("Bank");
  await wait(() => !!fixture.sample.release);
  await submit("vloerlamp");
  await main
    .getByRole("heading", { name: "Vloerlamp in mat zwart", exact: true })
    .waitFor();
  await change(async () => {
    fixture.sample.release();
    await new Promise((r) =>
      requestAnimationFrame(() => requestAnimationFrame(r)),
    );
  });
  assert.doesNotMatch(await main.innerText(), /chaise longue/);
  await submit("zonder resultaat");
  await main.getByText("Geen artikelen gevonden.").waitFor();
  await route("category", "onbekend");
  await main.getByText("Deze categorie is niet beschikbaar.").waitFor();
  assert.equal(await links.count(), 0);
  await route("search", undefined, { order: "invalid" });
  await main.getByRole("alert").waitFor();
  assert.equal(await links.count(), 0);
  await change(() => (fixture.sample.failReads = "products"));
  await submit("kom");
  await main.getByText("Artikelen laden lukt nu niet.").waitFor();
  assert.equal(await links.count(), 0);
  await shot("catalogue-unavailable-" + width);
  await change(() => (fixture.sample.failReads = ""));
  await btn("Opnieuw proberen").click();
  await main.getByText("Geen artikelen gevonden.").waitFor();
  await route("search", undefined, { page: 13 });
  await btn("Naar de eerste pagina").click();
  await main.getByText("1 – 24 van 57 artikelen", { exact: true }).waitFor();
  assert.equal(
    await change(
      () => fixture.sample.log.filter((e) => e.method !== "read").length,
    ),
    0,
  );
  check(
    "literal search, latest query wins over late response, no stale result for invalid link or failed query, recoverable without writes",
  );
}
