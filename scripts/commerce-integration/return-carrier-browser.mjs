import assert from "node:assert/strict";

/** Separate shop and operator sessions against the actual extracted test ZIP. */
export async function returnCarrierJourney({
  signIn,
  tab,
  enter,
  origin,
  shot,
  pass,
  delayed,
  watch,
}) {
  const at = "2026-12-11T11:00:00.000Z";
  const received = delayed ? "2026-12-30" : "2026-12-14";
  const state = delayed ? "review" : "transit";
  const statement = (page) =>
    page.evaluate(async () => {
      const result = await fetch("/api/commerce/merchant-desk");
      if (!result.ok) throw Error("No statement");
      return (await result.json()).summary;
    });
  const other = await signIn("demo-b", 360);
  const unrelated = await statement(other);
  assert.equal(unrelated.blocked, false);
  assert.equal(unrelated.heldCents, 0);
  assert.equal(unrelated.claims.length, 0);
  assert.equal(await other.getByTestId("return-scan-proof").count(), 0);
  pass(
    "A separate shop has no hand-in, hold or pending review from the affected order.",
  );
  const report = async (page, lang) => {
    watch(page);
    const id = (key) => page.getByTestId(key);
    const proof = id("return-scan-proof");
    await proof.waitFor();
    const timestamps = await proof
      .locator("time")
      .evaluateAll((nodes) => nodes.map((node) => node.dateTime));
    assert.equal(timestamps.length, 2);
    assert.equal(timestamps[0], at);
    assert.equal(timestamps[1].slice(0, 10), received);
    assert.equal(await id("return-scan-review").count(), delayed ? 1 : 0);
    assert.equal(await id("return-scan").count(), 0);
    assert.equal(await proof.getAttribute("data-source"), "carrier");
    assert.doesNotMatch(
      await proof.innerText(),
      /ticket|company-|[0-9a-f]{32}|@|test-.*carrier/i,
    );
    await proof.evaluate((node) => node.scrollIntoView({ block: "center" }));
    await shot(page, lang + "-" + state + "-handin");
  };
  for (const [country, lang, width] of [
    ["NL", "nl", 1240],
    ["DE", "de", 390],
    ["BE", "fr", 320],
    ["FR", "fr", 1024],
    ["NL", "en", 800],
    ["BE", "ar", 320],
  ]) {
    const page = await tab(width);
    watch(page);
    await page.goto(origin + "/workbench?country=" + country + "&lang=" + lang);
    await enter(page, "demo-a");
    const id = (key) => page.getByTestId(key);
    const claim = id("desk-claims").locator("article");
    await claim.locator('[data-state="' + state + '"]').waitFor();
    assert.equal(await id("claim-release").count(), 0);
    const data = await statement(page);
    assert.equal(data.heldCents, 5000);
    assert.equal(data.creditedCents, 0);
    assert.equal(data.paidCents, 5000);
    assert.equal(data.upcomingCents, delayed ? null : 5000);
    assert.equal(data.blocked, delayed);
    assert.equal(data.weeks.at(-1).due, "2026-12-16");
    assert.equal(data.claims[0].status, state);
    assert.ok(!JSON.stringify(unrelated).includes(data.claims[0].order));
    assert.equal(await id("desk-task-check").count(), delayed ? 1 : 0);
    await claim.getByRole("button").click();
    await report(page, lang + "-" + country);
    await page.context().close();
    pass(
      country +
        "/" +
        lang +
        " · " +
        width +
        "px. The shop follows its own claim to both dates, with no second observation, refund or early release.",
    );
  }
  const admin = await signIn("admin", 1280);
  const review = admin.getByTestId("operator-review");
  await review.locator("summary").click();
  assert.equal(await review.locator("article").count(), 6);
  await admin.getByTestId("return-evidence-demo-a").click();
  await report(admin, "operator");
  pass(
    "The operator sees the same return and report instants. Only the original shop is affected.",
  );
  return {
    state,
    handedAt: at,
    reportedDay: received,
    heldCents: 5000,
    upcomingCents: delayed ? null : 5000,
    creditedCents: 0,
  };
}
