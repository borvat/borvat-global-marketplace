import { confirmAfterDelivery } from "./withdrawal-browser.mjs";
import assert from "node:assert/strict";
import { cents } from "./delivery-browser.mjs";
const tid = (p, id) => p.getByTestId(id);
const focus = (locator, block = "center") =>
  locator.evaluate((el, p) => el.scrollIntoView({ block: p }), block);
async function open(locator) {
  if (!(await locator.evaluate((el) => el.open)))
    await locator.locator("summary").click();
}
export async function parcelJourney({
  out,
  tab,
  origin,
  signIn,
  shot,
  pass,
  watch,
}) {
  const offer = "demo-offer-6-medium";
  const inventory = async () =>
    (await (await fetch(origin + "/api/commerce/catalog")).json()).offers.find(
      (x) => x.id === offer,
    );
  const before = await inventory(),
    price = before.price;
  assert.ok(before.available >= 3);
  assert.ok([2850, 2995].includes(price));
  const buyer = await tab(360);
  await buyer.goto(
    origin + "/product/prd_006?country=FR&lang=fr&offer=" + offer,
  );
  await tid(buyer, "add-to-cart-button").click();
  await tid(buyer, "add-to-cart-notice").waitFor();
  await tid(buyer, "nav-cart").click();
  for (let i = 0; i < 2; i++)
    await tid(buyer, "cart-qty-" + offer + "-increase").click();
  await tid(buyer, "cart-checkout-button").click();
  await tid(buyer, "fill-example").click();
  await tid(buyer, "shipping-express").check();
  const total = price * 3 + 795;
  await buyer
    .locator(
      '[data-testid="quote-ready"][data-method=express][data-country=FR]',
    )
    .waitFor();
  assert.equal(await cents(buyer, "checkout-total"), total);
  await tid(buyer, "checkout-acceptTest").check();
  await tid(buyer, "place-order-button").click();
  const id = await tid(buyer, "server-order-id").innerText();
  const card = (p) => tid(p, "server-order").filter({ hasText: id });
  const control = (p, what) => tid(card(p), what + "-demo-b");
  const wait = async (p, state) =>
    card(p)
      .locator('[data-testid="portion-demo-b"][data-state="' + state + '"]')
      .waitFor();
  const refresh = async (p, state) => {
    watch(p);
    await p.reload();
    await wait(p, state);
  };
  await wait(buyer, "reserved");
  assert.equal((await inventory()).available, before.available - 3);
  const seller = await signIn("demo-b", 390);
  await wait(seller, "reserved");
  assert.equal(await control(seller, "split").count(), 0);
  const admin = await signIn("admin", 1280);
  await tid(card(admin), "simulate-payment").click();
  await card(admin)
    .locator('[data-testid="server-payment"][data-status="succeeded"]')
    .waitFor();
  await refresh(seller, "reserved");
  const choose = control(seller, "split");
  assert.equal(await choose.inputValue(), "1");
  await choose.selectOption("3");
  const preview = control(seller, "parcel-preview");
  const packs = async () => tid(preview, "parcel-quantity").allTextContents();
  assert.deepEqual(await packs(), ["1 × 1", "1 × 1", "1 × 1"]);
  await choose.selectOption("2");
  assert.deepEqual(await packs(), ["2 × 1", "1 × 1"]);
  await focus(preview);
  await shot(seller, "nl-NL-parcels-preview-390");
  const step = async (action, after) => {
    watch(seller);
    await tid(card(seller), "step-demo-b-" + action).click();
    await wait(seller, after);
  };
  const first = async (state) => {
    await step("pick", "picked");
    assert.equal(await choose.count(), 0);
    await step("pack", "packed");
    await step("ship", state);
  };
  await first("partially_shipped");
  assert.equal(await tid(card(seller), "step-demo-b-invoice").count(), 0);
  await refresh(buyer, "partially_shipped");
  const progress = control(buyer, "parcel-progress");
  assert.deepEqual(
    await progress.locator("dd:not([aria-hidden])").allTextContents(),
    ["1 / 2", "0 / 2"],
  );
  assert.match(
    await tid(card(buyer), "server-portion-state").innerText(),
    /Envoi partiel/,
  );
  const pending = tid(card(buyer), "pending-demo-b-2");
  await open(pending);
  assert.deepEqual(await tid(pending, "parcel-quantity").allTextContents(), [
    "1 × 1",
  ]);
  await focus(progress, "start");
  await shot(buyer, "fr-FR-parcels-waiting-360");
  pass(
    "Before the first pick an operator reviews 1+1+1 and 2+1. One shipped parcel and one pending cannot create an early invoice.",
  );
  const parcel = (p, n) => tid(card(p), "parcel-demo-b-" + n);
  const scan = async (n, stage) => {
    watch(admin);
    const current = parcel(admin, n);
    await open(current);
    await current.locator("select").selectOption(stage);
    await current.getByRole("button").click();
    await card(admin)
      .locator(
        '[data-testid="parcel-demo-b-' + n + '"][data-state="' + stage + '"]',
      )
      .waitFor();
  };
  await refresh(admin, "partially_shipped");
  await scan(1, "collected");
  await scan(1, "delay");
  await first("shipped");
  await step("invoice", "invoiced");
  await step("receipt", "receipted");
  const docs = control(seller, "documents");
  await open(docs);
  assert.equal(
    await docs.locator('[data-testid^="parcel-references-"] dd').count(),
    6,
  );
  assert.equal(
    await docs
      .locator('[data-field="invoice-totalCents"][data-cents="' + total + '"]')
      .count(),
    1,
  );
  assert.equal(
    await docs
      .locator('[data-field="invoice-shippingCents"][data-cents="795"]')
      .count(),
    1,
  );
  assert.doesNotMatch(
    await docs.innerText(),
    /\[object Object\]|batch|batches|parcels|plan_hash/i,
  );
  await refresh(admin, "receipted");
  for (const stage of ["collected", "transit", "out", "attempted"])
    await scan(2, stage);
  await focus(control(admin, "parcel-progress"), "start");
  await shot(admin, "nl-NL-parcels-exceptions-1280");
  const review = tid(card(buyer), "rate-" + offer);
  const state = (base, x) =>
    base.locator(
      '[data-testid="review-status-' + offer + '"][data-state="' + x + '"]',
    );
  await refresh(buyer, "receipted");
  assert.equal(await review.count(), 0);
  for (const stage of ["redelivery", "delivered"]) await scan(2, stage);
  await refresh(buyer, "receipted");
  assert.deepEqual(
    await progress.locator("dd:not([aria-hidden])").allTextContents(),
    ["2 / 2", "1 / 2"],
  );
  assert.match(
    await tid(card(buyer), "server-portion-state").innerText(),
    /Livraison à vérifier/,
  );
  for (const n of [1, 2]) {
    const box = parcel(buyer, n);
    assert.equal(
      await box.getAttribute("data-state"),
      n === 1 ? "delay" : "delivered",
    );
    await open(box);
    assert.equal(await box.locator("time").count(), n === 1 ? 3 : 7);
    assert.equal(await box.locator("select").count(), 0);
    assert.deepEqual(await tid(box, "parcel-quantity").allTextContents(), [
      n === 1 ? "2 × 1" : "1 × 1",
    ]);
  }
  assert.notEqual(
    await parcel(buyer, 1).locator("bdi.font-mono").innerText(),
    await parcel(buyer, 2).locator("bdi.font-mono").innerText(),
  );
  await parcel(buyer, 1).locator("summary").click();
  await parcel(buyer, 2).locator("summary").click();
  await focus(progress, "start");
  await shot(buyer, "fr-FR-parcels-delay-360");
  await open(review);
  const arrived = (loc) => tid(loc, "review-arrival");
  const arrival = await arrived(review)
    .locator("time")
    .getAttribute("datetime");
  assert.equal(
    arrival,
    await parcel(buyer, 2).locator("time").last().getAttribute("datetime"),
  );
  assert.match(await arrived(review).innerText(), /Colis 2 \/ 2/);
  await tid(review, "star-4").check();
  const comment = "La taille du pot convient à mon rebord de fenêtre.";
  await tid(review, "review-comment").fill(comment);
  assert.ok(await tid(review, "review-send").isDisabled());
  await tid(review, "review-received").check();
  await focus(review);
  await shot(buyer, "fr-FR-parcel-review-360");
  await tid(review, "review-send").click();
  await state(buyer, "pending").waitFor();
  assert.equal(await review.count(), 0);
  await buyer.setViewportSize({ width: 1440, height: 1000 });
  await open(parcel(buyer, 1));
  await open(parcel(buyer, 2));
  await focus(progress, "start");
  await shot(buyer, "fr-FR-parcels-delay-1440");
  const filter = async (p) => {
    watch(p);
    await tid(p, "order-queue").selectOption("delivery");
    await tid(p, "filter-orders").click();
    await p.locator('main[aria-busy="false"]').first().waitFor();
  };
  await filter(seller);
  await tid(seller, "server-order").first().waitFor();
  assert.equal(await tid(seller, "server-order").count(), 1);
  assert.equal(await card(seller).count(), 1);
  await focus(control(seller, "parcel-progress"), "start");
  await shot(seller, "nl-NL-parcels-filter-390");
  pass(
    "A failed second attempt is rebooked and delivered. The other delay stays in the seller's delivery queue and the French buyer still sees one of two delivered.",
  );
  for (const stage of ["resumed", "out", "delivered"]) await scan(1, stage);
  watch(seller);
  await tid(seller, "filter-orders").click();
  await card(seller).waitFor({ state: "detached" });
  assert.equal(await tid(seller, "server-order").count(), 0);
  for (const [country, lang, width, expected] of [
    ["BE", "nl", 390, "Alle pakketten bezorgd"],
    ["BE", "fr", 320, "Tous les colis livrés"],
    ["DE", "de", 980, "Alle Pakete zugestellt"],
    ["NL", "en", 800, "All parcels delivered"],
    ["NL", "ar", 360, "تم تسليم كل الطرود"],
    ["FR", "fr", 390, "Tous les colis livrés"],
  ]) {
    watch(buyer);
    await buyer.setViewportSize({ width, height: 900 });
    await buyer.goto(
      origin + "/bestelling/" + id + "?country=" + country + "&lang=" + lang,
    );
    await wait(buyer, "receipted");
    assert.ok(
      (await tid(card(buyer), "server-portion-state").innerText()).includes(
        expected,
      ),
    );
    assert.equal(await cents(card(buyer), "server-total"), total);
    assert.deepEqual(
      await progress.locator("dd:not([aria-hidden])").allTextContents(),
      ["2 / 2", "2 / 2"],
    );
    await open(parcel(buyer, 1));
    assert.equal(await parcel(buyer, 1).locator("time").count(), 6);
    await focus(progress, "start");
    await shot(buyer, lang + "-" + country + "-parcels-delivered-" + width);
  }
  const pendingReview = state(buyer, "pending");
  await pendingReview.waitFor();
  assert.equal(
    await arrived(pendingReview).locator("time").getAttribute("datetime"),
    arrival,
  );
  assert.match(await arrived(pendingReview).innerText(), /Colis 2 \/ 2/);
  const viewer = await tab(390);
  watch(viewer);
  await viewer.goto(origin + "/product/prd_006?country=DE&lang=de");
  await tid(viewer, "product-no-reviews").waitFor();
  watch(admin);
  await tid(admin, "operator-refresh").click();
  await open(tid(admin, "moderation-panel"));
  const decision = tid(admin, "moderate-" + offer);
  await state(decision, "pending").waitFor();
  assert.equal(
    await arrived(decision).locator("time").getAttribute("datetime"),
    arrival,
  );
  assert.match(await arrived(decision).innerText(), /Pakket 2 \/ 2/);
  await focus(decision);
  await shot(admin, "nl-NL-parcel-moderation-1280");
  const decide = async (what, result) => {
    watch(admin);
    await tid(decision, "review-decision").selectOption(what);
    await tid(decision, "review-apply").click();
    await state(decision, result).waitFor();
  };
  await decide("publish", "published");
  watch(viewer);
  await viewer.reload();
  const pub = tid(viewer, "published-reviews");
  await pub.waitFor();
  assert.ok((await pub.innerText()).includes(comment));
  assert.equal(await arrived(viewer).count(), 0);
  const projection = (
    await (await fetch(origin + "/api/commerce/catalog")).json()
  ).reviews.prd_006;
  assert.equal(projection.count, 1);
  assert.deepEqual(Object.keys(projection.latest[0]).sort(), [
    "comment",
    "language",
    "stars",
    "submittedAt",
  ]);
  await focus(pub);
  await shot(viewer, "de-DE-parcel-rating-390");
  await decide("irrelevant", "removed");
  watch(viewer);
  await viewer.reload();
  await tid(viewer, "product-no-reviews").waitFor();
  await refresh(buyer, "receipted");
  const saved = state(buyer, "removed");
  await saved.waitFor();
  assert.ok((await saved.innerText()).includes(comment));
  assert.equal(
    await arrived(saved).locator("time").getAttribute("datetime"),
    arrival,
  );
  assert.equal(await review.count(), 0);
  pass(
    "A failed delivery cannot open a review. The first matching delivery and buyer declaration are retained for the moderator after the other parcel arrives. Only the rating, text, language and submission time reach the German product page.",
  );
  const withdrawal = await confirmAfterDelivery({
    buyer,
    seller,
    card,
    offer,
    id,
    shot,
    watch,
    pass,
    out,
  });
  const after = await inventory();
  assert.equal(after.available, before.available - 3);
  pass(
    "Both parcel histories survive refresh in six market/language combinations. There is one invoice, one EUR 7.95 delivery charge and three units reserved only once.",
  );
  return {
    country: "FR",
    packs: [2, 1],
    priceCents: price,
    invoiceCents: total,
    shippingCents: 795,
    historyLengths: [6, 7],
    review: { firstArrival: 2, retained: true, publicDeliveryDetails: false },
    withdrawal,
    warehoused: before.available - after.available,
    remainingDeliveryIssues: 0,
  };
}
