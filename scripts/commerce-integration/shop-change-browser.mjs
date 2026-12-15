/** A staff member changes shops while the previous picking list is open.
 * Only the exported synthetic merchant lab, using its own throwaway accounts. */
import assert from "node:assert/strict";
export async function shopChangeJourney({
  signIn,
  enter,
  tab,
  origin,
  shot,
  pass,
  watch,
}) {
  const page = await signIn("demo-a", 1280);
  const old = await tab(390, page.context());
  const item = (p, id) => p.getByTestId(id);
  const heading = (p) => p.locator(".md-bar h1");
  const logout = (p) =>
    p.getByRole("button", { name: "Uitloggen", exact: true }).click();
  await item(page, "merchant-today").waitFor();
  const a = await heading(page).innerText();
  await old.goto(origin + "/workbench?country=NL");
  await item(old, "desk-nav-picking").click();
  await item(old, "pick-scan").fill("2098406000050");
  await item(old, "pick-scan").press("Enter");
  assert.equal(await item(old, "pick-count").innerText(), "1 / 2");
  assert.equal(await heading(old).innerText(), a);
  const quiet = await tab(320, page.context());
  // An older device without cross-tab messaging. Leave a local issuer
  // choice unfinished. The synthetic server must check this write too.
  await quiet.addInitScript(() => {
    Object.defineProperty(window, "BroadcastChannel", { value: undefined });
  });
  await quiet.goto(origin + "/workbench?country=BE&lang=fr");
  await item(quiet, "desk-nav-invoices").click();
  await item(quiet, "issuer-seller").check();
  await item(quiet, "issuer-consent").check();
  assert.ok(await item(quiet, "issuer-save").isEnabled());
  await item(page, "operator-refresh").click();
  await item(page, "merchant-today").waitFor();
  assert.equal(await item(old, "pick-count").innerText(), "1 / 2");
  pass(
    "An ordinary reload of the same workspace in a different tab preserves the unfinished check.",
  );
  await page.bringToFront();
  watch(page);
  await logout(page);
  await item(page, "server-login").waitFor();
  await enter(page, "demo-b");
  await item(page, "merchant-today").waitFor();
  const b = await heading(page).innerText();
  assert.ok(a && b && a !== b);
  watch(old);
  await old.bringToFront();
  await item(old, "shop-changed").waitFor();
  assert.equal(await item(old, "pick-count").count(), 0);
  assert.equal(await item(old, "operator-refresh").count(), 0);
  assert.equal(await old.getByText(a, { exact: true }).count(), 0);
  await shot(old, "shop-change");
  pass(
    "Changing shop in the first tab removes the prior picking sheet and the unfinished count in the second tab.",
  );
  await item(old, "shop-reopen").click();
  await item(old, "merchant-today").waitFor();
  assert.equal(await heading(old).innerText(), b);
  assert.equal(await item(old, "pick-count").count(), 0);
  assert.equal(await heading(page).innerText(), b);
  pass(
    "Explicitly reopening uses the active shop. Neither the old count nor old shop title is carried over.",
  );
  watch(quiet);
  // Submit without a focus signal. There has been no revalidation in this tab.
  const posted = quiet.waitForResponse(
    (r) =>
      r.url().endsWith("/api/commerce/merchant-invoicing") &&
      r.request().method() === "POST",
  );
  await item(quiet, "issuer-save").evaluate((el) => el.click());
  const rejected = await posted;
  assert.equal(rejected.status(), 409);
  assert.deepEqual(await rejected.json(), { error: "STALE_TEST_WORKSPACE" });
  await item(quiet, "shop-changed").waitFor();
  assert.equal(await item(quiet, "issuer-save").count(), 0);
  await shot(quiet, "shop-offline-tab");
  await item(page, "desk-nav-invoices").click();
  assert.equal(
    await item(page, "active-issuer").getAttribute("data-mode"),
    "seller",
  );
  const owner = await signIn("demo-a", 1024);
  await item(owner, "desk-nav-invoices").click();
  assert.equal(
    await item(owner, "active-issuer").getAttribute("data-mode"),
    "delegated",
  );
  pass(
    "A stale issuer draft from a tab without notifications received a conflict before a write. Each shop retained its previous issuer.",
  );
  return {
    shops: 2,
    previousCheck: "1 / 2",
    carriedOver: false,
    staleStatus: rejected.status(),
  };
}
