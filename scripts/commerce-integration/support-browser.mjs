/** Private seller help from the real, extracted lab. Synthetic messages and
 * disposable sessions only. Deliberately lose the first acknowledgement. */
import assert from "node:assert/strict";
const field = (p, k) => p.getByTestId("shop-help-" + k);
const inbox = async (p) => {
  const toggle = field(p, "toggle");
  await toggle.waitFor();
  if ((await toggle.getAttribute("aria-expanded")) !== "true")
    await toggle.click();
};
const state = (p, name) =>
  p
    .locator('[data-testid="shop-help-thread"][data-state="' + name + '"]')
    .waitFor();
const pending = (p, n) =>
  p
    .locator('[data-testid="shop-help-pending"][data-count="' + n + '"]')
    .waitFor();
const center = (p) =>
  p
    .getByTestId("shop-help")
    .evaluate((e) => e.scrollIntoView({ block: "start" }));
const storageText = (p) =>
  p.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
export async function merchantSupportJourney({
  origin,
  signIn,
  enter,
  tab,
  pass,
  shot,
  watch,
}) {
  const path = origin + "/api/commerce/merchant-support";
  const first = "Quand puis-je consulter le décompte de cette semaine ?";
  const answer =
    "Vous pouvez consulter la date prévue dans la rubrique Paiements.";
  const follow = "Est-ce que les retours apparaissent dans la même rubrique ?";
  const reply = "Les montants retenus apparaissent à côté du montant prévu.";
  const original = await tab(320);
  await original.goto(origin + "/workbench?country=BE&lang=fr");
  await enter(original, "demo-a");
  await inbox(original);
  await field(original, "empty").waitFor();
  await field(original, "new").click();
  await field(original, "topic").selectOption("settlement");
  assert.equal(await field(original, "language").inputValue(), "fr");
  await field(original, "message").fill("Écrivez-moi à contact＠example.test");
  await field(original, "send").click();
  await field(original, "error").waitFor();
  assert.equal(await field(original, "event").count(), 0);
  await field(original, "message").fill(first);
  await center(original);
  await shot(original, "fr-BE-help-compose");
  let dropped = 0;
  const submitted = [];
  await original.route(path, async (route) => {
    if (route.request().method() === "POST") {
      submitted.push(route.request().postDataJSON());
      if (!dropped) {
        const recorded = await route.fetch();
        assert.equal(recorded.status(), 200);
        dropped++;
        return route.abort("failed");
      }
    }
    return route.continue();
  });
  await field(original, "send").click();
  await field(original, "retry").waitFor();
  assert.equal(await field(original, "message").isDisabled(), true);
  assert.equal(await field(original, "send").isDisabled(), true);
  await field(original, "retry").click();
  await state(original, "waitingPlatform");
  assert.equal(submitted.length, 2);
  assert.deepEqual(submitted[0], submitted[1]);
  assert.equal(await field(original, "event").count(), 1);
  assert.ok(!(await storageText(original)).includes(first));
  await original.reload();
  await inbox(original);
  await field(original, "row").waitFor();
  assert.equal(await field(original, "row").count(), 1);
  assert.ok(!(await field(original, "row").textContent()).includes(first));
  await field(original, "row").click();
  await state(original, "waitingPlatform");
  assert.ok((await field(original, "thread").innerText()).includes(first));
  pass(
    "A shop sends a question without selecting an order. The server commits it, the first response is lost, and retry plus reload retains one message.",
  );
  const other = await tab(390);
  await other.goto(origin + "/workbench?country=DE&lang=de");
  await enter(other, "demo-b");
  await inbox(other);
  await field(other, "empty").waitFor();
  await pending(other, 0);
  assert.ok(!(await other.locator("body").textContent()).includes(first));
  await center(other);
  await shot(other, "de-DE-help-empty");
  const customer = await tab(390);
  await customer.goto(origin + "/?country=BE&lang=fr");
  await customer.getByTestId("nav-orders").waitFor();
  assert.equal(await customer.getByTestId("shop-help").count(), 0);
  const actor = await customer.request.post(origin + "/api/commerce/session", {
    data: {},
    headers: { origin },
  });
  assert.ok(actor.ok());
  assert.equal((await customer.request.get(path)).status(), 403);
  assert.ok(!(await customer.locator("body").textContent()).includes(first));
  pass(
    "Another shop has zero pending questions and no history. The customer cannot open the merchant inbox.",
  );
  const admin = await signIn("admin", 1100);
  await pending(admin, 1);
  await inbox(admin);
  await field(admin, "row").click();
  await state(admin, "waitingPlatform");
  assert.equal(await field(admin, "language").inputValue(), "fr");
  assert.equal(await field(admin, "new").count(), 0);
  await field(admin, "message").fill(answer);
  await center(admin);
  await shot(admin, "nl-NL-help-admin");
  await field(admin, "send").click();
  await state(admin, "waitingSeller");
  await pending(admin, 0);
  assert.equal(await field(admin, "event").count(), 2);
  watch(original);
  await original.bringToFront();
  await field(original, "refresh").click();
  await state(original, "waitingSeller");
  await pending(original, 1);
  assert.ok((await field(original, "thread").innerText()).includes(answer));
  await field(original, "message").fill(follow);
  await field(original, "send").click();
  await state(original, "waitingPlatform");
  await pending(original, 0);
  watch(admin);
  await admin.bringToFront();
  await field(admin, "refresh").click();
  await state(admin, "waitingPlatform");
  await pending(admin, 1);
  assert.equal(await field(admin, "event").count(), 3);
  await field(admin, "message").fill(reply);
  await field(admin, "send").click();
  await state(admin, "waitingSeller");
  watch(original);
  await original.bringToFront();
  await field(original, "refresh").click();
  await state(original, "waitingSeller");
  await pending(original, 1);
  await center(original);
  await shot(original, "fr-BE-help-reply");
  await field(original, "close").click();
  await state(original, "closed");
  await pending(original, 0);
  assert.equal(await field(original, "event").count(), 5);
  assert.equal(await field(original, "send").count(), 0);
  assert.equal(await field(original, "close").count(), 0);
  await original.reload();
  await inbox(original);
  await field(original, "row").click();
  await state(original, "closed");
  await center(original);
  await shot(original, "fr-BE-help-closed");
  for (const body of [first, answer, follow, reply]) {
    assert.ok((await field(original, "thread").innerText()).includes(body));
    for (const p of [original, admin, other, customer])
      assert.ok(!(await storageText(p)).includes(body));
    assert.ok(!(await other.locator("body").textContent()).includes(body));
  }
  pass(
    "An operator answers in the shop’s chosen language. The pending count follows each turn. Closing and reloading preserves all four messages without browser storage.",
  );
  const restricted = await tab(360);
  await restricted.goto(origin + "/workbench?country=NL&lang=ar");
  // The six-shop profile reserves G for the invitation. C is active here.
  await enter(restricted, "demo-g");
  await restricted.getByTestId("application-demo-g").waitFor();
  await inbox(restricted);
  await field(restricted, "new").click();
  assert.equal(await field(restricted, "topic").inputValue(), "account");
  assert.equal(await field(restricted, "topic").isDisabled(), true);
  const draft = "كيف أتأكد أن طلب فتح المتجر قيد المراجعة؟";
  await field(restricted, "message").fill(draft);
  await center(restricted);
  await shot(restricted, "ar-NL-help-account");
  await field(restricted, "back").click();
  await field(restricted, "discard").click();
  await field(restricted, "empty").waitFor();
  await field(restricted, "new").click();
  assert.equal(await field(restricted, "message").inputValue(), "");
  await field(restricted, "message").fill(draft);
  await field(restricted, "send").click();
  await state(restricted, "waitingPlatform");
  assert.equal(await field(restricted, "event").count(), 1);
  assert.equal(
    await restricted
      .getByTestId("application-demo-g")
      .getAttribute("data-state"),
    "invited",
  );
  pass(
    "An invited shop can request account assistance. Discarding an unfinished draft cannot send it. No listing or account status changes.",
  );
  const second = await tab(390, other.context());
  await second.goto(origin + "/workbench?country=NL");
  await inbox(second);
  await field(second, "new").click();
  await field(second, "message").fill("Een privévraag over de huidige winkel.");
  await other.bringToFront();
  await other.getByRole("button", { name: "Abmelden", exact: true }).click();
  await other.getByTestId("server-login").waitFor();
  await enter(other, "demo-a");
  watch(second);
  await second.bringToFront();
  await second.getByTestId("shop-changed").waitFor();
  assert.equal(await field(second, "message").count(), 0);
  await second.getByTestId("shop-reopen").click();
  await inbox(second);
  await field(second, "row").waitFor();
  assert.equal(await field(second, "row").count(), 1);
  await field(second, "row").click();
  await state(second, "closed");
  assert.ok((await field(second, "thread").innerText()).includes(first));
  assert.ok(
    !(await field(second, "thread").innerText()).includes("Een privévraag"),
  );
  await field(second, "back").click();
  await field(second, "new").click();
  assert.equal(await field(second, "message").inputValue(), "");
  pass(
    "Changing shop from another tab retires the old conversation view and clears the unsent draft before the next shop opens.",
  );
  await field(second, "topic").selectOption("stock");
  await field(second, "message").fill(
    "Kunnen jullie de verpakkingseenheid van dit product controleren?",
  );
  await field(second, "code").fill("2098406000028");
  await field(second, "send").click();
  await field(second, "error").waitFor();
  assert.match(await field(second, "error").innerText(), /controlecijfer/i);
  const gtin = "02098406000029";
  await field(second, "code").fill(gtin);
  await field(second, "code").press("Enter");
  assert.equal(await field(second, "code").inputValue(), gtin);
  assert.equal(await field(second, "event").count(), 0);
  await center(second);
  await shot(second, "nl-NL-help-gtin");
  await field(second, "send").click();
  await state(second, "waitingPlatform");
  assert.equal(await field(second, "gtin").innerText(), gtin);
  watch(admin);
  await admin.bringToFront();
  await field(admin, "back").click();
  await pending(admin, 2);
  await field(admin, "row").filter({ hasText: "Voorraad" }).click();
  await state(admin, "waitingPlatform");
  assert.equal(await field(admin, "gtin").innerText(), gtin);
  assert.equal(await field(admin, "event").count(), 1);
  pass(
    "GTIN is separate from prose. A bad check digit is refused, Enter from the scanner never posts and a leading zero survives in both private views.",
  );
  return {
    lostResponses: dropped,
    firstQuestionWrites: submitted.filter((x) => x.action === "open").length,
    shops: 3,
    customerDenied: true,
    roles: ["seller", "admin"],
    widths: [320, 360, 390, 1100],
  };
}
