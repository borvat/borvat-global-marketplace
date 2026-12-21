/** Exercise the real compiled connected shop inside the extracted test package. */
import assert from "node:assert/strict";
import { scanPacks } from "./pack-check-browser.mjs";
import { inspectInvoiceWeek } from "./invoice-pricing-browser.mjs";
import { readFile } from "node:fs/promises";
async function tradeoffs({ origin, tab, pass, shot }) {
  const nl = await tab(1280);
  const el = (page, id) => page.getByTestId(id);
  const money = async (page, id) =>
    Number(
      (await el(page, id).innerText())
        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
        .replace(/\D/g, ""),
    );
  async function add(page, product, offer, query) {
    await page.goto(
      origin + "/product/" + product + "?" + query + "&offer=" + offer,
    );
    await el(page, "add-to-cart-button").click();
    await el(page, "add-to-cart-notice").waitFor();
  }
  const bottle = "demo-offer-25",
    pot = "demo-offer-6-medium";
  for (const [product, offer] of [
    ["prd_006", pot],
    ["prd_025", bottle],
  ])
    await add(nl, product, offer, "country=NL&lang=nl");
  await el(nl, "nav-cart").click();
  await el(nl, "priority-together").waitFor();
  assert.equal(await money(nl, "cart-separate-total"), 3990);
  assert.equal(await el(nl, "basket-option").count(), 0);
  await el(nl, "priority-together").scrollIntoViewIfNeeded();
  await shot(nl, "nl-NL-shops");
  await el(nl, "review-together").click();
  assert.deepEqual(
    await el(nl, "switch-shops").locator("td").allTextContents(),
    ["2", "1"],
  );
  assert.equal(await money(nl, "switch-after"), 5090);
  assert.equal(await money(nl, "switch-difference"), 1100);
  assert.match(await el(nl, "switch-difference").innerText(), /extra/);
  await el(nl, "switch-confirm").click();
  await el(nl, "switch-success").waitFor();
  assert.equal(await money(nl, "cart-total"), 5090);
  await el(nl, "switch-undo").click();
  await el(nl, "switch-restored").waitFor();
  assert.equal(await money(nl, "cart-separate-total"), 3990);
  await nl.context().close();
  pass(
    "Fewer shops is optional. The comparison shows two orders becoming one for an extra EUR 11 including shipping. Undo restores both.",
  );
  const locales = [];
  for (const [lang, width] of [
    ["fr", 320],
    ["nl", 1120],
    ["de", 390],
    ["en", 820],
    ["ar", 390],
  ]) {
    const p = await tab(width);
    const item = (id) => el(p, id);
    await p.clock.setFixedTime(new Date("2026-12-14T09:00:00Z"));
    await add(p, "prd_025", bottle, "country=BE&lang=" + lang);
    await item("nav-cart").click();
    await item("priority-earlier").waitFor();
    assert.equal(await money(p, "cart-total"), 795);
    assert.equal(await item("basket-option").count(), 0);
    await item("priority-earlier").scrollIntoViewIfNeeded();
    await shot(p, lang + "-BE-speed");
    await item("review-earlier").click();
    await item("switch-arrival").waitFor();
    assert.equal(await money(p, "switch-after"), 1000);
    assert.equal(await money(p, "switch-difference"), 205);
    assert.deepEqual(
      await item("switch-arrival")
        .locator("time")
        .evaluateAll((nodes) => nodes.map((el) => el.dateTime)),
      ["2026-12-18", "2026-12-17"],
    );
    const dialog = item("switch-comparison");
    assert.ok(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await shot(p, lang + "-BE-comparison");
    if (lang === "fr") {
      // The buyer opens the sheet before the cutoff but decides after it.
      await p.clock.setFixedTime(new Date("2026-12-14T15:15:00Z"));
      await item("switch-confirm").click();
      await dialog.getByRole("alert").waitFor();
      assert.equal(await item("cart-line-" + bottle).count(), 1);
      assert.equal(await item("switch-success").count(), 0);
      await item("switch-cancel").click();
      await p.reload();
      await item("cart-line-" + bottle).waitFor();
      assert.equal(await item("priority-earlier").count(), 0);
    } else {
      await item("switch-confirm").click();
      await item("switch-success").waitFor();
      await item("cart-line-bottle-demo-c").waitFor();
      assert.equal(await money(p, "cart-total"), 1000);
      await item("switch-undo").click();
      await item("switch-restored").waitFor();
      assert.equal(await money(p, "cart-total"), 795);
    }
    await p.context().close();
    locales.push(lang);
  }
  pass(
    "Earlier standard arrival with an explicit EUR 2.05 premium in five languages. A changed cutoff prevents confirmation and leaves the original basket intact.",
  );
  return locales;
}

export async function merchantJourney({
  signIn,
  origin,
  shot,
  pass,
  watch,
  tab,
}) {
  const priorityLocales = await tradeoffs({ origin, tab, pass, shot });
  const page = await signIn("demo-a", 1440);
  const el = (id) => page.getByTestId(id);
  const nav = async (k) => el("desk-nav-" + k).click();
  const desk = async (p) =>
    p.evaluate(async () => {
      const r = await fetch("/api/commerce/merchant-desk");
      return { code: r.status, data: await r.json() };
    });
  await el("merchant-today").waitFor();
  const { code, data } = await desk(page);
  assert.equal(code, 200);
  const s = data.summary;
  assert.equal(s.basis, "customer-delivery");
  assert.equal(s.upcomingCents, 5000);
  assert.equal(s.heldCents, 5000);
  assert.equal(s.paidCents, 5000);
  assert.equal(s.awaitingCents, 1000);
  assert.equal(s.weeks[1].count, 20);
  assert.equal(s.weeks[1].grossCents, 10000);
  assert.equal(s.next, "2026-12-16");
  assert.equal(s.claims[0].deadline, Date.parse("2026-12-30T11:00Z"));
  assert.equal(await el("server-order").count(), 0);
  assert.match(await el("payout-next").innerText(), /50,00/);
  assert.match(await el("desk-reserved").innerText(), /50,00/);
  assert.match(await el("desk-waiting").innerText(), /10,00/);
  await shot(page, "nl-NL-desk");
  pass(
    "20 orders confirmed delivered, 100 EUR due on the second Wednesday, 50 EUR held against an older paid order, 10 EUR in an undelivered order excluded.",
  );
  await nav("simulator");
  await el("practice").waitFor();
  await el("choose-atPoint").click();
  assert.equal(await el("calc-due").count(), 0);
  assert.match(await el("payout-next").innerText(), /0,00/);
  await el("choose-monday").click();
  await el("scenario").selectOption("noTicket");
  assert.match(await el("payout-next").innerText(), /100,00/);
  assert.match(await el("payout-day").innerText(), /23 dec/);
  await el("choose-sunday").click();
  await el("split-orders").click();
  await el("split-count").fill("5");
  await el("scenario").selectOption("open");
  assert.match(await el("payout-next").innerText(), /25,00/);
  assert.match(await el("calc-later").innerText(), /25,00/);
  await el("practice").scrollIntoViewIfNeeded();
  await shot(page, "nl-NL-practice");
  await el("payout-open").click();
  await el("merchant-finance").waitFor();
  assert.match(await el("impact-next").innerText(), /50,00/);
  assert.equal(await el("impact-later").count(), 0);
  await el("week-2026-12-23").locator("summary").click();
  await el("week-2026-12-23").locator(".md-entries button").first().click();
  assert.equal(await el("trace-due").getAttribute("dateTime"), "2026-12-23");
  assert.match(await el("receipt-trace").innerText(), /TEST-EXAMPLE/);
  assert.equal(await el("server-order").count(), 0);
  await el("practice-list").click();
  await el("practice-back").click();
  assert.equal(await el("split-count").inputValue(), "5");
  await el("split-count").fill("15");
  await el("payout-open").click();
  assert.match(await el("impact-next").innerText(), /25,00/);
  assert.match(await el("impact-later").innerText(), /25,00/);
  assert.equal(await el("impact-uncovered").count(), 0);
  await el("hold-impact").scrollIntoViewIfNeeded();
  await shot(page, "nl-practice-split-impact");
  await el("practice-back").click();
  await el("old-amount").fill("120,00");
  await el("payout-open").click();
  assert.match(await el("impact-next").innerText(), /25,00/);
  assert.match(await el("impact-later").innerText(), /75,00/);
  assert.match(await el("impact-uncovered").innerText(), /20,00/);
  await el("hold-impact").scrollIntoViewIfNeeded();
  await shot(page, "nl-practice-uncovered");
  await el("practice-back").click();
  await el("scenario").selectOption("day20");
  await el("payout-open").click();
  assert.match(await el("payout-next").innerText(), /100,00/);
  assert.equal(await el("hold-impact").count(), 0);
  assert.equal(await el("week-2026-12-02").locator("time").count(), 0);
  for (const due of ["2026-12-16", "2026-12-23"])
    assert.equal(
      await el("week-" + due)
        .locator("time")
        .getAttribute("dateTime"),
      "2026-12-30",
    );
  await el("desk-weeks").scrollIntoViewIfNeeded();
  await shot(page, "nl-practice-carried");
  await el("practice-back").click();
  pass(
    "Release on day twenty preserves both original due dates and includes only the uncovered earnings on 30 December. A fully paid week has no new payout date.",
  );
  pass(
    "Deferring 15 of 20 receipts splits an older EUR 50 hold equally between the two Wednesdays. A EUR 120 hold leaves only EUR 20 uncovered.",
  );
  await nav("overview");
  await el("merchant-today").waitFor();
  const afterPractice = (await desk(page)).data.summary;
  for (const key of [
    "weeks",
    "deliveries",
    "claims",
    "transfers",
    "upcomingCents",
    "heldCents",
    "awaitingCents",
  ])
    assert.deepEqual(afterPractice[key], s[key]);
  assert.match(await el("payout-next").innerText(), /50,00/);
  pass(
    "The calculator models pickup, the following Monday and a two-week split in its own example. Returning to the shop restores the unchanged order, claim, transfer and payout facts.",
  );
  await el("payout-open").click();
  await el("merchant-finance").waitFor();
  await shot(page, "nl-NL-payout");
  await el("transfer-history").locator("summary").click();
  assert.match(await el("transfer-history").innerText(), /TEST-DEC02/);
  const download = page.waitForEvent("download");
  await el("desk-download").click();
  const file = await download;
  const csv = await readFile(await file.path(), "utf8");
  const exported = csv.trim().split("\n");
  assert.equal(exported.length, 25);
  assert.equal(
    exported.filter((line) => line.startsWith("delivery,")).length,
    22,
  );
  assert.equal(exported.filter((line) => line.startsWith("claim,")).length, 1);
  assert.equal(
    exported.filter((line) => line.startsWith("transfer,")).length,
    1,
  );
  assert.equal(
    exported.filter((line) => line.includes(",2026-12-16,matched,")).length,
    20,
  );
  assert.doesNotMatch(csv, /firstName|email|address|@|demo-b/i);
  assert.match(csv, /TEST-DEC02/);
  assert.ok(exported.every((r) => r.split(",").length === 18));
  assert.equal(
    exported.find((line) => line.startsWith("claim,")).split(",")[15],
    "5000",
  );
  assert.ok(
    exported.some((line) =>
      line.endsWith(",2026-12-06,2026-12-07T11:00:00.000Z\r"),
    ),
  );
  const sample = s.deliveries.find((p) => p.reportedAt !== undefined);
  assert.equal(sample.due, "2026-12-16");
  await el("trace-search").fill(sample.parcel.toLowerCase());
  assert.equal(
    await el("trace-reported").getAttribute("dateTime"),
    "2026-12-07T11:00:00.000Z",
  );
  await el("receipt-trace").scrollIntoViewIfNeeded();
  await shot(page, "nl-NL-late-proof");
  assert.equal(await el("trace-due").getAttribute("dateTime"), "2026-12-16");
  await el("trace-search").fill("#" + s.claims[0].id);
  await el("receipt-trace").scrollIntoViewIfNeeded();
  assert.equal(await el("trace-due").getAttribute("dateTime"), "2026-12-02");
  await shot(page, "nl-NL-claim-proof");
  await el("trace-search").fill(
    s.deliveries.find((p) => p.receivedAt === null).order,
  );
  assert.equal(await el("trace-due").count(), 0);
  assert.match(await el("receipt-trace").innerText(), /Nog niet ontvangen/);
  await el("trace-clear").click();
  await el("week-2026-12-16").locator("summary").click();
  const line = el("week-2026-12-16").locator(".md-entries button").first();
  await line.click();
  await el("server-order").waitFor();
  assert.equal(await el("server-order").count(), 1);
  const pageId = await el("server-order-id").innerText();
  assert.equal(await el("trace-due").getAttribute("dateTime"), "2026-12-16");
  assert.ok(
    s.deliveries.some((d) => d.due === "2026-12-16" && d.order === pageId),
  );

  pass(
    "Downloaded a scoped itemised CSV and opened the exact order from its parcel without other orders.",
  );
  await nav("overview");
  await el("desk-task-return").click();
  await page.waitForFunction(
    (id) =>
      document.querySelector('[data-testid="server-order-id"]')?.textContent ===
      id,
    s.claims[0].order,
  );
  await nav("overview");
  await el("desk-task-dispatch").click();
  await el("step-demo-a-pick").waitFor();
  assert.equal(await el("trace-due").count(), 0);
  assert.equal(
    await el("server-order-id").innerText(),
    s.deliveries.find((p) => p.receivedAt === null).order,
  );
  pass("One click on each pending task takes the shop to the relevant order.");
  await nav("invoices");
  await el("merchant-register").waitFor();
  await inspectInvoiceWeek(page, { full: true, exportCsv: true });
  await shot(page, "nl-NL-weekly-issues");
  await el("invoice-rates").locator("summary").click();
  await el("invoice-checks").locator("summary").click();
  await shot(page, "nl-NL-invoice-checks");
  pass(
    "The selected week reconciles twenty verified originals to exactly seventy cents in the test CSV. Filtering hides the full export.",
  );
  const beforeIssuer = await page.evaluate(
    async () =>
      (await (await fetch("/api/commerce/merchant-invoicing")).json()).usage,
  );
  assert.equal(beforeIssuer.state, "ready");
  assert.deepEqual(
    beforeIssuer.weeks.map((x) => [x.quantity, x.feeCents]),
    [
      [0, 0],
      [20, 70],
      [1, 0],
    ],
  );
  assert.equal(
    await el("active-issuer").getAttribute("data-mode"),
    "delegated",
  );
  await el("issuer-seller").check();
  assert.ok(await el("issuer-save").isDisabled());
  await el("issuer-consent").check();
  await shot(page, "nl-NL-invoice-choice");
  await el("issuer-save").click();
  await page
    .locator('[data-testid="active-issuer"][data-mode="seller"]')
    .waitFor();
  await el("invoice-filter").fill(s.claims[0].order);
  assert.equal(await el("invoice-row").count(), 1);
  assert.equal(
    await el("invoice-row").getAttribute("data-source"),
    "delegated",
  );
  await el("invoice-row").click();
  await el("invoice-document").locator("summary").click();
  const documentDownload = page.waitForEvent("download");
  await el("invoice-download").click();
  const text = await readFile(await (await documentDownload).path(), "utf8");
  assert.ok(text.includes("TEST-ACCOUNTING-INV-"));
  assert.ok(text.includes(s.claims[0].order));
  assert.doesNotMatch(text, /firstName|email|address|@|demo-b/i);
  assert.deepEqual(
    await page.evaluate(
      async () =>
        (await (await fetch("/api/commerce/merchant-invoicing")).json()).usage,
    ),
    beforeIssuer,
  );
  const afterDownload = (await desk(page)).data.summary;
  for (const key of ["upcomingCents", "heldCents", "paidCents"])
    assert.equal(afterDownload[key], s[key]);
  pass(
    "Twenty delegated issues in the old week illustrate seventy cents. Changing the issuer and downloading a document add no fee, and payouts remain untouched.",
  );
  pass(
    "Source choice requires confirmation. A prior delegated invoice retains its source and is downloadable from the exact order.",
  );
  await nav("picking");
  assert.equal(await el("pick-units").innerText(), "2");
  await scanPacks(page);
  await shot(page, "nl-NL-picking");
  const loadPick = page.waitForEvent("download");
  await el("pick-download").click();
  const pickText = await readFile(await (await loadPick).path(), "utf8");
  assert.match(
    pickText,
    /sku:sku-prd_025,gtin:02098406000050,1,BVT-TEST-.*?,1,2,2,/,
  );
  assert.doesNotMatch(pickText, /firstname|email|address|@|demo-b|price/i);
  await el("pick-order").click();
  await el("step-demo-a-pick").waitFor();
  await nav("products");
  await el("stock-search").fill("2098406000050");
  assert.equal(await el("stock-units").innerText(), "28");
  await el("stock-search").fill("02098406000050");
  assert.equal(await el("stock-units").innerText(), "28");
  await shot(page, "nl-NL-stock");
  await el("stock-low").click();
  assert.equal(await el("stock-item").count(), 0);
  await el("stock-search").fill("");
  for (const n of await el("stock-packs").allTextContents()) assert.ok(+n <= 5);
  await el("stock-tab-productOffers").click();
  await el("match-copy").click();
  assert.equal(
    await el("match-code").inputValue(),
    await el("label-gtin").innerText(),
  );
  assert.equal(await el("match-price").inputValue(), "");
  assert.ok(
    await el("match-price").evaluate((el) => el === document.activeElement),
  );
  pass(
    "Pick list contains only two paid units without buyer data. EAN-13 and GTIN-14 find the same reserved-adjusted stock. A test label fills the draft and keeps price and submission manual.",
  );
  await el("stock-tab-productPrices").click();
  await el("price-new").click();
  await el("paste-open").click();
  await el("paste-list").fill("2098406000050\t5,35\n02098406000050\t5,36");
  await el("paste-review").click();
  assert.match(await el("paste-error").innerText(), /Rij 2/);
  assert.equal(await el("price-submit").count(), 0);
  await el("paste-list").fill("2098406000050\t5,35\nsku-prd_015\t71.99");
  await el("paste-review").click();
  assert.equal(await el("price-changes").locator("li").count(), 2);
  await el("price-changes").scrollIntoViewIfNeeded();
  await shot(page, "nl-NL-price-paste");
  await el("price-submit").click();
  await el("price-request-demo-a").waitFor();
  const observing = await page.context().newPage();
  await observing.goto(origin + "/workbench?country=NL");
  await observing.getByTestId("claim-release").waitFor();
  const admin = await signIn("admin", 1280);
  watch(admin);
  const accept = admin.getByTestId("price-accept-demo-a");
  assert.ok(await accept.isDisabled());
  await admin.getByTestId("price-check-demo-a").check();
  await accept.click();
  await admin
    .getByTestId("price-request-demo-a")
    .waitFor({ state: "detached" });
  const review = admin.getByTestId("operator-review");
  await review.locator("summary").click();
  assert.equal(await review.locator("article").count(), 6);
  assert.match(
    await admin.getByTestId("operator-shop-demo-a").innerText(),
    /50,00/,
  );
  assert.doesNotMatch(
    await admin.getByTestId("operator-shop-demo-b").innerText(),
    /50,00/,
  );
  await review.scrollIntoViewIfNeeded();
  await shot(admin, "nl-NL-merchant-review");
  await admin.getByTestId("return-evidence-demo-a").click();
  await admin.getByTestId("return-scan").click();
  await admin.getByTestId("return-scan-proof").waitFor();
  await observing.bringToFront();
  await observing
    .locator('[data-testid="desk-claims"] [data-state="transit"]')
    .waitFor({ timeout: 15000 });
  assert.equal(await observing.getByTestId("claim-release").count(), 0);
  await observing.close();
  const afterScan = await desk(page);
  assert.equal(afterScan.data.summary.claims[0].status, "transit");
  assert.equal(afterScan.data.summary.upcomingCents, 5000);
  assert.equal(afterScan.data.summary.creditedCents, 0);
  assert.equal(await el("operator-review").count(), 0);
  pass(
    "The platform sees six separate approved shops. A simulated return hand-in travels from the reviewed ticket to that seller's held funds without a refund.",
  );
  watch(page);
  await el("operator-refresh").click();
  await page
    .locator('[data-testid="price-request-demo-a"][data-state="approve"]')
    .waitFor();
  await el("stock-tab-shelf").click();
  if ((await el("stock-low").getAttribute("aria-pressed")) === "true")
    await el("stock-low").click();
  await el("stock-search").fill("2098406000050");
  assert.match(await el("stock-item").innerText(), /5,35/);
  assert.equal(await el("stock-units").innerText(), "28");
  assert.equal((await desk(page)).data.summary.upcomingCents, 5000);
  pass(
    "Pasted EAN and SKU price changes require unique rows and separate approval. Historical orders and warehouse quantities are unchanged.",
  );
  const locales = [];
  for (const [country, lang, width] of [
    ["BE", "nl", 390],
    ["BE", "fr", 820],
    ["DE", "de", 390],
    ["FR", "fr", 320],
    ["NL", "en", 1120],
    ["NL", "ar", 390],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(origin + "/workbench?country=" + country + "&lang=" + lang);
    await el("merchant-today").waitFor();
    const marker = lang + "-" + country;
    await shot(page, marker + "-desk");
    await nav("simulator");
    await el("choose-monday").click();
    await el("practice").scrollIntoViewIfNeeded();
    await shot(page, marker + "-practice");
    await nav("payments");
    await el("week-2026-12-16").locator("summary").click();
    await el("desk-weeks").scrollIntoViewIfNeeded();
    await shot(page, marker + "-weeks");
    await nav("products");
    await el("stock-search").fill("sku-prd_025");
    assert.equal(await el("stock-units").innerText(), "28");
    await shot(page, marker + "-stock");
    await nav("picking");
    await shot(page, marker + "-pick");
    locales.push(marker);
  }
  pass(
    "Dutch, French, German, English and Arabic desk and receipt weeks checked, including French and Dutch for Belgium.",
  );
  // A second tab takes the exact outstanding job after one scan.
  await el("pick-more").click();
  assert.equal(await el("pick-count").innerText(), "1 / 2");
  const otherWorker = await page.context().newPage();
  await otherWorker.goto(origin + "/workbench?country=NL");
  await otherWorker.getByTestId("desk-task-dispatch").click();
  await otherWorker.getByTestId("step-demo-a-pick").click();
  await otherWorker.getByTestId("step-demo-a-pack").waitFor();
  await page.bringToFront();
  await el("pick-changed").waitFor({ timeout: 15000 });
  assert.equal(await el("pick-row").count(), 0);
  assert.equal(await el("pick-download").count(), 0);
  await el("pick-restart").click();
  assert.equal(await el("pick-changed").count(), 0);
  pass(
    "EAN-13, GTIN-14 and SKU count one pack per scan. Invalid and extra scans leave counts intact. A pick in a second tab invalidates the first count and removes that job.",
  );
  watch(otherWorker);
  await otherWorker.bringToFront();
  const waiting = s.deliveries.find((p) => p.receivedAt === null);
  const job = otherWorker.getByTestId("server-order-id");
  assert.equal(await job.innerText(), waiting.order);
  const op = (id) => otherWorker.getByTestId(id);
  for (const [action, state] of [
    ["pack", "packed"],
    ["ship", "shipped"],
    ["invoice", "invoiced"],
    ["receipt", "receipted"],
  ]) {
    await op("step-demo-a-" + action).click();
    await otherWorker
      .locator('[data-testid="portion-demo-a"][data-state="' + state + '"]')
      .waitFor();
    assert.equal(await op("trace-due").count(), 0);
  }
  const earnings = async (after) => {
    const { summary } = (await desk(page)).data;
    const receipt = summary.deliveries.find((d) => d.order === waiting.order);
    assert.ok(receipt);
    assert.equal(receipt.state, "matched");
    assert.equal(receipt.grossCents, 1000);
    assert.equal(receipt.due, after ? "2026-12-30" : null);
    assert.equal(summary.upcomingCents, 5000);
    assert.equal(summary.heldCents, 5000);
    assert.equal(summary.awaitingCents, after ? 0 : 1000);
    assert.equal(summary.laterCents, after ? 1000 : 0);
  };
  await earnings(false);
  watch(admin);
  await admin.bringToFront();
  await admin.getByTestId("order-number").fill(waiting.order);
  await admin.getByTestId("filter-orders").click();
  await admin
    .getByTestId("server-order-id")
    .filter({ hasText: waiting.order })
    .waitFor();
  await admin
    .locator('[data-testid="portion-demo-a"][data-state="receipted"]')
    .waitFor();
  assert.equal(
    await admin.getByTestId("server-order-id").innerText(),
    waiting.order,
  );
  const parcel = admin.locator(
    '[data-testid="parcel-demo-a"],[data-testid="parcel-demo-a-1"]',
  );
  await parcel.locator("summary").click();
  for (const stage of ["collected", "transit", "out", "pickup", "delivered"]) {
    await parcel.locator("select").selectOption(stage);
    await parcel.getByRole("button").click();
    await admin
      .locator('[data-testid^="parcel-demo-a"][data-state="' + stage + '"]')
      .waitFor();
    await earnings(stage === "delivered");
    if (stage === "pickup") {
      watch(otherWorker);
      await otherWorker.bringToFront();
      await op("operator-refresh").click();
      await otherWorker
        .locator('[data-testid^="parcel-demo-a"][data-state="pickup"]')
        .waitFor();
      assert.equal(await op("trace-due").count(), 0);
      await op("receipt-trace").scrollIntoViewIfNeeded();
      await shot(otherWorker, "nl-NL-awaiting-collection");
      watch(admin);
      await admin.bringToFront();
    }
  }
  watch(otherWorker);
  await otherWorker.bringToFront();
  await op("operator-refresh").click();
  await op("trace-due").waitFor();
  assert.equal(await op("trace-due").getAttribute("dateTime"), "2026-12-30");
  await op("receipt-trace").scrollIntoViewIfNeeded();
  await shot(otherWorker, "nl-NL-after-collection");
  await op("desk-nav-payments").click();
  await op("week-2026-12-30").waitFor();
  assert.match(await op("week-2026-12-30").innerText(), /10,00/);
  assert.match(await op("payout-next").innerText(), /50,00/);
  await op("desk-nav-invoices").click();
  await op("invoice-count").waitFor();
  assert.equal(await op("active-issuer").getAttribute("data-mode"), "seller");
  assert.equal(await op("invoice-week").inputValue(), "2026-12-14");
  assert.equal(await op("invoice-count").innerText(), "1");
  assert.match(await op("invoice-estimate").innerText(), /0,00/);
  await op("invoice-week").selectOption("2026-11-23");
  assert.match(await op("invoice-estimate").innerText(), /0,70/);
  pass(
    "The order accepted before the issuer change consumes one free original in its new week. The previous week's twenty stay at EUR 0.70.",
  );
  await otherWorker.close();
  pass(
    "The paid EUR 10 order still uses its original price. Dispatch, invoice, accounting receipt, carrier collection and pickup-point arrival do not earn it. Customer collection on 14 December alone adds it to 30 December without changing the 16 December amount.",
  );
  const b = await signIn("demo-b", 390);
  watch(b);
  await b.getByTestId("merchant-today").waitFor();
  const other = await desk(b);
  assert.equal(other.data.summary.seller, "demo-b");
  assert.equal(other.data.summary.heldCents, 0);
  assert.equal(other.data.summary.transfers.length, 0);
  assert.equal(other.data.tasks.length, 0);
  assert.equal(
    (
      await b.request.get(origin + "/api/commerce/merchant-desk?seller=demo-a")
    ).status(),
    422,
  );
  await shot(b, "nl-NL-other");
  await b.getByTestId("desk-nav-products").click();
  await b.getByTestId("stock-search").fill("2098406000050");
  assert.equal(await b.getByTestId("stock-units").innerText(), "12");
  assert.match(await b.getByTestId("stock-item").innerText(), /20,95/);
  assert.equal(
    (
      await b.request.get(origin + "/api/commerce/merchant-stock?seller=demo-a")
    ).status(),
    422,
  );
  await b.getByTestId("desk-nav-picking").click();
  assert.equal(await b.getByTestId("pick-row").count(), 0);
  await b.getByTestId("desk-nav-invoices").click();
  await b.getByTestId("invoice-count").waitFor();
  assert.equal(await b.getByTestId("invoice-count").innerText(), "0");
  assert.equal(await b.getByTestId("invoice-check-csv").count(), 0);
  assert.equal(
    await b.getByTestId("invoice-week").locator("option").count(),
    1,
  );
  pass(
    "Another shop sees its own empty statement, without the prior payout, task or return.",
  );
  return {
    priorityLocales,
    locales,
    orderCount: s.weeks[1].count,
    upcomingCents: s.upcomingCents,
    heldCents: s.heldCents,
    awaitingCents: s.awaitingCents,
  };
}
