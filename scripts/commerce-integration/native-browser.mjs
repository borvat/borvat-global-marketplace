/** Exercise the compiled shop against two fresh, isolated sites. No fake inventory or accounting transport. */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { isAbsolute, join } from "node:path";
import { checkImagesOn } from "./shop-navigation.mjs";

const tid = (scope, id) => scope.getByTestId(id);
const portion = (scope, state) =>
  scope
    .locator('[data-testid="portion-seller-a"][data-state="' + state + '"]')
    .waitFor();
const step = async (card, action, state) => {
  await tid(card, "step-seller-a-" + action).click();
  await portion(card, state);
};
const refresh = async (page) => {
  await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith("/api/commerce/offers") && r.ok(),
    ),
    tid(page, "operator-refresh").click(),
  ]);
  await page.locator('main[aria-busy="false"]').waitFor();
};
const login = async (page, origin, email, password) => {
  await page.goto(origin + "/workbench?country=NL");
  const form = tid(page, "server-login");
  await form.locator('input[name="email"]').fill(email);
  await form.locator('input[name="password"]').fill(password);
  await form.locator("button").click();
  await tid(page, "operator-refresh").waitFor();
};
function confirmDocuments(erp, refs) {
  assert.equal(erp.company, "TEST-A");
  assert.equal(erp.sales_order, refs.reserve.sales_order);
  assert.equal(erp.invoices.length, 2);
  assert.equal(erp.deliveries.length, 2);
  assert.equal(erp.payments.length, 2);
  const invoice = erp.invoices.find((x) => !x.is_return);
  const credit = erp.invoices.find((x) => x.is_return);
  assert.equal(invoice.name, refs.invoice.invoice);
  assert.equal(credit.return_against, invoice.name);
  assert.equal(credit.name, refs.credit.credit_note);
  assert.equal(Math.round(invoice.grand_total * 100), 6000);
  assert.equal(Math.round(credit.grand_total * 100), -2000);
  assert.ok(erp.invoices.every((x) => x.outstanding_amount === 0));
  const sent = erp.deliveries.find((x) => !x.is_return);
  const returned = erp.deliveries.find((x) => x.is_return);
  assert.equal(sent.name, refs.ship.delivery_note);
  assert.equal(returned.name, refs.return.return_note);
  assert.equal(returned.return_against, sent.name);
  for (const [type, cents, record] of [
    ["Receive", 6000, "receipt"],
    ["Pay", 2000, "refund"],
  ]) {
    const payment = erp.payments.find((x) => x.payment_type === type);
    assert.equal(payment.name, refs[record].payment_entry);
    assert.equal(Math.round(payment.paid_amount * 100), cents);
  }
  assert.equal(
    erp.stock_ledger
      .filter((x) => x.item_code === "TEST-C1")
      .reduce((n, x) => n + x.actual_qty, 0),
    -2,
  );
  assert.ok(
    erp.stock_ledger.some(
      (x) => x.warehouse === refs.return.warehouse && x.actual_qty === 1,
    ),
  );
  assert.match(refs.return.warehouse, /BORVAT Return Quarantine/);
  const balances = new Map();
  for (const row of erp.general_ledger) {
    const balance = balances.get(row.voucher_no) ?? 0;
    balances.set(
      row.voucher_no,
      balance + Math.round(row.debit * 100) - Math.round(row.credit * 100),
    );
  }
  for (const name of [
    invoice.name,
    credit.name,
    ...erp.payments.map((x) => x.name),
  ])
    assert.ok(balances.has(name));
  for (const cents of balances.values()) assert.equal(cents, 0);
  return {
    invoice: invoice.name,
    credit: credit.name,
    receipt: refs.receipt.payment_entry,
    refund: refs.refund.payment_entry,
    delivery: sent.name,
    physicalReturn: returned.name,
    quarantine: refs.return.warehouse,
    invoiceCents: 6000,
    creditCents: 2000,
    netUnits: -2,
    quarantineUnits: 1,
    balancedVouchers: [...balances.keys()].sort(),
  };
}

