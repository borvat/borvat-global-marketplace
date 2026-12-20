// Real route pages and SDK. Test accounts, role claims and transport are
// synthetic, with every support action executed by the disposable SQL service.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { support, U, C } from "../support-lab/fixture.mjs";
const identifier = Object.fromEntries(
  Object.entries(U).map(([name, id]) => [id, name]),
);
const mail = (id) => identifier[id] + "@example.invalid";
function auth(id) {
  const user = {
    id,
    email: mail(id),
    role: "authenticated",
    aud: "authenticated",
    created_at: "2026-01-01T10:00:00Z",
    app_metadata: {},
    user_metadata: {},
  };
  return {
    user,
    access_token: "test-session-" + identifier[id],
    refresh_token: "test-refresh-" + identifier[id],
    expires_in: 3600,
    token_type: "bearer",
  };
}
export async function bridge(off = false) {
  const db = off ? null : await support();
  const s = { off, db, current: null, log: [], fault: null };
  const fail = (e) => {
    s.error = e.name || "invalid";
  };
  const route = (req, url, reply, report) => {
    if (url.pathname === "/auth/v1/token") {
      assert.equal(req.method(), "POST");
      const actor = Object.values(U).find(
        (id) => mail(id) === req.postDataJSON().email,
      );
      assert.ok(actor);
      s.current = actor;
      return reply(auth(actor));
    }
    if (!s.current || url.pathname === "/rest/v1/categories") return null;
    const actor = s.current;
    assert.equal(
      req.headers().authorization,
      "Bearer " + auth(actor).access_token,
    );
    if (url.pathname === "/auth/v1/user" && req.method() === "GET") {
      return reply(auth(s.swap ?? actor).user);
    }
    if (
      ["/rest/v1/cart_items", "/rest/v1/wishlist_items"].includes(url.pathname)
    ) {
      assert.ok(["GET", "HEAD"].includes(req.method()));
      assert.equal(url.searchParams.get("user_id"), "eq." + actor);
      return reply([], "*/0");
    }
    if (url.pathname === "/rest/v1/rpc/support_service_v1") {
      assert.ok(db);
      assert.equal(req.method(), "POST");
      const { p_request: input, p_actor: claimed } = req.postDataJSON();
      assert.equal(actor, claimed);
      assert.equal(url.search, "");
      report.reads.support_service_v1 =
        (report.reads.support_service_v1 ?? 0) + 1;
      return db
        .call(actor, input, claimed)
        .then((result) => {
          const raw = JSON.stringify(result);
          assert.doesNotMatch(
            raw,
            /client@|@|postcode|shipping_address|0600000001|1000AA|support_email|actor_id|bearer/i,
          );
          s.log.push({ actor, input, result });
          if (input.op === "send" && s.fault === "ack") {
            s.fault = null;
            return reply({});
          }
          if (input.op === "thread" && s.fault === "mix") {
            s.fault = null;
            return reply({
              ...result,
              data: { ...result.data, extra: "unexpected" },
            });
          }
          return reply(result);
        })
        .catch((e) => {
          fail(e);
          return reply({ status: "unavailable" });
        });
    }
    if (url.pathname === "/rest/v1/orders" && req.method() === "GET") {
      assert.ok(db);
      assert.equal(url.searchParams.get("user_id"), "eq." + actor);
      assert.doesNotMatch(
        url.searchParams.get("select") ?? "",
        /address|profile|mail|phone|seller|\*/,
      );
      return db
        .as(actor, async (conn) => {
          const { rows } = await conn.query(
            "select id,user_id,created_at,status,total_cents from public.orders where user_id=$1 order by created_at desc,id",
            [actor],
          );
          for (const order of rows) {
            const lines = await conn.query(
              "select id,order_id,title,quantity,price_cents,status from public.order_items where order_id=$1 order by id",
              [order.id],
            );
            order.order_items = lines.rows.map((row) => ({
              ...row,
              processing_at: null,
              shipped_at: null,
              delivered_at: null,
              cancelled_at: null,
              tracking_code: null,
              tracking_carrier: null,
            }));
          }
          return rows;
        })
        .then((rows) =>
          reply(
            rows,
            rows.length ? "0-" + (rows.length - 1) + "/" + rows.length : "*/0",
          ),
        )
        .catch((e) => {
          fail(e);
          return reply([]);
        });
    }
    if (
      url.pathname === "/rest/v1/products" &&
      req.method() === "GET" &&
      url.searchParams.get("id") === "eq." + C.article
    ) {
      assert.ok(db);
      return db
        .as(
          actor,
          async (c) =>
            (
              await c.query(
                "select id,title,seller_id,stock,price_cents,image_url,is_draft,is_active,category_id,description from public.products where id=$1",
                [C.article],
              )
            ).rows,
        )
        .then((rows) => reply(rows, "0-0/1"))
        .catch((e) => {
          fail(e);
          return reply([]);
        });
    }
    if (
      url.pathname === "/rest/v1/rpc/public_seller_names_v1" &&
      req.method() === "GET"
    )
      return reply([]);
    return null;
  };
  return { ...s, state: s, route, close: async () => db?.close() };
}

