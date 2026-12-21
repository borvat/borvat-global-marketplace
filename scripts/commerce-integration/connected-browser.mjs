/**
 * Compiled Nitro + SQLite, with a deliberately simulated loopback command receiver.
 * No ERPNext, payment provider, carrier or external environment is exercised.
 */
import { demoProduct } from "../../packages/markets/demo-product.mjs";
import { inspectNotice } from "./guarantee-check.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { CommerceStore } from "../../packages/commerce-server/store.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const app = join(root, "apps/marketplace"),
  host = "127.0.0.1";
const output = resolve(
  process.env.BROWSER_EVIDENCE_DIR ??
    join(tmpdir(), "borvat-connected-browser"),
);
if (!process.env.PLAYWRIGHT_MODULE || !process.env.AXE_MODULE)
  throw Error(
    "Set PLAYWRIGHT_MODULE and AXE_MODULE to installed local modules",
  );
const { chromium } = await import(
  pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE))
);
const evidence = {
  scope:
    "Local connected-test compiled app, temporary SQLite, simulated inventory, document and payment services. No native acceptance.",
  checks: [],
  accessibility: [],
  errors: [],
  outbound: [],
};
await mkdir(output, { recursive: true });
const dir = await mkdtemp(join(tmpdir(), "borvat-connected-"));
let browser, child, port, origin, active;
const controllers = new Map(),
  commands = [];
const check = (name) => {
  evidence.checks.push(name);
  console.log("PASS", name);
};
const listen = async (server) => {
  server.listen(0, host);
  await once(server, "listening");
  return server.address().port;
};
const stop = async () => {
  if (!child || child.exitCode !== null) return;
  const exit = once(child, "exit");
  child.kill("SIGTERM");
  await exit;
};
const start = async (policy = "combined") => {
  child = spawn(process.execPath, [".output/server/index.mjs"], {
    cwd: app,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      TMPDIR: dir,
      NITRO_HOST: host,
      NITRO_PORT: String(port),
      BORVAT_TEST_CART_POLICY: policy,
      BORVAT_TEST_DATA_DIR: dir,
      BORVAT_TEST_ORIGIN: origin,
      BORVAT_NATIVE_BINDINGS_FILE: join(dir, "fixtures.json"),
      NODE_OPTIONS:
        "--import=" +
        new URL("../foundation/no-external-network.mjs", import.meta.url).href,
    },
    stdio: ["ignore", "ignore", "inherit"],
  });
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null)
      throw Error("The compiled server exited before startup");
    try {
      const r = await fetch(origin + "/");
      if (r.ok && (await r.text()).includes("TESTSERVER")) return;
    } catch {
      /* Local Nitro may still be starting. */
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw Error("Build the connected-test profile first.");
};

const receiver = createServer(async (req, res) => {
  try {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    const method = req.url.split(".").at(-1);
    const company = input.company ?? input.envelope?.company;
    assert.ok(["TEST-A", "TEST-B"].includes(company));
    const data = controllers.get(company),
      command = input.envelope;
    let message;
    if (method === "availability") message = { available: data.stock };
    else if (method === "lookup")
      message = {
        found: data.records.has(command.request_id),
        result: data.records.get(command.request_id),
      };
    else if (method === "command") {
      if (data.records.has(command.request_id))
        message = data.records.get(command.request_id);
      else {
        const { operation, payload } = command;
        assert.ok(
          payload.lines.every(
            (l) =>
              l.company === company &&
              l.sellerId === payload.sellerId &&
              l.unitPriceCents === 2000 &&
              l.packQuantity === 1,
          ),
        );
        commands.push({
          company,
          operation,
          order: payload.orderId,
          line: payload.lineId,
          count: payload.quantity,
        });
        message = {
          reference: "SIM-" + company + "-" + operation + "-" + commands.length,
        };
        if (operation === "reserve" && data.rejectNext) {
          data.rejectNext = false;
          message = { rejected: "SIMULATED-UNAVAILABLE" };
        } else if (operation === "reserve" || operation === "cancel")
          for (const line of payload.lines) {
            data.stock[line.skuId] +=
              (operation === "reserve" ? -1 : 1) * line.quantity;
            assert.ok(data.stock[line.skuId] >= 0);
          }
        data.records.set(command.request_id, message);
      }
    } else throw Error("Unknown synthetic method");
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ message }));
  } catch (e) {
    evidence.errors.push(e.message);
    res.writeHead(400);
    res.end("{}");
  }
});
const contexts = [];
async function newPage(width) {
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    reducedMotion: "reduce",
  });
  contexts.push(context);
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  page.on("pageerror", (error) => evidence.errors.push(error.message));
  page.on("console", (log) => {
    if (/hydration|hydrating|Minified React error/i.test(log.text()))
      evidence.errors.push(log.text());
  });
  await context.route("**/*", (route) => {
    if (new URL(route.request().url()).origin === origin)
      return route.continue();
    evidence.outbound.push(new URL(route.request().url()).origin);
    return route.abort();
  });
  return page;
}
const tid = (scope, id) => scope.getByTestId(id);
async function shot(page, name) {
  await page.evaluate(() => document.fonts.ready);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
    name + " overflow",
  );
  assert.equal(await page.locator("main").count(), 1);
  if (!(await page.evaluate(() => !!window.axe)))
    await page.addScriptTag({ path: resolve(process.env.AXE_MODULE) });
  const issues = await page.evaluate(async () =>
    (
      await window.axe.run({
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
        },
      })
    ).violations.map((v) => [
      v.id,
      v.nodes.length,
      v.nodes[0].target,
      v.nodes[0].failureSummary,
    ]),
  );
  evidence.accessibility.push({ name, issues });
  if (issues.length) console.error(name, JSON.stringify(issues));
  await page.screenshot({ path: join(output, name + ".jpg"), quality: 90 });
}
const users = ["admin", "seller-a", "seller-b"].map((id) => ({
  id,
  email: id + "@example.test",
  password: randomUUID(),
  role: id === "admin" ? "admin" : "seller",
  ...(id === "admin" ? {} : { seller: id }),
}));
const secondReviewer = {
  id: "reviewer",
  email: "reviewer@example.test",
  password: randomUUID(),
  role: "admin",
};
async function operator(page, user) {
  active = page;
  await page.goto(origin + "/workbench?country=NL");
  const form = tid(page, "server-login");
  await form.locator('input[name="email"]').fill(user.email);
  await form.locator('input[name="password"]').fill(user.password);
  await form.locator("button").click();
  await tid(page, "operator-refresh").waitFor();
}
const idle = async (page) => page.locator('main[aria-busy="false"]').waitFor();
const refresh = async (page) => {
  await Promise.all([
    page.waitForResponse(
      (r) => r.url() === origin + "/api/commerce/offers" && r.ok(),
    ),
    tid(page, "operator-refresh").click(),
  ]);
  await idle(page);
};
const visit = async (page, path, query = "country=BE&lang=fr") => {
  active = page;
  await page.goto(origin + path + "?" + query);
};
const add = async (page, product, offer, qty = 1) => {
  await visit(page, "/product/" + product, "country=BE&lang=fr&offer=" + offer);
  await tid(page, "product-price").waitFor();
  for (let n = 1; n < qty; n++) await tid(page, "product-qty-increase").click();
  await tid(page, "add-to-cart-button").click();
  await tid(page, "add-to-cart-notice").waitFor();
};
const enterDetails = async (page) => {
  await tid(page, "checkout-contact-privacy").waitFor();
  await tid(page, "fill-example").click();
  await tid(page, "checkout-acceptTest").check();
};
const card = (page, id) => tid(page, "server-order").filter({ hasText: id });
const expectPortion = async (scope, seller, state) =>
  scope
    .locator(
      '[data-testid="portion-' + seller + '"][data-state="' + state + '"]',
    )
    .waitFor();
