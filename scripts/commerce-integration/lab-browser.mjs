/** Exercise the exported, disposable team shop with separate browser profiles. */
import { merchantJourney } from "./merchant-browser.mjs";
import { receiptJourney } from "./receipt-review-browser.mjs";
import { shopChangeJourney } from "./shop-change-browser.mjs";
import { merchantSupportJourney } from "./support-browser.mjs";
import { questionJourney } from "./questions-browser.mjs";
import { annualJourney } from "./annual-browser.mjs";
import { expiredJourney } from "./expired-browser.mjs";
import { shortfallJourney } from "./shortfall-browser.mjs";
import { matchingJourney } from "./matching-browser.mjs";
import { priceExercise } from "./prices-browser.mjs";
import { crossBrowserList } from "./transfer-cross-browser.mjs";
import { dayExercise } from "./day-browser.mjs";
import { withdrawalJourney } from "./withdrawal-browser.mjs";
import { parcelJourney } from "./parcels-browser.mjs";
import { studioJourney, watchStudio } from "./studio-browser.mjs";
import { listJourney, watchList } from "./lists-browser.mjs";
import { reviewExercise } from "./verification-browser.mjs";
import { repeatReturns } from "./returns-browser.mjs";
import { giftJourney } from "./gift-browser.mjs";
import assert from "node:assert/strict";
import { propose, decide, windowOf, cents } from "./delivery-browser.mjs";
import { adminSales, inspectSales } from "./sales-browser.mjs";
import { compareBasket, compareCombination } from "./basket-browser.mjs";
import { assertSummary } from "./summary-browser.mjs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { fork, execFileSync } from "node:child_process";
import { readFile, mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { checkImagesOn } from "./shop-navigation.mjs";
const returnDelay = process.argv.includes("--return-delay");
const returnTest = returnDelay || process.argv.includes("--return-carrier");
const statementCheck = process.argv.includes("--statement-pages");
const lostReceipt = process.argv.includes("--receipt-loss");
const receiptReview = lostReceipt || process.argv.includes("--receipt-review");
const shopChange = process.argv.includes("--shop-change");
const merchantHelp = process.argv.includes("--support");
const questions = process.argv.includes("--questions");
const merchantCheck =
  statementCheck ||
  returnTest ||
  receiptReview ||
  shopChange ||
  merchantHelp ||
  questions ||
  process.argv.includes("--merchants");
const recovery = process.argv.includes("--recovery");
const annualCheck = process.argv.includes("--year-check");
const expiredCheck = process.argv.includes("--late-capture");
const shortfallCheck = process.argv.includes("--shortfall");
const catalogCheck = process.argv.includes("--catalog");
const shoppingCheck = process.argv.includes("--shopping");
const dayCheck = process.argv.includes("--day-check");
const archive = resolve("apps/marketplace/dist/BORVAT-Team-Lab.zip");
const origin = "http://127.0.0.1:4175";
const out = resolve(process.env.BROWSER_EVIDENCE_DIR ?? "/tmp/borvat-lab");
const { chromium } = await import(
  pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE))
);
const evidence = {
  scope:
    "Local team lab ZIP. Simulated store, inventory, documents and payment only.",
  sha256: createHash("sha256")
    .update(await readFile(archive))
    .digest("hex"),
  checks: [],
  accessibility: [],
  errors: [],
  outbound: [],
};
await mkdir(out, { recursive: true });
const dir = await mkdtemp(join(tmpdir(), "borvat lab test "));
const env = Object.fromEntries(
  ["PATH", "HOME", "TMPDIR", "TEMP", "SYSTEMROOT"]
    .filter((k) => process.env[k])
    .map((k) => [k, process.env[k]]),
);
let child, browser, users, exited, active;
const tid = (s, id) => s.getByTestId(id);
const pass = (text) => {
  evidence.checks.push(text);
  console.log("PASS", text);
};
async function tab(width, existingContext) {
  const ctx =
    existingContext ??
    (await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    }));
  const page = await ctx.newPage();
  if (existingContext) await page.setViewportSize({ width, height: 900 });
  assert.equal(page.viewportSize()?.width, width);
  page.setDefaultTimeout(7500);
  page.on("pageerror", (err) => evidence.errors.push(err.message));
  page.on("console", (log) => {
    if (/hydration|hydrating|Minified React error/i.test(log.text()))
      evidence.errors.push(log.text());
  });
  await ctx.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.origin === origin) return route.continue();
    evidence.outbound.push(u.origin);
    return route.abort();
  });
  active = page;
  return page;
}
async function shot(page, name) {
  await page.evaluate(() => document.fonts.ready);
  await checkImagesOn(page);
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    name + " overflow",
  );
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
      v.nodes[0].target,
      v.nodes[0].failureSummary,
    ]),
  );
  evidence.accessibility.push({ name, issues });
  if (issues.length) console.error(name, JSON.stringify(issues));
  await page.screenshot({ path: join(out, name + ".jpg"), quality: 90 });
}
async function signIn(id, width) {
  const page = await tab(width);
  await page.goto(origin + "/workbench?country=NL");
  return enter(page, id);
}
async function enter(page, id) {
  const actor = users.find((u) => u.id === id);
  const form = tid(page, "server-login");
  await form.locator("input[name=email]").fill(actor.email);
  await form.locator("input[name=password]").fill(actor.password);
  await form.locator("button").click();
  await tid(page, "operator-refresh").waitFor();
  return page;
}
const part = (p, state) =>
  p
    .locator('[data-testid="portion-demo-b"][data-state="' + state + '"]')
    .waitFor();
