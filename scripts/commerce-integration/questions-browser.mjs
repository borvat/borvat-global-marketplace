/** Exercise the connected, extracted rehearsal with isolated identities. */
import assert from "node:assert/strict";
const by = (p, name) => p.getByTestId(name);
const toggle = (p) => by(p, "questions-toggle").click();
const box = (p) => by(p, "questions");
const rows = (p) => by(p, "questions-row");
const msg = (p) => by(box(p), "case-message");
const action = (p) => by(box(p), "case-action");
const send = (p) => by(box(p), "case-send").click();
const refresh = (p) => by(p, "questions-refresh").click();
const shown = (p, status) =>
  p
    .locator('[data-testid="question-thread"][data-state="' + status + '"]')
    .waitFor();
const pending = (p, n, total = 1) =>
  p
    .locator(
      `[data-testid="questions-count"][data-pending="${n}"][data-total="${total}"]`,
    )
    .waitFor();
const events = (p) => by(box(p), "case-event").allTextContents();
const oneLine = async (p) =>
  assert.ok(
    await by(p, "questions-heading").evaluate(
      (e) =>
        e.getBoundingClientRect().height <=
        parseFloat(getComputedStyle(e).lineHeight) + 1,
    ),
    "The conversation title must fit on one line",
  );
const center = (element) =>
  element.evaluate((e) => e.scrollIntoView({ block: "start" }));
