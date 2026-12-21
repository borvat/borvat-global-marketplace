import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  artifact,
  begin,
  go,
  click,
  tid,
  choice,
  record,
  review,
  shot,
} from "./browser-fixture.mjs";

async function products(page) {
  await go("products");
  await click("metric-live");
  assert.equal(await page.locator("[data-sku]").count(), 11);
  await choice("all");
  await tid("product-search").fill("00206400000255");
  assert.equal(await page.locator("[data-sku]").count(), 1);
  await click("edit-N-5012");
  await tid("price").fill("25,35");
  await tid("stock").fill("1");
  await click("edit-next");
  await tid("form-error").waitFor();
  await shot("stock-held");
  await tid("stock").fill("32");
  await click("edit-next");
  await tid("offer-review").waitFor();
  await shot("offer-preview");
  await click("edit-next");
  const price = () => page.locator('[data-sku="N-5012"]').innerText();
  assert.match(await price(), /25[.,]35/);
  await page.reload();
  await tid("catalogue").waitFor();
  assert.match(await price(), /25[.,]35/);
  record("GTIN match, stock reserved and price review retained after reload");
  await click("import");
  await click("batch-sample");
  const valid = await tid("batch-data").inputValue();
  const bad = valid + "\n" + valid.split("\n")[1] + "\n=1;#;1;2;3";
  await tid("batch-data").fill(bad);
  await click("batch-next");
  await tid("batch-errors").waitFor();
  assert.equal(await tid("batch-errors").locator("li").count(), 2);
  assert.ok(await tid("batch-next").isDisabled());
  await shot("batch-error");
  await tid("batch-file").setInputFiles({
    name: "noord.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(valid),
  });
  await page.waitForFunction(() =>
    document
      .querySelector('[data-testid="batch-data"]')
      ?.value.includes("26,35"),
  );
  await click("batch-next");
  await tid("batch-ready").waitFor();
  await shot("batch-review");
  await click("batch-next");
  assert.match(await price(), /26[,.]35/);
  await click("undo");
  assert.match(await price(), /25[,.]35/);
  assert.equal(await tid("undo").count(), 0);
  record("CSV line errors block all changes, upload, review, commit, undo");
  for (const [key, column] of [
    ["bulkPrice", "price"],
    ["bulkStock", "stock"],
  ]) {
    await click("tool-" + key);
    await tid("batch-data").fill(valid);
    await click("batch-next");
    await tid("batch-errors").waitFor();
    assert.ok(await tid("batch-next").isDisabled());
    await click("batch-sample");
    assert.equal(
      (await tid("batch-data").inputValue()).split("\n")[0],
      "sku;gtin;pack;" + column,
    );
    await click("batch-next");
    await tid("batch-ready").waitFor();
    await shot(key);
    await click("batch-next");
    assert.match(await price(), key === "bulkPrice" ? /26[,.]35/ : /25[,.]35/);
    await click("undo");
    record(key + " leaves all other fields alone");
  }
  await click("tool-quality");
  assert.equal(await page.locator("[data-sku]").count(), 1);
  await click("edit-N-5000");
  await click("draft-start");
  assert.ok(await tid("draft-next").isDisabled());
  await tid("draft-safety").check();
  await shot("submitDraft");
  await click("draft-next");
  await click("tool-safety");
  assert.equal(await page.locator("[data-sku]").count(), 2);
  await click("tool-variants");
  assert.equal(await page.locator("[data-sku]").count(), 1);
  await click("tool-overview");
  record(
    "draft receives a review instead of publication and pack filters apply",
  );
  await click("create");
  await tid("new-gtin").fill("8400000000120");
  await click("new-next");
  await tid("form-error").waitFor();
  await tid("new-gtin").fill("0206400000255");
  await click("new-next");
  await tid("edit-dialog").waitFor();
  await page.keyboard.press("Escape");
  await click("create");
  await tid("new-gtin").fill("0206400000309");
  await click("new-next");
  await tid("new-title").fill("Studio Duo");
  await tid("new-sku").fill("lab-30");
  await tid("new-pack").fill("2");
  await click("new-next");
  await tid("form-error").waitFor();
  await tid("new-safety").check();
  await click("new-next");
  await tid("price").fill("21,95");
  await tid("stock").fill("12");
  await click("new-next");
  await click("new-next");
  await shot("new-product");
  await click("new-next");
  assert.equal(await page.locator('[data-sku="LAB-30"]').count(), 1);
  await click("metric-live");
  assert.equal(await page.locator('[data-sku="LAB-30"]').count(), 0);
  record(
    "five stages block duplicate GTIN and keep new test offers under review",
  );
  await page.locator(".shop-pick select:visible").selectOption("linde");
  await go("products");
  assert.equal(await page.locator('[data-sku="LAB-30"]').count(), 0);
  assert.equal(await page.locator('[data-sku="N-5012"]').count(), 0);
  await page.locator(".shop-pick select:visible").selectOption("noord");
  await page.keyboard.press("Control+k");
  await tid("global-search").fill("LAB-30");
  await tid("global-search").press("Enter");
  await tid("edit-dialog").waitFor();
  assert.equal(await tid("offer-state").isDisabled(), true);
  await click("modal-close");
  record("company switch, keyboard find, no cross-company draft");
}
async function shipping(page, print) {
  await go("home");
  await click("prepare");
  assert.equal(await page.locator("[data-order]").count(), 3);
  await click("order-BV-N-1001");
  await click("step-pick");
  const scan = tid("pick-scan");
  await scan.fill("0206400000248");
  await scan.press("Enter");
  await tid("form-error").waitFor();
  assert.equal(await tid("accept-pick").isDisabled(), true);
  await scan.fill("0206400000255");
  await scan.press("Enter");
  await shot("pick");
  await click("accept-pick");
  await click("step-pack");
  await click("step-label");
  await click("order-label");
  await page.locator(".shipping-documents svg").last().waitFor();
  assert.equal(await page.locator(".shipping-documents svg").count(), 2);
  await shot("shipping");
  if (print)
    await page.pdf({
      path: artifact("labels.pdf"),
      format: "A4",
      printBackground: true,
    });
  await tid("print-labels").locator(".dialog-footer button").first().click();
  assert.equal(await tid("order-week").innerText(), "—");
  await click("step-handOver");
  await click("proof-ready");
  assert.equal(await tid("order-week").innerText(), "—");
  await click("proof-collection");
  assert.match(await tid("order-week").innerText(), /30/);
  await shot("received");
  await click("modal-close");
  record("pick scan, pack, label, handover, pickup point and customer receipt");
  await tid("select-all").check();
  await click("batch-action");
  const group = tid("pick-dialog");
  const boxes = group.getByRole("checkbox");
  assert.equal(await boxes.count(), 2);
  await boxes.first().check();
  await boxes.last().check();
  await click("accept-pick");
  for (let i = 0; i < 2; i++) {
    await tid("select-all").check();
    await click("batch-action");
  }
  await tid("select-all").check();
  await page.locator(".batch-bar").getByRole("button").nth(1).click();
  await tid("print-labels").waitFor();
  assert.equal(await page.locator(".shipping-documents").count(), 2);
  if (print)
    await page.pdf({
      path: artifact("group.pdf"),
      format: "A4",
      printBackground: true,
    });
  await click("modal-close");
  await click("batch-action");
  assert.equal(await page.locator("[data-order]").count(), 0);
  await go("home");
  assert.equal(await tid("today-due").innerText(), "0");
  assert.equal(await tid("today-open").innerText(), "6");
  record("grouped pick and parcel labels clear only three deadline tasks");
}