const step = async (p, action, after) => {
  active = p;
  await tid(p, "step-demo-b-" + action).click();
  await part(p, after);
};
try {
  execFileSync("python3", ["-m", "zipfile", "-e", archive, dir]);
  const cwd = join(dir, "BORVAT");
  child = fork(
    join(cwd, "start.mjs"),
    merchantCheck
      ? [
          "--merchants",
          ...(statementCheck ? ["--statement-pages"] : []),
          ...(receiptReview ? ["--receipt-review"] : []),
          ...(returnTest
            ? [returnDelay ? "--return-delay" : "--return-carrier"]
            : []),
        ]
      : recovery
        ? ["--recovery"]
        : dayCheck
          ? ["--day-check"]
          : catalogCheck
            ? ["--catalog"]
            : shortfallCheck
              ? ["--shortfall"]
              : expiredCheck
                ? ["--late-capture"]
                : annualCheck
                  ? ["--year-check"]
                  : [],
    {
      cwd,
      env,
      execArgv: [],
      stdio: ["ignore", "ignore", "inherit", "ipc"],
    },
  );
  exited = once(child, "exit");
  const [hello] = await Promise.race([
    once(child, "message", {
      signal: AbortSignal.timeout(statementCheck ? 60000 : 20000),
    }),
    exited,
  ]);
  assert.equal(hello?.ready, true);
  assert.equal(hello.origin, origin);
  users = hello.users;
  assert.equal(users.length, merchantCheck ? 9 : 5);
  assert.ok(users.some((u) => u.id === "demo-c" && u.role === "seller"));
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    headless: true,
    ...(shoppingCheck ? { args: ["--enable-features=WebMCPTesting"] } : {}),
  });
  if (shoppingCheck) {
    evidence.scope =
      "Extracted Team Lab and Shopping plugin. Public reads before and after a test seller's reviewed price change.";
    const { shoppingLab } = await import("./shopping-lab.mjs");
    evidence.shopping = await shoppingLab({
      origin,
      dir,
      tab,
      signIn,
      shot,
      pass,
      watch: (page) => (active = page),
    });
  } else if (statementCheck) {
    evidence.scope =
      "Extracted team lab. Synthetic delegated issuer, split receipt weeks and a hold on a previously settled order. No real payment.";
    const { statementJourney } = await import("./statement-pages-browser.mjs");
    evidence.statement = await statementJourney({
      tab,
      enter,
      origin,
      shot,
      pass,
      watch: (page) => (active = page),
    });
  } else if (returnTest) {
    evidence.scope =
      "Extracted team lab. A signed return hand-in with separate physical and reporting dates. Test carrier and test transfers only.";
    const { returnCarrierJourney } =
      await import("./return-carrier-browser.mjs");
    evidence.returnExample = await returnCarrierJourney({
      signIn,
      tab,
      enter,
      origin,
      shot,
      pass,
      delayed: returnDelay,
      watch: (page) => (active = page),
    });
  } else if (receiptReview) {
    evidence.scope =
      "Isolated six-shop handover correction from the extracted team lab. Synthetic provider only.";
    evidence.receiptReview = await receiptJourney({
      signIn,
      shot,
      pass,
      lostReceipt,
      watch: (page) => (active = page),
    });
  } else if (questions) {
    evidence.scope =
      "Extracted team lab. Synthetic pre-sale questions with separate browser sessions for the buyer, service team, original shop and competing offer.";
    evidence.questions = await questionJourney({
      origin,
      signIn,
      tab,
      enter,
      shot,
      pass,
      watch: (page) => (active = page),
    });
  } else if (merchantHelp) {
    evidence.scope =
      "Extracted team lab. Only synthetic shop help, with an invited shop, a buyer and one deliberately lost acknowledgement.";
    evidence.merchantHelp = await merchantSupportJourney({
      origin,
      signIn,
      tab,
      enter,
      shot,
      pass,
      watch: (page) => (active = page),
    });
  } else if (shopChange) {
    evidence.scope =
      "Three work tabs, two successive shops, an independent issuer check and a fresh guest profile switching to staff. No commercial accounts.";
    evidence.shopChange = await shopChangeJourney({
      signIn,
      enter,
      tab,
      origin,
      shot,
      pass,
      watch: (page) => (active = page),
    });
  } else if (merchantCheck) {
    evidence.scope =
      "Six local shops, a seventh invitation, simulated transfers and return holds. No real seller, carrier or money.";
    evidence.merchants = await merchantJourney({
      origin,
      tab,
      signIn,
      shot,
      pass,
      watch: (page) => (active = page),
    });
  } else if (annualCheck) {
    evidence.scope =
      "Extracted lab ZIP. Fixed annual goods examples and corrections for numeric checks only. Nothing is submitted.";
    evidence.year = await annualJourney({
      origin,
      tab,
      signIn,
      shot,
      pass,
      watch: (page) => (active = page),
      out,
    });
  } else if (expiredCheck) {
    evidence.scope =
      "Extracted local lab. Test provider reports a charge on an expired and cancelled order after both units have sold to another buyer.";
    evidence.late = await expiredJourney({
      origin,
      tab,
      signIn,
      shot,
      pass,
      watch: (page) => (active = page),
    });
  } else if (shortfallCheck) {
    evidence.scope =
      "Extracted lab ZIP with separate test accounts, observed fictional payout and one returned item. No bank or seller transfers.";
    evidence.shortfall = await shortfallJourney({
      origin,
      tab,
      signIn,
      shot,
      pass,
      watch: (page) => (active = page),
    });
  } else if (catalogCheck) {
    evidence.scope =
      "Extracted lab ZIP with synthetic trade numbers and two independent receipts. No supplier registry or live stock.";
    evidence.matches = await matchingJourney({
      origin,
      tab,
      signIn,
      shot,
      pass,
      watch: (page) => (active = page),
    });
  } else if (process.argv.includes("--prices")) {
    evidence.scope =
      "Exported lab ZIP with controlled offer price changes and an explicit delivery threshold comparison.";
    evidence.prices = await priceExercise({
      origin,
      tab,
      signIn,
      shot,
      pass,
      watch: (page) => (active = page),
      out,
    });
  } else if (process.argv.includes("--transfer")) {
    evidence.scope =
      "List from an in-memory offline document to the extracted local test shop. Two isolated browser contexts.";
    evidence.transfer = await crossBrowserList({
      tab,
      origin,
      pass,
      out,
      shot,
    });
  } else if (dayCheck) {
    evidence.scope =
      "Optional 25-hour training day in the isolated lab ZIP. Synthetic PSP and bank only.";
    evidence.daily = await dayExercise({
      origin,
      signIn,
      shot,
      watch: (p) => (active = p),
      pass,
      out,
    });
  } else if (recovery) {
    evidence.scope =
      "Exported lab ZIP with three interrupted acknowledgements. Synthetic data only.";
    evidence.review = await reviewExercise({
      origin,
      signIn,
      tab,
      shot,
      pass,
      watch: (page) => (active = page),
    });
  } else {
    const onlyMail = process.argv.includes("--withdrawals");
    const onlyParcels = process.argv.includes("--parcels");
    if (!onlyMail && !onlyParcels) await ordinaryLab();
    if (!onlyMail)
      evidence.parcels = await parcelJourney({
        out,
        tab,
        origin,
        signIn,
        shot,
        pass,
        watch: (page) => (active = page),
      });
    if (!onlyParcels)
      evidence.withdrawal = await withdrawalJourney({
        tab,
        origin,
        signIn,
        shot,
        pass,
        out,
        watch: (page) => (active = page),
      });
  }
  assert.deepEqual(evidence.outbound, []);
  assert.deepEqual(evidence.errors, []);
  assert.deepEqual(
    evidence.accessibility.flatMap((a) => a.issues),
    [],
  );
  evidence.status = "PASS";
} catch (e) {
  evidence.status = "FAIL";
  if (active && !(await tid(active, "server-login").count()))
    await active
      .screenshot({ path: join(out, "lab-failure.jpg"), fullPage: true })
      .catch(() => {});
  throw e;
} finally {
  await browser?.close();
  if (child?.connected) child.disconnect();
  if (exited) await exited;
  await rm(dir, { recursive: true, force: true });
  await writeFile(
    join(out, "lab-result.json"),
    JSON.stringify(evidence, null, 2) + "\n",
  );
}

