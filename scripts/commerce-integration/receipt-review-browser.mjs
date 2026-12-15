import assert from "node:assert/strict";

/** Separate cookie jars for the seller, other seller and two operators.
 * In the loss case forward the real decision before dropping its response. */
export async function receiptJourney({
  signIn,
  shot,
  pass,
  watch,
  lostReceipt,
}) {
  const shop = await signIn("demo-a", 390);
  const el = (id) => shop.getByTestId(id);
  const statement = (page) =>
    page.evaluate(async () => {
      const r = await fetch("/api/commerce/merchant-desk");
      if (!r.ok) throw Error("No statement");
      return (await r.json()).summary;
    });
  const before = await statement(shop);
  assert.equal(before.upcomingCents, null);
  assert.equal(before.review, 1);
  assert.equal(before.heldCents, 5000);
  assert.equal(before.paidCents, 5000);
  const [delivery] = before.deliveries.filter((r) => r.receiptReview);
  assert.ok(delivery);
  await el("desk-nav-payments").click();
  await el("proof-jump").click();
  await el("proof-paused").waitFor();
  assert.equal(await el("proof-due").count(), 0);
  assert.equal(await el("receipt-decision").count(), 0);
  assert.equal(await el("proof-example").count(), 0);
  await shot(shop, "receipt-paused");
  const other = await signIn("demo-b", 360);
  assert.equal((await statement(other)).blocked, false);
  assert.ok(!JSON.stringify(await statement(other)).includes(delivery.parcel));
  assert.equal(await other.getByTestId("receipt-decision").count(), 0);
  pass(
    "Shop A has a paused forecast with its prior return still held. Shop B sees neither the review nor that parcel.",
  );

  const second = await signIn("appeals", 390);
  await second.getByTestId("receipt-decision").waitFor();
  await second.getByTestId("choose-keep").check();
  const operator = await signIn("admin", 1100);
  const op = (id) => operator.getByTestId(id);
  await op("receipt-decision").waitFor();
  assert.ok(await op("save-receipt").isDisabled());
  assert.equal(
    await op("receipt-decision").locator("input:not([type=radio])").count(),
    0,
  );
  assert.equal(
    await op("review-due-keep").getAttribute("datetime"),
    "2026-12-16",
  );
  assert.equal(
    await op("review-due-approve").getAttribute("datetime"),
    "2026-12-23",
  );
  await op("choose-approve").check();
  await op("receipt-decision").evaluate((node) =>
    node.scrollIntoView({ block: "center" }),
  );
  await shot(operator, "receipt-choices");
  await operator.setViewportSize({ width: 360, height: 900 });
  await op("receipt-decision").evaluate((node) =>
    node.scrollIntoView({ block: "center" }),
  );
  await shot(operator, "receipt-choices-phone");

  const endpoint = "**/api/commerce/admin/test-receipt-review";
  const writes = [];
  await operator.route(endpoint, async (route) => {
    const body = route.request().postDataJSON();
    writes.push(Object.keys(body).sort());
    if (!lostReceipt) return route.continue();
    const response = await route.fetch();
    assert.equal(response.status(), 200);
    assert.deepEqual(await response.json(), {
      verdict: "approve",
      replay: false,
    });
    await route.abort("failed");
  });
  await op("save-receipt").click();
  if (lostReceipt) {
    await op("receipt-review-uncertain").waitFor();
    assert.equal(await op("save-receipt").count(), 0);
    await op("receipt-reload").click();
    await op("receipt-review-uncertain").waitFor({ state: "detached" });
    pass(
      "The real local response was lost after the commit. The operator reloaded the current state without submitting again.",
    );
  } else {
    await op("receipt-decision-saved").waitFor();
    assert.equal(
      await op("receipt-decision-saved")
        .locator("time")
        .getAttribute("datetime"),
      "2026-12-23",
    );
  }
  assert.equal(await op("receipt-decision").count(), 0);
  assert.deepEqual(writes, [["scan", "verdict"]]);
  watch(second);
  const collision = second.waitForResponse((r) =>
    r.url().endsWith("/admin/test-receipt-review"),
  );
  await second.getByTestId("save-receipt").click();
  assert.equal((await collision).status(), 409);
  await second.getByTestId("receipt-review-uncertain").waitFor();
  await second.getByTestId("receipt-reload").click();
  await second
    .getByTestId("receipt-review-uncertain")
    .waitFor({ state: "detached" });
  assert.equal(await second.getByTestId("receipt-decision").count(), 0);
  pass(
    "No preselection or editable date. A stale second operator cannot reverse a decision.",
  );

  watch(shop);
  await shop.bringToFront();
  await el("operator-refresh").click();
  await el("payout-next").filter({ hasText: /45,00/ }).waitFor();
  await el("proof-jump").click();
  await el("proof-corrected").waitFor();
  assert.equal(await el("proof-due").getAttribute("datetime"), "2026-12-23");
  const after = await statement(shop);
  assert.equal(after.next, "2026-12-16");
  assert.equal(after.upcomingCents, 4500);
  assert.equal(after.laterCents, 500);
  assert.equal(after.heldCents, 5000);
  assert.equal(after.paidCents, 5000);
  assert.equal(after.deliveries.length, 22);
  assert.equal(
    after.deliveries.find((p) => p.parcel === delivery.parcel).correctedFrom,
    delivery.receivedAt,
  );
  assert.equal((await statement(other)).deliveries.length, 0);
  await shot(shop, "receipt-corrected");
  pass(
    "One EUR 5 receipt moves from 16 to 23 December. The forecast is EUR 45 now and EUR 5 later. No extra release or credit.",
  );
  return {
    lostReceipt,
    originalOperatorWrites: writes.length,
    staleStatus: 409,
    heldCents: after.heldCents,
    upcomingCents: after.upcomingCents,
    laterCents: after.laterCents,
  };
}
