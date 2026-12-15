/** One buyer, the selling shop, its independent reviewer and a second shop.
 * Confirm the two physical pieces and two refunds independently of screen copy. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { propose, decide, cents } from "./delivery-browser.mjs";
const find = (p, id) => p.getByTestId(id);
const focus = (l) => l.evaluate((el) => el.scrollIntoView({ block: "center" }));
const download = async (page, button) => {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    button.click(),
  ]);
  return JSON.parse(await readFile(await download.path(), "utf8"));
};
export async function repeatReturns({
  tab,
  origin,
  signIn,
  shot,
  stock,
  pot,
  pass,
  out,
  watch,
}) {
  const buyer = await tab(360),
    seller = await signIn("demo-b", 390),
    admin = await signIn("admin", 1280);
  watch(seller);
  await propose(seller, "DE", "regional");
  watch(admin);
  await find(admin, "operator-refresh").click();
  await decide(admin, "DE", "regional");
  watch(buyer);
  const available = await stock();
  await buyer.goto(origin + "/product/prd_006?country=DE&lang=de&offer=" + pot);
  await find(buyer, "add-to-cart-button").click();
  await find(buyer, "add-to-cart-notice").waitFor();
  await find(buyer, "nav-cart").click();
  await find(buyer, "cart-qty-" + pot + "-increase").click();
  assert.equal(await cents(buyer, "cart-total"), 6345);
  await find(buyer, "cart-checkout-button").click();
  await find(buyer, "fill-example").click();
  await find(buyer, "shipping-express").check();
  await buyer
    .locator(
      '[data-testid="quote-ready"][data-method=express][data-country=DE]',
    )
    .waitFor();
  assert.equal(await cents(buyer, "checkout-total"), 6695);
  await find(buyer, "checkout-acceptTest").check();
  await find(buyer, "place-order-button").click();
  const id = await find(buyer, "server-order-id").innerText();
  const card = (p) => find(p, "server-order").filter({ hasText: id });
  const at = async (p, state) =>
    card(p)
      .locator('[data-testid="portion-demo-b"][data-state="' + state + '"]')
      .waitFor();
  const refresh = async (p, state) => {
    watch(p);
    await p.reload();
    await at(p, state);
  };
  const control = (p, op) => find(card(p), op + "-demo-b");
  const step = async (action, state) => {
    watch(seller);
    await find(card(seller), "step-demo-b-" + action).click();
    await at(seller, state);
  };
  await at(buyer, "reserved");
  assert.equal(await stock(), available - 2);
  const other = await signIn("demo-a", 1024);
  await find(other, "operator-refresh").waitFor();
  assert.equal(await card(other).count(), 0);
  await refresh(admin, "reserved");
  await find(card(admin), "simulate-payment").click();
  await card(admin)
    .locator('[data-testid="server-payment"][data-status="succeeded"]')
    .waitFor();
  await refresh(seller, "reserved");
  for (const [a, s] of [
    ["pick", "picked"],
    ["pack", "packed"],
    ["ship", "shipped"],
    ["invoice", "invoiced"],
    ["receipt", "receipted"],
  ])
    await step(a, s);
  const credits = [];
  for (const round of [1, 2]) {
    watch(buyer);
    await refresh(buyer, round === 1 ? "receipted" : "refund_recorded");
    const open = control(buyer, "request-return");
    await open.locator("summary").click();
    const units = control(buyer, "notice-units");
    assert.equal(await units.getAttribute("max"), round === 1 ? "2" : "1");
    if (round === 2) {
      assert.equal(await cents(card(buyer), "remaining-paid"), 3845);
      assert.match(await open.innerText(), /Weitere Rücksendung/);
      await units.fill("2");
      assert.ok(await control(buyer, "notice-send").isDisabled());
      await units.fill("1");
      await focus(open);
      await shot(buyer, "de-DE-return-remainder");
    }
    await control(buyer, "notice-send").click();
    if (round === 1) await control(buyer, "notice").waitFor();
    else await at(buyer, "return_requested");
    await refresh(seller, round === 1 ? "receipted" : "return_requested");
    await control(seller, "see-return").click();
    await control(seller, "seen").waitFor();
    assert.equal(
      await control(seller, "return-count").getAttribute("max"),
      round === 1 ? "2" : "1",
    );
    await step("return", "returned");
    if (round === 2) {
      const previous = find(card(seller), "inspection-demo-b-1");
      assert.equal(await previous.getAttribute("data-state"), "quarantine");
      const current = control(seller, "inspection");
      await current.locator('input[value="held"]').check();
      await previous.locator('input[value="released"]').check();
      assert.ok(await current.locator('input[value="held"]').isChecked());
      await focus(previous);
      await shot(seller, "nl-NL-hold-earlier");
      await previous.getByRole("button").click();
      await card(seller)
        .locator('[data-testid="inspection-demo-b-1"][data-state=released]')
        .waitFor();
      assert.equal(await stock(), available - 1);
      assert.equal(await current.getAttribute("data-state"), "quarantine");
      assert.ok(await current.locator('input[value="held"]').isChecked());
      await current.getByRole("button").click();
      await card(seller)
        .locator('[data-testid="inspection-demo-b"][data-state=held]')
        .waitFor();
      assert.equal(await stock(), available - 1);
      pass(
        "After a second notice only one piece is eligible. A later inspection can release the first piece while the second remains held.",
      );
    }
    await step("credit", "credited");
    await refresh(admin, "credited");
    const proof = control(admin, "provider-refund");
    assert.equal(await proof.getAttribute("data-state"), "ready");
    const amount = await cents(card(admin), "refund-value-demo-b");
    assert.equal(amount, round === 1 ? 2850 : 3495);
    credits.push(amount);
    assert.ok(await proof.getByRole("button").isDisabled());
    await proof.getByRole("checkbox").check();
    await proof.getByRole("button").click();
    await card(admin)
      .locator('[data-testid="provider-refund-demo-b"][data-state=confirmed]')
      .waitFor();
    await refresh(seller, "credited");
    await step("refund", "refund_recorded");
  }
  await refresh(seller, "refund_recorded");
  assert.equal(
    await find(card(seller), "inspection-demo-b-1").getAttribute("data-state"),
    "released",
  );
  assert.equal(
    await control(seller, "inspection").getAttribute("data-state"),
    "held",
  );
  await find(card(seller), "documents-demo-b-1").locator("summary").click();
  const prior = await card(seller)
    .locator(
      '[data-testid="documents-demo-b-1"] [data-field="credit-reference"]',
    )
    .innerText();
  const calc = control(seller, "calculation");
  assert.equal(await calc.getAttribute("data-state"), "matched");
  await calc.locator(":scope > summary").click();
  const result = await download(
    seller,
    control(seller, "download-calculation"),
  );
  assert.equal(result.invoiceCents, 6695);
  assert.equal(result.creditCents, 6345);
  assert.deepEqual(result.creditReferences, [prior, result.credit]);
  assert.equal(result.creditShippingCents, 645);
  assert.equal(result.reversedFeeCents, 570);
  assert.equal(result.netFeeCents, 0);
  assert.equal(result.residualCents, 350);
  assert.doesNotMatch(
    JSON.stringify(result),
    /provider|payment|@|phone|address|postalCode|rf_[a-z0-9]{32}/i,
  );
  await refresh(buyer, "refund_recorded");
  assert.equal(await control(buyer, "request-return").count(), 0);
  assert.equal(await cents(card(buyer), "remaining-paid"), 350);
  const earlier = control(buyer, "earlier");
  assert.equal(await earlier.locator("li").count(), 1);
  assert.equal(await earlier.locator("button").count(), 0);
  assert.equal(await earlier.locator("details").count(), 0);
  assert.equal(
    await earlier.locator("[data-cents]").getAttribute("data-cents"),
    "2850",
  );
  await focus(earlier);
  await shot(buyer, "de-DE-repeat-returns");
  const summary = await download(buyer, find(buyer, "download-summary"));
  assert.equal(summary.lines[0].returnRequested, 2);
  assert.equal(summary.afterRefundCents, 350);
  assert.equal(summary.refundedCents, 6345);
  assert.deepEqual(
    summary.refunds.map((r) => [
      r.round,
      r.itemsCents,
      r.shippingCents,
      r.amountCents,
      r.source,
    ]),
    [
      [1, 2850, 0, 2850, "simulator"],
      [2, 2850, 645, 3495, "simulator"],
    ],
  );
  assert.doesNotMatch(
    JSON.stringify(summary),
    /reference|provider|@|phone|address|checkout|postalCode|rf_[a-z0-9]{32}/i,
  );
  try {
    await buyer.emulateMedia({ media: "print" });
    const paper = find(buyer, "order-paper");
    await paper.waitFor();
    await buyer.evaluate(() => document.fonts.ready);
    const amounts = await paper.locator(".bv-credit-row").evaluateAll((rows) =>
      rows.map((row) => {
        const dd = row.querySelector("dd");
        const amount = dd.querySelector("bdi");
        return {
          text: amount.innerText,
          lines: amount.getClientRects().length,
          nowrap: getComputedStyle(dd).whiteSpace,
          detail: getComputedStyle(row.querySelector("small")).display,
        };
      }),
    );
    assert.deepEqual(
      amounts.map((r) => [
        r.text.replace(/\s/g, ""),
        r.lines,
        r.nowrap,
        r.detail,
      ]),
      [
        ["-28,50€", 1, "nowrap", "block"],
        ["-34,95€", 1, "nowrap", "block"],
      ],
    );
    const text = await paper.innerText();
    assert.match(text, /Rücksendung 1/);
    assert.match(text, /Rücksendung 2/);
    assert.match(text, /3,50/);
    const pdf = await buyer.pdf({
      path: join(out, "de-DE-repeat-returns-summary.pdf"),
      format: "A4",
      preferCSSPageSize: true,
      printBackground: true,
    });
    assert.ok(pdf.length > 6000);
  } finally {
    await buyer.emulateMedia({ media: "screen" });
  }
  for (const [lang, width, label] of [
    ["fr", 320, "Retours précédents"],
    ["nl", 768, "Eerdere retouren"],
    ["ar", 390, "المرتجعات السابقة"],
  ]) {
    await buyer.setViewportSize({ width, height: 900 });
    await buyer.goto(origin + "/bestelling/" + id + "?country=DE&lang=" + lang);
    await at(buyer, "refund_recorded");
    assert.equal(await earlier.getAttribute("aria-label"), label);
    await focus(earlier);
    await shot(buyer, lang + "-DE-repeat-returns-" + width);
  }
  pass(
    "German order with two returns retains only the EUR 3.50 express upgrade. The buyer's print, redacted download and shop calculation agree on two credit amounts and one delivery reversal.",
  );
  return {
    country: "DE",
    orderCents: 6695,
    credits,
    remainingCents: 350,
    initialUnits: available,
    finalUnits: await stock(),
  };
}