export async function nativeBuyerCycle({
  settings,
  origin,
  out,
  password,
  restart,
  getOrder,
  inspect,
  evidence,
}) {
  assert.match(origin, /^http:\/\/127\.0\.0\.1:[0-9]+$/);
  assert.ok(isAbsolute(settings.playwright) && isAbsolute(settings.executable));
  const { chromium } = createRequire(import.meta.url)(settings.playwright);
  const browser = await chromium.launch({
    executablePath: settings.executable,
    headless: true,
  });
  const defects = [];
  let stage = "start";
  const mark = (s) => {
    stage = s;
    evidence.stage = s;
  };
  const pageFor = async (width) => {
    const ctx = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(18000);
    await ctx.route("**/*", (route) => {
      if (new URL(route.request().url()).origin === origin)
        return route.continue();
      defects.push("outbound request");
      return route.abort();
    });
    page.on("pageerror", () => defects.push("page error at " + stage));
    page.on("console", (m) => {
      if (/hydration|hydrating|Minified React error/i.test(m.text()))
        defects.push("hydration at " + stage);
    });
    return page;
  };
  const shot = async (page, name, anchor) => {
    await page.evaluate(() => document.fonts.ready);
    await checkImagesOn(page);
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
      name + " overflow",
    );
    if (anchor)
      await anchor.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const file = "borvat-native-" + name + ".jpg";
    await page.screenshot({ path: join(out, file), quality: 92 });
    evidence.captures.push(file);
  };
  evidence.engine = browser.version();
  evidence.captures = [];
  evidence.checks = [];
  const pass = (value) => evidence.checks.push(value);
  try {
    mark("Dutch buyer checkout");
    const buyer = await pageFor(390);
    await buyer.goto(origin + "/discover");
    await tid(buyer, "product-link-native-product").click();
    assert.equal(await buyer.locator("html").getAttribute("lang"), "nl-NL");
    await tid(buyer, "product-price").waitFor();
    assert.match(await tid(buyer, "product-price").innerText(), /20[,.]00/);
    await tid(buyer, "product-qty-increase").click();
    await tid(buyer, "product-qty-increase").click();
    await tid(buyer, "add-to-cart-button").click();
    await tid(buyer, "add-to-cart-notice").waitFor();
    await tid(buyer, "nav-cart").click();
    await tid(buyer, "cart-checkout-button").click();
    await tid(buyer, "quote-ready").waitFor();
    assert.match(await tid(buyer, "checkout-total").innerText(), /60[,.]00/);
    await shot(buyer, "quote", tid(buyer, "quote-ready"));
    await tid(buyer, "fill-example").click();
    await tid(buyer, "checkout-acceptTest").check();
    await tid(buyer, "place-order-button").click();
    await portion(buyer, "reserved");
    const id = await tid(buyer, "server-order-id").innerText();
    assert.match(id, /^BVT-TEST-/);
    const card = (page) => tid(page, "server-order").filter({ hasText: id });
    assert.equal(
      await tid(buyer, "server-payment").getAttribute("data-status"),
      "not_started",
    );
    evidence.order = id;
    const saved = await getOrder(id);
    assert.equal(saved.totalCents, 6000);
    assert.equal(saved.shippingCents, 0);
    assert.equal(saved.lines[0].quantity, 3);
    const reserve = saved.portions[0].references.reserve;
    const first = await inspect(reserve.sales_order);
    assert.deepEqual(first.reservations, [reserve.reservation]);
    assert.equal(first.invoices.length, 0);
    evidence.salesOrder = reserve.sales_order;
    evidence.reservation = reserve.reservation;
    await shot(buyer, "reserved", tid(buyer, "server-payment"));
    pass(
      "Three TEST-C1 units, EUR60. Exact reservation on the native site, no invoice before simulated payment.",
    );
    mark("restart");
    await restart();
    await buyer.reload();
    await portion(card(buyer), "reserved");
    assert.equal(await tid(buyer, "server-order").count(), 1);
    assert.deepEqual(
      (await getOrder(id)).portions[0].references.reserve,
      reserve,
    );
    pass("Same browser, order and warehouse reference after restarting Nitro.");
    mark("seller and admin");
    const merchant = await pageFor(1440);
    const manager = await pageFor(1440);
    await login(merchant, origin, "a@example.test", password);
    await portion(card(merchant), "reserved");
    assert.equal(await tid(card(merchant), "step-seller-a-pick").count(), 0);
    await login(manager, origin, "admin@example.test", password);
    const adminCard = card(manager);
    await tid(adminCard, "simulate-payment").click();
    await adminCard.locator('[data-status="succeeded"]').waitFor();
    await refresh(merchant);
    mark("pick pack ship");
    for (const [action, state] of [
      ["pick", "picked"],
      ["pack", "packed"],
      ["ship", "shipped"],
    ])
      await step(card(merchant), action, state);
    await shot(merchant, "shipment", tid(card(merchant), "portion-seller-a"));
    pass("Seller picks, packs and books the delivery after test payment.");
    mark("receipt");
    await refresh(manager);
    await step(adminCard, "invoice", "invoiced");
    await step(adminCard, "receipt", "receipted");
    await tid(buyer, "buyer-refresh").click();
    await portion(buyer, "receipted");
    const settled = await inspect(reserve.sales_order);
    assert.equal(settled.invoices.length, 1);
    assert.equal(settled.invoices[0].outstanding_amount, 0);
    assert.equal(settled.payments.length, 1);
    pass("One native invoice and one reconciled test receipt.");
    mark("return notice");
    await tid(buyer, "request-return-seller-a").locator("summary").click();
    await tid(buyer, "notice-units-seller-a").fill("1");
    await tid(buyer, "notice-send-seller-a").click();
    await tid(buyer, "notice-seller-a").waitFor();
    await refresh(merchant);
    await tid(card(merchant), "see-return-seller-a").click();
    await tid(card(merchant), "seen-seller-a").waitFor();
    const seen = await inspect(reserve.sales_order);
    assert.equal(seen.invoices.length, 1);
    assert.equal(seen.deliveries.length, 1);
    pass(
      "Buyer and seller exchange a return notice without issuing a credit or moving stock.",
    );
    mark("native partial credit");
    await refresh(manager);
    await tid(adminCard, "seen-seller-a").waitFor();
    assert.equal(
      await tid(adminCard, "return-count-seller-a").inputValue(),
      "1",
    );
    await step(adminCard, "return", "returned");
    await step(adminCard, "credit", "credited");
    await step(adminCard, "refund", "refund_recorded");
    await tid(buyer, "buyer-refresh").click();
    await portion(buyer, "refund_recorded");
    await shot(buyer, "partial-return", tid(buyer, "portion-seller-a"));
    const complete = await getOrder(id);
    assert.equal(complete.payment.mode, "simulator-no-provider");
    const refs = complete.portions[0].references;
    const erp = await inspect(reserve.sales_order);
    evidence.reconciliation = confirmDocuments(erp, refs);
    pass(
      "One of three units returned to quarantine. EUR20 linked credit, accounting refund and individually balanced vouchers. No PSP.",
    );
    mark("rendered document references");
    const docs = tid(adminCard, "documents-seller-a");
    await docs.locator("summary").click();
    for (const [field, value] of [
      ["reserve-reservation", reserve.reservation],
      ["invoice-invoice", refs.invoice.invoice],
      ["credit-credit_note", refs.credit.credit_note],
      ["refund-payment_entry", refs.refund.payment_entry],
    ])
      assert.equal(
        await docs.locator('[data-field="' + field + '"]').innerText(),
        value,
      );
    await shot(
      manager,
      "documents",
      docs.locator('[data-field="credit-credit_note"]'),
    );
    pass(
      "The workbench displays the native reservation, invoice, credit and refund entry exactly.",
    );
    assert.deepEqual(defects, []);
    mark("complete");
    evidence.status = "PASS";
  } catch (error) {
    // Capture the failing test position without logging UI contents or login input.
    evidence.errorType = error.name;
    evidence.failedAt =
      error.stack?.match(/native-browser[.]mjs:[0-9]+:[0-9]+/)?.[0] ??
      "unknown";
    if (error.name === "AssertionError") evidence.operator = error.operator;
    throw error;
  } finally {
    await browser.close();
  }
}