export async function helpJourney({ page, api, origin, view, check }) {
  const s = api.state;
  const main = page.locator("main");
  const tid = (id) => main.getByTestId("help-" + id);
  const btn = (name) => main.getByRole("button", { name, exact: true });
  const login = async (actor, path) => {
    await page.evaluate(() => {
      window.localStorage.clear();
      window.sessionStorage.clear();
    });
    s.current = null;
    await page.goto(origin + "/auth?next=" + encodeURIComponent(path), {
      waitUntil: "domcontentloaded",
    });
    const form = page
      .locator("form")
      .filter({ has: page.locator('input[type="email"]') });
    await form.locator('input[type="email"]').fill(mail(actor));
    await form
      .locator('input[type="password"]')
      .fill("synthetic-login-example");
    await form.getByRole("button", { name: "Inloggen", exact: true }).click();
    await page.waitForURL((u) => u.pathname === path);
  };
  const goto = async (path) =>
    page.goto(origin + path, { waitUntil: "domcontentloaded" });
  const size = (width) => page.setViewportSize({ width, height: 920 });
  const saved = async () => {
    await tid("saved").waitFor();
    await tid("history").waitFor();
  };
  const history = () => tid("history").innerText();
  const received = (as) => s.log.filter((e) => e.input.as === as);
  const writes = () => s.log.filter((e) => e.input.op === "send");
  const noDraft = async (secret) => {
    assert.ok(!page.url().includes(encodeURIComponent(secret)));
    assert.ok(
      !(await page.evaluate(
        (text) => JSON.stringify([localStorage, sessionStorage]).includes(text),
        secret,
      )),
    );
  };
  await size(390);
  if (s.off) {
    await login(U.buyer, "/account/support");
    await tid("information").waitFor();
    assert.equal(await main.locator("textarea").count(), 0);
    assert.doesNotMatch(
      await main.innerText(),
      /case_1001|klantvragen\s+[1-9]/i,
    );
    await view("help-off");
    for (const path of [
      "/seller/questions",
      "/seller/messages",
      "/support/queue",
      "/account/support/not-a-conversation",
    ]) {
      await goto(path);
      await tid("information").waitFor();
      assert.equal(await main.locator("textarea").count(), 0);
    }
    assert.deepEqual(s.log, []);
    check(
      "ordinary build has useful help, no sample inbox, no send field or support RPC",
    );
    return;
  }
  await login(U.buyer, "/orders");
  await main.getByText("Eiken eettafel", { exact: true }).first().waitFor();
  const link = main.locator('a[href*="item=' + C.line + '"]');
  assert.equal(
    await link.count(),
    1,
    "a purchased article must link to the correct support reference",
  );
  await goto("/orders?country=BE&lang=fr");
  await link.waitFor();
  await link.click();
  await tid("source").waitFor();
  assert.equal(await tid("language").inputValue(), "fr");
  assert.match(await tid("source").innerText(), /Eiken eettafel/);
  const target = () => Object.fromEntries(new URL(page.url()).searchParams);
  assert.deepEqual(target(), { item: C.line, country: "BE", lang: "fr" });
  const note = "Le pied de la table est abîmé.";
  await tid("message").fill(note);
  await page.getByTestId("shop-market").click();
  await page.getByTestId("shop-country").selectOption("DE");
  await page.getByTestId("shop-language").selectOption("de");
  await page.getByTestId("shop-apply").click();
  await page.locator("html[lang=de-DE]").waitFor();
  assert.equal(await tid("language").inputValue(), "de");
  assert.equal(await tid("message").inputValue(), note);
  assert.deepEqual(target(), { item: C.line, country: "DE", lang: "de" });
  await tid("language").selectOption("fr");
  await page.locator("html[lang=fr-DE]").waitFor();
  assert.deepEqual(target(), { item: C.line, country: "DE", lang: "fr" });
  assert.equal(await tid("message").inputValue(), note);
  await view("help-language-item");
  assert.equal(writes().length, 0);
  await goto(
    "/account/support?item=" + C.line + "&country=DE&lang=fr&seller=" + C.shop,
  );
  await main.getByRole("alert").waitFor();
  assert.equal(await tid("message").count(), 0);
  assert.equal(await tid("source").count(), 0);
  assert.equal(writes().length, 0);
  check(
    "a language change keeps the selected order line and the unsent draft, and an extra seller parameter still blocks composition",
  );
  await goto("/orders");
  await link.waitFor();
  await link.click();
  await tid("source").waitFor();
  assert.match(await tid("source").innerText(), /Eiken eettafel/);
  await view("help-start");

  const bSecret = "Een poot van mijn tafel heeft een barst bij de hoek.";
  const sSecret = "De poten horen bij een afzonderlijk montagepakket.";
  const aSecret = "We kunnen de beschadigde poot afzonderlijk laten nakijken.";
  const openFirst = async () => {
    await tid("items").getByRole("button").first().click();
    await tid("history").waitFor();
  };
  const draft = async (choice, text) => {
    await tid("do-" + choice).click();
    if (text) await tid("message").fill(text);
    await tid("review").click();
  };
  const send = async () => {
    const n = writes().length;
    await tid("preview").waitFor();
    await tid("confirm").click();
    await tid("preview").waitFor({ state: "hidden" });
    await saved();
    assert.equal(writes().length, n + 1);
    assert.equal(writes().at(-1).result.status, "ok");
    return writes().at(-1);
  };
  const chooseShop = async (id) => {
    await tid("shop").selectOption(id);
  };
  await tid("topic").selectOption("damage");
  await tid("message").fill("Bel me op 0612345678 of via ik@example.invalid");
  assert.ok(await tid("review").isDisabled());
  await tid("message").fill(bSecret);
  await tid("review").click();
  assert.ok((await tid("preview").innerText()).includes(bSecret));
  assert.equal(writes().length, 0);
  await noDraft(bSecret);
  check(
    "ordered item links to its own line, contact is blocked and preview has no side effects",
  );
  s.fault = "ack";
  await tid("confirm").click();
  await tid("error").waitFor();
  assert.equal(writes().length, 1);
  assert.equal(writes()[0].result.status, "ok");
  await view("help-recover");
  await send();
  assert.deepEqual(writes()[0], writes()[1]);
  const ticket = writes()[0].result.data.ticket;
  const buyerPath = "/account/support/" + ticket;
  assert.equal(
    new URL(page.url()).pathname,
    buyerPath,
    "an accepted question should reopen the conversation instead of the form after refresh",
  );
  assert.equal(new URL(page.url()).search, "");
  await page.reload({ waitUntil: "domcontentloaded" });
  await tid("history").waitFor();
  assert.equal(await tid("saved").count(), 0);
  assert.equal(await tid("composer").count(), 0);
  await tid("back").click();
  await tid("items").waitFor();
  assert.equal(
    new URL(page.url()).pathname.replace(/\/$/, ""),
    "/account/support",
  );
  await openFirst();
  assert.equal(new URL(page.url()).pathname, buyerPath);
  check(
    "reloading a confirmation opens the saved conversation without duplicating it or implying another send",
  );
  assert.ok((await history()).includes(bSecret));
  assert.equal(await tid("history").locator("li").count(), 1);
  await noDraft(bSecret);
  check(
    "lost confirmation reuses one command with exactly one persisted customer message",
  );
  await login(U.seller, "/seller/questions");
  await chooseShop(C.shop);
  await tid("empty").waitFor();
  assert.ok(!JSON.stringify(received("seller")).includes(bSecret));
  check("the shop has no question before BORVAT consults it");
  await size(1440);
  await login(U.staff, "/support/inbox/customers");
  await openFirst();
  assert.ok((await history()).includes(bSecret));
  await tid("do-answer").click();
  await tid("message").fill("Een privéconcept voor de koper.");
  await btn("Annuleren").click();
  await tid("do-consult").click();
  assert.equal(await main.locator("textarea").count(), 0);
  await tid("prompt").selectOption("contents");
  await tid("review").click();
  assert.ok(!(await tid("preview").innerText()).includes(bSecret));
  assert.match(await tid("composer").innerText(), /Linde West/);
  await view("help-consult");
  const consultation = await send();
  assert.equal(consultation.input.prompt, "contents");
  assert.ok(!Object.hasOwn(consultation.input, "body"));
  assert.ok(!JSON.stringify(consultation.input).includes(bSecret));
  check(
    "staff sees the order and can request specific facts without forwarding or pasting the conversation",
  );
  await size(320);
  await login(U.seller, "/seller/questions");
  await chooseShop(C.east);
  await tid("empty").waitFor();
  await chooseShop(C.shop);
  await openFirst();
  const brief = await history();
  assert.match(brief, /Eiken eettafel/);
  assert.ok(!brief.includes(bSecret));
  assert.ok(!JSON.stringify(received("seller")).includes(ticket));
  assert.ok(!JSON.stringify(received("seller")).includes(bSecret));
  await tid("do-reply").click();
  await tid("message").fill(sSecret);
  await chooseShop(C.north);
  await tid("empty").waitFor();
  assert.equal(await tid("message").count(), 0);
  await chooseShop(C.shop);
  await openFirst();
  await tid("do-reply").click();
  assert.equal(await tid("message").inputValue(), "");
  await tid("message").fill(sSecret);
  await tid("review").click();
  await view("help-shop-reply");
  const answer = await send();
  assert.notEqual(answer.result.data.ticket, ticket);
  assert.ok((await history()).includes(sSecret));
  assert.equal(await tid("do-reply").count(), 0);
  await noDraft(sSecret);
  check(
    "seller receives only its own service reference, changing shops drops the private draft",
  );
  await size(1280);
  await login(U.staff, "/support/cases/" + ticket);
  await tid("history").waitFor();
  for (const sentence of [bSecret, sSecret])
    assert.ok((await history()).includes(sentence));
  await draft("answer", sSecret);
  await tid("error").waitFor();
  assert.equal(await tid("confirm").count(), 0);
  await tid("message").fill(aSecret);
  await tid("review").click();
  await view("help-staff-reply");
  await send();
  check(
    "staff sees two separate channels and must write a customer answer in their own words",
  );
  await size(390);
  await login(U.buyer, buyerPath);
  await tid("history").waitFor();
  assert.ok((await history()).includes(aSecret));
  assert.ok(!(await history()).includes(sSecret));
  assert.ok(!JSON.stringify(received("buyer")).includes(sSecret));
  await view("help-answer");
  await draft("review", "Waar kan ik de beschadigde poot laten nakijken?");
  await send();
  await login(U.staff, "/support/queue");
  await tid("empty").waitFor();
  await login(U.reviewer, "/support/queue");
  await openFirst();
  await draft(
    "answer",
    "Laat de poot voorlopig zitten. We bekijken de volgende stap samen.",
  );
  await send();
  await login(U.buyer, buyerPath);
  await tid("history").waitFor();
  await draft("close");
  await send();
  assert.equal(
    await tid("history").locator('[data-testid^="help-do-"]').count(),
    0,
  );
  assert.ok(!JSON.stringify(received("buyer")).includes(sSecret));
  assert.ok(!JSON.stringify(received("seller")).includes(aSecret));
  check(
    "a requested review leaves the original operator, the buyer only sees BORVAT and can close the conversation",
  );

  const challenge = "Je voudrais vérifier la fiche de ce lot.";
  const merchantPath = "/seller/messages";
  await size(390);
  await login(U.seller, merchantPath);
  await tid("language").selectOption("fr");
  await chooseShop(C.east);
  await tid("empty").waitFor();
  await tid("new").click();
  await tid("topic").selectOption("catalog");
  await tid("message").fill(challenge);
  await tid("gtin").fill("036000291451");
  assert.ok(await tid("review").isDisabled());
  await tid("gtin").fill("036000291452");
  await tid("review").click();
  assert.match(await tid("preview").innerText(), /00036000291452/);
  await view("help-catalog-fr");
  const business = await send();
  assert.equal(business.input.store, C.east);
  assert.equal(business.input.company, C.org);
  assert.equal(business.input.gtin, "00036000291452");
  assert.equal(business.input.language, "fr");
  await chooseShop(C.shop);
  await tid("empty").waitFor();
  assert.ok(!(await main.innerText()).includes(challenge));
  check(
    "a seller can ask BORVAT in French with the intended shop and a checked GTIN including leading zeroes",
  );
  await size(1440);
  await login(U.service, "/support/inbox/merchants");
  await tid("language").selectOption("de");
  await openFirst();
  assert.ok((await history()).includes(challenge));
  assert.match(await history(), /Linde Oost/);
  assert.match(await history(), /00036000291452/);
  assert.equal(await tid("do-consult").count(), 0);
  assert.ok(!JSON.stringify(received("merchants")).includes(bSecret));
  await view("help-merchant-service-de");
  await draft(
    "answer",
    "Nous allons vérifier le conditionnement de ce produit.",
  );
  await send();
  await size(320);
  await login(U.seller, merchantPath);
  await tid("language").selectOption("ar");
  await chooseShop(C.east);
  await openFirst();
  assert.match(await history(), /conditionnement/);
  assert.ok(
    await tid("history").evaluate(
      (n) => getComputedStyle(n).direction === "rtl",
    ),
  );
  await view("help-merchant-ar");
  await draft("close");
  await send();
  assert.ok(!JSON.stringify(received("buyer")).includes(challenge));
  check(
    "merchant support works separately from customer escalation, including German and optional right-to-left Arabic",
  );
  await login(U.other, buyerPath);
  await tid("problem").waitFor();
  assert.equal(await tid("history").count(), 0);
  assert.ok(!(await main.innerText()).includes(bSecret));
  await login(U.admin, "/support/queue");
  await tid("problem").waitFor();
  assert.equal(await tid("items").count(), 0);
  assert.ok(
    !JSON.stringify(
      s.log.filter((e) => [U.admin, U.other].includes(e.actor)),
    ).includes(bSecret),
  );
  await view("help-no-authority");
  check(
    "another buyer and an administrator without an assignment cannot read the conversation",
  );
  await size(390);
  s.fault = "mix";
  await login(U.buyer, buyerPath);
  await tid("problem").waitFor();
  assert.equal(await tid("history").count(), 0);
  assert.ok(!(await main.innerText()).includes(bSecret));
  await tid("problem").getByRole("button").click();
  await tid("history").waitFor();
  assert.ok((await history()).includes(bSecret));
  check(
    "a response with an unexpected extra field is discarded and a clean retry is possible",
  );
  await goto("/product/" + C.article);
  const articleLink = main
    .locator('a[href*="product=' + C.article + '"]')
    .first();
  await articleLink.waitFor();
  await articleLink.click();
  await tid("source").waitFor();
  assert.match(await tid("source").innerText(), /Eiken eettafel/);
  await tid("language").selectOption("en");
  await tid("topic").selectOption("contents");
  await tid("message").fill("Does this table include the fittings?");
  await tid("review").click();
  await view("help-product-en");
  await s.db.run("update public.products set price_cents=11995 where id=$1", [
    C.article,
  ]);
  await tid("confirm").click();
  await tid("error").waitFor();
  assert.equal(writes().at(-1).result.status, "stale");
  assert.equal(await tid("confirm").count(), 0);
  await tid("preview").getByRole("button").click();
  await tid("message").waitFor();
  assert.match(await tid("source").innerText(), /119[.,]95/);
  assert.equal(await tid("message").inputValue(), "");
  check(
    "pre-purchase help follows the viewed article and requires fresh confirmation when the offer changes",
  );
  await s.db.run("update public.products set price_cents=12995 where id=$1", [
    C.article,
  ]);
  await page.reload({ waitUntil: "domcontentloaded" });
  await tid("source").waitFor();
  await tid("topic").selectOption("contents");
  await tid("message").fill("Zijn de schroeven inbegrepen?");
  await tid("review").click();
  const product = await send();
  assert.equal(product.input.ref, C.article);
  await login(U.staff, "/support/cases/" + product.result.data.ticket);
  await tid("history").waitFor();
  assert.match(await history(), /Linde Oost/);
  assert.equal(await tid("do-consult").count(), 1);
  check(
    "the current seller of a catalogue item can differ from the shop on an older purchase",
  );
  await login(U.buyer, "/account/support");
  await tid("new").click();
  await tid("topic").selectOption("account");
  const privateDraft = "Wat verandert er als ik mijn voorkeuren aanpas?";
  await tid("message").fill(privateDraft);
  await tid("review").click();
  const untouched = writes().length;
  s.swap = U.other;
  await tid("confirm").click();
  await tid("problem").waitFor();
  assert.equal(writes().length, untouched);
  assert.equal(await tid("preview").count(), 0);
  assert.ok(!(await main.innerText()).includes(privateDraft));
  await noDraft(privateDraft);
  s.swap = null;
  check(
    "changing accounts after preview clears the message and does not send anything",
  );

  // A second browser user and a queue large enough to cross the page boundary.
  const calls = [];
  for (let i = 0; i < 13; i++) {
    const row = await s.db.call(U.buyer, {
      as: "buyer",
      op: "send",
      key: randomUUID(),
      action: "open",
      confirmed: true,
      language: "nl",
      kind: "general",
      topic: "account",
      body: "Vraag over de instellingen van mijn account " + (i + 1),
    });
    assert.equal(row.status, "ok");
    calls.push(row.data);
  }
  await login(U.buyer, "/account/support");
  const rows = tid("items").getByRole("button");
  const pending = tid("inbox").getByRole("button", { name: /^Actie nodig/ });
  await rows.first().waitFor();
  assert.equal(await rows.count(), 12);
  await btn("Volgende").click();
  await rows.first().waitFor();
  assert.equal(await rows.count(), 3);
  assert.match(
    await rows.first().innerText(),
    new RegExp(calls[0].ticket.slice(-8)),
  );
  await openFirst();
  assert.ok((await history()).includes("instellingen van mijn account 1"));
  await tid("back").click();
  await rows.first().waitFor();
  assert.equal(await rows.count(), 3);
  await pending.click();
  await tid("empty").waitFor();
  assert.equal(await pending.getAttribute("aria-pressed"), "true");
  await view("help-empty");
  const late = await s.db.call(U.staff, {
    as: "customers",
    op: "send",
    action: "answer",
    key: randomUUID(),
    confirmed: true,
    ...{ ticket: calls[0].ticket, revision: calls[0].revision },
    body: "We hebben je vraag bekeken en kunnen je helpen.",
  });
  assert.equal(late.status, "ok");
  await btn("Vernieuwen").click();
  await rows.first().waitFor();
  assert.equal(await rows.count(), 1);
  await openFirst();
  await draft("reply", "Dank je voor de toelichting op mijn vraag.");
  const competing = await s.db.call(U.buyer, {
    as: "buyer",
    op: "send",
    key: randomUUID(),
    action: "close",
    confirmed: true,
    ticket: late.data.ticket,
    revision: late.data.revision,
  });
  assert.equal(competing.status, "ok");
  await tid("confirm").click();
  await tid("error").waitFor();
  assert.equal(writes().at(-1).result.status, "stale");
  await tid("preview").getByRole("button").click();
  await tid("history").waitFor();
  assert.equal(await tid("do-reply").count(), 0);
  assert.doesNotMatch(await history(), /Dank je voor/);
  check(
    "two inbox pages keep their position, the pending count refreshes and a closed case rejects a late reply",
  );
  await login(U.staff, "/support/cases/" + calls[1].ticket);
  await tid("history").waitFor();
  await draft("answer", "Wij kijken wat we voor je kunnen doen.");
  await s.db.run("delete from support_private_v1.agents where actor=$1", [
    U.staff,
  ]);
  await tid("confirm").click();
  await tid("problem").waitFor();
  assert.equal(writes().at(-1).result.status, "denied");
  assert.equal(await tid("history").count(), 0);
  assert.equal(await tid("preview").count(), 0);
  assert.ok(
    !(await main.innerText()).includes("instellingen van mijn account"),
  );
  check(
    "loss of a service assignment during a reply prevents delivery and clears all customer information",
  );
}
