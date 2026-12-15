/** End-to-end smoke checks against the isolated Nitro app. Synthetic details only. */
import { fullPriceJourney } from "./full-price-browser.mjs";
import { comparisonJourney } from "./comparison-browser.mjs";
import { giftJourney } from "./gift-browser.mjs";
import assert from "node:assert/strict";
import { nitroOrigin } from "./nitro-origin.mjs";
import { compareBasket, compareCombination } from "./basket-browser.mjs";
import { assertSummary } from "./summary-browser.mjs";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { checkShopNavigation, checkImagesOn } from "./shop-navigation.mjs";
import { MARKETS } from "../../packages/markets/index.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const out = resolve(process.env.BROWSER_EVIDENCE_DIR || "/tmp/borvat-markets");
await mkdir(out, { recursive: true });
if (!process.env.PLAYWRIGHT_MODULE || !process.env.AXE_MODULE)
  throw Error(
    "Set PLAYWRIGHT_MODULE and AXE_MODULE to installed local modules",
  );
const { chromium } = await import(
  pathToFileURL(resolve(process.env.PLAYWRIGHT_MODULE))
);
let origin;
const local = spawn(process.execPath, [".output/server/index.mjs"], {
  cwd: root + "apps/marketplace",
  env: {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    TMPDIR: process.env.TMPDIR,
    NITRO_HOST: "127.0.0.1",
    NITRO_PORT: "0",
    NODE_OPTIONS:
      "--import=" +
      new URL("../foundation/no-external-network.mjs", import.meta.url).href,
  },
  stdio: ["ignore", "pipe", "inherit"],
});
const results = [];
let browser;

