import assert from "node:assert/strict";
const tid = (p, id) => p.getByTestId(id);
const wait = (p, s) =>
  p.locator('[data-testid="test-balance"][data-stage="' + s + '"]').waitFor();
const ready = (p) => p.locator('main[aria-busy="false"]').waitFor();
const read = async (p, field) =>
  Number(await tid(p, "balance-" + field).getAttribute("data-cents"));
const refresh = async (p) => {
  await tid(p, "operator-refresh").click();
  await ready(p);
};
async function amounts(p, stage, balance, gap, back = 0) {
  await wait(p, stage);
  for (const [id, n] of [
    ["credit", 6995],
    ["free", balance],
    ["gap", gap],
    ["return", back],
    ["other", 8985],
  ])
    assert.equal(await read(p, id), n, stage + " " + id);
}

export async function shortfallJourney({
  origin,
  tab,
  signIn,
  shot,
  pass,
  watch,
}) {
  const take = async (p, title, where = "test-balance") => {
    watch(p);
    await ready(p);
    await tid(p, where).evaluate((el) => el.scrollIntoView({ block: "start" }));
    await shot(p, title);
  };
  const admin = await signIn("admin", 1440);
  await amounts(admin, "extract", 995, 6000);
  await take(admin, "nl-NL-balance-open");
  const proof = (p) => tid(p, "provider-refund-demo-a");
  assert.equal(await proof(admin).getAttribute("data-state"), "checking");
  assert.equal(await proof(admin).getByRole("button").count(), 0);
  await tid(admin, "balance-back").click();
  assert.ok(
    await admin
      .locator("#balance-title")
      .evaluate((n) => n === document.activeElement),
  );
  const seller = await signIn("demo-a", 390),
    other = await signIn("demo-b", 390);
  for (const p of [seller, other]) {
    assert.equal(await tid(p, "test-balance").count(), 0);
    assert.equal(await tid(p, "server-order").count(), 1);
    assert.equal(await tid(p, "step-demo-a-refund").count(), 0);
    assert.doesNotMatch(await p.locator("main").innerText(), /LAB-OUT-A/);
  }
  assert.equal(await proof(other).count(), 0);
  await take(seller, "nl-NL-balance-wait", "provider-refund-demo-a");
  pass(
    "A prior test payout leaves EUR 9.95 for a EUR 69.95 refund. Administration sees a EUR 60.00 deficit. The first seller cannot book it, the other seller sees only their own order.",
  );
  const reviewer = await signIn("appeals", 390);
  const seen = [];
  for (const [country, lang, size, match] of [
    ["DE", "de", 320, "Guthaben reicht nicht aus"],
    ["FR", "fr", 390, "Solde insuffisant"],
    ["BE", "fr", 390, "Solde insuffisant"],
    ["BE", "nl", 768, "Onvoldoende saldo"],
    ["NL", "en", 390, "Insufficient funds"],
    ["NL", "ar", 320, "الرصيد غير كافٍ"],
  ]) {
    const p = await tab(size, reviewer.context());
    await p.goto(origin + "/workbench?country=" + country + "&lang=" + lang);
    await amounts(p, "extract", 995, 6000);
    assert.ok((await tid(p, "test-balance").innerText()).includes(match));
    assert.equal(await p.evaluate(() => innerWidth), size);
    await take(p, lang + "-" + country + "-balance-open");
    seen.push([country, lang, size]);
    await p.close();
  }
  watch(admin);
  await tid(admin, "balance-apply").click();
  await amounts(admin, "supplement", 6994, 1);
  await take(admin, "nl-NL-balance-cent");
  watch(reviewer);
  await tid(reviewer, "balance-apply").click();
  await amounts(reviewer, "supplement", 6994, 1);
  await tid(reviewer, "balance-warning").waitFor();
  assert.equal(await tid(reviewer, "balance-apply").count(), 0);
  await take(reviewer, "nl-NL-balance-stale");
  watch(admin);
  await tid(admin, "balance-apply").click();
  await amounts(admin, "review", 6995, 0);
  assert.equal(await tid(admin, "balance-apply").count(), 0);
  await tid(admin, "balance-operator").waitFor();
  assert.equal(await proof(admin).getByRole("button").count(), 0);
  pass(
    "A one-cent shortage remains blocked. An old statement cannot apply another entry and a fully restored balance alone does not confirm a refund.",
  );
  watch(reviewer);
  await reviewer.goto(origin + "/workbench?country=BE&lang=fr");
  await amounts(reviewer, "review", 6995, 0);
  assert.ok(await tid(reviewer, "balance-apply").isDisabled());
  await take(reviewer, "fr-BE-balance-check", "balance-statement");
  const supplement = await tid(
    reviewer,
    "balance-event-supplement",
  ).boundingBox();
  const box = await tid(reviewer, "balance-verify").boundingBox();
  assert.ok(
    box.y > supplement.y + supplement.height,
    "Inspect the last cent before confirming",
  );
  await tid(reviewer, "balance-verify").check();
  await tid(reviewer, "balance-apply").click();
  await amounts(reviewer, "retry", 6995, 0);
  await tid(reviewer, "balance-order").click();
  await ready(reviewer);
  assert.equal(await tid(reviewer, "server-order").count(), 1);
  assert.equal(await proof(reviewer).getAttribute("data-state"), "checking");
  assert.ok(await proof(reviewer).getByRole("button").isDisabled());
  await proof(reviewer).getByRole("checkbox").check();
  await proof(reviewer).getByRole("button").click();
  await amounts(reviewer, "accounting", 0, 0, 6995);
  assert.equal(await proof(reviewer).getAttribute("data-state"), "confirmed");
  await take(reviewer, "fr-BE-balance-refunded");
  pass(
    "A second administrator verifies both receipts and checks the original credit on its order. Provider confirmation alone does not finish the accounting step.",
  );
  watch(seller);
  await refresh(seller);
  assert.equal(await proof(seller).getAttribute("data-state"), "confirmed");
  await tid(seller, "step-demo-a-refund").click();
  await seller
    .locator('[data-testid="portion-demo-a"][data-state="refund_recorded"]')
    .waitFor();
  await take(seller, "nl-NL-balance-booked", "calculation-demo-a");
  watch(other);
  await refresh(other);
  assert.equal(await proof(other).count(), 0);
  assert.equal(await tid(other, "server-order").count(), 1);
  watch(admin);
  await admin.goto(origin + "/workbench?country=DE");
  await amounts(admin, "complete", 0, 0, 6995);
  assert.equal(await tid(admin, "balance-event-refund").count(), 1);
  assert.equal(await tid(admin, "balance-apply").count(), 0);
  await take(admin, "de-DE-balance-done");
  await admin.reload();
  await amounts(admin, "complete", 0, 0, 6995);
  pass(
    "Only after the corresponding shop records its reference does the exercise close. The second seller retains EUR 89.85 throughout, including after reload.",
  );
  return {
    seen,
    amount: 6995,
    observedPayout: 6000,
    balances: [995, 6994, 6995, 0],
    gaps: [6000, 1, 0],
    refund: 6995,
    other: 8985,
  };
}
