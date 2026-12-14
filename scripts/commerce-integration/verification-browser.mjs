/** Two administrators independently start with the same three unknown results. */
import assert from "node:assert/strict";
const tid = (el, id) => el.getByTestId(id);
const entry = (p, op) => tid(p, "command-" + op);
const panel = (p) => tid(p, "command-panel");
const post = (r) =>
  r.url().endsWith("/admin/command-review") && r.request().method() === "POST";
const focusPanel = async (p) =>
  panel(p).evaluate((el) => el.scrollIntoView({ block: "start" }));
const count = async (p, n) =>
  tid(p, "command-total")
    .filter({ hasText: new RegExp("· " + n + "$") })
    .waitFor();
export async function reviewExercise({
  origin,
  signIn,
  tab,
  shot,
  pass,
  watch,
}) {
  const stock = async () =>
    (await (await fetch(origin + "/api/commerce/catalog")).json()).offers.find(
      (o) => o.id === "demo-offer-6-medium",
    ).available;
  assert.equal(await stock(), 16);
  const shopper = await tab(390);
  await shopper.goto(origin + "/workbench");
  await tid(shopper, "server-login").waitFor();
  const seller = await signIn("demo-b", 390);
  assert.equal(await tid(seller, "server-order").count(), 3);
  for (const p of [shopper, seller]) assert.equal(await panel(p).count(), 0);
  pass(
    "Only a local administrator sees missing confirmations. Four units have already left the test shelf.",
  );
  const admin = await signIn("admin", 1440);
  const refund = "provider-refund";
  const order = {};
  for (const op of ["invoice", "inspect", refund]) {
    const row = entry(admin, op);
    assert.equal(await row.getAttribute("data-state"), "unknown");
    order[op] = await row.getAttribute("data-order");
    assert.ok(order[op]);
    assert.match(await row.innerText(), /Verzendpogingen 1/);
  }
  assert.equal(new Set(Object.values(order)).size, 3);
  assert.match(await entry(admin, refund).innerText(), /Retour 2/);
  assert.equal(
    await entry(admin, refund)
      .locator("[data-cents]")
      .getAttribute("data-cents"),
    "2995",
  );
  assert.match(
    await entry(admin, "inspect").innerText(),
    /1 × sku-prd_006-medium/,
  );
  assert.match(await entry(admin, "inspect").innerText(), /Apart gehouden/);
  await count(admin, 3);
  await focusPanel(admin);
  await shot(admin, "nl-NL-1440-confirm");
  const other = await signIn("appeals", 390);
  for (const [country, lang, width, title] of [
    ["BE", "nl", 390, "Ontbrekende bevestigingen"],
    ["FR", "fr", 320, "Confirmations manquantes"],
    ["NL", "en", 390, "Missing confirmations"],
    ["NL", "ar", 320, "التأكيدات المفقودة"],
    ["DE", "de", 390, "Fehlende Bestätigungen"],
    ["BE", "fr", 390, "Confirmations manquantes"],
  ]) {
    watch(other);
    await other.setViewportSize({ width, height: 900 });
    await other.goto(
      origin + "/workbench?country=" + country + "&lang=" + lang,
    );
    await count(other, 3);
    assert.equal(
      await panel(other).getByRole("heading").first().innerText(),
      title,
    );
    await focusPanel(other);
    await shot(other, [lang, country, width, "confirm"].join("-"));
  }
  pass(
    "An administrator sees the original invoice, the second €29.95 refund and the held inspection across both Belgian languages, NL, DE, FR, English and optional RTL Arabic.",
  );
  const card = (p, op) => tid(p, "server-order").filter({ hasText: order[op] });
  const state = async (p, op, element, value) =>
    card(p, op)
      .locator(
        '[data-testid="' + element + '-demo-b"][data-state="' + value + '"]',
      )
      .waitFor();
  const inspectOrder = async (p, op) => {
    watch(p);
    await tid(entry(p, op), "command-order").click();
    await p.waitForFunction(
      () => document.activeElement?.dataset.testid === "staff-orders-heading",
    );
    assert.equal(await tid(p, "server-order").count(), 1);
    assert.equal(await tid(p, "server-order-id").innerText(), order[op]);
  };
  const history = [];
  const check = async (p, op, total, ok = true) => {
    watch(p);
    const [r] = await Promise.all([
      p.waitForResponse(post),
      tid(entry(p, op), "command-verify").click(),
    ]);
    assert.equal(r.status(), ok ? 200 : 409);
    assert.deepEqual(Object.keys(r.request().postDataJSON()).sort(), [
      "id",
      "revision",
    ]);
    const body = await r.json();
    if (ok) {
      assert.equal(body.operation, op);
      assert.equal(body.order, order[op]);
      assert.equal(body.outcome, "applied");
    } else assert.equal(body.error, "COMMAND_REVIEW_CHANGED");
    history.push({ operation: op, status: r.status(), remaining: total });
    await count(p, total);
    await entry(p, op).waitFor({ state: "detached" });
    await p.waitForFunction(
      () => document.activeElement?.dataset.testid === "command-message",
    );
  };
  await inspectOrder(admin, refund);
  await state(admin, refund, "provider-refund", "checking");
  await check(admin, refund, 2);
  await state(admin, refund, "provider-refund", "confirmed");
  assert.match(
    await entry(admin, "message").innerText(),
    /De bevestiging is verwerkt/,
  );
  await check(other, refund, 2, false);
  assert.match(
    await entry(other, "message").innerText(),
    /Cette opération a changé/,
  );
  await focusPanel(other);
  await shot(other, "fr-BE-390-already-checked");
  pass(
    "Both operators loaded the same refund. Only the first check applies. The second gets an up-to-date list and a conflict message in French.",
  );
  await inspectOrder(other, "invoice");
  await check(other, "invoice", 1);
  await state(other, "invoice", "portion", "invoiced");
  await inspectOrder(other, "inspect");
  await check(other, "inspect", 0);
  await state(other, "inspect", "inspection", "held");
  assert.equal(await stock(), 16);
  await focusPanel(other);
  await shot(other, "fr-BE-390-cleared");
  pass(
    "The invoice appears on the original order. The inspected unit remains held. No extra stock is released.",
  );
  watch(seller);
  await tid(seller, "operator-refresh").click();
  await state(seller, refund, "provider-refund", "confirmed");
  await tid(card(seller, refund), "step-demo-b-refund").click();
  await state(seller, refund, "portion", "refund_recorded");
  await state(seller, "invoice", "portion", "invoiced");
  await state(seller, "inspect", "inspection", "held");
  await admin.reload();
  await tid(admin, "operator-refresh").waitFor();
  assert.equal(await panel(admin).count(), 0);
  await state(admin, refund, "portion", "refund_recorded");
  assert.equal(await stock(), 16);
  pass(
    "The seller records the second refund separately. A fresh administrator view has no unresolved items.",
  );
  return { history, stockUnits: 16, refundCents: 2995, refundRound: 2 };
}