async function visit([country, lang, width, term, expectedMethod]) {
  const locale = (lang || MARKETS[country].language) + "-" + country;
  const label = locale + "-" + width;
  const context = await browser.newContext({
    viewport: { width, height: width > 900 ? 900 : 844 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  const errors = [],
    requests = [],
    failures = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (log) => {
    if (/hydration|hydrating|Minified React error/i.test(log.text()))
      errors.push(log.text());
  });
  page.on("requestfailed", (req) =>
    failures.push([
      req.url(),
      req.failure()?.errorText,
      page.url(),
      report.checks.at(-1)?.name,
    ]),
  );
  await page.route("**/*", (route) => {
    if (new URL(route.request().url()).origin === origin)
      return route.continue();
    requests.push(route.request().url());
    return route.abort();
  });
  const test = (id) => page.getByTestId(id);
  const params = "?country=" + country + (lang ? "&lang=" + lang : "");
  const report = { label, checks: [], status: "RUNNING" };
  results.push(report);
  const shot = async (name, fullPage = false) => {
    await page.evaluate(() => document.fonts.ready);
    await checkImagesOn(page);
    assert.equal(await page.locator("html").getAttribute("lang"), locale);
    assert.equal(
      await page.locator("html").getAttribute("dir"),
      lang === "ar" ? "rtl" : "ltr",
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
      label + " overflow " + name,
    );
    assert.equal(await page.locator("main").count(), 1);
    const broken = await page.evaluate(() =>
      Array.from(document.images)
        .filter((img) => img.complete && !img.naturalWidth)
        .map((img) => img.getAttribute("src")),
    );
    assert.deepEqual(broken, []);
    if (!(await page.evaluate(() => !!window.axe)))
      await page.addScriptTag({ path: resolve(process.env.AXE_MODULE) });
    const axe = await page.evaluate(async () =>
      (
        await window.axe.run({
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
          },
        })
      ).violations.map((v) => [
        v.id,
        v.impact,
        v.nodes.length,
        v.nodes[0].target,
        v.nodes[0].failureSummary,
      ]),
    );
    report.checks.push({ name, axe });
    if (axe.length) console.error(label, name, JSON.stringify(axe));
    await page.screenshot({
      path: out + "/" + label + "-" + name + ".jpg",
      quality: 91,
      fullPage,
    });
  };
  try {
    report.saving = await compareBasket({ page, origin, params, shot });
    report.combination = await compareCombination({
      page,
      origin,
      params,
      shot,
    });
    report.fullPrice = await fullPriceJourney({
      page,
      origin,
      country,
      lang: locale.split("-")[0],
      term,
      shot,
    });
    report.comparison = await comparisonJourney({
      page,
      origin,
      country,
      lang: locale.split("-")[0],
      shot,
    });
    report.gifts = await giftJourney({ page, shot });
    const response = await page.goto(origin + "/" + params);
    assert.ok(response.ok());
    const html = await response.text();
    assert.ok(html.includes('lang="' + locale + '"'));
    assert.ok(html.includes('dir="' + (lang === "ar" ? "rtl" : "ltr") + '"'));
    await test("discovery-product").first().waitFor();
    await page.waitForFunction(() =>
      document.querySelector(".bv-rail-wrap .bv-next"),
    );
    assert.ok(await test("language-select").isVisible());
    assert.ok(await test("country-select").isVisible());
    assert.equal(await test("country-select").inputValue(), country);
    await shot("home");
    // Capture geometry before secondary journeys touch navigation and viewport position.
    report.geometry = await page.evaluate(() => {
      const dimensions = (selector) => {
        const { x, y, width, height } = document
          .querySelector(selector)
          .getBoundingClientRect();
        return [x, y, width, height].map(Math.round);
      };
      return {
        header: dimensions(".bv-header"),
        search: dimensions(".bv-search-field"),
        hero: dimensions(".bv-hero"),
        promotion: dimensions(".bv-promo"),
      };
    });
    assert.equal(report.geometry.header[3], width > 800 ? 161 : 144);
    if (width === 1440) {
      assert.deepEqual(report.geometry.search, [359, 44, 640, 48]);
      assert.deepEqual(report.geometry.hero, [144, 185, 1152, 324]);
      assert.equal(report.geometry.promotion[1], 549);
    }
    await (
      width > 800
        ? page.locator(".bv-categories")
        : page.locator(".bv-mobile-menu")
    ).click();
    await page.getByRole("dialog").waitFor();
    assert.equal(
      await page.locator('[data-testid^="nav-category-"]').count(),
      12,
    );
    await shot("menu");
    await page.keyboard.press("Escape");
    const typo = {
      nl: "koptelefon",
      de: "Kopfhörre",
      fr: "casqeu sans fil",
      en: "headphxnes",
      ar: "سمعات",
    }[locale.slice(0, 2)];
    await test("search-input").fill(typo);
    await test("search-submit").click();
    await test("spelling-option-0").waitFor();
    assert.equal(new URL(page.url()).searchParams.get("q"), typo);
    assert.equal(await test("discovery-product").count(), 0);
    await shot("spelling");
    await test("spelling-option-0").click();
    await test("product-link-prd_015").waitFor();
    assert.notEqual(new URL(page.url()).searchParams.get("q"), typo);
    await test("search-input").fill(term);
    await test("search-suggestion-prd_006").waitFor();
    await page.keyboard.press("ArrowDown");
    assert.equal(
      await test("search-input").getAttribute("aria-activedescendant"),
      "bv-option-0",
    );
    await page.keyboard.press("Escape");
    await test("search-submit").click();
    await page.waitForURL(
      (u) => u.pathname === "/discover" && u.searchParams.get("q") === term,
    );
    await test("results-count").waitFor();
    await test("product-link-prd_006").waitFor();
    assert.equal(await test("discovery-product").count(), 1);
    await shot("search");
    await test("save-prd_006").click();
    await test("nav-saved").click();
    await page.waitForURL((u) => u.searchParams.get("view") === "saved");
    await page.reload();
    await test("product-link-prd_006").waitFor();
    assert.equal(
      await test("save-prd_006").getAttribute("aria-pressed"),
      "true",
    );
    await test("product-link-prd_006").click();
    await test("product-title").waitFor();
    assert.equal(
      await test("buyer-sku-select").inputValue(),
      "sku-prd_006-medium",
    );
    assert.match(await test("product-price").innerText(), /29[,.]95/);
    await shot("variant");
    // Following the merchant from a saved item opens only that shop's offers.
    const productPage = page.url();
    const merchant = test("product-seller").getByRole("link");
    const name = await merchant.textContent();
    await merchant.click();
    await page.waitForURL(
      (u) =>
        u.searchParams.get("merchant") === "demo-b" &&
        !u.searchParams.has("view"),
    );
    await test("merchant-store").waitFor();
    assert.equal(await page.locator("h1").textContent(), name);
    await shot("merchant");
    await test("merchant-dept-Wonen").click();
    await page.waitForURL((u) => u.searchParams.get("category") === "Wonen");
    await test("merchant-clear").waitFor();
    await test("merchant-query").fill("eettafel");
    await test("merchant-search").click();
    await page.waitForURL(
      (u) =>
        u.searchParams.get("q") === "eettafel" &&
        u.searchParams.get("merchant") === "demo-b" &&
        !u.searchParams.has("category"),
    );
    // The dining table is also in the previous category. The URL changes
    // before React commits the new view. Wait for the independent header
    // field to reflect the merchant query before inspecting its results.
    await page.waitForFunction(
      () =>
        document.querySelector('[data-testid="search-input"]')?.value ===
        "eettafel",
    );
    await test("product-link-prd_001").waitFor();
    assert.equal(await test("discovery-product").count(), 1);
    assert.equal(
      new URL(
        await test("product-link-prd_001").getAttribute("href"),
        origin,
      ).searchParams.get("offer"),
      "demo-offer-alternative",
    );
    assert.match(await page.locator(".bv-card-price").innerText(), /759/);
    await test("merchant-exit").click();
    await page.waitForURL(
      (u) =>
        u.searchParams.get("q") === "eettafel" &&
        !u.searchParams.has("merchant"),
    );
    await test("merchant-store").waitFor({ state: "detached" });
    assert.match(await page.locator(".bv-card-price").innerText(), /749/);
    await page.goto(productPage);
    await test("product-title").waitFor();
    const recent = () =>
      page.evaluate(() => sessionStorage.getItem("borvat.isolated.recent.v2"));
    const saved = () =>
      page.evaluate(() => localStorage.getItem("borvat.isolated.saved.v1"));
    assert.equal(await recent(), null, "viewing a product is not an opt-in");
    assert.equal(await test("history-opt-in").isChecked(), false);
    await test("history-opt-in").check();
    await page.waitForFunction(
      () => sessionStorage.getItem("borvat.isolated.recent.v2") !== null,
    );
    assert.deepEqual(JSON.parse(await recent()), ["prd_006"]);
    await test("add-to-cart-button").click();
    await test("add-to-cart-notice").waitFor();
    await test("search-input").fill("eettafel");
    await test("search-suggestion-prd_001").waitFor();
    await checkImagesOn(page);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await test("offer-radio-demo-offer-1").waitFor();
    await checkImagesOn(page);
    await test("add-to-cart-button").click();
    await test("nav-cart").click();
    await test("cart-line-demo-offer-1").waitFor();
    await test("cart-line-demo-offer-6-medium").waitFor();
    await shot("basket", true);
    await test("checkout-seller-demo-b").click();
    await test("checkout-subset").waitFor();
    assert.equal(await test("checkout-lines").locator("li").count(), 1);
    assert.equal(await test("checkout-country").inputValue(), country);
    assert.equal(await test("payment-" + expectedMethod).isChecked(), true);
    assert.match(await test("checkout-total").innerText(), /34[,.]90/);
    await test("shipping-express").check();
    assert.match(await test("checkout-total").innerText(), /37[,.]90/);
    await test("shipping-standaard").check();
    await test("fill-example").click();
    assert.equal(
      await test("checkout-postalCode").inputValue(),
      MARKETS[country].postalExample,
    );
    await test("checkout-acceptTest").check();
    await shot("checkout", true);
    await test("place-order-button").click();
    await test("order-confirmation").waitFor();
    const orderId = await test("order-id").innerText();
    assert.match(orderId, /^TEST-/);
    await page.reload();
    await test("order-confirmation").waitFor();
    assert.equal(await test("order-id").innerText(), orderId);
    assert.match(await test("order-total").innerText(), /34[,.]90/);
    assert.ok(
      (await test("order-address").innerText()).includes(
        MARKETS[country].postalExample,
      ),
    );
    await shot("order", true);
    assert.deepEqual(JSON.parse(await recent()), ["prd_001", "prd_006"]);
    await test("footer-privacy").click();
    await page.getByRole("dialog").waitFor();
    assert.equal(await test("history-opt-in").isChecked(), true);
    await test("history-opt-in").uncheck();
    assert.equal(await recent(), null);
    await test("clear-saved").click();
    await test("keep-saved").click();
    assert.deepEqual(JSON.parse(await saved()), ["prd_006"]);
    await test("clear-saved").click();
    await shot("preferences");
    await test("confirm-clear-saved").click();
    assert.equal(await saved(), null);
    await page.keyboard.press("Escape");
    await page.reload();
    await test("order-confirmation").waitFor();
    assert.equal(await test("order-id").innerText(), orderId);
    report.preferences =
      "opt-in per tab, clear history and favorites independently, keep orders and basket";
    report.summary = await assertSummary({
      page,
      out,
      label,
      orderId,
      country,
      locale,
    });
    const again = test("buy-again-demo-offer-6-medium");
    await again.click();
    await test("product-price").waitFor();
    assert.match(await test("product-price").innerText(), /29[,.]95/);
    assert.equal(await recent(), null, "revisit after opting out");
    await page.goBack();
    await test("order-confirmation").waitFor();
    await test("cancel-test-order").click();
    await test("keep-test-order").click();
    assert.equal(await test("cancelled-at").count(), 0);
    await test("remaining-cart").click();
    await test("cart-line-demo-offer-1").waitFor();
    assert.equal(await test("cart-line-demo-offer-6-medium").count(), 0);
    await checkImagesOn(page);
    await page.goto(origin + "/discover" + params + "&category=Elektronica");
    const featured = test("category-highlight");
    await featured.waitFor();
    assert.equal(
      new URL(await featured.getAttribute("href"), origin).pathname,
      "/product/prd_015",
    );
    assert.equal(
      await featured.getAttribute("href"),
      await test("product-link-prd_015").getAttribute("href"),
    );
    assert.equal(await page.locator(".bv-guide-links a").count(), 4);
    await shot("department");
    const launch = await featured.boundingBox();
    assert.equal(Math.round(launch.height), 230);
    if (width === 1440)
      assert.deepEqual(
        [Math.round(launch.x), Math.round(launch.width)],
        [400, 896],
      );
    await test("expand-guide").click();
    assert.ok(await page.locator("#bv-guide-hint").isVisible());
    await test("expand-guide").click();
    assert.equal(await page.locator("#bv-guide-hint").isVisible(), false);
    await test("compare-prd_015").check();
    await test("compare-prd_016").check();
    await test("compare-open").click();
    await page.getByRole("dialog").waitFor();
    assert.equal(await page.locator(".bv-compare thead th").count(), 3);
    await shot("comparison");
    await page.keyboard.press("Escape");
    await test("layout-toggle").click();
    await page.locator(".bv-layout-list").waitFor();
    await page.goto(origin + "/discover" + params + "&max=30&stock=1");
    await test("product-link-prd_006").waitFor();
    assert.equal(await test("discovery-product").count(), 5);
    if (width <= 800) await test("mobile-filters-toggle").click();
    const facets =
      width <= 800 ? page.getByRole("dialog") : page.locator("aside");
    await facets.getByTestId("filter-category-tuin").click();
    await page.waitForFunction(
      () =>
        document.querySelectorAll('[data-testid="discovery-product"]')
          .length === 1,
    );
    if (width <= 800) await page.keyboard.press("Escape");
    await test("product-link-prd_006").click();
    await test("buyer-sku-select").waitFor();
    assert.equal(
      await test("buyer-sku-select").inputValue(),
      "sku-prd_006-medium",
    );
    await checkImagesOn(page);
    await page.goto(
      origin + "/product/prd_001" + params + "&offer=no-longer-listed",
    );
    await test("no-offer").waitFor();
    assert.equal(await test("add-to-cart-button").count(), 0);
    await test("confirm-alternative").click();
    await checkImagesOn(page);
    await test("add-to-cart-button").waitFor();
    await checkImagesOn(page);
    await page.waitForURL(
      (u) => u.searchParams.get("offer") === "demo-offer-1",
    );
    await page.goto(origin + "/workbench" + params);
    await test("ops-seller").waitFor();
    await checkImagesOn(page);
    await test("ops-seller").selectOption("demo-b");
    await checkImagesOn(page);
    await test("prepare-" + orderId).waitFor();
    const requestText = await test("order").innerText();
    assert.ok(requestText.includes(orderId));
    assert.ok(!requestText.includes("example.test"));
    assert.ok(!requestText.includes("demo-offer-1"));
    await shot("seller");
    await test("prepare-" + orderId).click();
    assert.equal(await test("prepare-" + orderId).count(), 0);
    await checkImagesOn(page);
    await test("ops-seller").selectOption("demo-a");
    await checkImagesOn(page);
    assert.equal(await test("order").count(), 0);
    await test("ops-search").fill("sku-prd_001");
    const price = test("price-demo-offer-1");
    await price.fill("123,456");
    await test("draft-demo-offer-1").click();
    await page.getByRole("alert").waitFor();
    await price.fill("623,50");
    await test("draft-demo-offer-1").click();
    await test("review-demo-offer-1").click();
    await test("ops-role-Beheer").waitFor();
    await checkImagesOn(page);
    await test("ops-role-Beheer").click();
    await checkImagesOn(page);
    await test("publish-demo-offer-1").waitFor();
    await shot("admin");
    await test("return-demo-offer-1").click();
    await test("ops-role-Beheer").waitFor();
    await checkImagesOn(page);
    await test("ops-role-Verkoper").click();
    await checkImagesOn(page);
    await test("ops-filter").selectOption("draft");
    await test("review-demo-offer-1").click();
    await page.reload();
    await test("ops-role-Beheer").waitFor();
    await checkImagesOn(page);
    await test("ops-role-Beheer").click();
    await checkImagesOn(page);
    await test("publish-demo-offer-1").click();
    assert.equal(await test("ops-history").locator("li").count(), 5);
    await checkImagesOn(page);
    await page.goto(origin + "/cart" + params);
    await test("accept-price-demo-offer-1").waitFor();
    assert.equal(await test("cart-checkout-button").isDisabled(), true);
    await shot("price-review");
    await test("accept-price-demo-offer-1").click();
    assert.equal(await test("cart-checkout-button").isEnabled(), true);
    assert.match(await test("cart-total").innerText(), /623[,.]50/);
    await page.goto(origin + "/bestelling/" + orderId + params);
    await test("order-status").waitFor();
    assert.match(await test("order-total").innerText(), /34[,.]90/);
    assert.equal(await test("cancel-test-order").count(), 0);
    await test("request-return-demo-b").locator("summary").click();
    await test("notice-units-demo-b").fill("2");
    assert.ok(await test("notice-send-demo-b").isDisabled());
    await test("notice-units-demo-b").fill("1");
    await shot("return-form", true);
    await test("notice-send-demo-b").click();
    await test("notice-demo-b").waitFor();
    await page.reload();
    await test("notice-demo-b").waitFor();
    await test("footer-workbench").click();
    await test("ops-seller").waitFor();
    assert.equal(await test("see-return-demo-b").count(), 0);
    await checkImagesOn(page);
    await test("ops-seller").selectOption("demo-b");
    await checkImagesOn(page);
    await test("see-return-demo-b").click();
    await test("seen-demo-b").waitFor();
    await page.goto(origin + "/bestelling/" + orderId + params);
    await test("seen-demo-b").waitFor();
    assert.match(await test("order-total").innerText(), /34[,.]90/);
    await shot("return-status", true);
    const reviewOffer = "demo-offer-6-medium";
    const question = test("ask-about-order");
    await question.locator("summary").click();
    assert.equal(await test("case-line").inputValue(), reviewOffer);
    await test("case-topic").selectOption("delivery");
    const messages = {
      nl: [
        "Mijn pakket heeft geen verzendlabel. Wat moet ik doen?",
        "Je vindt het etiket aan de zijkant van de doos.",
        "Bedankt, ik heb het etiket gevonden.",
      ],
      de: [
        "Auf meinem Paket fehlt das Etikett. Was soll ich tun?",
        "Das Etikett befindet sich an der Seite des Kartons.",
        "Vielen Dank, ich habe es gefunden.",
      ],
      fr: [
        "Il manque l’étiquette sur le colis. Que dois-je faire ?",
        "L’étiquette est sur le côté du carton.",
        "Merci, je viens de la trouver.",
      ],
      en: [
        "I cannot find the label on my parcel. What should I do?",
        "The label is on the side of your parcel.",
        "Thanks, I found it.",
      ],
      ar: [
        "ما لقيت ملصق الشحن على الطرد، وين ممكن يكون؟",
        "الملصق موجود على جانب الصندوق.",
        "شكرًا، لقيت الملصق.",
      ],
    }[locale.split("-")[0]];
    await test("case-message").fill(messages[0]);
    await test("case-send").click();
    const thread = test("case-" + reviewOffer);
    await thread.waitFor();
    assert.equal(await thread.getAttribute("data-state"), "waitingPlatform");
    await page.goto(origin + "/workbench" + params);
    await test("ops-seller").waitFor();
    assert.equal(await thread.count(), 0);
    await checkImagesOn(page);
    await test("ops-seller").selectOption("demo-b");
    await checkImagesOn(page);
    assert.equal(await thread.count(), 0);
    await test("ops-role-Beheer").click();
    await thread.locator("summary").click();
    const [brief, internal] = {
      nl: [
        "Waar zit het label op deze verpakking?",
        "Bij dit model plakken wij het label aan de zijkant.",
      ],
      de: [
        "Wo ist der Aufkleber auf dieser Verpackung?",
        "Bei diesem Modell kleben wir ihn an die Seite.",
      ],
      fr: [
        "Où placez-vous l’étiquette sur cet emballage ?",
        "Sur ce modèle, nous la plaçons sur le côté.",
      ],
      en: [
        "Where is the label on this packaging?",
        "For this model, we put it on the side.",
      ],
      ar: [
        "أين تضعون الملصق على هذه العبوة؟",
        "نضعه على الجانب في هذا الموديل.",
      ],
    }[locale.split("-")[0]];
    await test("case-action").selectOption("reply");
    await test("case-message").fill(messages[0]);
    await test("case-action").selectOption("consult");
    assert.equal(await test("case-message").inputValue(), "");
    await test("case-message").fill(brief);
    assert.equal(await test("case-send").isDisabled(), true);
    await test("case-privacy").check();
    await test("case-send").click();
    assert.equal(await thread.getAttribute("data-state"), "waitingSeller");
    await test("ops-role-Verkoper").click();
    await thread.locator("summary").click();
    assert.ok(!(await thread.textContent()).includes(messages[0]));
    assert.ok((await thread.textContent()).includes(brief));
    await test("case-action").selectOption("reply");
    await test("case-message").fill(internal);
    await test("case-send").click();
    assert.equal(await thread.getAttribute("data-state"), "waitingPlatform");
    await test("ops-role-Beheer").click();
    await thread.locator("summary").click();
    assert.equal(await test("case-event").count(), 3);
    await test("case-action").selectOption("reply");
    await test("case-message").fill(messages[1]);
    await test("case-send").click();
    assert.equal(await thread.getAttribute("data-state"), "waitingBuyer");
    await page.goto(origin + "/bestelling/" + orderId + params);
    await thread.locator("summary").click();
    assert.ok(!(await thread.textContent()).includes(internal));
    assert.ok(!(await thread.textContent()).includes(brief));
    await test("case-action").selectOption("close");
    await test("case-message").fill(messages[2]);
    await thread.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot("support");
    await test("case-send").click();
    await page.reload();
    await thread.waitFor();
    assert.equal(await thread.getAttribute("data-state"), "closed");
    assert.equal(await test("case-event").count(), 3);
    assert.equal(await test("case-send").count(), 0);
    const reviewForm = test("rate-" + reviewOffer);
    const reviewMessage = {
      nl: "De pot past mooi op de vensterbank en voelt stevig aan.",
      de: "Der Topf steht stabil und passt gut auf die Fensterbank.",
      fr: "Le pot est stable et tient bien sur le rebord de la fenêtre.",
      en: "This pot is stable and fits nicely on the windowsill.",
      ar: "الأصيص ثابت ومقاسه مناسب لرفّ الشباك.",
    }[locale.split("-")[0]];
    await reviewForm.locator("summary").click();
    await reviewForm.getByTestId("star-4").check();
    await reviewForm.getByTestId("review-comment").fill(reviewMessage);
    assert.ok(await reviewForm.getByTestId("review-send").isDisabled());
    await reviewForm.getByTestId("review-received").check();
    await shot("review-form", true);
    await reviewForm.getByTestId("review-send").click();
    const status = test("review-status-" + reviewOffer);
    await status.waitFor();
    assert.equal(await status.getAttribute("data-state"), "pending");
    await page.goto(origin + "/workbench" + params);
    await test("ops-role-Beheer").waitFor();
    await checkImagesOn(page);
    await test("ops-role-Beheer").click();
    await checkImagesOn(page);
    await test("moderation-panel").locator("summary").click();
    const decision = test("moderate-" + reviewOffer);
    await decision.getByTestId("review-decision").selectOption("publish");
    await decision.getByTestId("review-apply").click();
    await decision.locator('[data-state="published"]').waitFor();
    await page.goto(origin + "/product/prd_006" + params);
    const reviews = test("published-reviews");
    await reviews.waitFor();
    assert.ok((await reviews.innerText()).includes(reviewMessage));
    assert.equal(
      await reviews.locator("p[lang]").getAttribute("lang"),
      locale.split("-")[0],
    );
    assert.ok(!(await reviews.innerText()).includes(orderId));
    await reviews.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot("published-review");
    await page.goto(origin + "/afrekenen" + params);
    await test("fill-example").click();
    await test("checkout-acceptTest").check();
    await checkImagesOn(page);
    const next = country === "NL" ? "BE" : "NL";
    await test("country-select").selectOption(next);
    await page.waitForURL((u) => u.searchParams.get("country") === next);
    await page.waitForFunction(
      (pc) => document.querySelector("#checkout-postalCode")?.value === pc,
      MARKETS[next].postalExample,
    );
    assert.equal(await test("checkout-acceptTest").isChecked(), false);
    assert.equal(
      await test(
        next === "NL" ? "payment-test-ideal" : "payment-test-bancontact",
      ).isChecked(),
      true,
    );
    await test("checkout-acceptTest").check();
    await test("checkout-country").selectOption(country);
    await page.waitForURL((u) => u.searchParams.get("country") === country);
    await page.waitForFunction(
      (pc) => document.querySelector("#checkout-postalCode")?.value === pc,
      MARKETS[country].postalExample,
    );
    assert.equal(await test("checkout-acceptTest").isChecked(), false);
    assert.equal(await test("payment-" + expectedMethod).isChecked(), true);
    await test("language-select").selectOption("fr");
    await page.waitForFunction(() =>
      document.documentElement.lang.startsWith("fr-"),
    );
    assert.equal(await test("checkout-country").inputValue(), country);
    await test("language-select").selectOption(locale.split("-")[0]);
    await page.waitForFunction(
      (l) => document.documentElement.lang === l,
      locale,
    );
    await test("fill-example").click();
    await test("checkout-acceptTest").check();
    await test("place-order-button").click();
    await test("order-confirmation").waitFor();
    assert.notEqual(await test("order-id").innerText(), orderId);
    await test("cancel-test-order").click();
    await shot("cancel-dialog");
    await test("confirm-cancel").click();
    await test("cancelled-at").waitFor();
    await page.reload();
    await test("cancelled-at").waitFor();
    assert.equal(await test("cancel-test-order").count(), 0);
    await checkImagesOn(page);
    assert.equal(await test("request-return-demo-a").count(), 0);
    await test("footer-workbench").click();
    await test("ops-seller").waitFor();
    await checkImagesOn(page);
    assert.equal(
      await test("ops-orders").locator('[data-testid^="prepare-"]').count(),
      0,
    );
    await page.goto(origin + "/requests" + params);
    await test("order-filters").waitFor();
    assert.equal(await page.locator('[data-testid^="order-row-"]').count(), 2);
    await test("order-queue").selectOption("support");
    await test("filter-orders").click();
    assert.equal(await page.locator('[data-testid^="order-row-"]').count(), 1);
    await test("order-row-" + orderId).waitFor();
    await test("order-number").fill("NOT-AN-ORDER");
    await test("filter-orders").click();
    assert.equal(await page.locator('[data-testid^="order-row-"]').count(), 0);
    await test("reset-orders").click();
    await test("order-number").fill(orderId.toLowerCase());
    await test("order-queue").selectOption("returns");
    await test("filter-orders").click();
    await test("order-row-" + orderId).waitFor();
    await shot("history");
    report.navigation = await checkShopNavigation(
      page,
      origin,
      params,
      width,
      locale,
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    assert.deepEqual(failures, []);
    assert.deepEqual(
      report.checks.flatMap((c) => c.axe),
      [],
    );
    report.status = "PASS";
  } catch (error) {
    report.status = "FAIL";
    report.error = error.message;
    report.errors = errors;
    report.requests = requests;
    report.failures = failures;
    console.error(label, error.stack);
    await page.screenshot({
      path: out + "/" + label + "-failed.jpg",
      fullPage: true,
    });
  } finally {
    await context.close();
  }
}

try {
  origin = await nitroOrigin(local);
  let ready = false;
  for (let i = 0; i < 80; i++) {
    if (local.exitCode !== null) throw Error("Local server exited");
    try {
      const response = await fetch(origin + "/");
      if ((await response.text()).includes("gift-campaign")) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(ready, "Build the isolated storefront first");
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    headless: true,
  });
  const cases = [
    ["NL", "", 1440, "plantenpot", "test-ideal"],
    ["DE", "", 390, "Übertopf", "test-card"],
    ["FR", "", 390, "cache-pot", "test-card"],
    ["BE", "fr", 320, "cache-pot", "test-bancontact"],
    ["BE", "", 1440, "plantenpot", "test-bancontact"],
    ["DE", "en", 800, "planter", "test-card"],
    ["NL", "ar", 390, "أصيص", "test-ideal"],
  ];
  for (let i = 0; i < cases.length; i += 2)
    await Promise.all(cases.slice(i, i + 2).map(visit));
  if (results.some((r) => r.status !== "PASS")) process.exitCode = 1;
} finally {
  await browser?.close();
  local.kill("SIGTERM");
  await writeFile(
    out + "/markets.json",
    JSON.stringify(
      {
        scope: "Isolated synthetic storefront. Automated WCAG checks only.",
        results,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(results.map((r) => [r.label, r.status]));
}