const step = async (scope, seller, action, state) => {
  await tid(scope, "step-" + seller + "-" + action).click();
  await expectPortion(scope, seller, state);
};
try {
  await writeFile(join(dir, ".borvat-synthetic-only"), "");
  const receiverPort = await listen(receiver);
  const bindings = {};
  for (const company of ["TEST-A", "TEST-B"]) {
    const suffix = company.at(-1).toLowerCase();
    controllers.set(company, {
      stock: { "TEST-C1": 30, "TEST-C2": 30 },
      records: new Map(),
      rejectNext: false,
    });
    bindings[company] = {
      url: "http://" + host + ":" + receiverPort,
      site: "wms-native-" + suffix + ".invalid",
      company,
      actor: "simulation@example.invalid",
      signingKey: randomUUID(),
    };
  }
  await writeFile(join(dir, "fixtures.json"), JSON.stringify(bindings), {
    mode: 0o600,
  });
  const db = new CommerceStore({ path: join(dir, "orders.sqlite") });
  const offer = (id, product, title, sku, seller) => ({
    id,
    product,
    sku,
    seller,
    price: 2000,
    pack: 1,
    info: { title, variant: "Voorbeeldvariant", category: "Sport" },
  });
  db.bootstrap({
    products: ["prd_024", "prd_025"].map(demoProduct),
    users: [...users, secondReviewer],
    sellers: [
      { id: "seller-a", name: "Voorbeeldwinkel A", company: "TEST-A" },
      { id: "seller-b", name: "Voorbeeldwinkel B", company: "TEST-B" },
    ],
    offers: [
      offer(
        "a-bottle",
        "prd_025",
        "Thermosfles 500 ml, lila",
        "TEST-C1",
        "seller-a",
      ),
      offer(
        "a-mat",
        "prd_024",
        "Yogamat met draagriem, groen",
        "TEST-C2",
        "seller-a",
      ),
      offer(
        "b-bottle",
        "prd_025",
        "Thermosfles 500 ml, lila",
        "TEST-C1",
        "seller-b",
      ),
    ],
  });
  db.ingestProviderEvent(
    {
      eventId: "demo-unknown",
      orderId: "unknown-test-order",
      reference: "sim_unknown",
      status: "succeeded",
      amountCents: 2000,
      currency: "EUR",
    },
    "simulated",
  );
  db.close();
  const probe = createServer();
  port = await listen(probe);
  await new Promise((r) => probe.close(r));
  origin = "http://" + host + ":" + port;
  await start();
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    headless: true,
  });
  const admin = await newPage(1440),
    seller = await newPage(390),
    guest = await newPage(390);
  await operator(admin, users[0]);
  for (const id of ["seller-a", "seller-b"]) {
    await tid(admin, "seller-review-" + id).click();
    await idle(admin);
    await admin
      .getByText("Opschorten", { exact: true })
      .nth(id === "seller-a" ? 0 : 1)
      .waitFor();
  }
  check("Two synthetic sellers approved through the compiled admin page");
  await tid(admin, "review-claim").click();
  await tid(admin, "review-escalate").click();
  await admin
    .locator('[data-testid="issue-demo-unknown"][data-state="escalated"]')
    .waitFor();
  assert.equal(await tid(admin, "review-verify").count(), 0);
  await shot(admin, "nl-NL-payment-exception");
  await operator(seller, users[1]);
  assert.equal(await tid(seller, "payment-reviews").count(), 0);
  check(
    "An unbound simulated payment can be assigned and escalated only in administration. No provider means no verification action.",
  );
  assert.equal(await tid(seller, "server-offer-b-bottle").count(), 0);
  await tid(seller, "server-price-a-bottle").fill("21,00");
  await tid(seller, "server-draft-a-bottle").click();
  await tid(seller, "server-submit-a-bottle").click();
  await tid(seller, "server-offer-state-a-bottle")
    .filter({ hasText: "Ter beoordeling" })
    .waitFor();
  await refresh(admin);
  assert.equal(await tid(admin, "server-publish-a-bottle").isDisabled(), true);
  await tid(admin, "server-return-a-bottle").click();
  await idle(admin);
  await refresh(seller);
  await tid(seller, "server-price-a-bottle").fill("20,00");
  await tid(seller, "server-draft-a-bottle").click();
  await tid(seller, "server-submit-a-bottle").click();
  await tid(seller, "server-offer-state-a-bottle")
    .filter({ hasText: "Ter beoordeling" })
    .waitFor();
  await refresh(admin);
  await tid(admin, "server-publish-a-bottle").click();
  await tid(admin, "server-publish-a-bottle").waitFor({ state: "detached" });
  check(
    "Seller edits, unsupported price rejection, review and publication of a compatible draft",
  );

  await add(guest, "prd_025", "a-bottle", 2);
  await inspectNotice(guest, "fr", {capture:()=>shot(guest,"fr-BE-guarantee")});
  const sheet = tid(guest, "product-info");
  await sheet.locator("summary").click();
  assert.match(await sheet.innerText(), /TEST-PRD-025/);
  assert.match(await sheet.innerText(), /eu@example.test/);
  assert.match(await sheet.innerText(), /démonstration/);
  await sheet.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await shot(guest, "fr-BE-product-info");
  check(
    "The product page displays the French test dossier with model, manufacturer and EU contact",
  );
  await add(guest, "prd_024", "a-mat", 2);
  await add(guest, "prd_025", "b-bottle", 1);
  await tid(guest, "nav-cart").click();
  await tid(guest, "cart-seller-seller-a").waitFor();
  await tid(guest, "cart-seller-seller-b").waitFor();
  await shot(guest, "fr-BE-server-cart");
  await tid(guest, "cart-checkout-button").click();
  await inspectNotice(guest,"fr");
  assert.equal(await tid(guest, "checkout-acceptTest").isChecked(), false);
  await enterDetails(guest);
  assert.equal(await tid(guest, "payment-test-bancontact").isChecked(), true);
  assert.match(await tid(guest, "checkout-total").innerText(), /100[,.]00/);
  await tid(guest, "quote-ready").waitFor();
  await shot(guest, "fr-BE-server-checkout");
  await tid(guest, "quote-ready").evaluate((el) =>
    el.scrollIntoView({ block: "center" }),
  );
  await shot(guest, "fr-BE-quote");

  let posts = 0,
    quotes = 0;
  guest.on("request", (r) => {
    if (r.method() === "POST" && r.url() === origin + "/api/commerce/orders")
      posts++;
    if (r.url() === origin + "/api/commerce/quote") {
      quotes++;
      assert.deepEqual(Object.keys(r.postDataJSON()).sort(), [
        "country",
        "lines",
        "shippingMethod",
      ]);
    }
  });
  // A simulated response that does not agree with the basket must never reach placement.
  await guest.route(
    "**/api/commerce/quote",
    async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      await route.fulfill({
        response,
        json: {
          ...body,
          shippingCents: 495,
          totalCents: body.totalCents + 495,
        },
      });
    },
    { times: 1 },
  );
  await tid(guest, "shipping-express").check();
  await tid(guest, "quote-error").waitFor();
  assert.ok(await tid(guest, "checkout-acceptTest").isDisabled());
  assert.ok(await tid(guest, "place-order-button").isDisabled());
  assert.equal(posts, 0);
  assert.equal(await tid(guest, "checkout-acceptTest").isChecked(), false);
  check(
    "Unexpected new shipping quote requires fresh consent and produces zero order posts",
  );

  await tid(guest, "quote-retry").click();
  await guest
    .locator('[data-testid="quote-ready"][data-method="express"]')
    .waitFor();
  assert.match(await tid(guest, "checkout-total").innerText(), /107[,.]95/);
  await tid(guest, "checkout-acceptTest").check();
  await tid(guest, "shipping-standaard").check();
  await guest
    .locator('[data-testid="quote-ready"][data-method="standaard"]')
    .waitFor();
  assert.equal(await tid(guest, "checkout-acceptTest").isChecked(), false);
  assert.match(await tid(guest, "checkout-total").innerText(), /100[,.]00/);
  check(
    "Shipping changes request a new quote before consent without submitting contact details",
  );
  // Simulate a connection drop after the server has already committed.
  await tid(guest, "checkout-acceptTest").check();
  let savedOrder;
  await guest.route(
    "**/api/commerce/orders",
    async (route) => {
      const response = await route.fetch();
      savedOrder = await response.json();
      await route.abort("connectionclosed");
    },
    { times: 1 },
  );
  await tid(guest, "place-order-button").click();
  await tid(guest, "checkout-submit-error").waitFor();
  assert.equal(posts, 1);
  assert.equal(quotes, 3);
  assert.match(savedOrder.id, /^BVT-TEST-/);
  assert.equal(savedOrder.country, "BE");
  assert.equal(savedOrder.totalCents, 10000);
  assert.deepEqual(
    savedOrder.portions.map((p) => p.state),
    ["reserved", "reserved"],
  );
  const orderId = savedOrder.id;
  await stop();
  await start();
  await guest.reload();
  await tid(guest, "recovered-order").waitFor();
  await tid(guest, "checkout-empty").waitFor();
  await tid(guest, "recovered-order").getByRole("link").click();
  await expectPortion(guest, "seller-a", "reserved");
  await expectPortion(guest, "seller-b", "reserved");
  assert.equal(await tid(guest, "server-order-id").innerText(), orderId);
  await inspectNotice(guest,"fr");
  check("The French EU notice opens by keyboard before checkout and remains available on the recovered order");
  assert.equal(posts, 1);
  assert.equal(commands.filter((c) => c.operation === "reserve").length, 2);
  assert.equal(
    await tid(guest, "server-payment").getAttribute("data-status"),
    "not_started",
  );
  assert.equal(await tid(guest, "simulate-payment").count(), 0);
  await shot(guest, "fr-BE-recovered");
  check(
    "Lost placement response followed by a Nitro restart and browser reload recovers exactly one order with two reservations",
  );

  active = seller;
  await refresh(seller);
  const sellerOrder = card(seller, orderId);
  const loadReceipt = async (page) => {
    const r = await page.request.get(
      origin + "/api/commerce/orders/" + orderId,
    );
    assert.equal(r.status(), 200);
    assert.match(r.headers()["cache-control"], /no-store/);
    return r.json();
  };
  const buyerReceipt = await loadReceipt(guest);
  assert.equal(buyerReceipt.checkout.email, "alex@example.test");
  assert.ok(buyerReceipt.checkout.phone);
  for (const staff of [seller, admin]) {
    const order = await loadReceipt(staff);
    assert.equal(order.checkout.street, buyerReceipt.checkout.street);
    assert.equal(order.checkout.email, undefined);
    assert.equal(order.checkout.phone, undefined);
    for (const hidden of [
      buyerReceipt.checkout.email,
      buyerReceipt.checkout.phone,
      "buyerContact",
      "gcmTag",
      "ciphertext",
    ])
      assert.ok(!JSON.stringify(order).includes(hidden));
  }
  check(
    "The buyer reopens a protected receipt after restart. Staff sessions receive neither the telephone, email nor the sealed contact data.",
  );
  await expectPortion(sellerOrder, "seller-a", "reserved");
  assert.equal(await tid(sellerOrder, "portion-seller-b").count(), 0);
  assert.equal(await tid(sellerOrder, "step-seller-a-pick").count(), 0);
  assert.match(await tid(sellerOrder, "server-total").innerText(), /80[,.]00/);
  await shot(seller, "nl-NL-merchant");
  active = admin;
  await refresh(admin);
  const management = card(admin, orderId);
  assert.equal(await tid(admin, "server-order").count(), 1);
  assert.equal(
    await tid(admin, "issue-demo-unknown").getAttribute("data-state"),
    "escalated",
  );
  await tid(management, "simulate-payment").click();
  await management.locator('[data-status="succeeded"]').waitFor();
  await shot(admin, "nl-NL-operations");
  check(
    "Merchant sees only own subtotal. Fulfilment waits for simulated payment",
  );
  active = seller;
  await refresh(seller);
  await step(sellerOrder, "seller-a", "pick", "picked");
  active = admin;
  await refresh(admin);
  for (const [action, state] of [
    ["pick", "picked"],
    ["pack", "packed"],
    ["ship", "shipped"],
    ["invoice", "invoiced"],
    ["receipt", "receipted"],
  ]) {
    for (const id of ["seller-a", "seller-b"]) {
      if (id === "seller-a" && action === "pick") continue;
      await step(management, id, action, state);
    }
  }
  // A buyer notice is independent of the physical return, stock and financial commands.
  active = guest;
  await tid(guest, "buyer-refresh").click();
  await expectPortion(guest, "seller-a", "receipted");
  const review = tid(guest, "rate-a-mat");
  await review.locator("summary").click();
  await tid(review, "star-4").check();
  const comment = "Le tapis reste bien en place pendant les exercices.";
  await tid(review, "review-comment").fill(comment);
  assert.ok(await tid(review, "review-send").isDisabled());
  await tid(review, "review-received").check();
  await review.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await shot(guest, "fr-BE-review");
  await tid(review, "review-send").click();
  const reviewState = (scope, state) =>
    scope.locator(
      '[data-testid="review-status-a-mat"][data-state="' + state + '"]',
    );
  await reviewState(guest, "pending").waitFor();
  const publicViewer = await newPage(390);
  await visit(publicViewer, "/product/prd_024");
  await tid(publicViewer, "product-price").waitFor();
  await tid(publicViewer, "product-no-reviews").waitFor();
  active = seller;
  await refresh(seller);
  assert.equal(await tid(seller, "moderation-panel").count(), 0);
  active = admin;
  await refresh(admin);
  await tid(admin, "moderation-panel").locator("summary").click();
  const moderation = tid(admin, "moderate-a-mat");
  await reviewState(moderation, "pending").waitFor();
  await tid(moderation, "review-decision").selectOption("publish");
  await tid(moderation, "review-apply").click();
  await reviewState(moderation, "published").waitFor();
  active = publicViewer;
  await publicViewer.reload();
  const published = tid(publicViewer, "published-reviews");
  await published.waitFor();
  assert.ok((await published.innerText()).includes(comment));
  assert.match(await tid(published, "rating-prd_024").innerText(), /4,0/);
  assert.ok(!(await published.innerText()).includes(orderId));
  await published.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await shot(publicViewer, "fr-BE-reviews");
  active = admin;
  await tid(moderation, "review-decision").selectOption("irrelevant");
  await tid(moderation, "review-apply").click();
  await reviewState(moderation, "removed").waitFor();
  active = publicViewer;
  await publicViewer.reload();
  await tid(publicViewer, "product-price").waitFor();
  await tid(publicViewer, "product-no-reviews").waitFor();
  active = guest;
  await tid(guest, "buyer-refresh").click();
  await reviewState(guest, "removed").waitFor();
  assert.equal(await review.count(), 0);
  assert.ok(
    (await reviewState(guest, "removed").innerText()).includes(comment),
  );
  check(
    "The buyer acknowledges receipt. A different browser sees only an approved product review. Removal withdraws the rating and preserves the original in the order.",
  );
  const beforeCase = commands.length; // A support conversation must not dispatch any order command.
  const question = tid(guest, "ask-about-order");
  await question.locator("summary").click();
  await tid(question, "case-line").selectOption("a-mat");
  await tid(question, "case-topic").selectOption("wrongItem");
  await tid(question, "case-message").fill(
    "Il manque une sangle dans mon colis.",
  );
  await tid(question, "case-send").click();
  const ticket = (p) => tid(p, "case-a-mat");
  const ticketState = (p, state) =>
    p
      .locator('[data-testid="case-a-mat"][data-state="' + state + '"]')
      .waitFor();
  const display = async (p, state) => {
    active = p;
    await ticketState(p, state);
    if (!(await ticket(p).evaluate((el) => el.open)))
      await ticket(p).locator("summary").click();
    return ticket(p);
  };
  const submit = async (p, action, text, state) => {
    const target = ticket(p);
    assert.equal(await tid(target, "case-language").inputValue(), "fr");
    if (action) await tid(target, "case-action").selectOption(action);
    await tid(target, "case-message").fill(text);
    await tid(target, "case-send").click();
    if (state) await ticketState(p, state);
  };
  await ticketState(guest, "waitingPlatform");
  assert.equal(await tid(guest, "reply-summary").count(), 0);
  await refresh(seller);
  const checkDesk = async (p) => {
    await tid(p, "reply-summary").waitFor();
    for (const [name, count] of Object.entries({
      conversations: 1,
      orders: 1,
      overdue: 0,
      soon: 0,
      later: 1,
    }))
      assert.equal(await tid(p, "replies-" + name).innerText(), String(count));
    const due = await tid(p, "reply-summary")
      .locator("time")
      .first()
      .getAttribute("datetime");
    assert.ok(due);
    assert.equal(
      await tid(ticket(p), "case-target")
        .locator("time")
        .getAttribute("datetime"),
      due,
    );
  };
  assert.equal(await ticket(seller).count(), 0);
  assert.equal(await tid(seller, "reply-summary").count(), 0);
  await refresh(admin);
  const platform = await display(admin, "waitingPlatform");
  await checkDesk(admin);
  const customerText = "Il manque une sangle dans mon colis.";
  const brief = "Pouvez-vous contrôler le nombre de sangles sur le bordereau ?";
  const privateAnswer =
    "Je demande à notre équipe de vérifier le contenu du colis.";
  await tid(platform, "case-action").selectOption("reply");
  await tid(platform, "case-message").fill(customerText);
  await tid(platform, "case-action").selectOption("consult");
  assert.equal(await tid(platform, "case-message").inputValue(), "");
  await tid(platform, "case-language").selectOption("fr");
  await tid(platform, "case-message").fill(brief);
  assert.equal(await tid(platform, "case-send").isDisabled(), true);
  await tid(platform, "case-privacy").check();
  await platform.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await shot(admin, "nl-NL-support-consult");
  await tid(platform, "case-send").click();
  await ticketState(admin, "waitingSeller");
  await refresh(seller);
  await checkDesk(seller);
  await tid(seller, "order-queue").selectOption("reply");
  await tid(seller, "filter-orders").click();
  await idle(seller);
  await display(seller, "waitingSeller");
  assert.equal(await tid(ticket(seller), "case-event").count(), 1);
  assert.ok(!(await ticket(seller).textContent()).includes(customerText));
  assert.ok((await ticket(seller).textContent()).includes(brief));
  await checkDesk(seller);
  await tid(seller, "reply-summary").evaluate((el) =>
    el.scrollIntoView({ block: "center" }),
  );
  await shot(seller, "nl-NL-reply-targets");
  await tid(seller, "reset-orders").click();
  await idle(seller);
  await display(seller, "waitingSeller");
  await submit(seller, "reply", privateAnswer, "waitingPlatform");
  await ticket(seller).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await shot(seller, "nl-NL-support");
  assert.equal(await tid(seller, "reply-summary").count(), 0);
  assert.equal(await tid(ticket(seller), "case-target").count(), 0);
  await refresh(admin);
  await display(admin, "waitingPlatform");
  await checkDesk(admin);
  assert.equal(await tid(ticket(admin), "case-event").count(), 3);
  await submit(
    admin,
    "reply",
    "Nous avons demandé une vérification du contenu de votre colis.",
    "waitingBuyer",
  );
  await guest.reload();
  await display(guest, "waitingBuyer");
  assert.equal(await tid(ticket(guest), "case-event").count(), 2);
  await tid(guest, "buyer-answers").waitFor();
  assert.equal(await tid(guest, "buyer-answers").innerText(), "1");
  const orderView = guest.url();
  await tid(guest, "nav-orders").click();
  await tid(guest, "buyer-open-answers").click();
  await tid(guest, "buyer-all-orders").waitFor();
  assert.equal(await ticket(guest).evaluate((el) => el.open), true);
  await ticket(guest).locator("summary:focus").waitFor();
  assert.ok(
    await tid(ticket(guest), "case-event")
      .last()
      .evaluate(
        (el) =>
          el.getBoundingClientRect().bottom <= window.innerHeight &&
          el.getBoundingClientRect().top >= 0,
      ),
  );
  await shot(guest, "fr-BE-open-answers");
  await guest.goto(orderView);
  await display(guest, "waitingBuyer");
  assert.ok(!(await ticket(guest).textContent()).includes(brief));
  assert.ok(!(await ticket(guest).textContent()).includes(privateAnswer));
  check(
    "BORVAT receives the buyer question first. The merchant only sees a separate brief. Its private answer returns to BORVAT.",
  );
  await submit(
    guest,
    "escalate",
    "Je souhaite que BORVAT intervienne dans ce dossier.",
    "review",
  );
  await tid(guest, "buyer-answers").waitFor({ state: "detached" });
  await refresh(admin);
  await display(admin, "review");
  await submit(
    admin,
    "decline",
    "Le premier bordereau indique que les deux articles étaient inclus.",
    "decided",
  );
  await tid(guest, "buyer-refresh").click();
  await display(guest, "decided");
  await submit(
    guest,
    null,
    "L’étiquette correspond à un autre colis. Pouvez-vous vérifier ?",
    "appealed",
  );
  await refresh(admin);
  await display(admin, "appealed");
  await tid(ticket(admin), "case-other-reviewer").waitFor();
  assert.equal(await tid(ticket(admin), "case-send").count(), 0);
  assert.equal(await tid(admin, "reply-summary").count(), 0);
  await ticket(admin).getByRole("alert").waitFor();
  assert.match(
    await ticket(admin).getByRole("alert").innerText(),
    /andere beheerder/i,
  );
  await tid(admin, "order-queue").selectOption("reply");
  await tid(admin, "filter-orders").click();
  await tid(admin, "reply-clear").waitFor();
  assert.equal(await ticket(admin).count(), 0);
  await tid(admin, "reset-orders").click();
  await idle(admin);
  const reviewer = await newPage(1440);
  await operator(reviewer, secondReviewer);
  await checkDesk(reviewer);
  await tid(reviewer, "show-replies").click();
  await tid(reviewer, "reset-orders").waitFor();
  await idle(reviewer);
  await display(reviewer, "appealed");
  assert.equal(await tid(ticket(reviewer), "case-other-reviewer").count(), 0);
  await checkDesk(reviewer);
  await tid(reviewer, "show-replies").click();
  await idle(reviewer);
  await tid(reviewer, "reset-orders").click();
  await idle(reviewer);
  await display(reviewer, "appealed");
  await submit(
    reviewer,
    "revise",
    "Vous avez raison, la sangle a été oubliée. Notre équipe va étudier les solutions possibles.",
    "closed",
  );
  await tid(guest, "buyer-refresh").click();
  await display(guest, "closed");
  assert.equal(await tid(reviewer, "reply-summary").count(), 0);
  check(
    "Deadline queues count conversations separately, remove answered work and reserve the appeal for another reviewer.",
  );
  assert.equal(await tid(ticket(guest), "case-event").count(), 6);
  assert.equal(await ticket(guest).locator('p[lang="fr"]').count(), 6);
  await ticket(guest).evaluate((el) => el.scrollIntoView({ block: "center" }));
  await shot(guest, "fr-BE-support");
  await ticket(guest).locator("summary").click();
  assert.equal(commands.length, beforeCase);
  await tid(guest, "nav-orders").click();
  await tid(guest, "order-filters").waitFor();
  const lastOrderSearches = [];
  const historyQuery = (url) => url.pathname === "/api/commerce/orders";
  const historyOutage = (route) => {
    const url = new URL(route.request().url());
    lastOrderSearches.push({ method: route.request().method(), query: url.searchParams.toString() });
    return lastOrderSearches.length === 1
      ? route.fulfill({ status: 503, json: { error: "TEST_UNAVAILABLE" } }) : route.continue();
  };
  await guest.route(historyQuery, historyOutage);
  await tid(guest, "order-number").fill("BVT-TEST-unrelated");
  await tid(guest, "filter-orders").click();
  const unavailableSearch = tid(guest, "buyer-order-read-unavailable");
  await unavailableSearch.waitFor();
  assert.equal(await tid(guest, "server-order").count(), 0);
  assert.equal(await tid(guest, "guest-session-limit").count(), 0);
  assert.equal(lastOrderSearches.length, 1);
  assert.equal(new URLSearchParams(lastOrderSearches[0].query).get("orderNumber").toLowerCase(), "bvt-test-unrelated");
  const secondRead = guest.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/commerce/orders" && response.ok(),
  );
  await tid(guest, "buyer-refresh").click();
  await secondRead;
  assert.deepEqual(lastOrderSearches, [lastOrderSearches[0], lastOrderSearches[0]]);
  assert.equal(lastOrderSearches[0].method, "GET");
  await guest.unroute(historyQuery, historyOutage);
  check("A failed buyer order filter retries the exact query before reporting an empty result.");
  await tid(guest, "order-count").filter({ hasText: /0$/ }).waitFor();
  assert.equal(await tid(guest, "server-order").count(), 0);
  await tid(guest, "order-number").fill(orderId.slice(-12).toLowerCase());
  await tid(guest, "order-queue").selectOption("support");
  await tid(guest, "filter-orders").click();
  await tid(guest, "server-order-id").waitFor();
  assert.equal(await tid(guest, "server-order-id").innerText(), orderId);
  await shot(guest, "fr-BE-history");
  await visit(guest, "/bestelling/" + orderId);
  await expectPortion(guest, "seller-a", "receipted");
  await visit(reviewer, "/requests", "country=NL");
  await tid(reviewer, "staff-shopping-info").waitFor();
  assert.equal(await tid(reviewer, "server-order").count(), 0);
  active = guest;
  check(
    "The buyer can filter order history by number and conversation. Staff views stay in their workbench.",
  );
  check(
    "A private case crosses buyer, seller, first decision and an appeal requiring a different administrator without any financial or warehouse instruction.",
  );
  await tid(guest, "request-return-seller-a").locator("summary").click();
  await tid(guest, "notice-item-seller-a").selectOption("a-mat");
  await tid(guest, "notice-units-seller-a").fill("3");
  assert.ok(await tid(guest, "notice-send-seller-a").isDisabled());
  await tid(guest, "notice-units-seller-a").fill("1");
  await shot(guest, "fr-BE-return-form");
  await tid(guest, "notice-send-seller-a").click();
  await tid(guest, "notice-seller-a").waitFor();
  assert.equal(await tid(guest, "notice-seller-b").count(), 0);
  assert.equal(commands.filter((c) => c.operation === "return").length, 0);
  await guest.reload();
  await tid(guest, "notice-seller-a").waitFor();
  await expectPortion(guest, "seller-a", "receipted");
  active = seller;
  await refresh(seller);
  await tid(sellerOrder, "see-return-seller-a").click();
  await tid(sellerOrder, "seen-seller-a").waitFor();
  await shot(seller, "nl-NL-merchant-return");
  assert.equal(commands.filter((c) => c.operation === "return").length, 0);
  active = admin;
  await refresh(admin);
  await tid(management, "seen-seller-a").waitFor();
  assert.equal(
    await tid(management, "return-line-seller-a").inputValue(),
    "a-mat",
  );
  assert.equal(
    await tid(management, "return-count-seller-a").inputValue(),
    "1",
  );
  await tid(management, "return-line-seller-a").selectOption("a-bottle");
  assert.ok(await tid(management, "step-seller-a-return").isDisabled());
  check(
    "Buyer notice persists through reload. Only the matching seller acknowledges it. No inventory or payment command is sent.",
  );
  await tid(management, "return-line-seller-a").selectOption("a-mat");
  await tid(management, "return-count-seller-a").fill("3");
  assert.equal(
    await tid(management, "step-seller-a-return").isDisabled(),
    true,
  );
  await tid(management, "return-count-seller-a").fill("1");
  await step(management, "seller-a", "return", "returned");
  assert.ok(
    commands.some(
      (c) =>
        c.order === orderId &&
        c.operation === "return" &&
        c.company === "TEST-A" &&
        c.line === "TEST-C2" &&
        c.count === 1,
    ),
  );
  await step(management, "seller-a", "credit", "credited");
  await step(management, "seller-a", "refund", "refund_recorded");
  active = guest;
  await tid(guest, "buyer-refresh").click();
  await expectPortion(guest, "seller-a", "refund_recorded");
  await expectPortion(guest, "seller-b", "receipted");
  await shot(guest, "fr-BE-partial-return");
  check(
    "Two seller portions processed independently. Return one unit of the second SKU, credit and test refund reference",
  );

  const detailApi = "**/api/commerce/orders/" + orderId;
  const beforeReceiptRead = commands.length;
  await guest.route(detailApi, async (route) => {
    const response = await route.fetch();
    assert.equal(response.status(), 200);
    const order = await response.json();
    const part = order.portions.find((row) => row.sellerId === "seller-a");
    assert.equal(part?.state, "refund_recorded");
    // Inject an inconsistent accounting projection into only this disposable
    // response. The loopback's actual refund and books stay unchanged.
    part.settledReturns = [{
      source: "accounting", round: 1, skuId: "TEST-C2", units: 1,
      itemsCents: 2000, shippingCents: 1, amountCents: 2000,
    }];
    await route.fulfill({ response, json: order });
  }, { times: 1 });
  await visit(guest, "/bestelling/" + orderId);
  await tid(guest, "server-order-id").waitFor();
  await tid(guest, "order-tools-unavailable").waitFor({ timeout: 5000 });
  assert.match(await tid(guest, "order-tools-unavailable").innerText(), /pas encore pu vérifier/iu);
  assert.match(await tid(guest, "server-payment").innerText(), /Vérification requise/iu);
  assert.equal(await tid(guest, "remaining-paid").count(), 0);
  assert.equal(await tid(guest, "print-summary").count(), 0);
  assert.equal(await tid(guest, "download-summary").count(), 0);
  assert.equal(await tid(guest, "server-order-id").innerText(), orderId);
  await shot(guest, "fr-BE-summary-withheld");
  await tid(guest, "buyer-refresh").click();
  await tid(guest, "download-summary").waitFor();
  assert.equal(await tid(guest, "order-tools-unavailable").count(), 0);
  assert.doesNotMatch(await tid(guest, "server-payment").innerText(), /Vérification requise/iu);
  assert.equal(commands.length, beforeReceiptRead);
  assert.equal(await tid(guest, "server-order-id").innerText(), orderId);
  check("A contradictory refund blocks only the downloadable buyer receipt; refreshing restores it without any order or financial action");

  const addressCheck = await newPage(390);
  await add(addressCheck, "prd_025", "b-bottle");
  await visit(addressCheck, "/afrekenen", "country=DE&lang=nl");
  await enterDetails(addressCheck);
  const oldQuote = tid(addressCheck, "quote-ready");
  await oldQuote.waitFor();
  const expiresAt = await oldQuote.locator("time").getAttribute("datetime");
  await addressCheck.clock.setFixedTime(new Date(Date.parse(expiresAt) + 1_000));
  await addressCheck.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await tid(addressCheck, "quote-error").waitFor();
  const nextPlace = tid(addressCheck, "place-order-button");
  assert.equal(await nextPlace.isDisabled(), true);
  assert.equal(await tid(addressCheck, "checkout-acceptTest").isChecked(), false);
  await addressCheck.clock.setFixedTime(new Date());
  await tid(addressCheck, "quote-retry").click();
  await oldQuote.waitFor();
  let extraPosts = 0;
  addressCheck.on("request", (r) => {
    if (r.method() === "POST" && r.url() === origin + "/api/commerce/orders") extraPosts++;
  });
  const field = (name) => tid(addressCheck, "checkout-" + name);
  await field("street").fill("Testweg");
  await field("houseNumber").fill("21");
  await field("addition").fill("A");
  await field("postalCode").fill("10115");
  await field("city").fill("Berlin");
  await field("email").fill("separate@example.test");
  await field("acceptTest").check();
  await field("country").selectOption("FR");
  await addressCheck.locator('[data-testid="quote-ready"][data-country="FR"]').waitFor();
  await inspectNotice(addressCheck,"fr");
  for (const name of ["street", "houseNumber", "addition", "postalCode", "city"])
    assert.equal(await field(name).inputValue(), "");
  assert.equal(await field("email").inputValue(), "separate@example.test");
  assert.equal(await field("acceptTest").isChecked(), false);
  await field("acceptTest").check();
  await nextPlace.click();
  await field("street-error").waitFor();
  await field("country").selectOption("DE");
  await addressCheck.locator('[data-testid="quote-ready"][data-country="DE"]').waitFor();
  await inspectNotice(addressCheck,"de");
  assert.equal(await field("street").inputValue(), "Testweg");
  assert.equal(await field("postalCode").inputValue(), "10115");
  assert.equal(await field("acceptTest").isChecked(), false);
  assert.equal(extraPosts, 0);
  check("On returning to checkout, an expired quote and a different country's address must be reconfirmed before any order");

  const exactOrderReads = [];
  const outage = async (route) => {
    exactOrderReads.push(route.request().method());
    if (exactOrderReads.length === 1)
      return route.fulfill({ status: 503, json: { error: "TEST_UNAVAILABLE" } });
    return route.continue();
  };
  await guest.route(detailApi, outage);
  await tid(guest, "buyer-refresh").click();
  const unavailableOrder = tid(guest, "buyer-order-read-unavailable");
  await unavailableOrder.waitFor({ timeout: 5000 });
  assert.match(await unavailableOrder.innerText(), /charger la commande/iu);
  assert.equal(await tid(guest, "server-order-id").count(), 0);
  assert.equal(await tid(guest, "print-summary").count(), 0);
  assert.equal(await tid(guest, "download-summary").count(), 0);
  assert.equal(await tid(guest, "guest-session-limit").count(), 0);
  assert.equal(commands.length, beforeReceiptRead);
  await tid(guest, "buyer-refresh").click();
  await tid(guest, "download-summary").waitFor();
  assert.equal(await unavailableOrder.count(), 0);
  assert.equal(await tid(guest, "server-order-id").innerText(), orderId);
  assert.deepEqual(exactOrderReads, ["GET", "GET"]);
  assert.equal(commands.length, beforeReceiptRead);
  await guest.unroute(detailApi, outage);
  check("When the current order cannot be read, stale details and receipt are withheld; one read-only retry restores the exact order.");

  const cancellation = await newPage(320);
  await add(cancellation, "prd_025", "b-bottle");
  await visit(cancellation, "/afrekenen", "country=DE");
  await enterDetails(cancellation);
  await tid(cancellation, "place-order-button").click();
  await expectPortion(cancellation, "seller-b", "reserved");
  assert.match(await tid(cancellation, "server-total").innerText(), /24[,.]95/);
  const cancellationId = await tid(cancellation, "server-order-id").innerText();
  await tid(cancellation, "server-cancel").click();
  await expectPortion(cancellation, "seller-b", "cancelled");
  await cancellation.reload();
  await expectPortion(cancellation, "seller-b", "cancelled");
  assert.equal(
    commands.filter(
      (c) => c.order === cancellationId && c.operation === "cancel",
    ).length,
    1,
  );
  await shot(cancellation, "de-DE-cancelled");
  check("Guest cancels a held unpaid order and the release is recorded once");

  const rejected = await newPage(390);
  await add(rejected, "prd_025", "a-bottle");
  await add(rejected, "prd_025", "b-bottle");
  await visit(rejected, "/afrekenen", "country=FR");
  await enterDetails(rejected);
  controllers.get("TEST-B").rejectNext = true;
  await tid(rejected, "place-order-button").click();
  await expectPortion(rejected, "seller-a", "cancelled");
  await expectPortion(rejected, "seller-b", "reservation_rejected");
  const rejectedId = await tid(rejected, "server-order-id").innerText();
  assert.equal(
    commands.filter((c) => c.order === rejectedId && c.operation === "cancel")
      .length,
    1,
  );
  assert.equal(
    await tid(rejected, "server-payment").getAttribute("data-status"),
    "not_started",
  );
  await shot(rejected, "fr-FR-unavailable");
  check(
    "One failed seller reservation compensates the other without a payment",
  );
  await stop();
  await start("separate");
  const separate = await newPage(390);
  await add(separate, "prd_024", "a-mat");
  await add(separate, "prd_025", "b-bottle");
  await tid(separate, "nav-cart").click();
  await tid(separate, "cart-separate").waitFor();
  assert.equal(await tid(separate, "cart-checkout-button").count(), 0);
  assert.match(
    await tid(separate, "cart-separate-total").innerText(),
    /49[,.]90/,
  );
  await shot(separate, "fr-BE-separate");
  await visit(separate, "/afrekenen");
  await tid(separate, "checkout-separate").waitFor();
  assert.equal(await tid(separate, "place-order-button").count(), 0);
  await tid(separate, "nav-cart").click();
  await tid(separate, "checkout-seller-seller-a").click();
  await enterDetails(separate);
  assert.match(await tid(separate, "checkout-total").innerText(), /24[,.]95/);
  await tid(separate, "place-order-button").click();
  await expectPortion(separate, "seller-a", "reserved");
  assert.equal(await tid(separate, "portion-seller-b").count(), 0);
  await tid(separate, "server-cancel").click();
  await expectPortion(separate, "seller-a", "cancelled");
  await tid(separate, "nav-cart").click();
  await tid(separate, "cart-seller-seller-b").waitFor();
  assert.equal(await tid(separate, "cart-seller-seller-a").count(), 0);
  check(
    "Separate checkout enforces one seller per order and preserves the second store in the basket across a policy restart",
  );
  await add(guest, "prd_025", "a-bottle");
  await tid(guest, "nav-cart").click();
  await tid(guest, "cart-line-a-bottle").waitFor();
  await tid(guest, "cart-total").waitFor();
  await visit(guest, "/bestelling/" + orderId);
  await tid(guest, "buyer-refresh").waitFor();
  active = admin;
  await refresh(admin);
  await tid(admin, "recall-control").locator("summary").click();
  await tid(guest, "buy-again-a-bottle").waitFor();
  await tid(guest, "buy-again-b-bottle").waitFor();
  await tid(admin, "recall-start-prd_025").click();
  await tid(admin, "recall-reason").selectOption("manufacturer");
  await tid(admin, "recall-confirm").click();
  await tid(admin, "recall-summary-prd_025").waitFor();
  assert.equal(await tid(admin, "recall-count-prd_025").innerText(), "1");
  assert.equal(await tid(admin, "recall-reads-prd_025").innerText(), "0");
  active = guest;
  await tid(guest, "buyer-refresh").click();
  const recall = tid(guest, "recall-notice-prd_025");
  await recall.waitFor();
  const blockedLines = async () => {
    for (const offer of ["a-bottle", "b-bottle"]) {
      assert.equal(await tid(guest, "buy-again-" + offer).count(), 0);
      await tid(guest, "recalled-line-" + offer).waitFor();
    }
    await tid(guest, "buy-again-a-mat").waitFor();
  };
  await blockedLines();
  await recall.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await shot(guest, "fr-BE-recall");
  assert.equal(await recall.count(), 1);
  await tid(guest, "nav-orders").click();
  const unread = tid(guest, "buyer-recall-count");
  assert.equal(await unread.innerText(), "1");
  await tid(guest, "buyer-recalls").evaluate((el) =>
    el.scrollIntoView({ block: "start" }),
  );
  await shot(guest, "fr-BE-safety-inbox");
  const api = "**/api/commerce/buyer-recalls";
  await guest.route(api, (route) =>
    route.fulfill({ status: 503, json: { error: "TEST_UNAVAILABLE" } }),
  );
  await tid(guest, "buyer-refresh").click();
  await tid(guest, "retry-recalls").waitFor();
  assert.equal(await unread.innerText(), "1");
  await guest.unroute(api);
  await tid(guest, "retry-recalls").click();
  await tid(guest, "retry-recalls").waitFor({ state: "detached" });
  await tid(guest, "buyer-next-recall").click();
  await guest.waitForURL((u) => u.pathname === "/bestelling/" + orderId);
  await recall.waitFor();
  await blockedLines();
  await tid(guest, "recall-read-prd_025").click();
  await tid(guest, "recall-acknowledged").waitFor();
  await guest.reload();
  await tid(guest, "recall-acknowledged").waitFor();
  await blockedLines();
  const dates = await tid(guest, "summary-recall")
    .locator("time")
    .evaluateAll((nodes) => nodes.map((n) => n.dateTime));
  assert.equal(dates.length, 2);
  assert.equal(dates[0], dates[1]);
  assert.ok(Number.isFinite(Date.parse(dates[0])));
  const [download] = await Promise.all([
    guest.waitForEvent("download"),
    tid(guest, "download-summary").click(),
  ]);
  const summary = JSON.parse(await readFile(await download.path(), "utf8"));
  assert.deepEqual(
    summary.lines.flatMap((line) => (line.recalledAt ? [line.recalledAt] : [])),
    dates,
  );
  assert.equal(summary.lines.filter((line) => !line.recalledAt).length, 1);
  assert.doesNotMatch(
    JSON.stringify(summary),
    /seenAt|manufacturer|productNotices|@example\.|postalCode/,
  );
  await tid(guest, "nav-orders").click();
  await tid(guest, "order-filters").waitFor();
  assert.equal(await tid(guest, "buyer-recalls").count(), 0);
  await blockedLines();
  await tid(guest, "nav-cart").click();
  const blockedCart = async () => {
    await tid(guest, "cart-line-error-a-bottle").waitFor();
    assert.equal(await tid(guest, "cart-checkout-button").isDisabled(), true);
    await tid(guest, "cart-blocked").waitFor();
    for (const id of [
      "cart-total",
      "cart-line-total-a-bottle",
      "free-shipping-hint",
    ])
      assert.equal(await tid(guest, id).count(), 0);
    assert.doesNotMatch(
      await tid(guest, "cart-line-a-bottle").innerText(),
      /€|EUR/,
    );
  };
  await blockedCart();
  await shot(guest, "fr-BE-recalled-cart");
  await guest.reload();
  await blockedCart();
  await tid(guest, "cart-remove-a-bottle").click();
  await tid(guest, "empty-cart").waitFor();
  check(
    "A recalled item stays removable after reload, with no checkout, zero price or free delivery promise",
  );
  check(
    "A buyer can find an unread recall across orders, retain it during an outage and remove both repurchase links while keeping the unaffected offer",
  );
  await refresh(admin);
  assert.equal(await tid(admin, "recall-reads-prd_025").innerText(), "1");
  await tid(admin, "recall-control").evaluate((el) =>
    el.scrollIntoView({ block: "center" }),
  );
  await shot(admin, "nl-NL-recall");
  await refresh(seller);
  assert.equal(await tid(seller, "recall-control").count(), 0);
  assert.ok(await tid(seller, "server-price-a-bottle").isDisabled());
  await visit(cancellation, "/product/prd_025", "country=DE");
  await tid(cancellation, "product-not-found").waitFor();
  await visit(cancellation, "/discover", "country=DE");
  await tid(cancellation, "product-link-prd_024").waitFor();
  assert.equal(await tid(cancellation, "product-link-prd_025").count(), 0);
  check(
    "One product recall across two sellers, one buyer acknowledgment after reload, zero notices on cancelled orders and the other product remains on sale",
  );
  assert.deepEqual(evidence.outbound, []);
  assert.deepEqual(evidence.errors, []);
  assert.deepEqual(
    evidence.accessibility.flatMap((c) => c.issues),
    [],
  );
  evidence.status = "PASS";
} catch (error) {
  evidence.status = "FAIL";
  if (active && !active.isClosed())
    await active
      .screenshot({ path: join(output, "failure.jpg"), quality: 90 })
      .catch(() => {});
  console.error(error.stack);
  process.exitCode = 1;
} finally {
  await Promise.allSettled(contexts.map((c) => c.close()));
  await browser?.close();
  await stop();
  if (receiver.listening) await new Promise((r) => receiver.close(r));
  await writeFile(
    join(output, "connected-result.json"),
    JSON.stringify(evidence, null, 2) + "\n",
  );
  await rm(dir, { recursive: true, force: true });
}