async function ordinaryLab() {
  const buyer = await tab(390);
  const data = await (await fetch(origin + "/api/commerce/catalog")).json();
  assert.equal(data.offers.length, 35);
  assert.equal(data.offers.filter((o) => o.product === "prd_003").length, 0);
  assert.equal(data.checkoutPolicy, "separate");
  const pot = "demo-offer-6-medium";
  const stock = async () =>
    (await (await fetch(origin + "/api/commerce/catalog")).json()).offers.find(
      (o) => o.id === pot,
    ).available;
  assert.equal(await stock(), 20);
  active = buyer;
  await buyer.goto(origin + "/?country=BE&lang=fr");
  evidence.studio = await studioJourney({
    page: buyer,
    origin,
    country: "BE",
    lang: "fr",
    connected: true,
    shot: (name) => shot(buyer, "fr-BE-lab-" + name),
  });
  assert.equal(await stock(), 20);
  pass(
    "The Belgian studio preserves the pot size across both languages. Two toys bought from separate sellers cost 50.80 including two charges. No inventory changes.",
  );
  evidence.gifts = await giftJourney({
    page: buyer,
    connected: true,
    shot: (name) => shot(buyer, "fr-BE-lab-" + name),
  });
  assert.equal(await stock(), 20);
  pass(
    "A single eligible gift costs 24.90 with standard delivery through server confirmation. Earlier or cheaper limits return no match. No order is placed.",
  );
  evidence.lists = await listJourney({
    page: buyer,
    origin,
    lang: "fr",
    country: "BE",
    shot: (name) => shot(buyer, "fr-BE-lab-" + name),
    connected: true,
  });
  assert.equal(await stock(), 20);
  pass(
    "A private list reaches its delivery budget exactly after an explicit seller change. The new quote is 89.90. Erasing the list leaves the basket intact.",
  );
  evidence.saving = await compareBasket({
    page: buyer,
    origin,
    params: "?country=BE&lang=fr",
    shot: (name) => shot(buyer, "fr-BE-lab-" + name),
    separate: true,
  });
  assert.equal(await stock(), 20);
  pass(
    "The buyer explicitly switches seller on the same bottle. Two delivery fees disappear and the server quotes 50.90 instead of 59.80. No reservation yet.",
  );
  evidence.combination = await compareCombination({
    page: buyer,
    origin,
    params: "?country=BE&lang=fr",
    shot: (name) => shot(buyer, "fr-BE-lab-" + name),
    separate: true,
    connected: true,
  });
  assert.equal(await stock(), 20);
  pass(
    "Switching both exact products lowers the total from EUR 93.90 to EUR 89.90, supports undo and matches a new server quote.",
  );
  await buyer.goto(origin + "/?country=BE&lang=fr");
  await tid(buyer, "gift-campaign").waitFor();
  assert.equal(
    await buyer.locator('[data-testid^="category-tile-"]').count(),
    12,
  );
  await shot(buyer, "fr-BE-lab-home");
  await tid(buyer, "search-input").fill("cache-pot");
  await tid(buyer, "search-suggestion-prd_006").waitFor();
  await buyer.keyboard.press("ArrowDown");
  await buyer.keyboard.press("Enter");
  await tid(buyer, "product-price").waitFor();
  assert.match(await tid(buyer, "product-price").innerText(), /29[,.]95/);
  await tid(buyer, "add-to-cart-button").click();
  await tid(buyer, "nav-cart").click();
  await tid(buyer, "cart-line-" + pot).waitFor();
  await tid(buyer, "cart-checkout-button").click();
  await tid(buyer, "fill-example").click();
  await tid(buyer, "quote-ready").waitFor();
  assert.match(await tid(buyer, "checkout-total").innerText(), /34[,.]90/);
  await tid(buyer, "checkout-acceptTest").check();
  await tid(buyer, "place-order-button").click();
  await part(buyer, "reserved");
  assert.equal(await stock(), 19);
  assert.match(await tid(buyer, "server-total").innerText(), /34[,.]90/);
  const id = await tid(buyer, "server-order-id").innerText();
  await shot(buyer, "fr-BE-lab-order");
  pass(
    "The extracted shop exposes all 12 departments. A Belgian order reserves one medium pot at 29.95 plus 4.95 delivery.",
  );
  const other = await signIn("demo-a", 1440);
  assert.equal(await tid(other, "server-order").count(), 0);
  const admin = await signIn("admin", 1440);
  await part(admin, "reserved");
  await tid(admin, "simulate-payment").click();
  await admin
    .locator('[data-testid="server-payment"][data-status="succeeded"]')
    .waitFor();
  const seller = await signIn("demo-b", 390);
  await part(seller, "reserved");
  assert.equal(await tid(seller, "server-order-id").innerText(), id);
  assert.match(await tid(seller, "server-total").innerText(), /29[,.]95/);
  pass(
    "Staff use separate sessions. A different shop has no orders and the selling store sees only its own subtotal.",
  );
  for (const [a, s] of [
    ["pick", "picked"],
    ["pack", "packed"],
    ["ship", "shipped"],
    ["invoice", "invoiced"],
    ["receipt", "receipted"],
  ])
    await step(seller, a, s);
  const portion = tid(seller, "portion-demo-b");
  const calculation = tid(seller, "calculation-demo-b");
  const fees = async (final) => {
    await calculation.waitFor();
    assert.equal(await calculation.getAttribute("data-state"), "matched");
    const toggle = calculation.locator(":scope > summary");
    if ((await calculation.getAttribute("open")) === null) await toggle.click();
    assert.equal(
      await tid(seller, "fee-original-demo-b").getAttribute("data-cents"),
      "300",
    );
    assert.equal(
      await tid(seller, "fee-residual-demo-b").getAttribute("data-cents"),
      final ? "0" : "3190",
    );
    if (final)
      assert.equal(
        await tid(seller, "fee-after-demo-b").getAttribute("data-cents"),
        "0",
      );
    const [download] = await Promise.all([
      seller.waitForEvent("download"),
      tid(seller, "download-calculation-demo-b").click(),
    ]);
    const value = JSON.parse(await readFile(await download.path(), "utf8"));
    assert.equal(value.version, "LAB-EUR-01");
    assert.equal(value.order, id);
    assert.equal(value.seller, "demo-b");
    assert.equal(value.payout, false);
    assert.equal(value.testOnly, true);
    assert.equal(value.itemsBps, 1000);
    assert.equal(value.grossFeeCents, 300);
    assert.equal(value.reversedFeeCents, final ? 300 : 0);
    assert.equal(value.residualCents, final ? 0 : 3190);
    assert.equal(
      value.residualCents + value.netFeeCents + value.creditCents,
      value.invoiceCents,
    );
    assert.doesNotMatch(
      JSON.stringify(value),
      /@|email|address|postcode|postal|street|phone|firstName|lastName|payment|demo-a/i,
    );
    const label = final ? "nl-NL-lab-fee-return" : "nl-NL-lab-fee";
    await writeFile(
      join(out, label + ".json"),
      JSON.stringify(value, null, 2) + "\n",
    );
    await calculation.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot(seller, label);
    await toggle.click();
  };
  await fees(false);
  const originalReport = await inspectSales(seller, {
    order: id,
    after: false,
    shot,
    out,
  });
  const docs = tid(seller, "documents-demo-b");
  await docs.locator("summary").click();
  assert.match(
    await docs
      .locator('[data-field="invoice-totalCents"][data-cents="3490"]')
      .innerText(),
    /€\s*34[,.]90/,
  );
  assert.match(
    await docs
      .locator('[data-field="invoice-shippingCents"][data-cents="495"]')
      .innerText(),
    /€\s*4[,.]95/,
  );
  assert.equal((await docs.innerText()).includes("totalCents"), false);
  await portion.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await shot(seller, "nl-NL-lab-documents");
  pass(
    "Simulated invoice evidence includes the entire delivery charge exactly once.",
  );

  active = admin;
  await tid(admin, "operator-refresh").click();
  await part(admin, "receipted");
  const live = tid(admin, "parcel-demo-b");
  await live.locator("summary").click();
  const postUpdate = async (stage) => {
    await live.locator("select").selectOption(stage);
    await live.getByRole("button").click();
    await admin
      .locator('[data-testid="parcel-demo-b"][data-state="' + stage + '"]')
      .waitFor();
  };
  await postUpdate("collected");
  await postUpdate("delay");
  active = buyer;
  await tid(buyer, "buyer-refresh").click();
  await part(buyer, "receipted");
  const tracking = tid(buyer, "parcel-demo-b");
  assert.equal(await tracking.getAttribute("data-state"), "delay");
  assert.match(
    await tid(buyer, "server-portion-state").innerText(),
    /Colis retardé/,
  );
  const activeStage = () =>
    tid(buyer, "route-demo-b").locator('[aria-current="step"]').textContent();
  assert.match(await activeStage(), /Expédition enregistrée/);
  await tracking.locator("summary").click();
  assert.equal(await tracking.locator("select").count(), 0);
  assert.match(await tracking.innerText(), /Colis retardé/);
  assert.equal(await tracking.locator("time").count(), 3);
  await tracking.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await shot(buyer, "fr-BE-lab-delay");
  active = admin;
  for (const stage of [
    "resumed",
    "out",
    "attempted",
    "redelivery",
    "delivered",
  ])
    await postUpdate(stage);
  assert.equal(await live.locator("select").count(), 0);
  active = buyer;
  await buyer.reload();
  await part(buyer, "receipted");
  assert.equal(await tracking.getAttribute("data-state"), "delivered");
  assert.match(await activeStage(), /Colis livré/);
  assert.match(
    await tid(buyer, "server-portion-state").innerText(),
    /Colis livré/,
  );
  await tracking.locator("summary").click();
  assert.match(await tracking.innerText(), /Colis livré/);
  assert.equal(await tracking.locator("time").count(), 8);
  await tracking.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await shot(buyer, "fr-BE-lab-delivered");
  await tracking.locator("summary").click();
  assert.equal(await stock(), 19);
  pass(
    "A simulated parcel timeline shows a delay and a failed delivery attempt before redelivery. A buyer can only read it, including after reload.",
  );
  await tid(buyer, "request-return-demo-b").locator("summary").click();
  await tid(buyer, "notice-send-demo-b").click();
  await tid(buyer, "notice-demo-b").waitFor();
  assert.equal(await stock(), 19);
  active = seller;
  await tid(seller, "operator-refresh").click();
  await tid(seller, "see-return-demo-b").click();
  await tid(seller, "seen-demo-b").waitFor();
  assert.equal(await stock(), 19);
  await step(seller, "return", "returned");
  assert.equal(await stock(), 19);
  const inspection = tid(seller, "inspection-demo-b");
  assert.equal(await inspection.getAttribute("data-state"), "quarantine");
  const saveInspection = inspection.getByRole("button");
  assert.ok(await saveInspection.isDisabled());
  await inspection.locator('input[value="released"]').check();
  await inspection.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await shot(seller, "nl-NL-lab-hold");
  await saveInspection.click();
  await seller
    .locator('[data-testid="inspection-demo-b"][data-state="released"]')
    .waitFor();
  assert.equal(await stock(), 20);
  pass(
    "Returned units enter quarantine. A completed inspection can release them to available stock once.",
  );
  await step(seller, "credit", "credited");
  assert.equal(await tid(seller, "step-demo-b-refund").count(), 0);
  assert.equal(
    await tid(seller, "provider-refund-demo-b").getAttribute("data-state"),
    "ready",
  );
  active = admin;
  await tid(admin, "operator-refresh").click();
  await part(admin, "credited");
  const refund = tid(admin, "provider-refund-demo-b");
  assert.match(await tid(admin, "refund-value-demo-b").innerText(), /34[,.]90/);
  assert.ok(await refund.getByRole("button").isDisabled());
  await refund.getByRole("checkbox").check();
  await refund.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await shot(admin, "nl-NL-lab-refund");
  await refund.getByRole("button").click();
  await admin
    .locator('[data-testid="server-payment"][data-status="refunded"]')
    .waitFor();
  assert.equal(await refund.getAttribute("data-state"), "confirmed");
  await tid(seller, "operator-refresh").click();
  await step(seller, "refund", "refund_recorded");
  await fees(true);
  const adjustedReport = await inspectSales(seller, {
    order: id,
    after: true,
    shot,
    out,
  });
  assert.notEqual(adjustedReport, originalReport);
  pass(
    "Seller period report reconciles the sale and full return. The scoped CSV has no buyer details. Destination filters invalidate prior exports.",
  );
  pass(
    "The statement export shows a 3.00 illustrative fee on goods only. A complete return reverses it to zero without a payout.",
  );
  pass(
    "After the credit, a different admin session verifies the refund through the separate test provider before the seller can record it.",
  );
  active = buyer;
  await buyer.reload();
  await part(buyer, "refund_recorded");
  assert.match(await tid(buyer, "server-total").innerText(), /34[,.]90/);
  await tid(buyer, "route-demo-b")
    .getByText("Remboursement", { exact: true })
    .waitFor({ state: "attached" });
  assert.match(await tid(buyer, "remaining-paid").innerText(), /^0[,.]00/);
  assert.equal(await tid(buyer, "calculation-demo-b").count(), 0);
  const refundView = tid(buyer, "provider-refund-demo-b");
  assert.equal(await refundView.getAttribute("data-state"), "confirmed");
  assert.equal(await refundView.getByRole("button").count(), 0);
  assert.equal(
    await tid(seller, "provider-refund-demo-b").getByRole("button").count(),
    0,
  );
  await refundView.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await shot(buyer, "fr-BE-lab-return");
  pass(
    "The buyer keeps the original order total after simulated credit and refund. A notice and an acknowledgment do not change stock.",
  );
  const studioWatcher = await tab(390);
  active = studioWatcher;
  const recheckStudio = await watchStudio({
    page: studioWatcher,
    origin,
    shot: (name) => shot(studioWatcher, "fr-BE-lab-" + name),
  });
  const recheckList = await watchList({
    origin,
    tab,
    shot,
    watch: (page) => (active = page),
  });
  const watching = await tab(390);
  active = watching;
  await watching.goto(
    origin + "/product/prd_006?country=BE&lang=fr&offer=" + pot,
  );
  await tid(watching, "add-to-cart-button").click();
  await tid(watching, "add-to-cart-notice").waitFor();
  await tid(watching, "nav-cart").click();
  assert.match(await tid(watching, "cart-total").innerText(), /34[,.]90/);
  active = seller;
  await tid(seller, "server-offers").getByRole("searchbox").fill(pot);
  const input = tid(seller, "server-price-" + pot);
  await input.fill("28,50");
  await tid(seller, "server-draft-" + pot).click();
  await tid(seller, "server-submit-" + pot).click();
  await tid(seller, "server-offer-state-" + pot)
    .filter({ hasText: "Ter beoordeling" })
    .waitFor();
  active = admin;
  await tid(admin, "operator-refresh").click();
  await tid(admin, "server-publish-" + pot).click();
  await tid(admin, "server-publish-" + pot).waitFor({ state: "detached" });
  active = studioWatcher;
  evidence.repricedStudio = await recheckStudio();
  assert.equal(await stock(), 20);
  pass(
    "Publishing a lower price while the Studio review is open stops the whole addition. A new confirmation matches the server quote at 33.45.",
  );
  evidence.repricedList = await recheckList();
  assert.equal(await stock(), 20);
  pass(
    "A concurrent list edit and an unconfirmed lower price are both stopped. An explicit destination change restores the list, a new quote matches 33.45 and only a deliberate reset clears unreadable preferences.",
  );
  active = watching;
  await watching.reload();
  await tid(watching, "accept-price-" + pot).waitFor();
  assert.ok(await tid(watching, "cart-checkout-button").isDisabled());
  await shot(watching, "fr-BE-lab-price");
  await tid(watching, "accept-price-" + pot).click();
  assert.ok(await tid(watching, "cart-checkout-button").isEnabled());
  assert.match(await tid(watching, "cart-total").innerText(), /33[,.]45/);
  await tid(watching, "cart-checkout-button").click();
  await tid(watching, "quote-ready").waitFor();
  assert.match(await tid(watching, "checkout-total").innerText(), /33[,.]45/);
  assert.equal(await stock(), 20);
  pass(
    "A price revision in a saved cart needs new consent, even for a decrease. The replacement server quote holds no stock.",
  );
  active = buyer;
  await buyer.goto(origin + "/product/prd_006?country=BE&lang=fr&offer=" + pot);
  await tid(buyer, "product-price").waitFor();
  assert.match(await tid(buyer, "product-price").innerText(), /28[,.]50/);
  await buyer.goto(origin + "/bestelling/" + id + "?country=BE&lang=fr");
  await part(buyer, "refund_recorded");
  assert.match(await tid(buyer, "server-total").innerText(), /34[,.]90/);
  pass(
    "A seller price revision appears only after independent publication and does not change the historical order.",
  );
  evidence.summary = await assertSummary({
    page: buyer,
    out,
    label: "fr-BE-lab",
    orderId: id,
    country: "BE",
    locale: "fr-BE",
    refund: 3490,
  });
  assert.equal(await tid(seller, "download-summary").count(), 0);
  const again = tid(buyer, "buy-again-" + pot);
  assert.match(await again.innerText(), /28[,.]50/);
  await again.click();
  await tid(buyer, "product-price").waitFor();
  assert.match(await tid(buyer, "product-price").innerText(), /28[,.]50/);
  assert.equal(new URL(buyer.url()).searchParams.get("offer"), pot);
  pass(
    "A buyer prints and downloads a redacted historical statement. Buy again opens the exact current offer without changing the historical price or refund.",
  );
  // Watching is an independent buyer tab with an unexpired quote at EUR 33.45.
  // A proposal cannot change it; approval requires review before any reservation.
  active = watching;
  await tid(watching, "fill-example").click();
  await tid(watching, "checkout-acceptTest").check();
  active = seller;
  await propose(seller, "BE", "light");
  await tid(seller, "delivery-open").evaluate((el) =>
    el.scrollIntoView({ block: "start" }),
  );
  await shot(seller, "nl-NL-delivery-seller");
  active = buyer;
  await buyer.reload();
  assert.equal(
    await tid(buyer, "product-delivery-standaard").getAttribute("data-cents"),
    "495",
  );
  active = admin;
  await tid(admin, "operator-refresh").click();
  await decide(admin, "BE", "light", async () => {
    await tid(admin, "delivery-open").evaluate((el) =>
      el.scrollIntoView({ block: "start" }),
    );
    await shot(admin, "nl-NL-delivery-review");
  });
  active = watching;
  assert.equal(await cents(watching, "checkout-total"), 3345);
  await tid(watching, "place-order-button").click();
  await tid(watching, "checkout-submit-error").waitFor();
  await tid(watching, "quote-ready").waitFor();
  assert.equal(await cents(watching, "checkout-total"), 3145);
  assert.equal(await tid(watching, "checkout-acceptTest").isChecked(), false);
  assert.equal(await stock(), 20);
  await shot(watching, "fr-BE-delivery-requote");
  const estimate = await windowOf(watching, "arrival-standaard");
  await tid(watching, "checkout-acceptTest").check();
  await tid(watching, "place-order-button").click();
  await part(watching, "reserved");
  assert.equal(await cents(watching, "server-total"), 3145);
  assert.deepEqual(await windowOf(watching, "order-delivery-window"), estimate);
  assert.equal(await stock(), 19);
  active = buyer;
  await buyer.reload();
  assert.equal(
    await tid(buyer, "product-delivery-standaard").getAttribute("data-cents"),
    "295",
  );
  await buyer.goto(origin + "/bestelling/" + id + "?country=BE&lang=fr");
  await part(buyer, "refund_recorded");
  assert.equal(await cents(buyer, "server-total"), 3490);
  assert.equal(await cents(buyer, "remaining-paid"), 0);
  pass(
    "A seller proposal leaves Belgian delivery unchanged until independent approval. The previous quote holds no stock. A buyer accepts the new EUR 31.45 total and delivery range. The earlier EUR 34.90 refund is preserved.",
  );
  active = admin;
  await adminSales(admin, { order: id, shot });
  pass(
    "Administration separates the two shops and opens an exact order from the report. An unpaid reservation is excluded.",
  );
  await inviteCycle(admin, other);
  // Keep the existing seller session and change only language and viewport.
  active = seller;
  for (const [country, lang, width] of [
    ["BE", "fr", 320],
    ["DE", "de", 390],
    ["FR", "fr", 1280],
    ["BE", "nl", 390],
    ["NL", "ar", 390],
    ["DE", "en", 800],
  ]) {
    await seller.setViewportSize({ width, height: 900 });
    await seller.goto(
      origin + "/workbench?country=" + country + "&lang=" + lang,
    );
    await tid(seller, "sales-open").click();
    await tid(seller, "sales-interval").waitFor();
    assert.equal(
      await seller.locator("html").getAttribute("lang"),
      lang + "-" + country,
    );
    assert.equal(
      await tid(seller, "sales-invoiceCents").getAttribute("data-cents"),
      "3490",
    );
    assert.equal(
      await tid(seller, "sales-residualCents").getAttribute("data-cents"),
      "0",
    );
    await tid(seller, "sales-panel").evaluate((el) =>
      el.scrollIntoView({ block: "start" }),
    );
    await shot(seller, lang + "-" + country + "-sales-" + width);
  }
  pass(
    "The same shop sees its own amounts in both Belgian languages, German, French, English and optional RTL Arabic.",
  );
  evidence.repeat = await repeatReturns({
    tab,
    origin,
    signIn,
    shot,
    stock,
    pot,
    pass,
    out,
    watch: (page) => (active = page),
  });
}