async function documents(page, print) {
  await go("invoices");
  assert.equal(await tid("invoice-count").inputValue(), "10");
  assert.equal(await tid("estimated-fee").getAttribute("data-cents"), "0");
  await click("issue-BV-N-1001");
  await choice("delegated");
  assert.ok(await tid("issue-final").isDisabled());
  await click("enable-issue");
  await shot("invoice-delegated");
  await click("issue-final");
  await tid("document-dialog").waitFor();
  if (print) await page.pdf({ path: artifact("invoice.pdf"), format: "A4" });
  await click("modal-close");
  await page.reload();
  await tid("invoice-count").waitFor();
  assert.equal(await tid("invoice-count").inputValue(), "11");
  assert.equal(await tid("estimated-fee").getAttribute("data-cents"), "7");
  await click("issue-BV-N-1002");
  await choice("own");
  await tid("own-pdf").setInputFiles({
    name: "different.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("not a sample invoice"),
  });
  await tid("form-error").waitFor();
  assert.ok(await tid("issue-final").isDisabled());
  const [sample] = await Promise.all([
    page.waitForEvent("download"),
    click("own-sample"),
  ]);
  const pdf = await readFile(await sample.path());
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  await tid("own-pdf").setInputFiles({
    name: "order.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await click("issue-final");
  await tid("document-dialog").waitFor();
  await click("modal-close");
  assert.equal(await tid("invoice-count").inputValue(), "11");
  await tid("invoice-count").fill("1001");
  assert.equal(await tid("estimated-fee").getAttribute("data-cents"), "3357");
  record(
    "optional issuance, self-managed PDF validation and progressive fee preview",
  );
}
async function returns(page) {
  await go("returns");
  await tid("return-search").fill("TEST-RT-N-101");
  await click("return-RT-N-101");
  await click("original-order");
  await tid("order-dialog").waitFor();
  assert.match(await tid("order-dialog").innerText(), /BV-N-981/);
  await click("modal-close");
  await click("return-RT-N-101");
  await click("hand-in");
  await click("receive");
  await tid("condition").selectOption("sealed");
  await click("inspect");
  await tid("choice").selectOption("refund");
  await shot("inspect");
  await click("decide");
  await click("credit");
  await tid("linked-invoice").waitFor();
  assert.match(await tid("document-dialog").innerText(), /TEST-CR-N-1/);
  assert.match(await tid("document-dialog").innerText(), /RT-N-101/);
  await shot("credit");
  await click("linked-invoice");
  assert.match(await tid("document-dialog").innerText(), /TEST-INV-N-1/);
  await click("modal-close");
  await go("invoices");
  await choice("credits");
  await click("view-BV-N-981");
  await click("linked-ticket");
  await tid("credit").waitFor();
  assert.equal(await tid("decide").count(), 0);
  await click("modal-close");
  assert.equal(await tid("invoice-count").inputValue(), "11");
  await go("returns");
  await click("return-RT-N-103");
  await tid("condition").selectOption("incomplete");
  await click("inspect");
  await tid("choice").selectOption("decline");
  assert.ok(await tid("decide").isDisabled());
  await tid("explain").selectOption("missing");
  await click("decide");
  assert.equal(await tid("credit").count(), 0);
  await click("modal-close");
  await go("finance");
  await tid("cash-day").focus();
  await page.keyboard.press("End");
  assert.equal(await tid("cash-available").getAttribute("data-cents"), "10000");
  await tid("cash-status").selectOption("transit");
  assert.equal(await tid("cash-available").getAttribute("data-cents"), "5000");
  await choice("commissions");
  await shot("costs");
  await choice("taxReport");
  await shot("tax");
  record(
    "order to inspected return to one credit, original, dispute and held amount after day 20",
  );
}

async function service(page) {
  await go("support");
  await click("message-QS-N-1");
  await tid("message-input").fill("via mijn naam @example.test");
  await click("send");
  await tid("form-error").waitFor();
  await click("template");
  await shot("brief");
  await click("send");
  await click("message-QS-N-1");
  assert.doesNotMatch(
    await tid("message-modal").innerText(),
    /example\.test|@/,
  );
  assert.equal(await tid("send").count(), 0);
  await click("modal-close");
  await click("ask");
  await click("template");
  await click("send");
  await choice("waitingPlatform");
  assert.equal(await page.locator(".row-item").count(), 2);
  record(
    "platform brief with contact rejection, then a separate seller request",
  );
  await go("register");
  assert.equal(await tid("submit-registration").isDisabled(), true);
  for (const field of ["logo", "tax", "returnsAddress", "contact", "bank"]) {
    await click("fill-" + field);
    assert.equal(await tid("registration-modal").locator("input").count(), 0);
    await click("fill-confirm");
  }
  assert.equal(await tid("completion").innerText(), "100%");
  await click("submit-registration");
  await tid("registration-review").waitFor();
  await shot("review-only");
  record(
    "sample-only seller intake requires five missing fields and stops for review",
  );
  await go("promos");
  await tid("budget").fill("10");
  await click("proposal");
  await go("ads");
  await tid("budget").fill("5");
  await click("proposal");
  await go("analytics");
  for (const key of [
    "coverage",
    "keywords",
    "brand",
    "opportunities",
    "returns",
    "reports",
  ])
    await choice(key);
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    click("sales-report"),
  ]);
  const data = await readFile(await file.path(), "utf8");
  assert.doesNotMatch(data, /@|[Pp]hone|[Tt]oken|[Aa]ddress|customer|^[=+-]/m);
  assert.ok(data.includes("BV-N-1001;N-5012;1;1;2495;2026-12-30"));
  await go("team");
  await click("role-catalogue");
  await shot("activity");
  await go("settings");
  await click("reset");
  await click("reset-confirm");
  assert.equal(await tid("today-open").innerText(), "9");
  record(
    "draft proposals, scoped report with frozen price, activity and local reset",
  );
}

await review("seller-journeys", async () => {
  for (const [language, width] of [
    ["nl", 1440],
    ["ar", 390],
    ["fr", 320],
    ["de", 390],
    ["en", 1024],
  ]) {
    const page = await begin(language, width);
    const print =
      width === 1440 &&
      (!process.env.BORVAT_TEST_BROWSER ||
        process.env.BORVAT_TEST_BROWSER === "chromium");
    await products(page);
    await shipping(page, print);
    await documents(page, print);
    await returns(page);
    await service(page);
  }
  const offline = await begin("ar", 390, { ephemeral: true });
  await offline.locator('main [role="alert"]').waitFor();
  await click("prepare");
  await click("order-BV-N-1001");
  await tid("order-dialog").waitFor();
  await click("modal-close");
  record("unavailable session storage still permits temporary use");
});
