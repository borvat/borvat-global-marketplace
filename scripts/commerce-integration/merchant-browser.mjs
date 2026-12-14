/** Exercise the real compiled connected shop inside the extracted test package. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
export async function merchantJourney({ signIn, origin, shot, pass, watch }) {
  const page = await signIn("demo-a", 1440);
  const el = (id) => page.getByTestId(id);
  const nav = async (k) => el("desk-nav-" + k).click();
  const desk = async (p) =>
    p.evaluate(async () => {
      const r = await fetch("/api/commerce/merchant-desk");
      return { code: r.status, data: await r.json() };
    });
  await el("merchant-today").waitFor();
  const { code, data } = await desk(page);
  assert.equal(code, 200);
  const s = data.summary;
  assert.equal(s.basis, "customer-delivery");
  assert.equal(s.upcomingCents, 5000);
  assert.equal(s.heldCents, 5000);
  assert.equal(s.paidCents, 5000);
  assert.equal(s.awaitingCents, 1000);
  assert.equal(s.weeks[1].count, 20);
  assert.equal(s.weeks[1].grossCents, 10000);
  assert.equal(s.next, "2026-12-16");
  assert.equal(s.claims[0].deadline, Date.parse("2026-12-30T11:00Z"));
  assert.equal(await el("server-order").count(), 0);
  assert.match(await el("payout-next").innerText(), /50,00/);
  assert.match(await el("desk-reserved").innerText(), /50,00/);
  assert.match(await el("desk-waiting").innerText(), /10,00/);
  await shot(page, "nl-NL-desk");
  pass(
    "20 orders confirmed delivered, 100 EUR due on the second Wednesday, 50 EUR held against an older paid order, 10 EUR in an undelivered order excluded.",
  );
  await el("payout-open").click();
  await el("merchant-finance").waitFor();
  await shot(page, "nl-NL-payout");
  const download = page.waitForEvent("download");
  await el("desk-download").click();
  const file = await download;
  const csv = await readFile(await file.path(), "utf8");
  const exported = csv.trim().split("\n");
  assert.equal(exported.length, 25);
  assert.equal(
    exported.filter((line) => line.startsWith("delivery,")).length,
    22,
  );
  assert.equal(exported.filter((line) => line.startsWith("claim,")).length, 1);
  assert.equal(
    exported.filter((line) => line.startsWith("transfer,")).length,
    1,
  );
  assert.equal(
    exported.filter((line) => line.includes(",2026-12-16,matched,")).length,
    20,
  );
  assert.doesNotMatch(csv, /firstName|email|address|@|demo-b/i);
  assert.match(csv, /TEST-DEC02/);
  await el("week-2026-12-16").locator("summary").click();
  const line = el("week-2026-12-16").locator(".md-entries button").first();
  await line.click();
  await el("server-order").waitFor();
  assert.equal(await el("server-order").count(), 1);
  const pageId = await el("server-order-id").innerText();
  assert.ok(
    s.deliveries.some((d) => d.due === "2026-12-16" && d.order === pageId),
  );

  pass(
    "Downloaded a scoped itemised CSV and opened the exact order from its parcel without other orders.",
  );
  await nav("overview");
  await el("desk-task-return").click();
  await page.waitForFunction(
    (id) =>
      document.querySelector('[data-testid="server-order-id"]')?.textContent ===
      id,
    s.claims[0].order,
  );
  await nav("overview");
  await el("desk-task-dispatch").click();
  await el("step-demo-a-pick").waitFor();
  assert.equal(
    await el("server-order-id").innerText(),
    s.deliveries.find((p) => p.receivedAt === null).order,
  );
  pass("One click on each pending task takes the shop to the relevant order.");
  await nav("invoices");
  await el("merchant-register").waitFor();
  assert.equal(
    await el("active-issuer").getAttribute("data-mode"),
    "delegated",
  );
  await el("issuer-seller").check();
  assert.ok(await el("issuer-save").isDisabled());
  await el("issuer-consent").check();
  await shot(page, "nl-NL-invoice-choice");
  await el("issuer-save").click();
  await page
    .locator('[data-testid="active-issuer"][data-mode="seller"]')
    .waitFor();
  await el("invoice-filter").fill(s.claims[0].order);
  assert.equal(await el("invoice-row").count(), 1);
  assert.equal(
    await el("invoice-row").getAttribute("data-source"),
    "delegated",
  );
  await el("invoice-row").click();
  await el("invoice-document").locator("summary").click();
  const documentDownload = page.waitForEvent("download");
  await el("invoice-download").click();
  const text = await readFile(await (await documentDownload).path(), "utf8");
  assert.ok(text.includes("TEST-ACCOUNTING-INV-"));
  assert.ok(text.includes(s.claims[0].order));
  assert.doesNotMatch(text, /firstName|email|address|@|demo-b/i);
  pass(
    "Source choice requires confirmation. A prior delegated invoice retains its source and is downloadable from the exact order.",
  );
  const locales = [];
  for (const [country, lang, width] of [
    ["BE", "nl", 390],
    ["BE", "fr", 820],
    ["DE", "de", 390],
    ["FR", "fr", 320],
    ["NL", "en", 1120],
    ["NL", "ar", 390],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(origin + "/workbench?country=" + country + "&lang=" + lang);
    await el("merchant-today").waitFor();
    const marker = lang + "-" + country;
    await shot(page, marker + "-desk");
    await nav("payments");
    await el("week-2026-12-16").locator("summary").click();
    await el("desk-weeks").scrollIntoViewIfNeeded();
    await shot(page, marker + "-weeks");
    locales.push(marker);
  }
  pass(
    "Dutch, French, German, English and Arabic desk and receipt weeks checked, including French and Dutch for Belgium.",
  );
  const b = await signIn("demo-b", 390);
  watch(b);
  await b.getByTestId("merchant-today").waitFor();
  const other = await desk(b);
  assert.equal(other.data.summary.seller, "demo-b");
  assert.equal(other.data.summary.heldCents, 0);
  assert.equal(other.data.summary.transfers.length, 0);
  assert.equal(other.data.tasks.length, 0);
  assert.equal(
    (
      await b.request.get(origin + "/api/commerce/merchant-desk?seller=demo-a")
    ).status(),
    422,
  );
  await shot(b, "nl-NL-other");
  pass(
    "Another shop sees its own empty statement, without the prior payout, task or return.",
  );
  return {
    locales,
    orderCount: s.weeks[1].count,
    upcomingCents: s.upcomingCents,
    heldCents: s.heldCents,
    awaitingCents: s.awaitingCents,
  };
}