async function inviteCycle(admin, other) {
  const offer = "demo-offer-headphones-c";
  const candidate = await signIn("demo-c", 390);
  const sellerRow = tid(candidate, "application-demo-c");
  const adminRow = tid(admin, "application-demo-c");
  const status = (page, version) =>
    page
      .locator(
        '[data-testid="application-demo-c"][data-version="' + version + '"]',
      )
      .waitFor();
  const recheck = async (page, v) => {
    active = page;
    await tid(page, "operator-refresh").click();
    await status(page, v);
  };
  const publicOffers = async () =>
    (
      await (await fetch(origin + "/api/commerce/catalog")).json()
    ).offers.filter((o) => o.product === "prd_015");
  const before = await publicOffers();
  assert.equal(before.length, 2);
  assert.equal(await tid(other, "application-demo-c").count(), 0);
  assert.equal(await tid(admin, "seller-review-demo-c").count(), 0);
  assert.equal(await tid(candidate, "server-order").count(), 0);
  assert.ok(await tid(candidate, "server-submit-" + offer).isDisabled());
  const submit = async (language) => {
    await tid(candidate, "application-country").selectOption("BE");
    await tid(candidate, "application-language").selectOption(language);
    await tid(candidate, "application-returns").check();
    await tid(candidate, "application-terms").check();
    await tid(candidate, "application-submit").click();
  };
  await submit("fr");
  await status(candidate, 1);
  await recheck(admin, 1);
  await adminRow.locator("details summary").first().click();
  await tid(admin, "application-revise-support-demo-c").click();
  await status(admin, 2);
  await recheck(candidate, 2);
  await tid(candidate, "change-reason-demo-c").waitFor();
  assert.equal(await tid(candidate, "application-language").inputValue(), "fr");
  await sellerRow.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await shot(candidate, "nl-NL-lab-revise");
  await submit("nl");
  await status(candidate, 3);
  await recheck(admin, 3);
  await tid(admin, "application-check-demo-c").check();
  await adminRow.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await shot(admin, "nl-NL-lab-accept");
  await tid(admin, "application-accept-demo-c").click();
  await status(admin, 4);
  await recheck(candidate, 4);
  assert.equal(await sellerRow.getAttribute("data-state"), "accepted");
  const history = tid(candidate, "application-history-demo-c");
  await history.locator("summary").click();
  assert.equal(await history.locator("li").count(), 4);
  await sellerRow.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await shot(candidate, "nl-NL-lab-history");
  assert.deepEqual(await publicOffers(), before);
  pass(
    "An invited shop corrects the support language. An independent admin accepts the revised application. The draft remains private and other shops keep their listings.",
  );
  await tid(candidate, "server-submit-" + offer).click();
  await tid(candidate, "server-offer-state-" + offer)
    .filter({ hasText: "Ter beoordeling" })
    .waitFor();
  assert.deepEqual(await publicOffers(), before);
  await recheck(admin, 4);
  await tid(admin, "server-publish-" + offer).click();
  await tid(admin, "server-publish-" + offer).waitFor({ state: "detached" });
  const after = await publicOffers();
  assert.deepEqual(
    after.filter((o) => o.id !== offer),
    before,
  );
  assert.equal(after.find((o) => o.id === offer)?.available, 3);
  assert.equal(after.find((o) => o.id === offer)?.price, 6850);
  const shop = await tab(390);
  await shop.goto(origin + "/product/prd_015?country=BE&lang=fr");
  await tid(shop, "product-seller").waitFor();
  assert.equal(await shop.locator("input[name=buyer-offer]").count(), 3);
  assert.ok(await tid(shop, "offer-radio-" + offer).isChecked());
  assert.match(
    await tid(shop, "product-seller").innerText(),
    /Boutique test C/,
  );
  await tid(shop, "product-price").evaluate((el) =>
    el.scrollIntoView({ block: "start" }),
  );
  await shot(shop, "fr-BE-lab-third");
  await tid(shop, "product-seller").getByRole("link").click();
  await tid(shop, "merchant-store").waitFor();
  assert.equal(await tid(shop, "discovery-product").count(), 1);
  pass(
    "Independent offer review adds a third seller, three units at 68.50 on one existing SKU. A buyer in Belgium compares all three and opens the shop in French.",
  );
}
