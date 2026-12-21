// Real browser client against artificial, buyer-only replies. No real login,
// order, payment, profile, upload or email can be requested by this fixture.
import assert from "node:assert/strict";
const person = "a1419184-080d-49a5-9d42-b248fdfa57b0";
const other = "e1419184-080d-49a5-9d42-b248fdfa57b0";
const order = "b1111111-3124-475a-b89e-12c31222eebd";
const line = "f1111111-4222-45ec-b89e-12c31222eebd";
const identity = {
  id: person,
  email: "lina@example.invalid",
  role: "authenticated",
  aud: "authenticated",
  created_at: "2026-03-16T13:00:00Z",
  app_metadata: {},
  user_metadata: {},
};
const session = {
  access_token: "local-buyer-simulation",
  refresh_token: "temporary-buyer-simulation",
  token_type: "bearer",
  expires_in: 3600,
  user: identity,
};
const stamp = "2026-12-06T23:30:00Z";
const bought = {
  id: order,
  user_id: person,
  status: "delivered",
  created_at: stamp,
  total_cents: 1295,
  order_items: [
    {
      id: line,
      order_id: order,
      title: "Eettafel van eikenhout",
      quantity: 1,
      price_cents: 1295,
      status: "delivered",
      tracking_carrier: "PostNL",
      tracking_code: "3STEST0412123",
      processing_at: "2026-12-07T08:30:00Z",
      shipped_at: "2026-12-07T14:00:00Z",
      delivered_at: "2026-12-08T08:30:00Z",
      cancelled_at: null,
    },
  ],
};
export function buyerFixture(catalogue) {
  const state = {
    active: false,
    partial: false,
    badOwner: false,
    wrongSet: false,
    logins: 0,
    logouts: 0,
    cartReads: 0,
  };
  const copy = (i) => {
    const {
      id,
      title,
      price_cents,
      seller_id,
      stock,
      is_active,
      is_draft,
      image_url,
    } = catalogue.tables.products[i];
    return {
      id,
      title,
      price_cents,
      seller_id,
      stock,
      is_active,
      is_draft,
      image_url,
    };
  };
  const intercept = (req, url, route, headers, report) => {
    const key = url.pathname.split("/").pop();
    const params = url.searchParams;
    function reply(json, count, start = 0) {
      const range =
        count === undefined
          ? {}
          : {
              "content-range":
                (json.length ? start + "-" + (start + json.length - 1) : "*") +
                "/" +
                count,
            };
      return route.fulfill({ headers: { ...headers, ...range }, json });
    }
    if (url.pathname === "/auth/v1/token") {
      assert.equal(params.get("grant_type"), "password");
      assert.equal(req.method(), "POST");
      assert.equal(req.postDataJSON().email, identity.email);
      state.active = true;
      state.logins++;
      return reply(session);
    }
    if (!state.active) return null;
    if (
      [
        "products",
        "categories",
        "public_seller_names_v1",
        "product_reels",
        "seller_trust_badge_public",
      ].includes(key) &&
      req.method() === "GET"
    )
      return null;
    assert.equal(req.headers().authorization, "Bearer " + session.access_token);
    if (url.pathname === "/auth/v1/user" && req.method() === "GET")
      return reply(identity);
    if (url.pathname === "/auth/v1/logout" && req.method() === "POST") {
      state.active = false;
      state.logouts++;
      return route.fulfill({ headers, status: 204 });
    }
    assert.equal(url.pathname, "/rest/v1/" + key);
    assert.ok(["GET", "HEAD"].includes(req.method()));
    const fields = params.get("select") ?? "";
    assert.doesNotMatch(fields, /\*|shipping_address|email|tracking_url/);
    report.reads[key] = (report.reads[key] ?? 0) + 1;
    if (key === "profiles") {
      assert.equal(params.get("id"), "eq." + person);
      assert.equal(fields, "full_name,id");
      return reply([
        {
          id: state.badOwner ? other : person,
          full_name: state.badOwner ? "Other account" : "Lina",
        },
      ]);
    }
    assert.equal(params.get("user_id"), "eq." + person);
    if (key === "orders") {
      if (params.has("id")) assert.equal(params.get("id"), "eq." + order);
      const history = fields.includes("order_items(");
      if (!history) assert.equal(params.get("limit"), "3");
      const result = { ...bought };
      if (!history) delete result.order_items;
      if (state.badOwner) {
        result.user_id = other;
        result.total_cents = 998877;
      }
      return reply([result], 1);
    }
    if (key === "cart_items") {
      state.cartReads++;
      assert.notEqual(
        new URL(req.frame().url()).pathname,
        "/auth",
        "no shopping reads from a login page",
      );
      const offset = Number(params.get("offset") ?? 0);
      assert.equal(params.get("order"), "created_at.asc,id.asc");
      if (state.large) {
        assert.ok([0, 9, 18].includes(offset));
        const page = Array.from({ length: 9 }, (_, i) => {
          const n = i + offset,
            product = copy(n);
          const row = {
            id: "line-" + n,
            product_id: product.id,
            user_id: person,
            quantity: n === 0 ? 2 : 1,
          };
          if (fields.includes("products(")) row.products = product;
          return row;
        });
        return reply(page, 27, offset);
      }
      assert.ok([0, 1, 2].includes(offset));
      const first = [0, 1, 57][offset];
      const row = {
        id: "line-" + first,
        quantity: offset === 0 ? 2 : 1,
        product_id: copy(first).id,
        user_id: person,
      };
      if (fields.includes("products("))
        row.products = first === 57 ? null : copy(first);
      if (state.badOwner) row.user_id = other;
      return reply(state.partial && offset === 1 ? [] : [row], 3, offset);
    }
    assert.equal(key, "wishlist_items");
    if (req.method() === "HEAD")
      return route.fulfill({
        headers: { ...headers, "content-range": "*/2" },
        status: 200,
      });
    if (params.has("product_id")) {
      assert.equal(params.get("product_id"), "in.(sample-01)");
      return reply([{ product_id: "sample-01", user_id: person }], 1);
    }
    return reply(
      [1, 57].map((i) => ({
        product_id: copy(i).id,
        products: i === 57 ? null : copy(i),
        user_id: state.badOwner ? other : person,
      })),
      2,
    );
  };
  return { state, intercept };
}
export async function internationalAccount({ page, api, origin, view, check }) {
  const main = page.getByRole("main"),
    tid = (id) => page.getByTestId(id),
    heading = (name) =>
      main.getByRole("heading", { name, level: 1, exact: true }),
    route = (path) =>
      page.goto(origin + path, { waitUntil: "domcontentloaded" }),
    link = (name) => main.getByRole("link", { name, exact: true }),
    params = () => Object.fromEntries(new URL(page.url()).searchParams);
  const credentials = main
    .locator("form")
    .filter({ has: page.locator('input[type="email"]') });
  const choose = async (c, l) => {
    await tid("shop-market").click();
    await tid("shop-country").selectOption(c);
    await tid("shop-language").selectOption(l);
    await tid("shop-apply").click();
    await page.locator('html[lang="' + l + "-" + c + '"]').waitFor();
  };
  const signIn = async () => {
    await credentials.locator('input[type="email"]').fill(identity.email);
    await credentials
      .locator('input[type="password"]')
      .fill("synthetic-login-example");
    await credentials
      .getByRole("button", {
        name: translated ? "Anmelden" : "Inloggen",
        exact: true,
      })
      .click();
  };
  const translated = process.argv.includes("--account-language");
  await page.setViewportSize({ width: 320, height: 900 });
  if (translated) {
    await route("/cart?country=BE&lang=fr");
    await heading("Panier").waitFor();
    await link("Se connecter").click();
    await heading("Se connecter").waitFor();
    assert.equal(params().next, "/cart");
    await credentials.locator('input[type="email"]').fill(identity.email);
    await choose("DE", "de");
    await heading("Anmelden").waitFor();
    assert.equal(
      await credentials.locator('input[type="email"]').inputValue(),
      identity.email,
    );
    assert.doesNotMatch(page.url(), /example|lina|synthetic/);
    await view("account-login-de");
  } else await route("/auth?next=%2Fcart");
  await signIn();
  await tid("cart-subtotal").waitFor();
  assert.equal(api.state.logins, 1);
  assert.equal(new URL(page.url()).pathname, "/cart");
  assert.deepEqual(params(), translated ? { country: "DE", lang: "de" } : {});
  const basketName = translated ? "Warenkorb" : "Winkelmandje";
  await heading(basketName).waitFor();
  const count = page
    .locator("header")
    .getByRole("link", { name: basketName + " (4)", exact: true });
  await count.waitFor();
  assert.match(await tid("cart-subtotal").innerText(), /43,10/);
  await link("Eettafel van eikenhout").waitFor();
  await link("Bank met chaise longue").waitFor();
  assert.doesNotMatch(await main.innerText(), /sample-57|example\.invalid/);
  await view("account-cart");
  assert.equal(api.state.cartReads, 3, "the icon uses the same cart read");
  api.state.partial = true;
  await page.reload();
  await main.getByRole("alert").waitFor();
  assert.equal(await tid("cart-subtotal").count(), 0);
  assert.equal(await count.count(), 0);
  api.state.partial = false;
  await main
    .getByRole("button", {
      name: translated ? "Erneut versuchen" : "Opnieuw proberen",
    })
    .click();
  await tid("cart-subtotal").waitFor();
  await count.waitFor();
  check(
    "the real SDK and cart indicator follow one-row server pages, exclude unavailable lines, and never present a partial total",
  );
  await route("/wishlist" + (translated ? "?country=BE&lang=fr" : ""));
  await heading(translated ? "Mes favoris" : "Mijn verlanglijstje").waitFor();
  await main
    .getByRole("button", {
      name:
        (translated
          ? "Retirer de mes favoris"
          : "Verwijder uit verlanglijstje") + " · Bank met chaise longue",
      exact: true,
      pressed: true,
    })
    .waitFor();
  await main
    .getByText(
      translated
        ? "Article indisponible · 1"
        : "Artikel niet meer beschikbaar · 1",
      { exact: true },
    )
    .waitFor();
  await view("account-wishlist");
  check(
    "wishlist distinguishes one confirmed item and one unavailable item without presenting the hidden title",
  );
  await route("/account" + (translated ? "?country=BE&lang=fr" : ""));
  await heading(translated ? "Bonjour, Lina" : "Hallo, Lina").waitFor();
  const direct = link(
    (translated ? "Voir la commande " : "Bekijk bestelling ") + order,
  );
  await direct.waitFor();
  await view("account-summary");
  if (translated) {
    const shortcuts = main.locator('[aria-labelledby="account-greeting"]');
    const measure = async (label) =>
      shortcuts.getByText(label, { exact: true }).evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        return new Set(
          [...r.getClientRects()].filter((x) => x.width > 0).map((x) => x.top),
        ).size;
      });
    for (const label of ["Commandes", "Factures", "Retours"])
      assert.equal(
        await measure(label),
        1,
        label + " should fit on a single line at 320px",
      );
  }
  await direct.click();
  await main.getByText("Eettafel van eikenhout", { exact: true }).waitFor();
  assert.deepEqual(params(), {
    order,
    ...(translated ? { country: "BE", lang: "fr" } : {}),
  });
  await main
    .getByText(translated ? /7 déc\.? 2026/ : /7 dec\.? 2026/)
    .first()
    .waitFor();
  await main
    .getByText(translated ? /réception en personne/ : /zelf hebt ontvangen/)
    .waitFor();
  await view("account-order");
  if (translated) {
    await choose("FR", "ar");
    await heading("طلباتي").waitFor();
    assert.deepEqual(params(), { order, country: "FR", lang: "ar" });
    await view("account-order-ar");
  }
  check(
    "order links stay scoped, show Amsterdam time at the day boundary and separate delivery status from personal receipt",
  );
  if (translated) {
    api.state.large = true;
    await route("/cart?country=BE&lang=fr");
    await tid("cart-subtotal").waitFor();
    assert.match(await tid("cart-subtotal").innerText(), /608,90/);
    const cards = main.getByRole("listitem");
    assert.equal(
      await cards.count(),
      24,
      "a large cart only renders the current portion",
    );
    const first = cards.first();
    await first.getByText("Vendu par Linde Test", { exact: true }).waitFor();
    await first.getByText(/25,90/).waitFor();
    await cards
      .nth(1)
      .getByText("Vendu par Noord Test", { exact: true })
      .waitFor();
    const click = (name) =>
      main.getByRole("button", { name, exact: true }).click();
    await view("cart-large-first");
    await main.getByText("28 unités · 27 articles", { exact: true }).waitFor();
    const goSummary = main.getByRole("button", {
      name: "Voir le récapitulatif",
    });
    assert.ok(
      await goSummary.evaluate(
        (el) => el.getBoundingClientRect().bottom <= innerHeight,
      ),
    );
    await goSummary.press("Enter");
    const inSummary = main.locator("aside h2:focus");
    await inSummary.waitFor();
    assert.ok(
      await inSummary.evaluate(
        (el) =>
          el.getBoundingClientRect().top >= 0 &&
          el.getBoundingClientRect().bottom <= innerHeight,
      ),
    );
    await click("Revenir aux articles");
    await main.locator("h2:focus").waitFor();
    assert.equal(await inSummary.count(), 0);
    await click("Suivante");
    await link("Eettafel van eikenhout 25").waitFor();
    assert.equal(await cards.count(), 3);
    assert.equal(await link("Eettafel van eikenhout").count(), 0);
    assert.match(await tid("cart-subtotal").innerText(), /608,90/);
    assert.equal(await main.locator("h2:focus").count(), 1);
    await view("cart-large-last");
    await click("À vérifier (1)");
    assert.equal(await cards.count(), 1);
    assert.equal(await cards.getByRole("link").count(), 1);
    assert.equal(
      await main
        .getByRole("button", { name: "À vérifier (1)", pressed: true })
        .count(),
      1,
    );
    assert.match(await tid("cart-subtotal").innerText(), /608,90/);
    await view("cart-review");
    await click("Tous (27)");
    assert.equal(await cards.count(), 24);
    assert.equal(
      await first
        .getByRole("link", { name: "Eettafel van eikenhout", exact: true })
        .count(),
      1,
    );
    api.state.large = false;
    check(
      "the basket shows 27 lines across two views, checks seller names per view, preserves the €608.90 total and isolates the sold-out item",
    );
  }
  api.state.badOwner = true;
  await page.reload();
  await main.getByRole("alert").waitFor();
  assert.doesNotMatch(await main.innerText(), /Eettafel|998|Other account/);
  await route("/account");
  await main.getByText("Naam kon niet worden geladen").waitFor();
  await main.getByText("Je bestellingen konden niet worden geladen").waitFor();
  assert.doesNotMatch(await main.innerText(), /Other account|998|Eettafel/);
  await view("account-owner-mismatch");
  await route("/wishlist");
  await main.getByText("Je verlanglijstje kon niet worden geladen.").waitFor();
  assert.doesNotMatch(await main.innerText(), /Bank met chaise longue/);
  await route("/cart");
  await main.getByRole("alert").waitFor();
  assert.equal(await tid("cart-subtotal").count(), 0);
  check(
    "foreign profile, order, wishlist and basket replies expose no other buyer",
  );
}