const noLocal = async (p, ...texts) => {
  const raw = await p.evaluate(() =>
    JSON.stringify([localStorage, sessionStorage, document.location.href]),
  );
  for (const text of texts) assert.ok(!raw.includes(text));
};
export async function questionJourney({
  origin,
  signIn,
  tab,
  enter,
  pass,
  shot,
  watch,
}) {
  const api = origin + "/api/commerce/questions";
  const first =
    "La table peut-elle rester sur une terrasse couverte en hiver ?";
  const draft = "Merci pour votre question sur cette table.";
  const brief = "Is dit tafelblad bestand tegen vorst onder een afdak?";
  const answer =
    "Diese Ausführung ist ausschließlich für den Innenbereich geeignet.";
  const final =
    "Cette table est conçue pour un usage intérieur. Gardez-la à l’abri du gel.";
  const product =
    origin +
    "/product/prd_001?country=BE&lang=fr&offer=demo-offer-1&sku=sku-prd_001";
  const buyer = await tab(320);
  await buyer.goto(product);
  const choice = by(buyer, "product-question");
  await choice.locator("summary").click();
  assert.ok((await choice.innerText()).includes("BORVAT"));
  await by(choice, "case-message").fill(first);
  await by(buyer, "offer-radio-demo-offer-alternative").check();
  await choice.locator("summary").click();
  assert.equal(await by(choice, "case-message").inputValue(), "");
  await by(buyer, "offer-radio-demo-offer-1").check();
  await choice.locator("summary").click();
  assert.equal(await by(choice, "case-language").inputValue(), "fr");
  assert.equal(await by(choice, "case-message").inputValue(), "");
  const submissions = [];
  let dropped = false;
  await buyer.route(api, async (route) => {
    if (route.request().method() === "POST") {
      submissions.push(route.request().postDataJSON());
      if (!dropped) {
        const r = await route.fetch();
        assert.equal(r.status(), 200);
        dropped = true;
        return route.abort("failed");
      }
    }
    return route.continue();
  });
  await by(choice, "case-message").fill("Écrivez-moi à acheteur＠exemple.test");
  await by(choice, "case-send").click();
  await choice.getByRole("alert").waitFor();
  assert.equal(submissions.length, 0);
  await by(choice, "case-message").fill(first);
  await center(choice);
  await shot(buyer, "fr-BE-question-product");
  await by(choice, "case-send").click();
  await by(choice, "question-retry").waitFor();
  assert.ok(await by(choice, "case-message").isDisabled());
  await by(choice, "question-retry").click();
  await by(choice, "question-received").waitFor();
  assert.equal(submissions.length, 2);
  assert.deepEqual(submissions[0], submissions[1]);
  assert.equal(submissions[0].offer.sellerId, "demo-a");
  assert.equal(submissions[0].offer.packQuantity, 1);
  assert.equal(submissions[0].country, "BE");
  assert.equal(submissions[0].language, "fr");
  await by(choice, "question-inbox-link").click();
  await rows(buyer).waitFor();
  assert.equal(await rows(buyer).count(), 1);
  assert.ok(!(await rows(buyer).innerText()).includes(first));
  assert.equal(await by(buyer, "case-event").count(), 0);
  await rows(buyer).click();
  await shown(buyer, "waitingPlatform");
  assert.equal((await events(buyer)).length, 1);
  await noLocal(buyer, first, submissions[0].ref);
  pass(
    "Changing shop clears the draft. A contact is refused locally. A lost opening response and retry produce one French question on the selected Belgian offer, with no order.",
  );
  const merchant = await tab(390);
  await merchant.goto(origin + "/workbench?country=DE&lang=de");
  await enter(merchant, "demo-a");
  await toggle(merchant);
  await by(merchant, "questions-empty").waitFor();
  await pending(merchant, 0, 0);
  const operator = await signIn("admin", 1100);
  await pending(operator, 1);
  await toggle(operator);
  await rows(operator).click();
  await shown(operator, "waitingPlatform");
  assert.ok((await events(operator))[0].includes(first));
  await action(operator).selectOption("reply");
  assert.equal(await by(box(operator), "case-language").inputValue(), "fr");
  await msg(operator).fill(draft);
  await action(operator).selectOption("consult");
  assert.equal(await by(box(operator), "case-language").inputValue(), "nl");
  assert.equal(await msg(operator).inputValue(), "");
  await msg(operator).fill(first);
  await by(box(operator), "case-privacy").check();
  await send(operator);
  await by(box(operator), "question-error").waitFor();
  await msg(operator).fill(brief);
  assert.equal(await by(box(operator), "case-privacy").isChecked(), false);
  assert.equal(await by(box(operator), "case-send").isDisabled(), true);
  await by(box(operator), "case-privacy").check();
  await center(box(operator));
  await shot(operator, "nl-NL-question-referral");
  await send(operator);
  await shown(operator, "waitingSeller");
  await pending(operator, 0);
  pass(
    "The selected shop sees zero conversations before consultation. Switching the administrator's audience clears the draft. The server refuses a copied customer message.",
  );
  const other = await signIn("demo-b", 390);
  await toggle(other);
  await by(other, "questions-empty").waitFor();
  await pending(other, 0, 0);
  watch(merchant);
  await merchant.bringToFront();
  await refresh(merchant);
  await pending(merchant, 1);
  await rows(merchant).click();
  await shown(merchant, "waitingSeller");
  await oneLine(merchant);
  const incoming = await events(merchant);
  assert.equal(incoming.length, 1);
  assert.ok(incoming[0].includes(brief));
  assert.ok(!(await box(merchant).innerText()).includes(first));
  const result = await (await merchant.request.get(api)).json();
  assert.equal(result.total, 1);
  const url = api + "?thread=" + result.rows[0].thread;
  const rawForShop = await (await merchant.request.get(url)).text();
  for (const s of [
    first,
    "buyerContact",
    "@",
    "owner",
    "actor",
    "checkout",
    "phone",
    "email",
  ])
    assert.ok(!rawForShop.includes(s));
  assert.equal((await other.request.get(url)).status(), 404);
  assert.equal(await by(box(merchant), "case-action").count(), 0);
  await by(box(merchant), "case-language").selectOption("de");
  await msg(merchant).fill(answer);
  await by(merchant, "questions-back").click();
  await by(merchant, "questions-keep").click();
  assert.equal(await msg(merchant).inputValue(), answer);
  await center(box(merchant));
  await shot(merchant, "de-DE-question-seller");
  await send(merchant);
  await shown(merchant, "waitingPlatform");
  await pending(merchant, 0);
  await noLocal(merchant, brief, answer);
  pass(
    "The other seller on exactly the same item receives no row and cannot read the thread. The selected shop gets one reformulated brief, without any buyer text or checkout data.",
  );
  watch(operator);
  await operator.bringToFront();
  await refresh(operator);
  await shown(operator, "waitingPlatform");
  await pending(operator, 1);
  assert.equal((await events(operator)).length, 3);
  assert.ok((await events(operator))[2].includes(answer));
  await action(operator).selectOption("reply");
  await msg(operator).fill(final);
  await send(operator);
  await shown(operator, "waitingBuyer");
  watch(buyer);
  await buyer.bringToFront();
  await refresh(buyer);
  await shown(buyer, "waitingBuyer");
  await oneLine(buyer);
  await pending(buyer, 1);
  await by(buyer, "buyer-answers").waitFor();
  assert.equal(await by(buyer, "buyer-answers").innerText(), "1");
  const visible = await events(buyer);
  assert.equal(visible.length, 2);
  assert.ok(visible[0].includes(first) && visible[1].includes(final));
  const raw = await (await buyer.request.get(url)).text();
  for (const text of [brief, answer]) assert.ok(!raw.includes(text));
  assert.ok(!(await (await merchant.request.get(url)).text()).includes(final));
  await center(box(buyer));
  await shot(buyer, "fr-BE-question-answer");
  await by(buyer, "question-close").click();
  await shown(buyer, "closed");
  await pending(buyer, 0);
  await by(buyer, "buyer-answers").waitFor({ state: "detached" });
  assert.equal((await events(buyer)).length, 3);
  assert.equal(
    (await (await buyer.request.get(origin + "/api/commerce/orders")).json())
      .orders.length,
    0,
  );
  await noLocal(buyer, first, final, answer, brief);
  pass(
    "Only BORVAT sees the private German response. The buyer receives the French platform answer and closes the question in one action. No order has been created.",
  );
  const visitor = await tab(320);
  await visitor.goto(origin + "/?country=NL&lang=ar");
  await by(visitor, "footer-questions").click();
  await by(visitor, "questions-empty").waitFor();
  await pending(visitor, 0, 0);
  assert.equal(await by(visitor, "buyer-answers").count(), 0);
  assert.equal((await visitor.request.get(url)).status(), 404);
  await by(visitor, "questions-new").click();
  await msg(visitor).fill("كيف أختار لغة المتجر ومكان التوصيل؟");
  await send(visitor);
  await shown(visitor, "waitingPlatform");
  await oneLine(visitor);
  await center(box(visitor));
  await shot(visitor, "ar-NL-question-general");
  watch(operator);
  await operator.bringToFront();
  await by(operator, "questions-back").click();
  await pending(operator, 1, 2);
  await rows(operator).first().click();
  await shown(operator, "waitingPlatform");
  assert.equal(await action(operator).count(), 0);
  assert.equal(await by(box(operator), "case-language").inputValue(), "ar");
  assert.ok((await events(operator))[0].includes("التوصيل"));
  await msg(operator).fill(
    "يمكنك اختيار اللغة وبلد التوصيل من القائمة أعلى الصفحة.",
  );
  await send(operator);
  await shown(operator, "waitingBuyer");
  assert.equal((await (await merchant.request.get(api)).json()).total, 1);
  assert.equal((await (await other.request.get(api)).json()).total, 0);
  pass(
    "An unrelated guest can ask a private general question with no product. No shop consultation is offered, the original question stays private, and the answer follows the guest’s language.",
  );
  return {
    buyer: 2,
    shop: 2,
    platform: 4,
    competingShop: 0,
    beforeClose: true,
    orders: 0,
    acknowledgementsLost: 1,
  };
}
