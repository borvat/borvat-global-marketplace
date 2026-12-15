import assert from "node:assert/strict";
const tid = (p, id) => p.getByTestId(id);
const phase = (p, step) =>
  p.locator("[data-testid=late-case][data-step=" + step + "]").waitFor();
const order = (p, state) =>
  tid(p, "server-order").filter({
    has: p.locator("[data-testid=portion-demo-b][data-state=" + state + "]"),
  });
const idle = (p) => p.locator('main[aria-busy="false"]').waitFor();
const cents = async (p, id) =>
  Number((await tid(p, id).innerText()).replace(/\D/g, ""));
export async function expiredJourney({
  origin,
  signIn,
  tab,
  pass,
  shot,
  watch,
}) {
  const stock = async () => {
    const r = await fetch(origin + "/api/commerce/catalog");
    assert.equal(r.status, 200);
    const data = await r.json();
    return data.offers.find((o) => o.id === "demo-offer-4").available;
  };
  const snap = async (p, name, id = "late-case") => {
    watch(p);
    await idle(p);
    await tid(p, id).evaluate((el) => el.scrollIntoView({ block: "center" }));
    await shot(p, name);
  };
  const verify = async (p, resolved) => {
    const original = order(p, "cancelled");
    const sold = tid(p, "server-order").filter({
      hasNot: tid(p, "late-order-charge"),
    });
    await tid(original, "late-order-charge").waitFor();
    assert.equal(await tid(p, "server-order").count(), 2);
    assert.equal(await cents(original, "server-total"), 8900);
    assert.equal(
      await tid(original, "server-payment").getAttribute("data-status"),
      "cancelled",
    );
    assert.equal(
      await tid(original, "late-order-charge").getAttribute("data-state"),
      resolved ? "confirmed" : "review",
    );
    assert.equal(await tid(original, "step-demo-b-pick").count(), 0);
    assert.equal(await tid(original, "simulate-payment").count(), 0);
    assert.equal(await tid(original, "provider-refund-demo-b").count(), 0);
    assert.equal(
      await tid(sold, "server-payment").getAttribute("data-status"),
      "succeeded",
    );
    assert.equal(await cents(sold, "server-total"), 17800);
    assert.equal(await stock(), 0);
    return tid(sold, "server-order-id").innerText();
  };
  const admin = await signIn("admin", 1280);
  await phase(admin, "investigate");
  const replacement = await verify(admin, false);
  await snap(admin, "nl-NL-expired-before", "payment-reviews");
  const seller = await signIn("demo-b", 390);
  assert.equal(await verify(seller, false), replacement);
  assert.equal(await tid(seller, "payment-reviews").count(), 0);
  assert.equal(await tid(seller, "late-refund").count(), 0);
  await snap(seller, "nl-NL-expired-held", "late-order-charge");
  pass(
    "A late EUR 89 payment notice is separate from the cancelled reservation. The Belgian sale of both units stays paid at EUR 178 and the seller cannot recover the charge.",
  );
  watch(admin);
  await tid(admin, "review-claim").click();
  await tid(admin, "review-escalate").click();
  await phase(admin, "ready");
  assert.equal(await tid(admin, "late-refund").count(), 0);
  assert.equal(await tid(admin, "review-verify").count(), 0);
  await snap(admin, "nl-NL-expired-assigned");
  const reviewer = await signIn("appeals", 390),
    views = [];
  for (const [country, lang, width, expected] of [
    ["DE", "de", 320, "Erstattung nach Stornierung"],
    ["FR", "fr", 390, "Remboursement après annulation"],
    ["BE", "nl", 768, "Terugbetaling na annulering"],
    ["NL", "en", 390, "Refund after cancellation"],
    ["NL", "ar", 320, "استرداد بعد الإلغاء"],
  ]) {
    const page = await tab(width, reviewer.context());
    await page.goto(origin + "/workbench?country=" + country + "&lang=" + lang);
    await phase(page, "ready");
    assert.equal(await page.evaluate(() => innerWidth), width);
    assert.ok((await tid(page, "late-case").innerText()).includes(expected));
    assert.ok(await tid(page, "late-refund").isDisabled());
    await snap(page, lang + "-" + country + "-expired-review");
    views.push([country, lang, width]);
    await page.close();
  }
  watch(reviewer);
  await reviewer.goto(origin + "/workbench?country=BE&lang=fr");
  await phase(reviewer, "ready");
  const dates = await tid(reviewer, "late-case")
    .locator("time")
    .evaluateAll((nodes) => nodes.map((x) => x.dateTime));
  assert.equal(dates.length, 2);
  assert.ok(Date.parse(dates[0]) < Date.parse(dates[1]));
  assert.equal(await cents(reviewer, "late-value"), 8900);
  await tid(reviewer, "late-check").check();
  await snap(reviewer, "fr-BE-expired-approve");
  pass(
    "The investigating administrator cannot refund. A different administrator can see release before payment, the original amount and a separate confirmation across the four destinations.",
  );
  await tid(reviewer, "late-refund").click();
  await phase(reviewer, "confirmed");
  assert.equal(await verify(reviewer, true), replacement);
  await snap(reviewer, "fr-BE-expired-refund");
  await reviewer.reload();
  await phase(reviewer, "confirmed");
  assert.equal(await tid(reviewer, "late-refund").count(), 0);
  assert.equal(await verify(reviewer, true), replacement);
  watch(seller);
  await seller.goto(origin + "/workbench?country=DE");
  await seller
    .locator("[data-testid=late-order-charge][data-state=confirmed]")
    .waitFor();
  assert.equal(await verify(seller, true), replacement);
  await snap(seller, "de-DE-expired-cancelled", "late-order-charge");
  pass(
    "The late payment refund persists across reload and seller review. The old order remains cancelled and the new sale retains both units without another sale or goods return.",
  );
  return {
    views,
    notice: 8900,
    secondSale: 17800,
    remaining: 0,
    releaseBeforeNotice: true,
  };
}
